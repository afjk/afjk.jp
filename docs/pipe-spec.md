# afjk.jp/pipe — 技術仕様

## 概要

`afjk.jp/pipe` はブラウザ完結型のファイル・テキスト転送ページ。
サーバーにファイルを保存せず、ブラウザ間で直接データをやり取りする。

| 項目 | 内容 |
|------|------|
| 実装 | `html/pipe/index.html`（UI）+ `html/assets/js/pipe/app.js`（コア）/ `stream.js`（映像配信）/ `swarm.js`（WebTorrent）/ `stats.js`（ダッシュボード）|
| 外部ライブラリ | qrcodejs（CDN）/ webtorrent・simple-peer（`/pipe/vendor/` ローカルベンダー、動的ロード）|
| 転送モード | WebRTC P2P（常に先行試行）/ piping-server 中継（フォールバック）/ WHIP・WHEP（映像配信）|
| 言語切替 | JA / EN（`localStorage` 保存）|
| 計測 | `reportTransfer()` → presence-server `/stats` で JSON/CSV 出力、`/pipe/stats.html` ダッシュボード |

---

## アーキテクチャ全体図

```mermaid
graph TB
    Browser1["ブラウザ A（送信側）"]
    Browser2["ブラウザ B（受信側）"]

    subgraph VPS["VPS (163.44.117.15)"]
        Portal["https-portal\n（nginx / Let's Encrypt）"]
        WWW["www-service\n（nginx static）"]
        Presence["presence-server\n（Node.js WS :8787）"]
        Piping["piping-server\n（HTTP中継）"]
        MediaMTX["MediaMTX\n（WHIP/WHEP :8889）"]
    end

    Browser1 -->|HTTPS/WSS| Portal
    Browser2 -->|HTTPS/WSS| Portal
    Portal -->|静的ファイル| WWW
    Portal -->|presence WSS| Presence
    Portal -->|pipe.afjk.jp| Piping
    Portal -->|/stream WHIP/WHEP| MediaMTX
```

---

## 転送モードと切り替えロジック

送受信開始時、常に **WebRTC（P2P）を先に試み**、失敗したとき piping-server 経由にフォールバックする。

完了時のステータス表示でどちらの経路が使われたか確認できる：

| 表示 | 経路 |
|---|---|
| `✓ 転送完了 (P2P)` | WebRTC DataChannel による直接転送 |
| `✓ 転送完了 (中継)` | piping-server 経由の HTTP ストリーミング |

```mermaid
flowchart TD
    Start([転送開始]) --> TryP2P["trySendWebRTCFiles() / tryRecvWebRTC()"]
    TryP2P --> Sig{"シグナリング成功?\n8秒以内"}
    Sig -- Yes --> DC{"DataChannel open?\n5秒以内"}
    DC -- Yes --> P2P["WebRTC DataChannel\nで直接転送（全ファイル順次）"]
    DC -- No --> Fallback
    Sig -- No --> Fallback["piping-server 経由\nHTTP フォールバック（ファイルごと）"]
    P2P --> Done([完了])
    Fallback --> Done
```

---

## 1. Presence Server（近くのデバイス検出）

### サーバー仕様

| 項目 | 内容 |
|------|------|
| 実装 | `apps/presence-server/src/server.mjs` |
| ランタイム | Node.js（外部依存ゼロ・raw WebSocket 実装）|
| ポート | 8787（内部）|
| 外部公開 | `https://afjk.jp/presence`（https-portal が WSS でリバースプロキシ）|

### ルーム分割ロジック

同一ネットワーク内のデバイスを自動的にグループ化する。

```mermaid
flowchart LR
    Client["クライアント接続"]
    QP{"?room=\nクエリパラメータ?"}
    QP -- あり --> RoomParam["指定ルームに参加"]
    QP -- なし --> InferIP["X-Forwarded-For\nを取得"]
    InferIP --> Subnet["IP の上位3オクテットをルームIDに使用\n例: 192.168.1.x"]
    RoomParam --> Join["ルームへ参加\nbroadcastPeers"]
    Subnet --> Join
```

### WebSocket メッセージプロトコル

```mermaid
sequenceDiagram
    participant C as クライアント
    participant S as presence-server

    C->>S: WebSocket 接続
    S->>C: welcome (id, room)
    C->>S: hello (nickname, device, streaming)
    S-->>C: peers (同室クライアント一覧)
    Note over S: 同室の全クライアントに peers をブロードキャスト

    loop 30秒ごと
        S->>C: ping
        C->>S: pong
    end

    C->>S: handoff (targetId, payload)
    S->>C2: handoff (from, payload)
```

### Handoff ペイロード種別

**単一ファイル（`kind: 'file'`）**

```json
{
  "type": "handoff",
  "targetId": "<受信側のUUID>",
  "payload": {
    "kind": "file",
    "path": "abc12345",
    "filename": "photo.jpg",
    "size": 1048576,
    "mime": "image/jpeg",
    "url": "https://afjk.jp/pipe/#abc12345"
  }
}
```

**複数ファイル（`kind: 'files'`）**

```json
{
  "type": "handoff",
  "targetId": "<受信側のUUID>",
  "payload": {
    "kind": "files",
    "path": "abc12345",
    "files": [
      { "path": "abc12345", "filename": "a.jpg", "size": 102400, "mime": "image/jpeg", "url": "https://afjk.jp/pipe/#abc12345" },
      { "path": "def67890", "filename": "b.png", "size": 204800, "mime": "image/png",  "url": "https://afjk.jp/pipe/#def67890" }
    ]
  }
}
```

**テキスト（`kind: 'text'`）**

```json
{
  "type": "handoff",
  "targetId": "<受信側のUUID>",
  "payload": {
    "kind": "text",
    "path": "abc12345"
  }
}
```

**WebTorrent マグネット通知（`kind: 'torrent'`）**

```json
{
  "type": "handoff",
  "targetId": "<受信側のUUID>",
  "payload": {
    "kind": "torrent",
    "magnetURI": "magnet:?xt=urn:btih:...",
    "fileNames": "photo.jpg, video.mp4",
    "fileCount": 2
  }
}
```

**WebRTC シグナリング（`kind: 'wt-signal'`）**

```json
{
  "type": "handoff",
  "targetId": "<相手のUUID>",
  "payload": {
    "kind": "wt-signal",
    "signal": { "type": "offer", "sdp": "..." }
  }
}
```

---

### ルーム共有シーケンス（WebTorrent）

```mermaid
sequenceDiagram
    participant S as ブラウザA（送信）
    participant PS as presence-server
    participant R as ブラウザB（受信）
    participant WT as WebTorrent網

    S->>WT: client.seed(files) / publishLocalSwarmEntry
    S->>PS: handoff { kind: "torrent", magnetURI, fileNames, fileCount }
    Note over PS: 同じルームのピア全員に handoff 転送
    PS->>R: handoff (kind: "torrent")
    R->>R: addSwarmEntry → autoReceiveSwarmEntry
    R->>WT: receiveTorrent(magnetURI) でピア接続
    WT-->>R: torrent data download
    R->>R: persistLocalArchive(infoHash, blobs)
    R->>R: renderSwarmList（ルーム保持中に表示）
    R->>R: ユーザーが「ダウンロード」ボタン押下
    R->>R: downloadSwarmEntry → triggerDownload(blob)
```

---

## 2. WebRTC P2P 転送

piping-server をシグナリングチャネルとして使い、ICE ネゴシエーションを行う。
ローカル・リモート問わず常に先に試みる。ICE 収集完了後の SDP を piping-server 経由で交換するため、trickle ICE は使用しない。

### 接続成否の条件

| 状況 | ICE candidate | 結果 |
|---|---|---|
| 同一 LAN | host candidate | ✅ 常に成功 |
| 別ネットワーク・一般的な NAT | srflx (STUN) | ✅ 成功することが多い |
| 別ネットワーク・Symmetric NAT（4G・企業網など） | srflx のみ | ❌ 失敗 → フォールバック |

ICE サーバー設定は `GET /presence/api/ice-config` から動的取得する。TURN_URL が設定されている場合は TURN が含まれ、Symmetric NAT 環境でも P2P が確立できる。未設定時は STUN のみで動作し、Symmetric NAT では P2P 確立不可。

**デフォルト STUN サーバー:** `stun.l.google.com:19302`

### PeerConnection 事前ウォームアップ

P2P 送信開始の遅い部分は `RTCPeerConnection` 生成＋ICE 収集（WAN では STUN 往復）。ファイル選択時（`setFiles`）に `prewarmSendSession()` で PC・DataChannel 生成と ICE 収集を先行実行しておき、「転送開始」時（`initSendRtcSession`）に再利用することで、実送信は piping シグナリング往復だけで済む。

- 完全にクライアント側のみ。送信が実際に始まるまで piping-server へは何も POST しないため、中継サーバ負荷は増えない（STUN 問い合わせのみ）。
- 事前生成した候補は `PREWARM_TTL`（25 秒）で失効。失効・ファイル変更・リセット・離脱時は破棄する。
- ファイルを差し替えると signaling パスが変わるため、古いウォームアップは破棄して新しいパスで作り直す（並走時は最後の 1 つだけが有効）。
- ウォームアップが間に合わない／失効した場合は従来どおりその場で生成するフォールバック。

### 単一セッションでの複数ファイル転送プロトコル

1本の DataChannel で全ファイルを順次転送する（`trySendWebRTCFiles`）。

```mermaid
sequenceDiagram
    participant A as 送信側
    participant P as piping-server（シグナリング）
    participant B as 受信側

    A->>P: POST {sigPath}.__offer (SDP offer)
    B->>P: GET {sigPath}.__offer
    P->>B: SDP offer
    B->>P: POST {sigPath}.__answer (SDP answer)
    A->>P: GET {sigPath}.__answer
    P->>A: SDP answer
    A-->>B: WebRTC DataChannel 確立
    B->>A: { t:'recv-caps', ack:1 }（受信側の対応機能宣言）

    loop ファイルごと（N回）
        A->>B: meta { t:'meta', name, mime, size, index, count }
        loop バイナリチャンク
            A->>B: ArrayBuffer（最大256KB）
        end
        A->>B: { t:'done' }
        Note over B: ファイル1件をダウンロードトリガー
    end
    A->>B: { t:'all-done' }
    B->>A: { t:'recv-ack' }
    Note over A: ack 受信まで成功と見なさず PeerConnection を閉じない
```

シグナリングパスには常に **先頭ファイルのパス** を使用。受信側は `all-done` フレームまでセッションを維持する。

### 完了確認（recv-ack）

受信側は DataChannel が開いた直後に `{ t: 'recv-caps', ack: 1 }` を送り、自分が完了確認（recv-ack）に対応していることを宣言する。送信側はこの宣言を受け取った場合のみ、最終フレーム（単一ファイルは `done`、複数ファイルは `all-done`）を送った後、受信側からの `{ t: 'recv-ack' }` を `ACK_TIMEOUT`（10秒）以内に受け取るまで完了扱いにしない。

宣言ベースにしているのは新旧バージョン混在時の後方互換のため。ack を無条件に必須とすると、旧バージョンの受信側（ack を返さない）と組んだ新送信側が毎回 `ACK_TIMEOUT` を待って P2P 失敗と誤判定し、LAN 直結で完了していた転送を piping-server 中継で丸ごと送り直す（= 極端に遅くなる、最悪は受信側がすでに完了済みで中継 GET をせず送信側 POST が永久にブロックする）。宣言なしの相手には従来どおり ack を待たず即完了とする。逆方向（旧送信側 + 新受信側）では `recv-caps` / `recv-ack` は未知の文字列フレームとして無視されるだけで無害。

| 送信側 | 受信側 | 挙動 |
|---|---|---|
| 新 | 新 | `recv-caps` 宣言 → ack 待ちで完了確認（本修正の保護が有効） |
| 新 | 旧 | 宣言なし → ack を待たず従来動作（保護なし・速度劣化なし） |
| 旧 | 新 | `recv-caps` / `recv-ack` は無視される → 従来動作 |
| 旧 | 旧 | 従来動作 |

`dc.send()` はローカルの送信キューに積むだけで相手への到達を保証しないため、ack を待たずに `RTCPeerConnection.close()` すると、SCTP キューに残っていた未 ACK のデータ（終盤のチャンクや `done`/`all-done` 自体）が破棄されることがある。この場合、送信側は「送信完了」と表示して P2P 成功扱いのまま接続を閉じてしまう一方、受信側は最終フレームを受け取れず `RECV_INACTIVITY`（45秒）で P2P を諦めて piping-server への HTTP フォールバックに切り替える。しかし送信側はすでに成功と判断しているため対応する HTTP POST は行われず、受信側の GET は永久にブロックされたまま進捗が止まる（例: 送信側は100%完了と表示するのに受信側は `158.8MB/158.9MB` のように僅かに届かず、ダウンロードもトリガーされない）。

ack 待ちがタイムアウトした場合、送信側は P2P 失敗として扱い（`trySendWebRTC` / `trySendWebRTCFiles` が `false` を返す）、呼び出し元が piping-server 経由の HTTP フォールバックへ切り替える。これにより受信側がすでに開始している HTTP フォールバック GET と辻褄が合う。

### 受信データの検証（recv-nack）

受信側は各ファイルの `done` を受け取ると、保存（`onDone` → ダウンロード）と `recv-ack` の**前に**次を検証する。

- サイズ: 受信バイト数が `meta.size` と一致すること（常に実施）。
- SHA-256: `done` に `sha256` が付いていれば一致すること（送信側は `HASH_MAX_BYTES` = 256MiB 以下のファイルにだけ付ける）。
- 256 MiB 超では送信側が meta.streamSha256 = true を宣言し、送信チャンクを逐次 SHA-256 に入力して、done.streamSha256 に小文字の hex を添付する。再開時には先頭の送信済み部分も再計算する。受信側は各ファイルで逐次計算して保存前に照合し、宣言後のハッシュ欠落・不一致・計算不能を拒否する。初期化中の保留は最大 16 MiB。旧版と接続した場合は従来どおり大容量はサイズのみ検証する。

不一致なら `{ t: 'recv-nack', index, reason: 'size' | 'sha256' }` を返し、そのファイルを保存せず P2P 失敗として HTTP フォールバックへ切り替える。送信側は `recv-nack` を受け取ると、送信ループと ack 待ちを中断して P2P 失敗（`false`）を返し、HTTP フォールバックへ切り替える。複数ファイルでは検証を直列に行い、それまでの全ファイルが合格した場合だけ最終の `recv-ack` を返す。

`recv-caps` / `recv-nack` のリスナーは、送信セッションを作った時点（DataChannel が開く前）に登録する。`open` を待ってから登録すると `recv-caps` を取りこぼすことがあり（ベンチマークでは約 2.5%）、送信側が受信側の判定を待たずに成功表示していた。

旧送信側は `recv-nack` を無視して ack を待ち、`ACK_TIMEOUT` 後に HTTP フォールバックする。旧受信側は検証も nack もしない（従来動作）。実測は `docs/pipe-transfer-benchmark.md` と `docs/pipe-bench/` を参照。

### フロー制御パラメータ

| 定数 | 値 | 説明 |
|------|----|------|
| `SIG_TIMEOUT` | 8,000ms | シグナリングタイムアウト（P2P 断念の閾値）|
| `ICE_TIMEOUT` | 3,000ms | ICE 収集の最大待機時間 |
| `DC_TIMEOUT` | 5,000ms | DataChannel open 待機時間 |
| `RTC_DRAIN_DELAY` | 1,500ms | 最終チャンク送信後の DC クローズ猶予時間 |
| `FLOW_STALL_MS` | 1,500ms | `bufferedAmount` が下がらない場合のストール検出閾値（チャンク縮小の判定）|
| `DRAIN_TIMEOUT` | 30,000ms | `bufferedAmount` が全く減らない場合に送信を諦める閾値（相手消失時のハング防止 → HTTP フォールバック）|
| `RECV_INACTIVITY` | 45,000ms | P2P 受信でデータが途絶えた場合に諦める閾値（ハング防止 → HTTP フォールバック）。送信側が `DRAIN_TIMEOUT` まで一時停止している間に受信側が先に誤検知しないよう、送信側の閾値より長くとる |
| `ACK_TIMEOUT` | 10,000ms | 送信側が最終フレーム送信後、受信側の `recv-ack` を待つ上限。超過すると P2P 失敗として扱い HTTP フォールバックへ切り替える |
| `RECV_FOLD_BYTES` | 16 MB | 受信チャンクを Blob にまとめてメモリを解放する単位 |
| `HASH_MAX_BYTES` | 256 MB | これを超えるファイルは整合性 SHA-256 をスキップ（大容量ファイルのメモリ枯渇回避）|
| `MAX_CHUNK_SZ` | 262,144 B (256 KB) | チャンクサイズ上限（Chromium 基準）|
| `MIN_CHUNK_SZ` | 65,536 B (64 KB) | チャンクサイズ下限（Safari 対応）|
| `FLOW_HIGH_MULT` | 48 | bufferedAmount の上限 = chunkSize × 48（256KB 時 ≈ 12 MiB。Chrome の 16 MiB 上限に余裕をもたせる）|
| `FLOW_LOW_MULT` | 12 | bufferedAmountLow 閾値 = chunkSize × 12 |
| `PROGRESS_THROTTLE_MS` | 100ms | 進捗 UI 更新の最小間隔（送受信とも）|

実際のチャンクサイズはブラウザプロファイルに応じて決定される（Safari: 64 KB / Firefox: 128 KB / Chromium: 512 KB、ただし `MAX_CHUNK_SZ` および `pc.sctp.maxMessageSize` で上限される）。

### 送信スループット最適化（特に同一 LAN）

- **1 メッセージ = chunkSize**: 送信は `File.slice(pos, pos+chunkSize).arrayBuffer()` で chunkSize ちょうどのスライスを読み、1 回の `dc.send()` で送る。`Blob.stream()` は Chromium で約 64 KB ずつ chunk を返すため、stream をそのまま送るとメッセージが 256 KB 設定でも 64 KB に細切れになり、メッセージ数・SCTP/JS オーバーヘッドが約 4 倍になっていた。
- **フロー制御バッファを拡大**: `FLOW_HIGH_MULT` を 32 → 48 に引き上げ、送信バッファをより深く保ってパイプを埋める。ただし Chrome の `bufferedAmount` 上限 16 MiB を超えると `dc.send()` が例外を投げてチャネルが落ちるため、`flowHigh + chunkSize` が 16 MiB を超えない範囲に収める。
- **進捗 UI のスロットル**: 送受信とも進捗表示（プログレスバー / ステータス）の DOM 更新を `PROGRESS_THROTTLE_MS`（100ms）間隔に制限する。高速 LAN ではチャンクごとの DOM 書き込みがメインスレッドを占有して律速になるため。バイト計数自体は毎チャンク行い、完了時に最終値で 100% に更新する。

### 大容量ファイルの信頼性

- **送信**: `File.stream()` でディスクから逐次読み出してチャンク送信するため、送信側はファイル全体をメモリに載せない。整合性ハッシュ（SHA-256）は `HASH_MAX_BYTES` を超えるファイルではスキップする（`crypto.subtle.digest` がファイル全体を 1 個の ArrayBuffer に載せるため、数 GB で `RangeError` / OOM になり転送自体が失敗していた）。
- **受信**: 受信チャンクは `RECV_FOLD_BYTES` ごとにディスクバックされた Blob へ畳み込み、ピークメモリをファイルサイズの約 2 倍から一定量に抑える。
- **HTTP フォールバック**: ファイルのアップロードは `XMLHttpRequest`（`upload.onprogress`）で行う。ストリーミング `fetch`（`ReadableStream` ボディ）は Chromium で `duplex: 'half'` 必須かつ HTTP/2 依存のため、指定なしでは例外となりフォールバックが機能しなかった。XHR は任意サイズの `File` をディスクから直接ストリーミングし、進捗も取得できる。
- **ハング防止**: DataChannel 確立後に相手が消失しても、送信側 (`DRAIN_TIMEOUT`) / 受信側 (`RECV_INACTIVITY`) のウォッチドッグで転送を打ち切り、HTTP 中継へフォールバックする。

---

## 3. piping-server 経由転送（フォールバック）

WebRTC が失敗した場合（Symmetric NAT 等で P2P 確立不可）、piping-server の HTTP 中継を使う。ファイルサイズ上限は **5GB**。複数ファイルの場合はファイルごとに個別パスで順次 POST する。

```mermaid
sequenceDiagram
    participant A as 送信側
    participant P as pipe.afjk.jp
    participant B as 受信側

    B->>P: GET パス (ブロック待機)

    Note over A,B: URL または QR コードでパスを共有

    A->>P: POST パス (ファイルボディ)
    P-->>B: ストリーミング配信 (送信と同時に受信側へ)
    B->>B: ブラウザのダウンロードとして保存
```

- 送信側が POST するまで受信側の GET はブロックされる
- ファイルはサーバーに保存されない（ストリーミング中継）
- ランダム 8 文字のパス（`Math.random().toString(36).slice(2, 10)`）で識別

---

## 4. ルームコード

同一ネットワーク外のデバイスと接続するための仕組み。

| 操作 | 挙動 |
|------|------|
| 「作成」ボタン | ランダム6文字コードを生成し自分もそのルームに参加。URL に `?room=<code>` を追加 |
| 「参加」入力 | 任意のコードを入力して接続。URL に `?room=<code>` を追加 |
| 「URL コピー」 | `?room=<code>` 付きの URL をクリップボードへ |
| 「退場」 | デフォルト（同一 IP グループ）ルームに戻る。URL から `?room=` を削除 |

ルーム変更時は WebSocket を再接続する。`applyRoomCode()` / `clearRoom()` は `history.replaceState` で URL を同期するため、リロード時も参加・退場の状態が維持される。

### WebSocket 再接続時の stale close ガード

`applyRoomCode()` は旧 ws を close してすぐ新 ws を生成する。旧 ws の `close` イベントは非同期で遅れて発火するため、`presenceState.ws !== ws` を確認して旧 ws のハンドラが新 ws の状態を上書きしないよう保護している。

---

## 5. デバイスピン留め（IndexedDB）

よく使うデバイスをピン留めして優先表示する。

| 項目 | 内容 |
|------|------|
| ストレージ | IndexedDB (`pipe-pairing` DB、`pairs` ストア）|
| キー | presence peer ID（セッション間で変わる点に注意）|
| 効果 | ピン済みデバイスをグリッド先頭に表示・1台のみ見えたとき自動選択 |
| 制限 | peer ID はページリロードごとに再払い出しされるため、セッション内限定で機能 |

> 将来的に永続デバイス ID（localStorage UUID）を導入することで、ブラウザ再起動後も自動ペアリング可能になる予定。

---

## 6. 送信元バッジ

presence 経由（handoff）で届いたファイル・テキストの受信時に、送信元端末名をプログレスバー上の `.recv-from` バッジに表示する。

- `setRecvSender(elId, name)` がバッジの表示・非表示を管理
- ステータスメッセージは転送中に上書きされるが、バッジは独立した要素のため継続表示される
- URL 入力やハッシュ自動受信など、presence を介さない手動受信ではバッジを表示しない

---

## 7. テキスト受信履歴

受信したテキストを localStorage に自動保存する。

| 項目 | 内容 |
|------|------|
| ストレージキー | `pipe.textHistory` |
| 最大件数 | 50件（超過時は古いものから削除）|
| 保存内容 | テキスト本文・受信タイムスタンプ・送信元端末名（`sender`、presence 経由の場合のみ）|
| URL 判定 | `scheme://...` 形式の場合はリンクとして表示 |
| 送信元表示 | 履歴一覧の時刻欄に「3分前 · DeviceName」形式で表示 |

---

## 8. ルーム内一斉送信（Send to All）

ルームに他のデバイスが存在するとき、ファイルタブ・テキストタブに「全員に送信 (N人)」ボタンが表示される。

### 動作

1. **パス生成**: 受信者ごとに独立したランダムパスを生成（piping-server のパスは 1 対 1 のため共有不可）
2. **handoff 送信**: 各受信者に `presenceState.ws.send()` でハンドオフを通知
3. **並列転送**: `Promise.allSettled` で全受信者への転送を並列実行
4. **フォールバック**: P2P 失敗時は `fetch POST` で HTTP 中継にフォールバック

```
全員に送信ボタン押下
  ├─ 受信者 A: handoff → trySendWebRTCFiles([freshFiles_A]) or fetch POST
  ├─ 受信者 B: handoff → trySendWebRTCFiles([freshFiles_B]) or fetch POST
  └─ 受信者 C: handoff → trySendWebRTCFiles([freshFiles_C]) or fetch POST
           ↓ Promise.allSettled
       "N台に送信しました"
```

ステータス表示は「N台に送信中…」→「d/N 完了…」→「N台に送信しました」と進捗に応じて更新される。

---

## 9. URL スキーム

| 形式 | 例 | 用途 |
|------|-----|------|
| `afjk.jp/pipe/#<path>` | `afjk.jp/pipe/#abc12345` | 受信用 URL（QR コード付き）|
| `?room=<code>` | `afjk.jp/pipe/?room=team01` | 特定グループへの Presence 参加 |
| `?presence=<ws-url>` | `?presence=ws://localhost:8787` | Presence エンドポイントの上書き（開発用）|

ハッシュ付きで開いた場合は `startReceive()` が自動実行される。

---

## 10. localStorage / IndexedDB 利用一覧

| キー / DB | 種別 | 内容 |
|---|---|---|
| `pipe.deviceName` | localStorage | 端末の表示名 |
| `lang` | localStorage | 言語設定（`ja` / `en`）|
| `pipe.textHistory` | localStorage | テキスト受信履歴（最大50件、各レコードに `text` / `ts` / `sender` を保存）|
| `pipe-pairing` DB | IndexedDB | ピン留めデバイス情報 |
| `pipe-swarm-rooms` DB | IndexedDB | ルーム単位の保持ファイルとメタデータ |

---

## 11. Presence エンドポイント解決

```
本番環境（afjk.jp）:
  wss://afjk.jp/presence
  └─ https-portal が /presence を presence-server コンテナ（:8787）へプロキシ

ローカル開発（localhost）:
  ws://localhost:8787
  └─ presence-server を直接参照
```

---

## 12. 映像配信（WHIP / WHEP）

`stream.js` が担当する「配信」タブ機能。ルームコードに紐づいたチャンネルでカメラ映像・画面共有をリアルタイム配信する。

### サーバー仕様

| 項目 | 内容 |
|------|------|
| バックエンド | MediaMTX（WHIP/WHEP）|
| エンドポイント（本番）| `https://afjk.jp/stream/room/{roomCode}/whip`（配信）/ `.../whep`（受信）|
| エンドポイント（ローカル）| `http://localhost:8889/room/{roomCode}/whip` / `.../whep` |
| ICE タイムアウト | 4,000ms（`ICE_TIMEOUT`）|

### ルームコード解決

明示的な `?room=` がない場合は presence サーバーが返す IP ベースのルーム ID（例: `192.168-1-x`）を URL パス用に正規化して使用する。

### 配信フロー

```mermaid
sequenceDiagram
    participant P as 配信者（ブラウザ）
    participant M as MediaMTX
    participant V as 視聴者（ブラウザ）

    P->>P: getUserMedia() / getDisplayMedia()
    P->>M: POST /room/{roomCode}/whip (SDP offer)
    M->>P: 200 OK (SDP answer)
    P-->>M: ICE / メディアストリーム

    V->>M: POST /room/{roomCode}/whep (SDP offer)
    M->>V: 200 OK (SDP answer)
    M-->>V: メディアストリーム転送
```

### WHEP 404 リトライ

MediaMTX は WHIP の SDP answer を返した後、配信者との ICE/DTLS ハンドシェイクが完了するまでストリームを「利用可能」にしない。一方、配信者は WHIP answer 受信直後に presence hello（`streaming: true`）を送るため、それを見て即座に視聴を開始したクライアントの WHEP は **404（stream not available）** になることがある（LAN で数百 ms、WAN では数秒の窓）。

このため視聴側は WHEP が 404 を返す間、`WHEP_RETRY_DELAY_MS`（1 秒）間隔で最大 `WHEP_MAX_RETRIES`（15 回）リトライする。リトライ中に視聴を中止した・自分が配信を開始した・配信者がいなくなった場合は静かに中断する。404 以外のエラーは従来どおり即座にエラー表示する。

参加処理は `isJoining` フラグで直列化されており、リトライ中に peers 更新・タブ再入場・ボタン操作が起きても並行して別の参加処理が走らない。

### 機能

| 機能 | 内容 |
|------|------|
| カメラ配信 | デバイス選択・インカメ/アウトカメ切替 |
| 画面共有 | `getDisplayMedia()` でタブ・ウィンドウ・画面を共有 |
| 音声 | マイク音声を自動付加（画面共有時は音声なしの場合にマイクを追加）|
| モバイル対応 | デフォルトでインカメ使用・デバイス切替ボタン表示 |
| ライブ表示 | ルーム内の誰かが配信中の場合にインジケータを表示 |
| 配信停止 | PeerConnection `failed` で自動停止し「接続が切断されました」を表示。`disconnected` は一時的な電波の揺らぎで発生するため 7 秒（`DISCONNECT_GRACE_MS`）の猶予後に未復帰なら停止 |
| 視聴の自動再接続 | 視聴中の接続が死んだとき、配信者がまだルームにいれば自動で視聴をやり直す（WHEP 404 リトライが準備待ちを吸収）|
| セッション削除 | 配信/視聴の停止時に WHIP/WHEP レスポンスの `Location`（セッションリソース）へ DELETE を送り、MediaMTX 側のセッションを即時解放する（未送信時は ICE タイムアウトまで残留し、停止直後の視聴が固まる）|

---

## 13. デプロイ構成

```mermaid
graph LR
    GH["GitHub\nActions"]
    GH -->|Manual deploy dispatch| SSH

    subgraph VPS
        SSH["git pull\ndocker compose up"]
        SSH --> PS["presence-server\n(--build)"]
        SSH --> HP["https-portal\n(up -d)"]
    end
```

- `main` ブランチへのマージ → `staging.afjk.jp` へ自動デプロイ（`deploy-staging.yml`）
- GitHub Release 公開（`release: published`）→ Unity package を UPM publish（`publish-upm.yml`）
- `afjk.jp`（本番）への deploy は `deploy.yml` の手動実行（`workflow_dispatch`）のみ

### Production deploy（`afjk.jp`）

#### 何が production deploy か

- 本番環境 `afjk.jp` に対して、VPS 上の `~/github/afjk.jp` を `origin/main` に合わせて更新し、Docker サービスを再起動する運用。
- `release: published` では本番 deploy は起動しない。GitHub Actions の **Deploy Production**（`.github/workflows/deploy.yml`）を手動実行したときだけ実行される。

#### どの workflow が動くか

- `.github/workflows/deploy.yml`
  - trigger: `workflow_dispatch` のみ
  - deploy 手順: `git fetch origin` → `git reset --hard origin/main` → `docker compose up ...`

#### どのサービスが再起動されるか

- `presence-server`（`--build` 付きで再作成）
- `mediamtx`
- `https-portal`（`--force-recreate`）
- `verdaccio`（`--force-recreate`）

#### deploy 前後の確認手順

1. Actions で `Deploy Production` の直近成功履歴と対象 commit（`main` HEAD）を確認する。
2. 手動で `Deploy Production` を実行する（不要なら実行しない）。
3. 実行後、`https://afjk.jp/pipe` / `https://afjk.jp/scenesync` / `https://upm.afjk.jp` が応答することを確認する。
4. Scene Sync 接続と UPM registry の疎通（`npm view`）を確認する。

### Unity package publish（`com.afjk.scene-sync`）

- `publish-upm.yml` は GitHub Release `published` イベントで起動し、release tag `vX.Y.Z` から `X.Y.Z` を取り出して `unity/com.afjk.scene-sync/package.json` の version として publish する。
- publish 先は `https://upm.afjk.jp`（scoped registry: `com.afjk`）。
- `com.afjk.scene-sync` は `com.afjk.loomlet-runtime` に依存するため、必要な Loomlet Runtime version が先に `upm.afjk.jp` に存在することを確認する。

#### publish 後の確認コマンド

```bash
npm view com.afjk.scene-sync versions --json --registry https://upm.afjk.jp
npm view com.afjk.scene-sync version --registry https://upm.afjk.jp
npm dist-tag ls com.afjk.scene-sync --registry https://upm.afjk.jp
```

#### 誤 publish 時の復旧（dist-tag 修正）

- 破壊的な unpublish は避け、正しい version を publish したうえで `latest` を付け替えて復旧する。

```bash
npm dist-tag add com.afjk.scene-sync@<known-good-version> latest --registry https://upm.afjk.jp
npm dist-tag ls com.afjk.scene-sync --registry https://upm.afjk.jp
```

Example: after the accidental `v0.3.0` publish, `latest` was restored to `0.19.5`.

### version policy（release tag と package version）

- `afjk.jp` release tag は `vX.Y.Z` を使う。
- 現状の運用では、`vX.Y.Z` の Release 公開により `com.afjk.scene-sync@X.Y.Z` が publish される。
- `com.afjk.scene-sync` は既存系列（`0.19.x`）を継続し、既存の `latest` より大きい version を使う。
- `com.afjk.loomlet-runtime` の version 系列は Loomlet リポジトリ側の方針に従う。

### package-only release の注意

- GitHub Release `published` は複数 workflow の起点になりうるため、何を起動するイベントかを事前に確認する。
- package publish（`publish-upm.yml`）と production deploy（`deploy.yml`）を混同しない。
- `afjk/afjk.jp#320` 対応後の前提として、production deploy と package release は分離されている（本番 deploy は手動実行のみ）。

---

## 14. ルームに共有（実験的）

WebTorrent + SimplePeer による BitTorrent 方式のファイル転送。ルーム内に他のデバイスがいるときにのみ「ルームに共有」ボタンが表示される。外部トラッカーは使用しない（`tracker: false`）。

### 外部ライブラリ

| ライブラリ | 読み込み方式 | タイミング |
|---|---|---|
| `webtorrent@2.8.5`（`/pipe/vendor/` ローカル）| ES Module dynamic `import()` | 「ルームに共有」ボタン押下時のみ |
| `simplepeer@9.11.1`（`/pipe/vendor/` ローカル）| `<script>` タグ（UMD）| 「ルームに共有」ボタン押下時のみ |

### 転送フロー

プレゼンスサーバーを `wt-signal` ハンドオフ経由のシグナリングチャネルとして使い、SimplePeer で WebRTC 接続を確立してからトレントを接続する。

```mermaid
sequenceDiagram
    participant S as 送信側
    participant P as presence-server
    participant R as 受信側

    S->>S: client.seed(files) → torrent 生成
    S->>P: handoff kind:'torrent' (magnetURI)
    S->>P: handoff kind:'wt-signal' (SDP offer)

    P->>R: handoff kind:'torrent'
    R->>R: client.add(magnetURI) → torrent 追加（同期）
    P->>R: handoff kind:'wt-signal' (SDP offer)
    R->>R: SimplePeer(initiator:false).signal(offer)
    R->>P: handoff kind:'wt-signal' (SDP answer)

    P->>S: handoff kind:'wt-signal' (SDP answer)
    S->>S: SimplePeer.signal(answer) → connect
    R->>R: sp.on('connect') → torrent.addPeer(sp)
    S->>S: sp.on('connect') → torrent.addPeer(sp)

    S-->>R: BitTorrent ワイヤー転送
```

### ルーム保持リスト（swarm list）

受信タブに「ルームで保持中のファイル」セクションを表示。ルーム内で共有中のトレントを一覧し、任意のタイミングでダウンロードできる。

#### プロトコル（handoff payload の追加 kind）

| kind | 方向 | 内容 |
|---|---|---|
| `swarm-publish` | ブロードキャスト | 新規トレントをルーム全員に通知 |
| `swarm-request` | 新参者 → 既存ピア | 入室時に一覧を要求 |
| `swarm-sync` | 既存ピア → 新参者 | 現在の一覧を返す |
| `swarm-catalog` | ブロードキャスト | ローカル保持済みアーカイブ（シーダー不在）を共有 |
| `swarm-join` | ダウンロード開始者 → シーダー | SimplePeer 接続を要求 |
| `swarm-seeder` | シーダー → ルーム全員 | シード状態の変化を通知 |
| `swarm-who-seeds` | ブロードキャスト | 特定 infoHash をシードしているピアを問い合わせ |
| `swarm-i-seed` | 応答者 → 問い合わせ者 | 保持を通知し、一覧のみ更新する。接続は開始しない |
| `torrent-piping-request` | ダウンロード側 → シーダー | P2P ピアが見つからない場合の HTTP フォールバック要求 |
| `torrent-piping-ready` | シーダー → ダウンロード側 | HTTP フォールバック準備完了・パス通知 |

#### 動作仕様

- 新規参加者は入室直後に全ピアへ `swarm-request` を送信。最初に応答したピアが `swarm-sync` で一覧を返す
- ダウンロード時は現在のルームに保存したコピーがあればそこから直接保存する。コピーがないときは `swarm-join` を送ってシーダーに SimplePeer 接続を要求する。各シーダーが接続を開始し、取得側が `wt-signal` で応答する。同じ相手への逆向きの接続開始を避ける
- P2P ピアが 30 秒以内に見つからない場合は `torrent-piping-request` → `torrent-piping-ready` の交換を経て piping-server HTTP フォールバックでダウンロードする
- 送信者がルームを離れたらそのエントリは削除（`swarm-seeder` で追跡）
- ブラウザは IndexedDB の `pipe-swarm-rooms` に `[room, infoHash]` をキーとしてファイルとメタデータを保持する。`room` は接続先の origin、パス、presence サーバーが welcome で確定したルーム ID の組み合わせ。既存の `pipe-swarm` は保存元が不明なため自動移行・自動共有・削除しない。
- 退出時は配布を停止し、一覧・承認・接続状態を破棄する。前のルームの非同期処理が後で完了しても、新しいルームには登録しない。再入室時に該当ルームの保存分だけを読み込む。
- 「ローカルコピーを削除」は現在のルームの自端末のコピーだけを削除する。他ルームで明示的に共有した同一ファイルや、他端末が保存済みのコピーは残る。
- 配布中でないメモリ上の一覧エントリは 24 時間経過後、5 分ごとのチェックで除外する。IndexedDB のコピーはこの処理では削除しない。
- ルーム参加時、そのルームで保持している infoHash だけを `swarm-catalog` でルームへ共有。必要に応じてローカル Blob から自動的に `client.seed()` し直してシーダーとして復帰する
- presence-server 側には保存しない

### 実装上の注意点

- `client.add(magnetURI)` はコールバックではなく**同期的な戻り値**を使用。コールバックはメタデータ取得後（= ピア接続後）に発火するため、ピアがいない状態では永遠に呼ばれない（デッドロック）
- WebTorrent がピアタイムアウトでトレントを自動削除しても `client.get()` のキャッシュに残ることがある。`receiveTorrent()` では `existingTorrent.destroyed` と `client.torrents.includes()` で生死を確認し、古い参照を削除してから再追加する
- `wt-signal` がトレント追加前に届いた場合は `_wtPendingSignals` キューに積み、`client.add()` 直後に処理する
