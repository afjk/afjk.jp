import { createStreamHash, receiveStreamHash, hashPrefix } from './stream-hash.js';
import { createSpeedReadout, formatTransferSpeed } from './transfer-speed.js';
import {
  initSwarmModule,
  setSwarmRoom,
  announceCatalogEntriesOnce,
  requestSwarmSyncFromPeers,
  pruneSwarmEntries,
  renderSwarmList,
  updateLocalSwarmOwner,
  seedFilesAsTorrent,
  stopSeeding,
  unregisterAllLocalSeeders,
  handleSwarmHandoff,
  hideMagnetInfo,
} from './swarm.js?v=3';
import {
  initStreamModule,
  onStreamingPeersChange,
  onStreamTabEntered,
  startBroadcast,
  stopBroadcast,
  startScreenShare,
  startWatch,
  stopWatch,
  flipCamera,
  selectCamera,
  cleanupStream,
} from './stream.js?v=5';

// ── i18n ──────────────────────────────────────────────────────────────────────
const I18N = {
  ja: {
    copying:            'コピー済 ✓',
    copy:               'コピー',
    editNamePrompt:     '表示する端末名を入力',
    recvPlaceholder:    'abc12345 または https://afjk.jp/pipe/#abc12345',
    txtSendPlaceholder: 'ここにテキストを貼り付けまたは入力…',
    txtRecvPlaceholder: 'abc12345',
    txtReceivedPlaceholder: '受信したテキストがここに表示されます',
    presenceConnecting:   '接続中…',
    presenceConnected:    '接続済み',
    presenceReconnecting: '再接続しています…',
    presenceUnavailable:  '近くのデバイスの検出は利用できません',
    roomCode:    r  => `ルームコード: ${r}`,
    detectedGrp: r  => `検出されたグループ: ${r}`,
    noDevices:    '接続中のデバイスはありません。',
    notConnected: '接続されていません。',
    unknownDevice: 'デバイス',
    peerSend:     '送信',
    online:       'オンライン',
    secsAgo:  n   => `${n}秒前`,
    minsAgo:  n   => `${n}分前`,
    hoursAgo: n   => `${n}時間前`,
    selectFileFirst:    '先にファイルを選択してください。',
    pipeSizeLimit:      'ファイルサイズが 5GB を超えています。P2P 接続が確立できる環境でお試しください。',
    presenceConnFail:   '近くのデバイスとの接続を確立できません。',
    handoffSent:        '通知を送信しました。P2P 接続を開始します…',
    incomingFile: (sender, label) => `${sender} から ${label} が届きます。接続しています…`,
    fileLabel:    name => `「${name}」`,
    fileGeneric:  'ファイル',
    stranger:     '相手',
    cancelled:    'キャンセルしました',
    tryingP2P:    'ローカル P2P を試みています…',
    transferringP2P: '転送中… (P2P)',
    transferring: '転送中…',
    sendPreparing: '接続を準備中…',
    sendReady: '接続が確立しました。送信を開始します…',
    transferDone: (size, secs, spd) => `✓ 転送完了 (中継) — ${size} / ${secs}秒 / ${spd}/s`,
    transferFail: '✗ エラー',
    waitingRcvr:  '受信者を待っています…',
    startDL:      'ダウンロードを開始します…',
    waitingXfer:  '受信を待機中。送信側が転送を開始すると自動でダウンロードされます。',
    textSentOk:   '✓ 送信完了',
    textError:    '✗ エラー',
    receiving:    '受信中…',
    textRecvDone: (size, secs, spd) => `✓ 受信完了 (中継) — ${size} / ${secs}秒 / ${spd}/s`,
    p2pConnected: 'ローカル P2P 接続完了！',
    p2pReceiving: name => `受信中 (P2P): ${name}`,
    p2pProgress:  (rcvd, total) => `受信中 (P2P): ${rcvd} / ${total}`,
    p2pSendDone:  (size, secs, spd) => `✓ 転送完了 (P2P) — ${size} / ${secs}秒 / ${spd}/s`,
    p2pRecvDone:  (size, secs, spd) => `✓ 受信完了 (P2P) — ${size} / ${secs}秒 / ${spd}/s`,
    filesLabel:   n => `${n}個のファイル`,
    fileProgress: (i, n) => `ファイル ${i}/${n}`,
    allDone:      n => `✓ ${n}個のファイルを転送完了`,
    pairBtn:      'ピン',
    unpairBtn:    'ピン解除',
    roomLabel:    'ルームコード',
    roomNone:     '未設定',
    roomGenerate: '作成',
    roomCopyUrl:  'URL コピー',
    roomClear:    '退場',
    roomJoinPlaceholder: 'コードを入力',
    roomJoin:     '参加',
    roomUrlCopied:'コピー済 ✓',
    sceneSyncOpen:'🎬 Scene Sync',
    sceneSyncOpenTitle: 'この部屋を Scene Sync で開く',
    sendToAll:         n      => `全員に送信 (${n}人)`,
    broadcastSending:  n      => `${n}台に送信中…`,
    broadcastProgress: (d, n) => `${d}/${n} 完了…`,
    broadcastDone:     n      => `${n}台に送信しました`,
    torrentBtn:        'ルームに共有',
    torrentLoading:    'WebTorrent を読み込み中…',
    torrentSeeding:    'シーディング中',
    torrentShared:     'ルームに共有しました',
    torrentSentToAll:  n => `${n}台にマグネットリンクを送信しました`,
    torrentIncoming:   (sender, n) => `${sender} からトレント (${n}) が届きます…`,
    torrentRecv:       '🌊 トレント受信中…',
    torrentDone:       '🌊 受信完了 (トレント)',
    torrentCopyMagnet: 'マグネットコピー',
    torrentStop:       'シード停止',
    swarmHeading:      'ルームで保持中のファイル',
    swarmEmpty:        'まだ共有されているトレントはありません。',
    swarmDownload:     'ダウンロード',
    swarmFrom:         name => `共有者: ${name}`,
    swarmCatalogTag:   'ローカル保存',
    swarmCatalogOnly:  'アーカイブ表示のみ',
    swarmOwnedActive:  '自分がシード中',
    swarmOwnedOffline: 'ローカルのみ',
    swarmRemoveLocal:  'ローカル削除',
    gdrivePick:        'Google Driveから選択',
    gdriveDownloading: 'Driveからダウンロード中…',
    gdriveDone:        n => `${n}件のファイルを読み込みました`,
    gdriveError:       msg => `Google Drive エラー: ${msg}`,
    previewCsvRows:    n => `…(${n}行まで表示)`,
    previewTruncated:  n => `…(${n}文字で打ち切り)`,
    previewLoadError:  'プレビューの表示に失敗しました',
    torrentFallback:   'P2P 接続なし — HTTP 経由でフォールバック中…',
    torrentFallbackDL: 'HTTP でダウンロード中…',
    streamNoRoom:            'ルームに参加してから配信してください',
    streamAlreadyLive:       '他の人が配信中です',
    streamGettingMedia:      'カメラ・マイクを取得中…',
    streamConnecting:        'サーバーに接続中…',
    streamConnectingViewer:  '配信に接続中…',
    streamSwitchingCamera:   'カメラを切り替え中…',
    streamError:             '接続エラー',
    streamDisconnected:      '接続が切断されました',
    streamRecoveringVideo:   '映像を再接続しています…',
    streamVideoMissing:      '映像の受信を確認できません。配信を再開してください。',
    streamStatusLive:        '● 配信中',
    streamStatusViewing:     '視聴中',
    streamFrom:    name => `${name} が配信中`,
    streamNoCameras:         'カメラが見つかりません',
    streamCameraLabel:       'カメラ',
    streamGettingDisplay:    '画面共有を開始中…',
    streamNoDisplayMedia:    '画面共有はこのブラウザでは利用できません',
  },
  en: {
    copying:            'Copied ✓',
    copy:               'Copy',
    editNamePrompt:     'Enter device name',
    recvPlaceholder:    'abc12345 or https://afjk.jp/pipe/#abc12345',
    txtSendPlaceholder: 'Paste or type text here…',
    txtRecvPlaceholder: 'abc12345',
    txtReceivedPlaceholder: 'Received text will appear here',
    presenceConnecting:   'Connecting...',
    presenceConnected:    'Connected',
    presenceReconnecting: 'Reconnecting...',
    presenceUnavailable:  'Nearby device detection unavailable',
    roomCode:    r  => `Room: ${r}`,
    detectedGrp: r  => `Group: ${r}`,
    noDevices:    'No devices connected.',
    notConnected: 'Not connected.',
    unknownDevice: 'Device',
    peerSend:     'Send',
    online:       'Online',
    secsAgo:  n   => `${n}s ago`,
    minsAgo:  n   => `${n}m ago`,
    hoursAgo: n   => `${n}h ago`,
    selectFileFirst:    'Please select a file first.',
    pipeSizeLimit:      'File exceeds 5GB limit for relay transfer. Try again if P2P connection is available.',
    presenceConnFail:   'Cannot connect to nearby device.',
    handoffSent:        'Notification sent. Starting P2P transfer...',
    incomingFile: (sender, label) => `Incoming ${label} from ${sender}. Connecting...`,
    fileLabel:    name => `"${name}"`,
    fileGeneric:  'file',
    stranger:     'Someone',
    cancelled:    'Cancelled',
    tryingP2P:    'Trying local P2P...',
    transferringP2P: 'Transferring... (P2P)',
    transferring: 'Transferring...',
    sendPreparing: 'Preparing connection…',
    sendReady: 'Connection ready. Starting transfer…',
    transferDone: (size, secs, spd) => `✓ Transfer complete (relay) — ${size} / ${secs}s / ${spd}/s`,
    transferFail: '✗ Error',
    waitingRcvr:  'Waiting for receiver...',
    startDL:      'Starting download...',
    waitingXfer:  'Waiting for transfer. Download will start automatically when sender begins.',
    textSentOk:   '✓ Sent',
    textError:    '✗ Error',
    receiving:    'Receiving...',
    textRecvDone: (size, secs, spd) => `✓ Received (relay) — ${size} / ${secs}s / ${spd}/s`,
    p2pConnected: 'Local P2P connected!',
    p2pReceiving: name => `Receiving (P2P): ${name}`,
    p2pProgress:  (rcvd, total) => `Receiving (P2P): ${rcvd} / ${total}`,
    p2pSendDone:  (size, secs, spd) => `✓ Transfer complete (P2P) — ${size} / ${secs}s / ${spd}/s`,
    p2pRecvDone:  (size, secs, spd) => `✓ Received (P2P) — ${size} / ${secs}s / ${spd}/s`,
    filesLabel:   n => `${n} files`,
    fileProgress: (i, n) => `File ${i}/${n}`,
    allDone:      n => `✓ ${n} files transferred`,
    pairBtn:      'Pin',
    unpairBtn:    'Unpin',
    roomLabel:    'Room code',
    roomNone:     'none',
    roomGenerate: 'Generate',
    roomCopyUrl:  'Copy URL',
    roomClear:    'Leave',
    roomJoinPlaceholder: 'Enter code',
    roomJoin:     'Join',
    roomUrlCopied:'Copied ✓',
    sceneSyncOpen:'🎬 Scene Sync',
    sceneSyncOpenTitle: 'Open this room in Scene Sync',
    sendToAll:         n      => `Send to All (${n})`,
    broadcastSending:  n      => `Sending to ${n} devices…`,
    broadcastProgress: (d, n) => `${d}/${n} done…`,
    broadcastDone:     n      => `Sent to ${n} devices`,
    torrentBtn:        'Share to Room',
    torrentLoading:    'Loading WebTorrent…',
    torrentSeeding:    'Seeding',
    torrentShared:     'Shared to room.',
    torrentSentToAll:  n => `Magnet link sent to ${n} devices`,
    torrentIncoming:   (sender, n) => `Torrent incoming from ${sender} (${n})…`,
    torrentRecv:       '🌊 Receiving torrent…',
    torrentDone:       '🌊 Received (torrent)',
    torrentCopyMagnet: 'Copy Magnet',
    torrentStop:       'Stop Seeding',
    swarmHeading:      'Room Swarm',
    swarmEmpty:        'No torrents have been shared yet.',
    swarmDownload:     'Download',
    swarmFrom:         name => `Shared by ${name}`,
    swarmCatalogTag:   'Catalog only',
    swarmCatalogOnly:  'Catalog entry',
    swarmOwnedActive:  'Seeding locally',
    swarmOwnedOffline: 'Stored locally',
    swarmRemoveLocal:  'Remove local copy',
    gdrivePick:        'Select from Google Drive',
    gdriveDownloading: 'Downloading from Drive…',
    gdriveDone:        n => `${n} file${n === 1 ? '' : 's'} loaded from Drive`,
    gdriveError:       msg => `Google Drive error: ${msg}`,
    previewCsvRows:    n => `…(showing up to ${n} rows)`,
    previewTruncated:  n => `…(truncated at ${n} chars)`,
    previewLoadError:  'Failed to load preview',
    torrentFallback:   'No P2P peers — falling back to HTTP…',
    torrentFallbackDL: 'Downloading via HTTP…',
    streamNoRoom:            'Join a room before streaming',
    streamAlreadyLive:       'Someone else is already streaming',
    streamGettingMedia:      'Accessing camera & microphone…',
    streamConnecting:        'Connecting to server…',
    streamConnectingViewer:  'Joining stream…',
    streamSwitchingCamera:   'Switching camera…',
    streamError:             'Connection error',
    streamDisconnected:      'Connection lost',
    streamRecoveringVideo:   'Reconnecting video…',
    streamVideoMissing:      'Video reception unconfirmed. Please restart the broadcast.',
    streamStatusLive:        '● Live',
    streamStatusViewing:     'Watching',
    streamFrom:    name => `${name} is live`,
    streamNoCameras:         'No cameras found',
    streamCameraLabel:       'Camera',
    streamGettingDisplay:    'Starting screen share…',
    streamNoDisplayMedia:    'Screen sharing is not available in this browser',
  }
};

class LanguageManager {
  constructor(translations) {
    this.translations = translations;
    this.lang = 'ja';
    this.listeners = new Set();
  }

  init() {
    const saved = localStorage.getItem('lang');
    const browser = navigator.language && navigator.language.startsWith('ja') ? 'ja' : 'en';
    this.setLang(saved || browser || 'ja');
    this.bindButtons();
  }

  bindButtons() {
    document.querySelectorAll('[data-lang-toggle]').forEach(btn => {
      btn.addEventListener('click', () => {
        const lang = btn.dataset.lang;
        if (lang) this.setLang(lang);
      });
    });
  }

  onChange(listener) {
    if (typeof listener === 'function') {
      this.listeners.add(listener);
    }
  }

  setLang(lang) {
    if (!this.translations[lang]) return;
    this.lang = lang;
    document.documentElement.lang = lang;
    localStorage.setItem('lang', lang);

    document.querySelectorAll('[data-ja]').forEach(el => {
      el.style.display = lang === 'ja' ? '' : 'none';
    });
    document.querySelectorAll('[data-en]').forEach(el => {
      el.style.display = lang === 'en' ? '' : 'none';
    });

    document.querySelectorAll('[data-lang-toggle]').forEach(btn => {
      const isActive = btn.dataset.lang === lang;
      btn.classList.toggle('active', isActive);
    });

    this.listeners.forEach(listener => {
      listener(lang);
    });
  }

  translate(key) {
    return this.translations[this.lang][key];
  }

  get value() {
    return this.lang;
  }
}

const languageManager = new LanguageManager(I18N);
const t = key => languageManager.translate(key);
let currentLang = 'ja';

function handleLanguageChange(lang) {
  currentLang = lang;

  const recvPath = document.getElementById('recv-path');
  if (recvPath) recvPath.placeholder = t('recvPlaceholder');
  const txtSend = document.getElementById('txt-send');
  if (txtSend) txtSend.placeholder = t('txtSendPlaceholder');
  const txtRecvPath = document.getElementById('txt-recv-path');
  if (txtRecvPath) txtRecvPath.placeholder = t('txtRecvPlaceholder');
  const txtReceived = document.getElementById('txt-received');
  if (txtReceived) txtReceived.placeholder = t('txtReceivedPlaceholder');

  updateDeviceNameLabel();
  updateSendAllBtns();
  renderPeerGrid();
  renderRoomSection();
  if (presenceState.ws) {
    presenceStatusEl.textContent = presenceState.ws.readyState === WebSocket.OPEN
      ? t('presenceConnected') : t('presenceReconnecting');
  } else {
    presenceStatusEl.textContent = t('presenceConnecting');
  }
  renderHistory();
  renderSwarmList();
  speedReadouts.forEach(readout => readout.refresh());
}

languageManager.onChange(handleLanguageChange);

// ── Stats reporting ───────────────────────────────────────────────────────────
class TransferStatsReporter {
  constructor(endpoint) {
    this.endpoint = endpoint;
  }

  report(type, bytes, meta = null) {
    if (!type) return;
    const payload = { type, bytes };
    if (meta && typeof meta === 'object') {
      payload.meta = meta;
    }
    fetch(this.endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true
    }).catch(() => {});
  }
}

const transferStatsReporter = new TransferStatsReporter(
  (location.hostname === 'localhost' || location.hostname === '127.0.0.1')
    ? `http://${location.hostname}:8787/stats`
    : `${location.protocol}//${location.hostname}/presence/stats`
);

function reportTransfer(type, bytes, meta = null) {
  transferStatsReporter.report(type, bytes, meta);
}

// ── Config ────────────────────────────────────────────────────────────────────
const GDRIVE_CLIENT_ID = '109611024015-h8dt5416re6edbun25a5iq1a3spuj0qc.apps.googleusercontent.com';
const GDRIVE_API_KEY   = 'AIzaSyCHXozZm9QMqLRgQOrKmq74Q6yutFHHeA0';
const PIPE        = 'https://pipe.afjk.jp';
const PIPE_MAX_SIZE = 5 * 1024 * 1024 * 1024; // 5GB

// MediaMTX streaming base URL
const STREAM_BASE = (location.hostname === 'localhost' || location.hostname === '127.0.0.1')
  ? `http://${location.hostname}:8889`
  : `${location.origin}/stream`;

// ICE server config — fetched once from presence-server; TURN credentials are set via env vars
class IceConfigService {
  constructor(url) {
    this.url = url;
    this.cachePromise = null;
  }

  fetchServers() {
    if (!this.cachePromise) {
      this.cachePromise = this.load();
    }
    return this.cachePromise;
  }

  async load() {
    const fallback = [{ urls: 'stun:stun.l.google.com:19302' }];
    try {
      const signal = this.createAbortSignal(3000);
      const response = await fetch(this.url, { signal });
      if (response.ok) {
        const data = await response.json();
        const normalized = this.normalize(data);
        if (normalized.length) return normalized;
      }
    } catch {}
    return fallback;
  }

  createAbortSignal(ms) {
    if (typeof AbortSignal?.timeout === 'function') {
      return AbortSignal.timeout(ms);
    }
    const ac = new AbortController();
    setTimeout(() => ac.abort(), ms);
    return ac.signal;
  }

  normalize(entries) {
    if (!Array.isArray(entries)) return [];
    const normalized = entries
      .map(entry => {
        if (!entry) return null;
        const urls = entry.urls;
        if (!urls || (Array.isArray(urls) && !urls.length)) return null;
        return entry;
      })
      .filter(Boolean);
    if (!normalized.length) return [];
    normalized.sort((a, b) => {
      const aTurn = Array.isArray(a.urls)
        ? a.urls.some(u => /^turn/i.test(u))
        : /^turn/i.test(a.urls);
      const bTurn = Array.isArray(b.urls)
        ? b.urls.some(u => /^turn/i.test(u))
        : /^turn/i.test(b.urls);
      return Number(bTurn) - Number(aTurn);
    });
    const hasStun = normalized.some(entry => {
      return Array.isArray(entry.urls)
        ? entry.urls.some(u => /^stun/i.test(u))
        : /^stun/i.test(entry.urls);
    });
    if (!hasStun) normalized.push({ urls: 'stun:stun.l.google.com:19302' });
    return normalized;
  }
}

const iceConfigService = new IceConfigService(
  (location.hostname === 'localhost' || location.hostname === '127.0.0.1')
    ? `http://${location.hostname}:8787/api/ice-config`
    : '/presence/api/ice-config'
);

function fetchIceServers() {
  return iceConfigService.fetchServers();
}
const params      = new URLSearchParams(location.search);
const ROOM_CODE   = sanitizeRoomCode(params.get('room'));
const PRESENCE_OVERRIDE = params.get('presence');
const DEFAULT_PRESENCE =
  (location.hostname === 'localhost' || location.hostname === '127.0.0.1')
    ? `ws://${location.hostname}:8787`
    : `${location.origin.replace(/^http/, 'ws')}/presence`;
const PRESENCE_ENDPOINT = PRESENCE_OVERRIDE || DEFAULT_PRESENCE;
const presenceState = { ws: null, id: null, peers: new Map(), reconnectTimer: null, retries: 0 };
const swarmState = { entries: new Map(), requestedPeerIds: new Set() };
let currentSwarmMagnet = null;
const localSeedInfoHashes = new Set();
let deviceName = localStorage.getItem('pipe.deviceName') || defaultDeviceName();
const deviceInfo = detectDeviceInfo();
const presenceStatusEl = document.getElementById('presence-status');
const presenceRoomEl   = document.getElementById('presence-room');
const deviceNameLabel  = document.getElementById('device-name-label');
const deviceNameBtn    = document.getElementById('device-name-btn');
const peerGrid         = document.getElementById('peer-grid');

// ── Pairing & room state ──────────────────────────────────────────────────────
// pairedIds: Set<peerId string> — loaded from IndexedDB on init
let pairedIds = new Set();
// activeRoomCode: currently connected room (from URL param, generated, or joined)
let activeRoomCode = ROOM_CODE;
let presenceRoomId = null; // room ID assigned by presence server (IP-based or explicit)
let _pairingDb = null;  // IDBDatabase handle

// ── IndexedDB helpers ─────────────────────────────────────────────────────────
const IDB_NAME    = 'pipe-pairing';
const IDB_VERSION = 1;
const IDB_STORE   = 'pairs';

function openPairingDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = e => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'peerId' });
      }
    };
    req.onsuccess = e => resolve(e.target.result);
    req.onerror   = e => reject(e.target.error);
  });
}

async function idbGetAll() {
  if (!_pairingDb) return [];
  return new Promise((resolve, reject) => {
    const tx  = _pairingDb.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror   = e => reject(e.target.error);
  });
}

async function idbPut(record) {
  if (!_pairingDb) return;
  return new Promise((resolve, reject) => {
    const tx  = _pairingDb.transaction(IDB_STORE, 'readwrite');
    const req = tx.objectStore(IDB_STORE).put(record);
    req.onsuccess = () => resolve();
    req.onerror   = e => reject(e.target.error);
  });
}

async function idbDelete(peerId) {
  if (!_pairingDb) return;
  return new Promise((resolve, reject) => {
    const tx  = _pairingDb.transaction(IDB_STORE, 'readwrite');
    const req = tx.objectStore(IDB_STORE).delete(peerId);
    req.onsuccess = () => resolve();
    req.onerror   = e => reject(e.target.error);
  });
}

async function loadPairedIds() {
  const records = await idbGetAll();
  pairedIds = new Set(records.map(r => r.peerId));
}

async function pairPeer(peerId, nickname) {
  pairedIds.add(peerId);
  await idbPut({ peerId, nickname, pairedAt: Date.now() });
  renderPeerGrid();
}

async function unpairPeer(peerId) {
  pairedIds.delete(peerId);
  await idbDelete(peerId);
  renderPeerGrid();
}
// ── Cancellation state ────────────────────────────────────────────────────────
let _sendXHR = null, _sendPC = null;   // file send
let _recvPC  = null, _recvAC = null;   // file receive
let _activeSendSession = null;
let _activeRecvSession = null;
let _txtSendPC = null;                 // text send
let _txtRecvAC = null;                 // text receive
const SIG_TIMEOUT      = 8000;   // ms: wait for WebRTC signaling peer
const ICE_TIMEOUT      = 3000;   // ms: max ICE gathering time
const DC_TIMEOUT       = 5000;   // ms: wait for DataChannel open
const PREWARM_TTL      = 25000;  // ms: 事前生成した PC/ICE 候補の鮮度上限
const MAX_CHUNK_SZ     = 262144; // Upper bound per message (Chrome 126 ≈ 256 KB)
const MIN_CHUNK_SZ     = 65536;  // Safari 16.x では 64 KB 程度が安全
const FLOW_HIGH_MULT   = 48;     // bufferedAmount を chunkSize * 48 まで許容（LAN でパイプを埋める）
const FLOW_LOW_MULT    = 12;     // bufferedamountlow が発火する閾値倍率
// Chrome の RTCDataChannel.bufferedAmount 上限。これを超えて send すると例外が
// 投げられチャネルが落ちる。flowHigh はここから chunkSize 分の余裕を引いて導出する
// ので、FLOW_HIGH_MULT や MAX_CHUNK_SZ を上げても自動的に安全側に収まる。
const MAX_BUFFERED     = 16 * 1024 * 1024;
const PROGRESS_THROTTLE_MS = 100; // 進捗 UI 更新の最小間隔（高速 LAN で DOM 更新が律速になるのを防ぐ）
const CHUNK_PROFILE = (() => {
  const ua = navigator.userAgent || '';
  const isiOS = /iP(hone|ad|od)/.test(ua);
  const isSafari = /^((?!chrome|android).)*safari/i.test(ua);
  const isFirefox = /firefox/i.test(ua);
  const isChromium = /chrome|crios|edg|opr\//i.test(ua);
  if (isiOS || isSafari) return 'safari';
  if (isFirefox) return 'firefox';
  if (isChromium) return 'chromium';
  return 'default';
})();
const ENABLE_RTC_POOL  = false;  // 予備: ピアごとの PC/DC を再利用する実験機能
const RTC_IDLE_TIMEOUT = 30000;  // ms: 再利用セッションのアイドル期限（将来利用）
const RTC_DRAIN_DELAY  = 1500;   // ms: 正常終了時に接続を閉じるまで待つ
const FLOW_STALL_MS    = 1500;   // ms: bufferedAmount が減らないとみなす閾値
const DRAIN_TIMEOUT    = 30000;  // ms: bufferedAmount が全く減らない場合に転送を諦める閾値
// 受信側は送信側の諦め閾値 (DRAIN_TIMEOUT) より長くとる。送信側がフロー制御で
// 一時停止している間に受信側が先に誤検知してフォールバックするのを防ぐ。
const RECV_INACTIVITY  = 45000;  // ms: P2P 受信でデータが途絶えたら諦めてフォールバックする
const RECV_FOLD_BYTES  = 16 * 1024 * 1024; // 受信チャンクを Blob にまとめてメモリを解放する単位
// ms: 送信側が最終フレーム（done/all-done）送信後、受信側からの受信確認 (recv-ack) を
// 待つ上限。RTCPeerConnection.close() は SCTP キューに残った未 ACK データを破棄するため、
// ack を待たずに閉じると「送信側は完了と表示するが受信側は最後の数チャンクを取りこぼして
// ハングする」（送信側は成功扱いのため HTTP フォールバックも起きない）事象が起こり得た。
// ack 待ちは受信側が recv-caps で ack 対応を宣言した場合のみ行う。宣言なし（旧バージョンの
// 受信側）では従来どおり即完了とし、無駄なタイムアウト→HTTP 中継への転落を起こさない。
const ACK_TIMEOUT      = 10000;
const HASH_MAX_BYTES   = 256 * 1024 * 1024; // これを超えるファイルは整合性ハッシュをスキップ（メモリ枯渇回避）

// ── Utilities ─────────────────────────────────────────────────────────────────
const randPath = () => {
  const buf = new Uint8Array(8);
  crypto.getRandomValues(buf);
  return Array.from(buf, b => b.toString(16).padStart(2, '0')).join('').slice(0, 12);
};
const logSwarm = (...args) => { try { console.debug('[swarm]', ...args); } catch {} };
const localCatalog = new Map();
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

async function hashBlob(blob) {
  const buf = await blob.arrayBuffer();
  const hash = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
}

// Compute a SHA-256 only for reasonably-sized blobs. hashBlob() loads the whole
// blob into a single ArrayBuffer, which throws (RangeError) or OOMs for multi-GB
// files — the main reason large P2P transfers used to fail. Skip it instead.
async function maybeHashBlob(blob) {
  if (!blob || typeof blob.size !== 'number' || blob.size > HASH_MAX_BYTES) return null;
  try { return await hashBlob(blob); } catch { return null; }
}

// Send the end-of-file frame, attaching a SHA-256 only when it was cheap to
// compute (small files). Shared by the single- and multi-file send paths so the
// frame shape can't drift between them.
async function sendDoneFrame(dc, blob, streamHash) {
  // Older receivers read sha256 by materializing the entire file. A separate
  // field preserves their previous size-only path for large transfers.
  if (streamHash) {
    dc.send(JSON.stringify({ t: 'done', streamSha256: streamHash.digest('hex') }));
    return;
  }
  const fileHash = await maybeHashBlob(blob);
  const doneMsg = { t: 'done' };
  if (fileHash) doneMsg.sha256 = fileHash;
  dc.send(JSON.stringify(doneMsg));
}

function base32ToHex(str) {
  let bits = '';
  for (const ch of str.replace(/=+$/, '').toUpperCase()) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) return null;
    bits += idx.toString(2).padStart(5, '0');
  }
  const hex = bits.match(/.{4}/g)?.map(chunk => parseInt(chunk, 2).toString(16)).join('') || '';
  return hex || null;
}

function serializeSwarmEntry(entry) {
  return {
    magnetURI: entry.magnetURI,
    fileNames: entry.fileNames,
    fileCount: entry.fileCount,
    totalBytes: entry.totalBytes,
    fromNickname: entry.fromNickname,
    senderId: entry.senderId,
    infoHash: entry.infoHash,
    createdAt: entry.createdAt,
    seeders: Array.from(entry.seeders || []),
    catalogOnly: Boolean(entry.catalogOnly)
  };
}

function extractInfoHash(magnetURI) {
  if (!magnetURI) return null;
  const match = magnetURI.match(/xt=urn:btih:([^&]+)/i);
  if (!match) return null;
  const hash = match[1];
  if (hash.length === 40) return hash.toLowerCase();
  if (hash.length === 32) return base32ToHex(hash);
  return null;
}

const fmt = b => {
  if (b < 1024) return b + ' B';
  if (b < 1048576) return (b / 1024).toFixed(1) + ' KB';
  if (b < 1073741824) return (b / 1048576).toFixed(1) + ' MB';
  return (b / 1073741824).toFixed(2) + ' GB';
};

// Handles: plain path, https://pipe.afjk.jp/path, https://afjk.jp/pipe/#path
const parsePath = v => {
  v = v.trim();
  try {
    const u = new URL(v);
    if (u.hash) return decodeURIComponent(u.hash.slice(1));
    return u.pathname.replace(/^\//, '');
  } catch {}
  return v.replace(/^\//, '');
};

// Receive URL points to this page with hash so receivers also get P2P
const recvUrl = path =>
  location.origin + location.pathname + '#' + encodeURIComponent(path);

function showQR(boxId, wrapId, url) {
  const box = document.getElementById(boxId);
  box.innerHTML = '';
  new QRCode(box, { text: url, width: 120, height: 120, colorDark: '#000', colorLight: '#fff' });
  document.getElementById(wrapId).classList.add('visible');
}
function hideQR(wrapId) {
  document.getElementById(wrapId).classList.remove('visible');
}
function setStatus(id, msg, cls = '') {
  const el = document.getElementById(id);
  el.textContent = msg;
  el.className = 'status ' + cls;
}
function copyField(fieldId, btnId) {
  const val = document.getElementById(fieldId).value;
  navigator.clipboard.writeText(val).then(() => {
    const btn = document.getElementById(btnId);
    const copyingSpan = btn.querySelector('[data-ja]') || btn.querySelector('[data-en]');
    btn.textContent = t('copying');
    btn.classList.add('copied');
    setTimeout(() => {
      btn.innerHTML = `<span data-ja style="display:${currentLang==='ja'?'':'none'}">${I18N.ja.copy}</span><span data-en style="display:${currentLang==='en'?'':'none'}">${I18N.en.copy}</span>`;
      btn.classList.remove('copied');
    }, 2000);
  });
}

function sanitizeRoomCode(raw) {
  if (!raw) return null;
  const cleaned = raw.toLowerCase().replace(/[^a-z0-9\-]/g, '').slice(0, 24);
  return cleaned || null;
}

function detectDeviceInfo() {
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes('iphone')) return 'iPhone';
  if (ua.includes('ipad')) return 'iPad';
  if (ua.includes('android')) return 'Android';
  if (ua.includes('mac os x')) return 'macOS';
  if (ua.includes('windows')) return 'Windows';
  if (ua.includes('linux')) return 'Linux';
  return 'Browser';
}

function defaultDeviceName() {
  const platform = navigator.userAgentData?.platform || navigator.platform || 'Device';
  return platform.replace(/_/g, ' ');
}

function updateDeviceNameLabel() {
  if (deviceNameLabel) deviceNameLabel.textContent = deviceName;
  if (deviceNameBtn) {
    const key = currentLang === 'ja' ? 'data-ja-title' : 'data-en-title';
    deviceNameBtn.title = deviceNameBtn.getAttribute(key) || '';
  }
}

function editDeviceName() {
  const next = prompt(t('editNamePrompt'), deviceName) || '';
  const cleaned = next.trim().slice(0, 40);
  if (!cleaned) return;
  deviceName = cleaned;
  localStorage.setItem('pipe.deviceName', deviceName);
  updateDeviceNameLabel();
  sendPresenceHello();
}

function buildPresenceUrl() {
  try {
    const url = new URL(PRESENCE_ENDPOINT, location.href);
    // activeRoomCode overrides the URL param (generated/joined room takes priority)
    const room = activeRoomCode;
    if (room && !url.searchParams.get('room')) url.searchParams.set('room', room);
    return url;
  } catch {
    const fallback = new URL('ws://localhost:8787');
    if (activeRoomCode) fallback.searchParams.set('room', activeRoomCode);
    return fallback;
  }
}

function connectPresence() {
  if (!peerGrid || !presenceStatusEl) return;
  const url = buildPresenceUrl();
  presenceStatusEl.textContent = t('presenceConnecting');
  const ws = new WebSocket(url);
  presenceState.ws = ws;
  ws.addEventListener('open', () => {
    if (presenceState.reconnectTimer) {
      clearTimeout(presenceState.reconnectTimer);
      presenceState.reconnectTimer = null;
    }
    presenceState.retries = 0;
    presenceStatusEl.textContent = t('presenceConnected');
    renderPeerGrid();
    sendPresenceHello();
  });
  ws.addEventListener('message', handlePresenceMessage);
  ws.addEventListener('close', () => {
    // Guard against stale close events from intentionally-replaced connections.
    // applyRoomCode / clearRoom call connectPresence() immediately after ws.close(),
    // so presenceState.ws already points to the NEW ws when this fires.
    if (presenceState.ws !== ws) return;
    presenceState.ws = null;
    presenceState.id = null;
    presenceState.retries += 1;
    if (presenceState.reconnectTimer) clearTimeout(presenceState.reconnectTimer);
    presenceStatusEl.textContent = t('presenceReconnecting');
    const delay = Math.min(3000 * Math.pow(1.5, presenceState.retries - 1), 60000);
    presenceState.reconnectTimer = setTimeout(connectPresence, delay);
  });
  ws.addEventListener('error', () => {});
}

// Reconnect presence when the tab becomes visible or the browser comes back online
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !presenceState.ws) {
    presenceState.retries = 0;
    connectPresence();
  }
});
window.addEventListener('online', () => {
  if (!presenceState.ws) {
    presenceState.retries = 0;
    connectPresence();
  }
});

function handlePresenceMessage(ev) {
  if (ev.currentTarget !== presenceState.ws) return;
  let data;
  try {
    data = JSON.parse(ev.data);
  } catch {
    return;
  }
  switch (data.type) {
    case 'welcome':
      {
        // Bind sharing to the room confirmed by this presence server.
        const endpoint = new URL(ev.currentTarget.url);
        setSwarmRoom(data.room ? JSON.stringify([endpoint.origin, endpoint.pathname, data.room]) : null);
        const prevId = presenceState.id;
        presenceState.id = data.id;
        updateLocalSwarmOwner(prevId, data.id);
      }
      presenceRoomId = data.room || null;
      updateRoomLabel(data.room);
      sendPresenceHello();
      break;
    case 'peers':
      presenceState.peers = new Map((data.peers || []).map(p => [p.id, p]));
      renderPeerGrid();
      requestSwarmSyncFromPeers();
      announceCatalogEntriesOnce();
      pruneSwarmEntries();
      onStreamingPeersChange(data.peers || []);
      // Auto-select a paired peer if exactly one is present and none selected yet
      if (!selPeerId) {
        const paired = (data.peers || []).filter(p => pairedIds.has(p.id));
        if (paired.length === 1) {
          const p = paired[0];
          selPeerId = p.id;
          document.querySelectorAll('.peer-card').forEach(c => c.classList.remove('selected'));
          document.querySelectorAll('.peer-card').forEach(c => {
            if (c.querySelector('.peer-name')?.textContent === (p.nickname || t('unknownDevice')))
              c.classList.add('selected');
          });
        }
      }
      break;
    case 'handoff':
      handleIncomingHandoff(data);
      break;
    default:
      break;
  }
}

function updateRoomLabel(roomId) {
  if (!presenceRoomEl) return;
  if (activeRoomCode) {
    presenceRoomEl.textContent = t('roomCode')(activeRoomCode);
  } else if (roomId) {
    presenceRoomEl.textContent = t('detectedGrp')(roomId);
  }
}

function sendPresenceHello() {
  if (!presenceState.ws || presenceState.ws.readyState !== WebSocket.OPEN) return;
  presenceState.ws.send(JSON.stringify({
    type: 'hello',
    nickname: deviceName,
    device: deviceInfo,
    capabilities: { file: true, text: true },
    streaming: streamIsActive(),
  }));
}

// Returns true while this client is broadcasting (read by sendPresenceHello)
let _streamingActive = false;
function streamIsActive() { return _streamingActive; }
function setStreamingActive(v) { _streamingActive = v; }

function updateSendAllBtns() {
  const count = presenceState.peers.size;
  ['send-all-btn', 'txt-send-all-btn'].forEach(id => {
    const btn = document.getElementById(id);
    if (!btn) return;
    btn.style.display = count > 0 ? '' : 'none';
    btn.textContent = t('sendToAll')(count);
  });
  // Torrent button: show when files are selected (peers optional — magnet can be shared manually)
  const torrentBtn = document.getElementById('torrent-btn');
  if (torrentBtn) {
    torrentBtn.textContent = t('torrentBtn');
    torrentBtn.style.display = selFiles.length > 0 ? '' : 'none';
  }
  // Localise magnet-info buttons
  const copyBtn = document.getElementById('magnet-copy-btn');
  if (copyBtn) copyBtn.textContent = t('torrentCopyMagnet');
  const stopBtn = document.getElementById('torrent-stop-btn');
  if (stopBtn) stopBtn.textContent = t('torrentStop');
}

function renderPeerGrid() {
  if (!peerGrid) return;
  peerGrid.innerHTML = '';
  const peers = Array.from(presenceState.peers.values());
  if (!peers.length) {
    peerGrid.classList.add('empty');
    const empty = document.createElement('div');
    empty.className = 'presence-empty';
    empty.textContent = presenceState.ws ? t('noDevices') : t('notConnected');
    peerGrid.appendChild(empty);
    return;
  }
  peerGrid.classList.remove('empty');
  // Paired peers first, then alphabetical
  const sorted = [...peers].sort((a, b) => {
    const ap = pairedIds.has(a.id) ? 0 : 1;
    const bp = pairedIds.has(b.id) ? 0 : 1;
    if (ap !== bp) return ap - bp;
    return (a.nickname || '').localeCompare(b.nickname || '');
  });
  sorted.forEach(peer => {
    const isPaired = pairedIds.has(peer.id);
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'peer-card' + (isPaired ? ' paired' : '');

    const left = document.createElement('div');
    const name = document.createElement('div');
    name.className = 'peer-name';
    name.textContent = peer.nickname || t('unknownDevice');
    const meta = document.createElement('div');
    meta.className = 'peer-meta';
    const bits = [];
    if (peer.device) bits.push(peer.device);
    if (peer.lastSeen) bits.push(fmtLastSeen(peer.lastSeen));
    meta.textContent = bits.join(' · ');
    left.appendChild(name);
    left.appendChild(meta);

    const right = document.createElement('div');
    right.className = 'peer-right';

    const action = document.createElement('div');
    action.className = 'peer-action';
    action.textContent = t('peerSend');

    const pinBtn = document.createElement('button');
    pinBtn.type = 'button';
    pinBtn.className = 'peer-pair-btn';
    pinBtn.title = isPaired ? t('unpairBtn') : t('pairBtn');
    pinBtn.textContent = isPaired ? '📌' : '📍';
    pinBtn.addEventListener('click', e => {
      e.stopPropagation();
      if (pairedIds.has(peer.id)) {
        unpairPeer(peer.id);
      } else {
        pairPeer(peer.id, peer.nickname || t('unknownDevice'));
      }
    });

    right.append(action, pinBtn);
    card.append(left, right);
    card.addEventListener('click', () => selectPeer(peer.id, peer.nickname || t('unknownDevice')));
    peerGrid.appendChild(card);
  });
  updateSendAllBtns();
}

function fmtLastSeen(ts) {
  const diff = Date.now() - Number(ts || 0);
  if (diff < 10_000) return t('online');
  if (diff < 60_000) return t('secsAgo')(Math.round(diff / 1000));
  if (diff < 3_600_000) return t('minsAgo')(Math.floor(diff / 60_000));
  return t('hoursAgo')(Math.floor(diff / 3_600_000));
}

function selectPeer(peerId, peerName) {
  selPeerId = peerId;
  // highlight selected card
  document.querySelectorAll('.peer-card').forEach(c => c.classList.remove('selected'));
  document.querySelectorAll('.peer-card').forEach(c => {
    if (c.querySelector('.peer-name')?.textContent === peerName) c.classList.add('selected');
  });

  const activeTab = document.querySelector('.tab.active')?.dataset.tab;

  // show hint
  const hint = document.getElementById('peer-selected-hint');
  if (hint) {
    const readyJa = `${peerName} に送信します`;
    const readyEn = `Ready to send to ${peerName}`;
    if (activeTab === 'text') {
      const hasText = document.getElementById('txt-send').value.trim();
      hint.textContent = hasText
        ? (currentLang === 'ja' ? readyJa : readyEn)
        : (currentLang === 'ja' ? `${peerName} を選択 — テキストを入力してください` : `${peerName} selected — enter text to send`);
    } else {
      hint.textContent = selFiles.length > 0
        ? (currentLang === 'ja' ? readyJa : readyEn)
        : (currentLang === 'ja' ? `${peerName} を選択 — ファイルを選んでください` : `${peerName} selected — choose a file`);
    }
    hint.classList.add('visible');
  }

  if (activeTab === 'text') {
    const text = document.getElementById('txt-send').value.trim();
    if (text) {
      startSendTextToPeer(peerId);
    } else {
      document.getElementById('txt-send').focus();
    }
  } else {
    if (selFiles.length > 0) {
      startSendToPeer(peerId);
    } else {
      document.getElementById('tab-send').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }
}

function startSendTextToPeer(peerId) {
  const text = document.getElementById('txt-send').value.trim();
  if (!text) {
    document.getElementById('txt-send').focus();
    return;
  }
  if (!presenceState.ws || presenceState.ws.readyState !== WebSocket.OPEN) {
    setStatus('txt-send-status', t('presenceConnFail'), 'err');
    return;
  }
  const path = randPath();
  presenceState.ws.send(JSON.stringify({
    type: 'handoff',
    targetId: peerId,
    payload: { kind: 'text', path }
  }));
  // reuse sendText flow but with the pre-generated path
  sendTextToPath(path);
}

function startSendToPeer(peerId) {
  if (!selFiles.length) {
    setStatus('send-status', t('selectFileFirst'), 'err');
    return;
  }
  if (!presenceState.ws || presenceState.ws.readyState !== WebSocket.OPEN) {
    setStatus('send-status', t('presenceConnFail'), 'err');
    return;
  }

  const fileInfos = selFiles.map(({ file, path }) => ({
    path,
    filename: file.name,
    size: file.size,
    mime: file.type || 'application/octet-stream',
    url: recvUrl(path)
  }));

  if (selFiles.length === 1) {
    // Backward-compatible single-file handoff
    presenceState.ws.send(JSON.stringify({
      type: 'handoff',
      targetId: peerId,
      payload: { kind: 'file', ...fileInfos[0] }
    }));
  } else {
    presenceState.ws.send(JSON.stringify({
      type: 'handoff',
      targetId: peerId,
      payload: {
        kind: 'files',
        path: selFiles[0].path,  // signaling path (first file)
        files: fileInfos
      }
    }));
  }

  setStatus('send-status', t('handoffSent'), 'waiting');
  document.getElementById('prog-wrap').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  startSend();
}

// ── Broadcast (send to all peers) ─────────────────────────────────────────────
// Send files to a single peer via P2P or HTTP; no UI side-effects.
async function _sendFilesRawToPeer(fileEntries) {
  const ok = await trySendWebRTCFiles(fileEntries, () => {}, () => {}, () => {}, null);
  if (!ok) {
    for (const { file, path } of fileEntries) {
      await fetch(`${PIPE}/${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': file.type || 'application/octet-stream',
          'Content-Disposition': `attachment; filename="${encodeURIComponent(file.name)}"`,
        },
        body: file,
      });
    }
  }
}

async function sendFilesToAllPeers() {
  sendSpeed.hide();
  const peers = Array.from(presenceState.peers.values());
  if (!peers.length) return;
  if (!selFiles.length) { setStatus('send-status', t('selectFileFirst'), 'err'); return; }
  if (!presenceState.ws || presenceState.ws.readyState !== WebSocket.OPEN) {
    setStatus('send-status', t('presenceConnFail'), 'err'); return;
  }
  const count = peers.length;
  const allBtn = document.getElementById('send-all-btn');
  if (allBtn) allBtn.disabled = true;
  setStatus('send-status', t('broadcastSending')(count), 'waiting');

  let done = 0;
  const tasks = peers.map(peer => {
    // Each peer gets its own fresh paths so piping-server paths aren't shared
    const freshFiles = selFiles.map(({ file }) => ({ file, path: randPath() }));
    const fileInfos  = freshFiles.map(({ file, path }) => ({
      path, filename: file.name, size: file.size,
      mime: file.type || 'application/octet-stream', url: recvUrl(path),
    }));
    if (freshFiles.length === 1) {
      presenceState.ws.send(JSON.stringify({
        type: 'handoff', targetId: peer.id,
        payload: { kind: 'file', ...fileInfos[0] },
      }));
    } else {
      presenceState.ws.send(JSON.stringify({
        type: 'handoff', targetId: peer.id,
        payload: { kind: 'files', path: freshFiles[0].path, files: fileInfos },
      }));
    }
    return _sendFilesRawToPeer(freshFiles).then(() => {
      done++;
      setStatus('send-status', t('broadcastProgress')(done, count), 'waiting');
    });
  });

  await Promise.allSettled(tasks);
  setStatus('send-status', t('broadcastDone')(count), 'ok');
  if (allBtn) allBtn.disabled = false;
}

async function sendTextToAllPeers() {
  const peers = Array.from(presenceState.peers.values());
  if (!peers.length) return;
  const text = document.getElementById('txt-send').value.trim();
  if (!text) { document.getElementById('txt-send').focus(); return; }
  if (!presenceState.ws || presenceState.ws.readyState !== WebSocket.OPEN) {
    setStatus('txt-send-status', t('presenceConnFail'), 'err'); return;
  }
  const count  = peers.length;
  const allBtn = document.getElementById('txt-send-all-btn');
  if (allBtn) allBtn.disabled = true;
  document.getElementById('txt-send-btn').disabled = true;
  setStatus('txt-send-status', t('broadcastSending')(count), 'waiting');

  const blob = new Blob([text], { type: 'text/plain; charset=utf-8' });
  let done = 0;
  const tasks = peers.map(peer => {
    const path = randPath();
    presenceState.ws.send(JSON.stringify({
      type: 'handoff', targetId: peer.id,
      payload: { kind: 'text', path },
    }));
    return trySendWebRTC(blob, path, () => {}, () => {}, () => {
        setStatus('txt-send-status', t('p2pConnected'), 'waiting');
      })
      .then(ok => ok ? null : fetch(`${PIPE}/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        body: text,
      }))
      .then(() => {
        done++;
        setStatus('txt-send-status', t('broadcastProgress')(done, count), 'waiting');
      });
  });

  await Promise.allSettled(tasks);
  setStatus('txt-send-status', t('broadcastDone')(count), 'ok');
  document.getElementById('txt-send-btn').disabled = false;
  if (allBtn) allBtn.disabled = false;
}

// ── Swarm / WebTorrent logic moved to swarm.js ────────────────────────────────

async function handleIncomingHandoff(msg) {
  const payload = msg.payload || {};
  const sender  = msg.from?.nickname || t('stranger');

  if (await handleSwarmHandoff(msg)) return;

  if (!payload.path) return;

  if (payload.kind === 'text') {
    switchTab('text');
    const input = document.getElementById('txt-recv-path');
    input.value = payload.path;
    setStatus('txt-recv-status',
      currentLang === 'ja' ? `${sender} からテキストが届きます…` : `Receiving text from ${sender}…`,
      'waiting');
    receiveText(sender);
    return;
  }

  if (payload.kind === 'files') {
    const count = payload.files?.length || 0;
    const label = count > 1 ? t('filesLabel')(count) : t('fileGeneric');
    switchTab('receive');
    const input = document.getElementById('recv-path');
    input.value = payload.path;
    document.getElementById('recv-btn').disabled = false;
    setStatus('recv-status', t('incomingFile')(sender, label), 'waiting');
    startReceiveFiles(payload.path, payload.files, sender);
    return;
  }

  // kind: 'file' (single file, backward compat)
  const label = payload.filename ? t('fileLabel')(payload.filename) : t('fileGeneric');
  switchTab('receive');
  const input = document.getElementById('recv-path');
  input.value = payload.path;
  document.getElementById('recv-btn').disabled = false;
  setStatus('recv-status', t('incomingFile')(sender, label), 'waiting');
  startReceive(sender);
}

// ── Room code management ──────────────────────────────────────────────────────
function randRoomCode() {
  // 6-char alphanumeric, easy to share verbally
  return Math.random().toString(36).slice(2, 8);
}

function roomUrl(code) {
  const u = new URL(location.href);
  u.search = '';
  u.hash   = '';
  u.searchParams.set('room', code);
  return u.toString();
}

function sceneSyncUrl(code) {
  const u = new URL('/scenesync/', location.href);
  if (code) u.searchParams.set('room', code);
  return u.toString();
}

function applyRoomCode(code) {
  cleanupStream();
  setSwarmRoom(null);
  activeRoomCode = code;
  // Sync URL so reloading stays in the same room
  const u = new URL(location.href);
  u.searchParams.set('room', code);
  history.replaceState(null, '', u.toString());
  // Reconnect with new room
  if (presenceState.ws) {
    presenceState.ws.close();
    presenceState.ws = null;
  }
  presenceState.retries = 0;
  connectPresence();
  renderRoomSection();
}

function generateRoom() {
  applyRoomCode(randRoomCode());
}

function joinRoom(code) {
  const cleaned = sanitizeRoomCode(code);
  if (!cleaned) return;
  applyRoomCode(cleaned);
}

function clearRoom() {
  cleanupStream();
  setSwarmRoom(null);
  activeRoomCode = null;
  // Remove room param from URL so reloading does not re-join
  const u = new URL(location.href);
  u.searchParams.delete('room');
  history.replaceState(null, '', u.toString());
  if (presenceState.ws) {
    presenceState.ws.close();
    presenceState.ws = null;
  }
  presenceState.retries = 0;
  connectPresence();
  renderRoomSection();
}

function copyRoomUrl() {
  if (!activeRoomCode) return;
  navigator.clipboard.writeText(roomUrl(activeRoomCode)).then(() => {
    const btn = document.getElementById('room-copy-btn');
    if (!btn) return;
    const orig = btn.textContent;
    btn.textContent = t('roomUrlCopied');
    setTimeout(() => { btn.textContent = orig; }, 2000);
  }).catch(() => {});
}

function renderRoomSection() {
  const el = document.getElementById('room-section');
  if (!el) return;
  el.innerHTML = '';

  const wrap = document.createElement('div');
  wrap.className = 'room-section';

  const label = document.createElement('div');
  label.className = 'presence-label';
  label.textContent = t('roomLabel');
  wrap.appendChild(label);

  if (activeRoomCode) {
    const row = document.createElement('div');
    row.className = 'room-row';

    const chip = document.createElement('span');
    chip.className = 'room-chip';
    chip.textContent = activeRoomCode;
    row.appendChild(chip);

    const copyBtn = document.createElement('button');
    copyBtn.id = 'room-copy-btn';
    copyBtn.className = 'room-btn';
    copyBtn.textContent = t('roomCopyUrl');
    copyBtn.addEventListener('click', copyRoomUrl);
    row.appendChild(copyBtn);

    const clearBtn = document.createElement('button');
    clearBtn.className = 'room-btn danger';
    clearBtn.textContent = t('roomClear');
    clearBtn.addEventListener('click', clearRoom);
    row.appendChild(clearBtn);

    const sceneLink = document.createElement('a');
    sceneLink.className = 'room-btn';
    sceneLink.href = sceneSyncUrl(activeRoomCode);
    sceneLink.textContent = t('sceneSyncOpen');
    sceneLink.title = t('sceneSyncOpenTitle');
    row.appendChild(sceneLink);

    wrap.appendChild(row);
  } else {
    const row = document.createElement('div');
    row.className = 'room-row';

    const genBtn = document.createElement('button');
    genBtn.className = 'room-btn';
    genBtn.textContent = t('roomGenerate');
    genBtn.addEventListener('click', generateRoom);
    row.appendChild(genBtn);

    const sceneLink = document.createElement('a');
    sceneLink.className = 'room-btn';
    sceneLink.href = sceneSyncUrl(null);
    sceneLink.textContent = t('sceneSyncOpen');
    sceneLink.title = t('sceneSyncOpenTitle');
    row.appendChild(sceneLink);

    wrap.appendChild(row);

    const joinRow = document.createElement('div');
    joinRow.className = 'room-join-row';

    const input = document.createElement('input');
    input.className = 'room-input';
    input.placeholder = t('roomJoinPlaceholder');
    input.maxLength = 24;
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') joinRoom(input.value);
    });
    joinRow.appendChild(input);

    const joinBtn = document.createElement('button');
    joinBtn.className = 'room-btn';
    joinBtn.textContent = t('roomJoin');
    joinBtn.addEventListener('click', () => joinRoom(input.value));
    joinRow.appendChild(joinBtn);

    wrap.appendChild(joinRow);
  }

  el.appendChild(wrap);
}

// ── Presence init ─────────────────────────────────────────────────────────────
function initPresence() {
  if (!peerGrid || !presenceStatusEl) return;
  updateDeviceNameLabel();
  if (deviceNameBtn) deviceNameBtn.addEventListener('click', editDeviceName);
  renderRoomSection();
  connectPresence();
}

async function initPresenceWithDb() {
  try {
    _pairingDb = await openPairingDb();
    await loadPairedIds();
  } catch (e) {
    // IndexedDB unavailable (private mode etc.) — degrade gracefully
  }
  initPresence();
}

initPresenceWithDb();

// ── Tabs ──────────────────────────────────────────────────────────────────────
document.querySelectorAll('.tab').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('tab-' + btn.dataset.tab).classList.add('active');
    if (btn.dataset.tab === 'stream') onStreamTabEntered();
  });
});

function switchTab(name) {
  document.querySelectorAll('.tab').forEach(t => {
    t.classList.toggle('active', t.dataset.tab === name);
  });
  document.querySelectorAll('.tab-panel').forEach(p => {
    p.classList.toggle('active', p.id === 'tab-' + name);
  });
}

// ── Google Drive Picker ───────────────────────────────────────────────────────
let _gdriveLoaded = false;
let _gdriveToken  = null;
let _gdriveTokenExpiry = 0;
let _gdriveTokenClient = null;

async function loadGoogleAPIs() {
  if (_gdriveLoaded) return;
  // Load gapi
  await new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://apis.google.com/js/api.js';
    s.onload = resolve; s.onerror = reject;
    document.head.appendChild(s);
  });
  await new Promise(resolve => gapi.load('picker', resolve));
  // Load GIS
  await new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = resolve; s.onerror = reject;
    document.head.appendChild(s);
  });
  _gdriveLoaded = true;
}

function requestGoogleToken() {
  return new Promise((resolve, reject) => {
    if (_gdriveToken && Date.now() < _gdriveTokenExpiry) { resolve(_gdriveToken); return; }
    if (!_gdriveTokenClient) {
      _gdriveTokenClient = google.accounts.oauth2.initTokenClient({
        client_id: GDRIVE_CLIENT_ID,
        scope: 'https://www.googleapis.com/auth/drive.readonly',
        callback: () => {},  // replaced below
      });
    }
    // Always update the callback so the current Promise's resolve/reject are wired up.
    _gdriveTokenClient.callback = resp => {
      if (resp.error) { reject(new Error(resp.error)); return; }
      _gdriveToken = resp.access_token;
      _gdriveTokenExpiry = Date.now() + (resp.expires_in - 60) * 1000;
      resolve(_gdriveToken);
    };
    _gdriveTokenClient.requestAccessToken({ prompt: _gdriveToken ? '' : 'select_account' });
  });
}

// Google Workspace MIME → export MIME + extension
const GDRIVE_EXPORT_MAP = {
  'application/vnd.google-apps.document':     { mime: 'application/pdf', ext: '.pdf' },
  'application/vnd.google-apps.spreadsheet':  { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ext: '.xlsx' },
  'application/vnd.google-apps.presentation': { mime: 'application/pdf', ext: '.pdf' },
  'application/vnd.google-apps.drawing':      { mime: 'image/png', ext: '.png' },
};

async function downloadDriveFiles(pickedDocs, token) {
  const files = [];
  for (const doc of pickedDocs) {
    const { id, name, mimeType } = doc;
    const exportInfo = GDRIVE_EXPORT_MAP[mimeType];
    let url, finalMime, finalName;
    if (exportInfo) {
      url = `https://www.googleapis.com/drive/v3/files/${id}/export?mimeType=${encodeURIComponent(exportInfo.mime)}`;
      finalMime = exportInfo.mime;
      finalName = name.replace(/\.[^.]*$/, '') + exportInfo.ext;
    } else {
      url = `https://www.googleapis.com/drive/v3/files/${id}?alt=media`;
      finalMime = mimeType || 'application/octet-stream';
      finalName = name;
    }
    const resp = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!resp.ok) throw new Error(`${resp.status} ${resp.statusText}`);
    const blob = await resp.blob();
    files.push(new File([blob], finalName, { type: finalMime }));
  }
  return files;
}

function _openPickerWithToken(token) {
  return new Promise((resolve, reject) => {
    const btn = document.getElementById('gdrive-btn');
    const origContent = btn.innerHTML;
    function restoreBtn() {
      btn.disabled = false;
      btn.innerHTML = origContent;
      languageManager.setLang(currentLang);
    }
    const picker = new google.picker.PickerBuilder()
      .addView(new google.picker.DocsView()
        .setIncludeFolders(false)
        .setSelectFolderEnabled(false))
      .setOAuthToken(token)
      .setDeveloperKey(GDRIVE_API_KEY)
      .setCallback(async data => {
        if (data.action === google.picker.Action.CANCEL) { restoreBtn(); resolve(); return; }
        if (data.action !== google.picker.Action.PICKED) return;
        try {
          btn.disabled = true;
          btn.textContent = t('gdriveDownloading');
          const files = await downloadDriveFiles(data.docs, token);
          setFiles(files);
          restoreBtn();
          setStatus('send-status', t('gdriveDone')(files.length), 'ok');
          resolve();
        } catch (e) {
          restoreBtn();
          setStatus('send-status', t('gdriveError')(e.message), 'err');
          reject(e);
        }
      })
      .build();
    picker.setVisible(true);
  });
}

// Fast-path (iOS-safe): no await at all before picker.setVisible(true).
// Called synchronously from the click handler when APIs + token are ready.
function openGoogleDrivePicker() {
  if (_gdriveLoaded && _gdriveToken && Date.now() < _gdriveTokenExpiry) {
    // Both APIs loaded and token cached: open picker with ZERO awaits.
    _openPickerWithToken(_gdriveToken).catch(() => {});
    return;
  }
  // Slow path: need to load APIs and/or authenticate (async, gesture consumed).
  _openGoogleDrivePickerAsync();
}

async function _openGoogleDrivePickerAsync() {
  const btn = document.getElementById('gdrive-btn');
  const origContent = btn.innerHTML;

  function restoreBtn() {
    btn.disabled = false;
    btn.innerHTML = origContent;
    languageManager.setLang(currentLang);
  }

  try {
    btn.disabled = true;
    btn.textContent = '…';
    await loadGoogleAPIs();

    // If token was cached while loading APIs, prompt user to tap again
    // (gesture is already consumed by the await above).
    if (_gdriveToken && Date.now() < _gdriveTokenExpiry) {
      restoreBtn();
      setStatus('send-status',
        currentLang === 'ja' ? 'もう一度タップしてファイルを選択してください' : 'Tap again to select a file',
        'ok');
      return;
    }

    // First-time: OAuth popup consumes this gesture.
    // After auth, show a hint and let next tap open the Picker.
    await requestGoogleToken();
    restoreBtn();
    setStatus('send-status',
      currentLang === 'ja' ? 'もう一度タップしてファイルを選択してください' : 'Tap again to select a file',
      'ok');
  } catch (e) {
    restoreBtn();
    if (e?.message !== 'popup_closed_by_user' && e?.message !== 'access_denied') {
      setStatus('send-status', t('gdriveError')(e?.message || e), 'err');
    }
  }
}

document.getElementById('gdrive-btn').addEventListener('click', openGoogleDrivePicker);

// ── Drop zone ─────────────────────────────────────────────────────────────────
const dz = document.getElementById('dropzone');
const fi = document.getElementById('file-input');
let selFiles = [], selPeerId = null;  // selFiles: [{file, path}]

dz.addEventListener('click', async () => {
  if (window.showOpenFilePicker) {
    try {
      const handles = await window.showOpenFilePicker({ multiple: true });
      const files = await Promise.all(handles.map(h => h.getFile()));
      setFiles(files);
      return;
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  fi.click();
});
dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('over'); });
dz.addEventListener('dragleave', () => dz.classList.remove('over'));
dz.addEventListener('drop', e => {
  e.preventDefault(); dz.classList.remove('over');
  if (e.dataTransfer.files.length) setFiles(Array.from(e.dataTransfer.files));
});
fi.addEventListener('change', () => { if (fi.files.length) setFiles(Array.from(fi.files)); });

function escHtml(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ── Preview System (T3/T4/T5/T6/T9) ──────────────────────────────────────────

// T3: Detect preview kind from filename + MIME type
function previewKind(name, mime) {
  const ext = (name || '').split('.').pop().toLowerCase();
  const m   = (mime || '').toLowerCase();
  if (m.startsWith('image/') || /^(jpg|jpeg|png|gif|webp|avif|svg|bmp|ico)$/.test(ext)) return 'image';
  if (m.startsWith('video/') || /^(mp4|webm|ogg|ogv|mov|avi|mkv)$/.test(ext))           return 'video';
  if (m.startsWith('audio/') || /^(mp3|wav|ogg|oga|flac|aac|m4a|opus)$/.test(ext))      return 'audio';
  if (m === 'application/pdf' || ext === 'pdf')                                           return 'pdf';
  if (/^(glb|gltf)$/.test(ext) || /gltf/.test(m) || m === 'model/gltf-binary')          return 'model3d';
  if (/^(md|markdown)$/.test(ext) || m === 'text/markdown')                             return 'markdown';
  if (ext === 'csv' || m === 'text/csv')                                                return 'csv';
  if (m.startsWith('text/') || /^(txt|log|json|xml|yaml|yml|toml|ini|sh|py|js|ts|html|css|rs|go|java|c|cpp|h)$/.test(ext)) return 'text';
  return null;
}

// T6: Object URL tracking
const _previewUrls = new Set();
function _createPreviewUrl(blob) {
  const url = URL.createObjectURL(blob);
  _previewUrls.add(url);
  return url;
}
function _revokePreviewUrl(url) {
  URL.revokeObjectURL(url);
  _previewUrls.delete(url);
}

// T4: Preview Registry
const PreviewRegistry = (() => {
  const _providers = [];
  return {
    register(p) { _providers.push(p); },
    find(kind)  { return _providers.find(p => p.kinds.includes(kind)); }
  };
})();

// T5: Modal open/close
let _modalCleanup = null;
function openPreviewModal(title, renderFn) {
  if (_modalCleanup) { _modalCleanup(); _modalCleanup = null; }
  const overlay = document.getElementById('preview-modal-overlay');
  const body    = document.getElementById('preview-modal-body');
  document.getElementById('preview-modal-title').textContent = title;
  body.innerHTML = '';
  _modalCleanup = renderFn(body) || null;
  overlay.style.display = 'flex';
}
function closePreviewModal(e) {
  if (e && e.target !== document.getElementById('preview-modal-overlay')) return;
  document.getElementById('preview-modal-overlay').style.display = 'none';
  if (_modalCleanup) { _modalCleanup(); _modalCleanup = null; }
  document.getElementById('preview-modal-body').innerHTML = '';
}

// T9: Image provider
PreviewRegistry.register({
  kinds: ['image'],
  thumb(url, meta, onClick) {
    const img = Object.assign(document.createElement('img'), {
      src: url, className: 'preview-thumb'
    });
    return _a11yBtn(img, onClick, meta.name);
  },
  renderDetail(container, url, meta) {
    const wrap = document.createElement('div');
    wrap.className = 'img-edit-wrap';

    const imgEl = Object.assign(document.createElement('img'), { src: url });
    wrap.appendChild(imgEl);

    const toolbar = document.createElement('div');
    toolbar.className = 'img-edit-toolbar';

    const removeBgBtn = document.createElement('button');
    removeBgBtn.className = 'img-edit-btn';
    removeBgBtn.textContent = currentLang === 'ja' ? '✂ 背景を削除' : '✂ Remove BG';

    const progressEl = document.createElement('span');
    progressEl.className = 'img-edit-progress';

    let _resultBlob = null;
    let _resultUrl = null;
    let _disposed = false;

    removeBgBtn.addEventListener('click', async () => {
      removeBgBtn.disabled = true;
      progressEl.textContent = currentLang === 'ja' ? 'モデル読み込み中…' : 'Loading model…';
      try {
        const { removeBackground } = await import('https://esm.sh/@imgly/background-removal@1.7.0?target=es2022');
        if (_disposed) return;
        progressEl.textContent = currentLang === 'ja' ? '処理中…' : 'Processing…';
        const blob = await removeBackground(url, {
          progress(key, cur, total) {
            if (total > 0) progressEl.textContent = `${Math.round(cur / total * 100)}%`;
          }
        });
        if (_disposed) return;
        if (_resultUrl) URL.revokeObjectURL(_resultUrl);
        _resultBlob = blob;
        _resultUrl = URL.createObjectURL(blob);

        let resultImg = wrap.querySelector('.img-edit-result');
        if (!resultImg) {
          resultImg = Object.assign(document.createElement('img'), { className: 'img-edit-result' });
          wrap.insertBefore(resultImg, toolbar);
        }
        resultImg.src = _resultUrl;

        const safeName = (meta && meta.name ? meta.name.replace(/\.[^.]+$/, '') : 'image')
          .replace(/[/\\?%*:|"<>]/g, '_');
        const filename = safeName + '_nobg.png';

        let saveBtn = toolbar.querySelector('.img-edit-dl-btn');
        if (!saveBtn) {
          saveBtn = document.createElement('button');
          saveBtn.className = 'img-edit-btn img-edit-dl-btn';
          toolbar.appendChild(saveBtn);
        }
        saveBtn.onclick = async () => {
          if (!_resultBlob) return;
          const file = new File([_resultBlob], filename, { type: 'image/png' });
          if (_isMobile && navigator.canShare) {
            try {
              if (navigator.canShare({ files: [file] })) {
                await navigator.share({ files: [file], title: filename });
                return;
              }
            } catch (e) {
              if (e.name === 'AbortError') return;
              // その他のエラーはダウンロードにフォールバック
            }
          }
          _fallbackDownload(_resultUrl, filename);
        };
        saveBtn.textContent = _isMobile
          ? (currentLang === 'ja' ? '📤 フォトに保存' : '📤 Save to Photos')
          : (currentLang === 'ja' ? '⬇ ダウンロード' : '⬇ Download');

        let sendBtn = toolbar.querySelector('.img-edit-send-btn');
        if (!sendBtn) {
          sendBtn = document.createElement('button');
          sendBtn.className = 'img-edit-btn img-edit-send-btn';
          toolbar.appendChild(sendBtn);
        }
        sendBtn.onclick = () => {
          if (!_resultBlob) return;
          const file = new File([_resultBlob], filename, { type: 'image/png' });
          closePreviewModal();
          setFiles([file]);
          switchTab('send');
        };
        sendBtn.textContent = currentLang === 'ja' ? '➤ 送信' : '➤ Send';

        progressEl.textContent = '';
        removeBgBtn.disabled = false;
        removeBgBtn.textContent = currentLang === 'ja' ? '↺ 再実行' : '↺ Retry';
      } catch (err) {
        if (_disposed) return;
        progressEl.textContent = err?.message || String(err ?? 'Error');
        removeBgBtn.disabled = false;
      }
    });

    toolbar.appendChild(removeBgBtn);
    toolbar.appendChild(progressEl);
    wrap.appendChild(toolbar);
    container.appendChild(wrap);
    return () => {
      _disposed = true;
      if (_resultUrl) URL.revokeObjectURL(_resultUrl);
    };
  }
});

function _fallbackDownload(url, filename) {
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
const _isMobile = navigator.userAgentData?.mobile ??
  /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

// T9: Video provider
PreviewRegistry.register({
  kinds: ['video'],
  thumb(url, meta, onClick) {
    const el = document.createElement('div');
    el.className = 'preview-thumb-icon';
    el.textContent = '🎬';
    return _a11yBtn(el, onClick, meta.name);
  },
  renderDetail(container, url) {
    const v = Object.assign(document.createElement('video'), {
      src: url, controls: true
    });
    container.appendChild(v);
    return () => { v.pause(); v.src = ''; };
  }
});

// T9: Audio provider
PreviewRegistry.register({
  kinds: ['audio'],
  thumb(url, meta, onClick) {
    const el = document.createElement('div');
    el.className = 'preview-thumb-icon';
    el.textContent = '🎵';
    return _a11yBtn(el, onClick, meta.name);
  },
  renderDetail(container, url) {
    const a = Object.assign(document.createElement('audio'), {
      src: url, controls: true
    });
    container.appendChild(a);
    return () => { a.pause(); a.src = ''; };
  }
});

// Accessibility: make any element act as a keyboard-accessible button
function _a11yBtn(el, onClick, label) {
  el.setAttribute('role', 'button');
  el.setAttribute('tabindex', '0');
  if (label) el.setAttribute('aria-label', label);
  el.addEventListener('click', onClick);
  el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(e); } });
  return el;
}

// T13: Size limits
const PREVIEW_MAX_BYTES = 30 * 1024 * 1024; // 30 MB – skip preview above this

// T10: PDF provider (uses browser built-in PDF viewer via iframe)
PreviewRegistry.register({
  kinds: ['pdf'],
  thumb(url, meta, onClick) {
    const el = document.createElement('div');
    el.className = 'preview-thumb-icon preview-thumb-pdf';
    el.textContent = 'PDF';
    return _a11yBtn(el, onClick, meta.name);
  },
  renderDetail(container, url) {
    const iframe = Object.assign(document.createElement('iframe'), {
      src: url,
      title: 'PDF preview',
      referrerPolicy: 'no-referrer',
      sandbox: 'allow-same-origin allow-scripts allow-downloads'
    });
    container.style.padding = '0';
    container.appendChild(iframe);
    return () => { iframe.src = ''; };
  }
});

// T12: Text provider
PreviewRegistry.register({
  kinds: ['text'],
  thumb(url, meta, onClick) {
    const el = document.createElement('div');
    el.className = 'preview-thumb-icon';
    el.textContent = '📝';
    return _a11yBtn(el, onClick, meta.name);
  },
  renderDetail(container, url) {
    const ac = new AbortController();
    const pre = document.createElement('pre');
    pre.className = 'preview-text-pre';
    pre.textContent = '…';
    container.style.alignItems = 'flex-start';
    container.appendChild(pre);
    fetch(url, { signal: ac.signal })
      .then(r => { if (!r.ok) throw new Error(r.status); return r.text(); })
      .then(text => {
        const LIMIT = 100_000;
        pre.textContent = text.length > LIMIT
          ? text.slice(0, LIMIT) + '\n' + t('previewTruncated')(LIMIT)
          : text;
      })
      .catch(e => { if (e.name !== 'AbortError') pre.textContent = t('previewLoadError'); });
    return () => ac.abort();
  }
});

// T12: Markdown provider (lazy-loads marked + DOMPurify)
PreviewRegistry.register({
  kinds: ['markdown'],
  thumb(url, meta, onClick) {
    const el = document.createElement('div');
    el.className = 'preview-thumb-icon';
    el.textContent = '📋';
    return _a11yBtn(el, onClick, meta.name);
  },
  renderDetail(container, url) {
    const ac = new AbortController();
    let disposed = false;
    const div = document.createElement('div');
    div.className = 'preview-md-body';
    div.textContent = '…';
    container.style.alignItems = 'flex-start';
    container.appendChild(div);

    const loadLib = (varName, src) => varName in window
      ? Promise.resolve()
      : new Promise((res, rej) => {
          const s = document.createElement('script');
          s.src = src;
          s.onload = res;
          s.onerror = () => rej(new Error(`Failed to load ${src}`));
          document.head.appendChild(s);
        });

    (async () => {
      try {
        const r = await fetch(url, { signal: ac.signal });
        if (!r.ok) throw new Error(r.status);
        const text = await r.text();
        await Promise.all([
          loadLib('marked',     'https://cdn.jsdelivr.net/npm/marked/marked.min.js'),
          loadLib('DOMPurify',  'https://cdn.jsdelivr.net/npm/dompurify/dist/purify.min.js')
        ]);
        if (disposed || !div.isConnected) return;
        div.innerHTML = DOMPurify.sanitize(marked.parse(text));
      } catch (e) {
        if (e.name === 'AbortError') return;
        if (!disposed && div.isConnected) div.textContent = t('previewLoadError');
      }
    })();

    return () => { disposed = true; ac.abort(); };
  }
});

// T12: CSV provider
PreviewRegistry.register({
  kinds: ['csv'],
  thumb(url, meta, onClick) {
    const el = document.createElement('div');
    el.className = 'preview-thumb-icon';
    el.textContent = '📊';
    return _a11yBtn(el, onClick, meta.name);
  },
  renderDetail(container, url) {
    const ac = new AbortController();
    const wrap = document.createElement('div');
    wrap.className = 'preview-csv-wrap';
    wrap.textContent = '…';
    container.style.alignItems = 'flex-start';
    container.appendChild(wrap);

    const parseCsv = (input, maxRows) => {
      const rows = []; let row = [], cell = '', inQ = false, started = false;
      const pushCell = () => { row.push(cell); cell = ''; started = true; };
      const pushRow  = () => { row.push(cell); rows.push(row); row = []; cell = ''; started = false; };
      for (let i = 0; i < input.length; i++) {
        const c = input[i];
        if (c === '"') {
          if (inQ && input[i + 1] === '"') { cell += '"'; i++; }
          else if (inQ) { inQ = false; }
          else if (cell === '') { inQ = true; started = true; }
          else { cell += c; started = true; }
          continue;
        }
        if (c === ',' && !inQ) { pushCell(); continue; }
        if ((c === '\n' || c === '\r') && !inQ) {
          if (c === '\r' && input[i + 1] === '\n') i++;
          if (started || cell || row.length) { pushRow(); if (rows.length >= maxRows) break; }
          continue;
        }
        cell += c; started = true;
      }
      if (rows.length < maxRows && (started || cell || row.length)) pushRow();
      return rows;
    };

    fetch(url, { signal: ac.signal })
      .then(r => { if (!r.ok) throw new Error(r.status); return r.text(); })
      .then(text => {
        const MAX = 200;
        const rows = parseCsv(text, MAX + 1);
        const table = document.createElement('table');
        table.className = 'preview-csv-table';
        rows.slice(0, MAX).forEach((row, ri) => {
          const tr = document.createElement('tr');
          row.forEach(cell => {
            const td = document.createElement(ri === 0 ? 'th' : 'td');
            td.textContent = cell;
            tr.appendChild(td);
          });
          table.appendChild(tr);
        });
        if (rows.length > MAX) {
          const tr = document.createElement('tr');
          const td = Object.assign(document.createElement('td'), {
            colSpan: 999, textContent: t('previewCsvRows')(MAX)
          });
          td.style.cssText = 'text-align:center;color:var(--muted)';
          tr.appendChild(td); table.appendChild(tr);
        }
        wrap.textContent = '';
        wrap.appendChild(table);
      })
      .catch(e => { if (e.name !== 'AbortError') wrap.textContent = t('previewLoadError'); });

    return () => ac.abort();
  }
});

// T11: GLB/GLTF provider (uses <model-viewer> web component, lazy-loaded)
PreviewRegistry.register({
  kinds: ['model3d'],
  thumb(url, meta, onClick) {
    const el = document.createElement('div');
    el.className = 'preview-thumb-icon';
    el.textContent = '🧊';
    return _a11yBtn(el, onClick, meta.name);
  },
  renderDetail(container, url) {
    let disposed = false;
    const load = () => {
      if (disposed || !container.isConnected) return;
      const mv = document.createElement('model-viewer');
      mv.setAttribute('src', url);
      mv.setAttribute('camera-controls', '');
      mv.setAttribute('auto-rotate', '');
      mv.setAttribute('shadow-intensity', '1');
      mv.style.cssText = 'width:100%;height:65vh;background:#111;border-radius:6px;';
      container.appendChild(mv);
    };
    if (customElements.get('model-viewer')) {
      load();
    } else {
      const s = document.createElement('script');
      s.type = 'module';
      s.src = 'https://ajax.googleapis.com/ajax/libs/model-viewer/3.5.0/model-viewer.min.js';
      s.onload = load;
      document.head.appendChild(s);
    }
    return () => { disposed = true; };
  }
});

// Build a thumb element for a File/Blob; returns { el, dispose } or null
function buildPreviewThumb(source, name, mime) {
  if (source.size > PREVIEW_MAX_BYTES) return null; // T13: skip large files
  const kind     = previewKind(name, mime);
  const provider = kind && PreviewRegistry.find(kind);
  if (!provider) return null;
  const url = _createPreviewUrl(source);
  const el  = provider.thumb(url, { name, mime }, () => {
    openPreviewModal(name, body => provider.renderDetail(body, url, { name, mime }));
  });
  return { el, dispose: () => _revokePreviewUrl(url) };
}

function renderFileList() {
  const list = document.getElementById('file-list');
  // Dispose any previous preview Object URLs
  if (list._previewDisposers) list._previewDisposers.forEach(d => d());
  list._previewDisposers = [];
  list.innerHTML = '';
  selFiles.forEach(({ file }, i) => {
    const item = document.createElement('div');
    item.className = 'file-list-item';
    item.id = `fli-${i}`;

    const thumb = buildPreviewThumb(file, file.name, file.type || '');
    if (thumb) {
      list._previewDisposers.push(thumb.dispose);
      item.appendChild(thumb.el);
    } else {
      const icon = document.createElement('div');
      icon.className = 'file-list-item-icon';
      icon.textContent = '📄';
      item.appendChild(icon);
    }

    const info = document.createElement('div');
    info.className = 'file-list-item-info';
    info.innerHTML =
      `<div class="file-list-item-name">${escHtml(file.name)}</div>` +
      `<div class="file-list-item-meta">${fmt(file.size)} · ${escHtml(file.type || 'application/octet-stream')}</div>`;
    item.appendChild(info);

    const status = document.createElement('div');
    status.className = 'file-list-item-status';
    status.id = `fli-status-${i}`;
    status.textContent = '—';
    item.appendChild(status);

    if (thumb) {
      const previewBtn = document.createElement('button');
      previewBtn.className = 'preview-open-btn';
      previewBtn.textContent = '👁';
      previewBtn.title = currentLang === 'ja' ? 'プレビュー' : 'Preview';
      previewBtn.addEventListener('click', () => thumb.el.click());
      item.appendChild(previewBtn);
    }

    list.appendChild(item);
  });
  list.classList.add('visible');
}

function setFiles(files) {
  sendSpeed.cancel();
  selFiles = files.map(f => ({ file: f, path: randPath() }));
  if (!selFiles.length) return;

  // Warm up the PeerConnection now so "Start Transfer" only pays for signaling.
  prewarmSendSession(selFiles[0].path);

  renderFileList();

  // For a single file show URL + QR; for multiple files hide them
  if (selFiles.length === 1) {
    const { file, path } = selFiles[0];
    document.getElementById('file-name').textContent = file.name;
    document.getElementById('file-meta').textContent = fmt(file.size) + ' · ' + (file.type || 'application/octet-stream');
    const url = recvUrl(path);
    document.getElementById('send-url-block').style.display = 'block';
    document.getElementById('send-url').value = url;
    showQR('send-qr-box', 'send-qr-wrap', url);
  } else {
    document.getElementById('send-url-block').style.display = 'none';
    hideQR('send-qr-wrap');
  }

  document.getElementById('send-btn').disabled = false;
  setStatus('send-status', '');
  document.getElementById('prog-wrap').style.display = 'none';
  document.getElementById('prog-bar').style.width = '0%';
  updateSendAllBtns();

  // if peer already selected, auto-start
  if (selPeerId) {
    const hint = document.getElementById('peer-selected-hint');
    if (hint) {
      const card = document.querySelector('.peer-card.selected .peer-name');
      const name = card?.textContent || '';
      hint.textContent = currentLang === 'ja' ? `${name} に送信します` : `Ready to send to ${name}`;
    }
    startSendToPeer(selPeerId);
  }
}

// Per-file payload rates; sent/queued and received values are intentionally distinct.
function speedReadout(id) {
  const el = document.getElementById(id);
  return createSpeedReadout(state => {
    if (!el) return; // Tolerate an older cached page during a static-asset rollout.
    el.hidden = !state.visible;
    if (!state.visible) return;
    const ja = currentLang === 'ja';
    const names = ja
      ? { queued: '送信速度（キュー投入）', upload: '送信速度（中継へ）', receive: '受信速度', download: '受信速度', unmeasured: '受信速度' }
      : { queued: 'Send speed (queued)', upload: 'Upload speed (to relay)', receive: 'Receive speed', download: 'Receive speed', unmeasured: 'Receive speed' };
    const complete = state.phase === 'complete';
    el.querySelector('.speed-label').textContent = `${complete ? (ja ? '平均 ' : 'Average ') : ''}${names[state.mode]}${ja ? '：' : ': '}`;
    el.querySelector('.speed-value').textContent = formatTransferSpeed(state.rate);
    let hint;
    if (state.phase === 'unavailable') {
      hint = state.mode === 'download'
        ? (ja ? 'ブラウザ管理のダウンロードでは速度を取得できません' : 'Rate unavailable for browser-managed downloads')
        : (ja ? 'この受信経路では進捗を取得できません' : 'Progress is unavailable on this receive path');
    } else {
      const scope = ja ? 'このファイル' : 'This file';
      hint = scope + (ja ? ' · 1 MB/s = 1,000,000 バイト/秒' : ' · 1 MB/s = 1,000,000 bytes/s');
      if (complete && state.rate === null) hint += ja ? ' · 短時間のため計測なし' : ' · Too brief to measure';
      else if (!complete) hint += ja ? ' · 直近2秒' : ' · Last 2 seconds';
      if (state.mode === 'queued') hint += ja ? ' · 相手への到着速度ではありません' : ' · Queueing rate, not peer delivery';
    }
    el.querySelector('.speed-hint').textContent = hint;
  });
}
const sendSpeed = speedReadout('send-speed'), recvSpeed = speedReadout('recv-speed');
const speedReadouts = [sendSpeed, recvSpeed];

// ── Send ──────────────────────────────────────────────────────────────────────
function _sendStart() {
  document.getElementById('send-btn').disabled      = true;
  document.getElementById('cancel-send-btn').style.display = '';
  document.getElementById('reset-send-btn').style.display  = 'none';
}
function _sendEnd() {
  document.getElementById('send-btn').disabled      = false;
  document.getElementById('cancel-send-btn').style.display = 'none';
  document.getElementById('reset-send-btn').style.display  = '';
  _sendXHR = null; _sendPC = null;
}
function cancelSend() {
  sendSpeed.cancel();
  _sendXHR?.abort();
  _sendXHR = null;
  disposeRtcSession(_activeSendSession, { force: true });
  document.getElementById('prog-wrap').style.display = 'none';
  document.getElementById('prog-bar').style.width = '0%';
  setStatus('send-status', t('cancelled'), 'err');
  _sendEnd();
}

async function startSend() {
  if (!selFiles.length) return;
  _sendStart();
  const speed = sendSpeed.begin('queued');
  document.getElementById('prog-wrap').style.display = 'block';
  setStatus('send-status', t('sendPreparing'), 'waiting');

  const ok = await trySendWebRTCFiles(selFiles,
    (fileIdx, loaded, total) => {
      if (!speed.isCurrent()) return;
      speed.update(loaded);
      const p = total > 0 ? Math.round(loaded / total * 100) : 100;
      document.getElementById('prog-bar').style.width = p + '%';
      const prefix = selFiles.length > 1 ? t('fileProgress')(fileIdx + 1, selFiles.length) + ': ' : '';
      document.getElementById('prog-text').textContent = `${prefix}${p}%  (${fmt(loaded)} / ${fmt(total)})`;
      if (p > 0) setStatus('send-status', t('transferringP2P'), 'waiting');
      const item = document.getElementById(`fli-${fileIdx}`);
      if (item && !item.classList.contains('done')) item.classList.add('sending');
    },
    fileIdx => {
      if (!speed.isCurrent()) return;
      speed.finish();
      const item = document.getElementById(`fli-${fileIdx}`);
      if (item) { item.classList.remove('sending'); item.classList.add('done'); }
      const st = document.getElementById(`fli-status-${fileIdx}`);
      if (st) st.textContent = '✓';
    },
    (totalSent, elapsed) => {
      if (!speed.isCurrent()) return;
      const averageSpeed = elapsed > 0 ? totalSent / elapsed : 0;
      const msg = selFiles.length > 1
        ? t('allDone')(selFiles.length)
        : t('p2pSendDone')(fmt(totalSent), elapsed.toFixed(2), fmt(averageSpeed));
      setStatus('send-status', msg, 'ok');
      _sendEnd();
    },
    () => { if (speed.isCurrent()) setStatus('send-status', t('sendReady'), 'waiting'); },
    (_fileIdx, offset) => speed.startFile(offset)
  );

  if (!speed.isCurrent()) return;
  if (!ok) {
    if (!_sendPC && !_sendXHR && document.getElementById('cancel-send-btn').style.display === 'none') return; // cancelled
    const oversized = selFiles.find(({ file }) => file.size > PIPE_MAX_SIZE);
    if (oversized) {
      speed.cancel();
      setStatus('send-status', t('pipeSizeLimit'), 'err');
      _sendEnd();
      return;
    }
    setStatus('send-status', t('waitingRcvr'), 'waiting');
    const uploadSpeed = sendSpeed.begin('upload');

    let totalSent = 0;
    let anyError = false;
    for (let i = 0; i < selFiles.length; i++) {
      if (anyError || !uploadSpeed.isCurrent()) break;
      // Stop the queue if the user cancelled (cancelSend hides this button).
      if (document.getElementById('cancel-send-btn').style.display === 'none') return;
      const { file, path } = selFiles[i];
      const item = document.getElementById(`fli-${i}`);
      const st   = document.getElementById(`fli-status-${i}`);
      if (item) item.classList.add('sending');
      if (st)   st.textContent = '…';
      try {
        await sendHTTP(file, path, i, selFiles.length, uploadSpeed);
        if (!uploadSpeed.isCurrent()) return;
        // sendHTTP resolves quietly on user-cancel (xhr abort); don't mark the
        // aborted file as sent.
        if (document.getElementById('cancel-send-btn').style.display === 'none') return;
        if (item) { item.classList.remove('sending'); item.classList.add('done'); }
        if (st)   st.textContent = '✓';
        totalSent += file.size;
      } catch {
        uploadSpeed.cancel();
        anyError = true;
      }
    }
    if (!anyError && uploadSpeed.isCurrent()) {
      const msg = selFiles.length > 1
        ? t('allDone')(selFiles.length)
        : t('transferDone')(fmt(totalSent), '—', '—');
      setStatus('send-status', msg, 'ok');
      _sendEnd();
    }
  }
}

// Upload via piping-server relay. Uses XHR (not fetch) because a streaming
// ReadableStream fetch body requires `duplex: 'half'` + HTTP/2 and throws on
// Chromium otherwise — which silently broke every HTTP fallback. XHR streams the
// File straight from disk (low memory, any size) and gives real upload progress.
function sendHTTP(body, path, fileIdx = 0, totalFiles = 1, speed = null) {
  speed?.startFile(0, 'upload');
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    _sendXHR = xhr;
    const total = body.size || 0;
    const t0 = performance.now();

    xhr.open('POST', `${PIPE}/${path}`);
    xhr.setRequestHeader('Content-Type', body.type || 'application/octet-stream');
    xhr.setRequestHeader('Content-Disposition',
      `attachment; filename="${encodeURIComponent(body.name || 'file')}"`);

    xhr.upload.onprogress = e => {
      if (speed?.isCurrent?.() === false) return;
      speed?.update(e.loaded);
      if (!total || !e.lengthComputable) return;
      const p = Math.round(e.loaded / total * 100);
      document.getElementById('prog-bar').style.width = p + '%';
      const prefix  = totalFiles > 1 ? t('fileProgress')(fileIdx + 1, totalFiles) + ': ' : '';
      document.getElementById('prog-text').textContent =
        `${prefix}${p}%  (${fmt(e.loaded)} / ${fmt(total)})`;
      if (p > 0 && p < 100) setStatus('send-status', t('transferring'));
    };

    xhr.onload = () => {
      if (speed?.isCurrent?.() === false) { resolve(); return; }
      _sendXHR = null;
      if (xhr.status < 200 || xhr.status >= 300) {
        speed?.cancel();
        setStatus('send-status', t('transferFail'), 'err');
        _sendEnd();
        reject(new Error('HTTP upload failed: ' + xhr.status));
        return;
      }
      speed?.update(total);
      speed?.finish();
      const elapsed = (performance.now() - t0) / 1000;
      const averageSpeed = elapsed > 0 ? total / elapsed : 0;
      document.getElementById('prog-bar').style.width = '100%';
      document.getElementById('prog-text').textContent = totalFiles > 1
        ? t('fileProgress')(fileIdx + 1, totalFiles) + ': 100%'
        : '100%';
      if (totalFiles === 1) {
        setStatus('send-status', t('transferDone')(fmt(total), elapsed.toFixed(2), fmt(averageSpeed)), 'ok');
      }
      reportTransfer('pipe', total, {
        transport: 'http',
        files: totalFiles,
        transferMs: Math.round(elapsed * 1000)
      });
      resolve();
    };

    // Abort is a user cancel — resolve quietly so the multi-file loop stops cleanly.
    xhr.onabort = () => {
      if (speed?.isCurrent?.() !== false) { speed?.cancel(); _sendXHR = null; }
      resolve();
    };
    xhr.onerror = () => {
      if (speed?.isCurrent?.() === false) { resolve(); return; }
      speed?.cancel();
      _sendXHR = null;
      setStatus('send-status', t('transferFail'), 'err');
      _sendEnd();
      reject(new Error('HTTP upload error'));
    };

    xhr.send(body);
  });
}

function resetSend() {
  sendSpeed.cancel();
  discardPrewarm();
  selFiles = []; fi.value = '';
  const fileList = document.getElementById('file-list');
  if (fileList) {
    if (fileList._previewDisposers) { fileList._previewDisposers.forEach(d => d()); fileList._previewDisposers = []; }
    fileList.innerHTML = ''; fileList.classList.remove('visible');
  }
  ['file-card','send-url-block','prog-wrap'].forEach(id =>
    document.getElementById(id).style.display = 'none');
  hideQR('send-qr-wrap');
  document.getElementById('send-btn').disabled = true;
  document.getElementById('prog-bar').style.width = '0%';
  setStatus('send-status', '');
  hideMagnetInfo();
  updateSendAllBtns();
}

// ── Receive ───────────────────────────────────────────────────────────────────
function setRecvSender(elId, name) {
  const el = document.getElementById(elId);
  if (!el) return;
  if (!name) { el.classList.remove('visible'); el.innerHTML = ''; return; }
  el.innerHTML = `<span class="recv-from-icon">📲</span><span>${
    currentLang === 'ja' ? '送信元：' : 'From: '
  }</span><span class="recv-from-name">${escHtml(name)}</span>`;
  el.classList.add('visible');
}

function _recvStart() {
  document.getElementById('recv-btn').disabled          = true;
  document.getElementById('cancel-recv-btn').style.display = '';
  document.getElementById('recv-prog-wrap').style.display = 'none';
  document.getElementById('recv-prog-bar').style.width = '0%';
  document.getElementById('recv-prog-text').textContent = '';
  setRecvSender('recv-from', null);
  const previewArea = document.getElementById('recv-preview-area');
  if (previewArea) previewArea.innerHTML = '';
}
function _recvEnd() {
  document.getElementById('recv-btn').disabled          = false;
  document.getElementById('cancel-recv-btn').style.display = 'none';
  _recvPC = null; _recvAC = null;
}
function _recvProgress(received, total, speed = null) {
  if (speed?.isCurrent?.() === false) return;
  speed?.update(received);
  const wrap = document.getElementById('recv-prog-wrap');
  const bar  = document.getElementById('recv-prog-bar');
  const text = document.getElementById('recv-prog-text');
  if (total > 0) {
    const p = Math.round(received / total * 100);
    wrap.style.display = 'block';
    bar.style.width = p + '%';
    text.textContent = `${p}%  (${fmt(received)} / ${fmt(total)})`;
  }
}
function cancelRecv() {
  recvSpeed.cancel();
  disposeRtcSession(_activeRecvSession, { force: true });
  setStatus('recv-status', t('cancelled'), 'err');
  _recvEnd();
}

async function startReceive(sender = null) {
  const path = parsePath(document.getElementById('recv-path').value);
  if (!path) return;
  _recvStart();
  const speed = recvSpeed.begin('receive');
  setRecvSender('recv-from', sender);
  setStatus('recv-status', t('tryingP2P'), 'waiting');

  const ok = await tryRecvWebRTC(path,
    msg => { if (speed.isCurrent()) setStatus('recv-status', msg, 'waiting'); },
    (msg, blob, filename) => { triggerDownload(blob, filename); if (!speed.isCurrent()) return; speed.finish(); setStatus('recv-status', msg, 'ok'); _recvEnd(); },
    (received, total) => _recvProgress(received, total, speed),
    (_index, offset) => speed.startFile(offset)
  );

  if (!speed.isCurrent()) return;
  if (!ok) {
    if (document.getElementById('cancel-recv-btn').style.display === 'none') return; // cancelled
    speed.unavailable('download');
    setStatus('recv-status', t('startDL'), 'waiting');
    const a = Object.assign(document.createElement('a'), {
      href: `${PIPE}/${path}`, download: ''
    });
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => {
      if (speed.isCurrent()) setStatus('recv-status', t('waitingXfer'));
    }, 1200);
    _recvEnd();
  }
}

// Receive multiple files arriving via a single P2P session (kind: 'files' handoff)
async function startReceiveFiles(sigPath, fileInfos, sender) {
  _recvStart();
  const speed = recvSpeed.begin('receive');
  setRecvSender('recv-from', sender);
  setStatus('recv-status', t('tryingP2P'), 'waiting');

  const fileCount = fileInfos?.length || 1;
  let filesReceived = 0;

  const ok = await tryRecvWebRTC(sigPath,
    msg => { if (speed.isCurrent()) setStatus('recv-status', msg, 'waiting'); },
    (msg, blob, filename) => {
      triggerDownload(blob, filename);
      filesReceived++;
      if (!speed.isCurrent()) return;
      speed.finish();
      if (filesReceived >= fileCount) {
        const finalMsg = fileCount > 1 ? t('allDone')(fileCount) : msg;
        setStatus('recv-status', finalMsg, 'ok');
        _recvEnd();
      } else {
        setStatus('recv-status',
          currentLang === 'ja'
            ? `${filesReceived}/${fileCount} 完了…`
            : `${filesReceived}/${fileCount} done…`,
          'waiting');
      }
    },
    (received, total) => _recvProgress(received, total, speed),
    (_index, offset) => speed.startFile(offset)
  );

  if (!speed.isCurrent()) return;
  if (!ok) {
    if (document.getElementById('cancel-recv-btn').style.display === 'none') return; // cancelled
    speed.unavailable('download');
    // HTTP fallback: trigger a download for each file path
    const infos = fileInfos || [{ path: sigPath, filename: '' }];
    for (const info of infos) {
      if (!speed.isCurrent()) return;
      const a = Object.assign(document.createElement('a'), {
        href: `${PIPE}/${info.path}`, download: info.filename || ''
      });
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      await new Promise(r => setTimeout(r, 600));
    }
    setTimeout(() => { if (speed.isCurrent()) setStatus('recv-status', t('waitingXfer')); }, 1200);
    _recvEnd();
  }
}

// ── Text ──────────────────────────────────────────────────────────────────────
function cancelTxtSend() {
  _txtSendPC?.close(); _txtSendPC = null;
  setStatus('txt-send-status', t('cancelled'), 'err');
  document.getElementById('txt-send-btn').disabled          = false;
  document.getElementById('cancel-txt-send-btn').style.display = 'none';
}
function cancelTxtRecv() {
  _txtRecvAC?.abort(); _txtRecvAC = null;
  setStatus('txt-recv-status', t('cancelled'), 'err');
  document.getElementById('txt-recv-btn').disabled          = false;
  document.getElementById('cancel-txt-recv-btn').style.display = 'none';
}

async function sendText() {
  const text = document.getElementById('txt-send').value;
  if (!text.trim()) return;
  await sendTextToPath(randPath());
}

async function sendTextToPath(path) {
  const text = document.getElementById('txt-send').value;
  if (!text.trim()) return;

  const url = recvUrl(path);
  document.getElementById('txt-url-block').style.display = 'block';
  document.getElementById('txt-url').value = url;
  showQR('txt-qr-box', 'txt-qr-wrap', url);
  setStatus('txt-send-status', t('tryingP2P'), 'waiting');
  document.getElementById('txt-send-btn').disabled          = true;
  document.getElementById('cancel-txt-send-btn').style.display = '';

  const blob = new Blob([text], { type: 'text/plain; charset=utf-8' });
  const ok = await trySendWebRTC(blob, path,
    () => {},
    msg => {
      setStatus('txt-send-status', msg, 'ok');
      document.getElementById('txt-send-btn').disabled          = false;
      document.getElementById('cancel-txt-send-btn').style.display = 'none';
    },
    () => setStatus('txt-send-status', t('sendReady'), 'waiting')
  );

  if (!ok) {
    if (document.getElementById('cancel-txt-send-btn').style.display === 'none') return; // cancelled
    setStatus('txt-send-status', t('waitingRcvr'), 'waiting');
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${PIPE}/${path}`);
    xhr.setRequestHeader('Content-Type', 'text/plain; charset=utf-8');
    xhr.addEventListener('load', () => {
      setStatus('txt-send-status', t('textSentOk'), 'ok');
      document.getElementById('txt-send-btn').disabled          = false;
      document.getElementById('cancel-txt-send-btn').style.display = 'none';
    });
    xhr.addEventListener('abort', () => {});
    xhr.addEventListener('error', () => {
      setStatus('txt-send-status', t('textError'), 'err');
      document.getElementById('txt-send-btn').disabled          = false;
      document.getElementById('cancel-txt-send-btn').style.display = 'none';
    });
    xhr.send(text);
  }
}

function isUrl(text) {
  // scheme://... 形式ならURLとみなす（http/https/カスタムスキーム両対応）
  return /^[a-zA-Z][a-zA-Z0-9+\-.]*:\/\/\S+$/.test(text.trim());
}

function setReceivedText(text, sender = null) {
  addToHistory(text, sender);
  const ta   = document.getElementById('txt-received');
  const card = document.getElementById('txt-received-url-card');
  const link = document.getElementById('txt-received-url-link');
  const trimmed = text.trim();
  if (isUrl(trimmed)) {
    ta.style.display = 'none';
    link.href = trimmed;
    link.textContent = trimmed;
    card.classList.add('visible');
  } else {
    ta.style.display = '';
    card.classList.remove('visible');
    ta.value = text;
  }
}

async function receiveText(sender = null) {
  const path = parsePath(document.getElementById('txt-recv-path').value);
  if (!path) return;
  _txtRecvAC = new AbortController();
  setRecvSender('txt-recv-from', sender);
  setStatus('txt-recv-status', t('tryingP2P'), 'waiting');
  document.getElementById('txt-recv-btn').disabled          = true;
  document.getElementById('cancel-txt-recv-btn').style.display = '';

  const ok = await tryRecvWebRTC(path,
    msg => setStatus('txt-recv-status', msg, 'waiting'),
    (msg, blob) => {
      blob.text().then(tx => {
        setReceivedText(tx, sender);
        setStatus('txt-recv-status', msg, 'ok');
      });
      document.getElementById('txt-recv-btn').disabled          = false;
      document.getElementById('cancel-txt-recv-btn').style.display = 'none';
    }
  );

  if (!ok) {
    if (!_txtRecvAC) return; // cancelled
    setStatus('txt-recv-status', t('receiving'), 'waiting');
    try {
      const t0  = performance.now();
      const res = await fetch(`${PIPE}/${path}`, { signal: _txtRecvAC.signal });
      const txt = await res.text();
      const elapsed = (performance.now() - t0) / 1000;
      const speed   = elapsed > 0 ? new Blob([txt]).size / elapsed : 0;
      setReceivedText(txt, sender);
      setStatus('txt-recv-status', t('textRecvDone')(fmt(new Blob([txt]).size), elapsed.toFixed(2), fmt(speed)), 'ok');
    } catch (e) {
      if (e.name !== 'AbortError') setStatus('txt-recv-status', '✗ ' + e.message, 'err');
    }
    document.getElementById('txt-recv-btn').disabled          = false;
    document.getElementById('cancel-txt-recv-btn').style.display = 'none';
    _txtRecvAC = null;
  }
}

// ── WebRTC helpers ────────────────────────────────────────────────────────────
function waitForIce(pc) {
  return new Promise(resolve => {
    if (pc.iceGatheringState === 'complete') { resolve(); return; }
    pc.onicegatheringstatechange = () => {
      if (pc.iceGatheringState === 'complete') resolve();
    };
    setTimeout(resolve, ICE_TIMEOUT);
  });
}

function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(label)), ms))
  ]);
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a   = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  _showRecvPreview(blob, filename);
}

function _showRecvPreview(blob, filename) {
  const mime     = blob.type || '';
  const kind     = previewKind(filename, mime);
  const provider = kind && PreviewRegistry.find(kind);
  if (!provider) return;
  const area = document.getElementById('recv-preview-area');
  if (!area) return;

  const url  = _createPreviewUrl(blob);
  const card = document.createElement('div');
  card.className = 'recv-preview-card';

  const thumbEl = provider.thumb(url, { name: filename, mime }, () => {
    openPreviewModal(filename, body => provider.renderDetail(body, url, { name: filename, mime }));
  });
  card.appendChild(thumbEl);

  const info = document.createElement('div');
  info.className = 'recv-preview-card-info';
  const nameEl = document.createElement('div');
  nameEl.className = 'recv-preview-card-name';
  nameEl.textContent = filename;
  info.appendChild(nameEl);
  card.appendChild(info);

  const openBtn = document.createElement('button');
  openBtn.className = 'preview-open-btn';
  openBtn.textContent = currentLang === 'ja' ? '👁 プレビュー' : '👁 Preview';
  openBtn.addEventListener('click', () => {
    openPreviewModal(filename, body => provider.renderDetail(body, url, { name: filename, mime }));
  });
  card.appendChild(openBtn);

  area.appendChild(card);
}

// Returns a throttle gate for progress UI: invokes fn at most once per
// PROGRESS_THROTTLE_MS unless force=true. Per-chunk DOM writes otherwise throttle
// the main thread and become the transfer bottleneck on a fast LAN.
function makeProgressThrottle(intervalMs = PROGRESS_THROTTLE_MS) {
  let last = 0;
  return (fn, force = false) => {
    const now = performance.now();
    if (force || now - last >= intervalMs) { last = now; fn(); }
  };
}

function resolveChunking(pc) {
  const rawMax = pc.sctp?.maxMessageSize;
  let target = MAX_CHUNK_SZ;
  if (CHUNK_PROFILE === 'safari') target = 64 * 1024;
  else if (CHUNK_PROFILE === 'firefox') target = 128 * 1024;
  else if (CHUNK_PROFILE === 'chromium') target = 512 * 1024;
  const limit  = Number.isFinite(rawMax) && rawMax > 0 ? Math.min(rawMax, target) : target;
  const chunk  = Math.max(MIN_CHUNK_SZ, Math.min(limit, MAX_CHUNK_SZ));
  return { chunkSize: chunk, ...flowFromChunk(chunk) };
}

// Derive flow-control watermarks from the chunk size, clamped so that even after
// the pre-send gate (bufferedAmount <= flowHigh) one more chunkSize send cannot
// exceed MAX_BUFFERED. flowLow stays strictly below flowHigh.
function flowFromChunk(chunk) {
  const flowHigh = Math.min(chunk * FLOW_HIGH_MULT, MAX_BUFFERED - chunk);
  const flowLow  = Math.min(chunk * FLOW_LOW_MULT, Math.floor(flowHigh / 2));
  return { flowHigh, flowLow };
}

function shrinkChunk(session) {
  if (!session || session.chunkSize <= MIN_CHUNK_SZ) return false;
  const next = Math.max(MIN_CHUNK_SZ, Math.floor(session.chunkSize / 2));
  if (next === session.chunkSize) return false;
  session.chunkSize = next;
  const flow = flowFromChunk(next);
  session.flowHigh = flow.flowHigh;
  session.flowLow = flow.flowLow;
  return true;
}

function waitForBufferDrain(dc, highWater, lowWater) {
  if (dc.bufferedAmount <= highWater) return Promise.resolve();
  return new Promise((resolve, reject) => {
    let timer = null;
    const cleanup = () => {
      if (timer) { clearTimeout(timer); timer = null; }
      dc.removeEventListener('bufferedamountlow', onLow);
      dc.removeEventListener('close', onClose);
      dc.removeEventListener('error', onClose);
    };
    const onLow = () => {
      if (dc.bufferedAmount <= lowWater) {
        cleanup();
        resolve();
      }
    };
    const onClose = err => {
      cleanup();
      reject(err instanceof Error ? err : new Error('DataChannel closed'));
    };
    // If the buffer never drains (peer stalled/gone), give up so the caller can
    // fall back to HTTP instead of hanging on the progress bar forever.
    timer = setTimeout(() => {
      cleanup();
      reject(new Error('drain timeout'));
    }, DRAIN_TIMEOUT);
    dc.addEventListener('bufferedamountlow', onLow);
    dc.addEventListener('close', onClose);
    dc.addEventListener('error', onClose);
  });
}

// Wait for the receiver's recv-ack confirming it actually got the final frame
// (done/all-done). Without this, a sender that finishes queuing bytes locally
// would declare success and tear down the PeerConnection even if the last
// chunk(s) never actually reached the peer (e.g. a brief connectivity glitch
// right at the end) — leaving the receiver stuck mid-progress with no way to
// recover, since the sender no longer falls back to HTTP once it reports success.
function waitForAck(dc, timeoutMs = ACK_TIMEOUT) {
  return new Promise((resolve, reject) => {
    let timer = null;
    const cleanup = () => {
      if (timer) { clearTimeout(timer); timer = null; }
      dc.removeEventListener('message', onMsg);
      dc.removeEventListener('close', onClose);
      dc.removeEventListener('error', onClose);
    };
    const onMsg = e => {
      if (typeof e.data !== 'string') return;
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }
      if (msg.t === 'recv-ack') { cleanup(); resolve(); }
      else if (msg.t === 'recv-nack') { cleanup(); reject(new Error('receiver rejected data')); }
    };
    const onClose = err => { cleanup(); reject(err instanceof Error ? err : new Error('DataChannel closed')); };
    timer = setTimeout(() => { cleanup(); reject(new Error('ack timeout')); }, timeoutMs);
    dc.addEventListener('message', onMsg);
    dc.addEventListener('close', onClose);
    dc.addEventListener('error', onClose);
  });
}

function payloadLength(payload) {
  if (payload instanceof ArrayBuffer) return payload.byteLength;
  if (ArrayBuffer.isView(payload)) return payload.byteLength;
  if (typeof payload === 'string') return new TextEncoder().encode(payload).byteLength;
  return 0;
}

function disposeRtcSession(session, opts = {}) {
  if (!session) return;
  const { force = false } = opts;
  const performClose = () => {
    if (session.disposeTimer) {
      clearTimeout(session.disposeTimer);
      session.disposeTimer = null;
    }
    try { session.dc?.close(); } catch {}
    try { session.pc?.close(); } catch {}
    session.ac?.abort();
    if (session.kind === 'send') {
      if (_activeSendSession === session) _activeSendSession = null;
      _sendPC = null;
    }
    if (session.kind === 'recv') {
      if (_activeRecvSession === session) _activeRecvSession = null;
      _recvPC = null;
      _recvAC = null;
    }
  };
  if (!force && !ENABLE_RTC_POOL) {
    if (session.disposeTimer) clearTimeout(session.disposeTimer);
    session.disposeTimer = setTimeout(performClose, RTC_DRAIN_DELAY);
    return;
  }
  if (force && session.disposeTimer) {
    clearTimeout(session.disposeTimer);
    session.disposeTimer = null;
  }
  if (force && ENABLE_RTC_POOL) {
    // even when pooling, allow explicit force-close
    try { session.dc?.close(); } catch {}
    try { session.pc?.close(); } catch {}
    session.ac?.abort();
    if (session.kind === 'send') {
      if (_activeSendSession === session) _activeSendSession = null;
      _sendPC = null;
    }
    if (session.kind === 'recv') {
      if (_activeRecvSession === session) _activeRecvSession = null;
      _recvPC = null;
      _recvAC = null;
    }
    return;
  }
  if (ENABLE_RTC_POOL && !force) {
    if (session.idleTimer) clearTimeout(session.idleTimer);
    session.idleTimer = setTimeout(performClose, RTC_IDLE_TIMEOUT);
    return;
  }
  performClose();
}

// ── Send-side PeerConnection pre-warming ──────────────────────────────────────
// Building the PeerConnection + DataChannel and finishing ICE gathering is the
// slow part of starting a P2P send (a STUN round-trip on WAN). Doing it as soon
// as files are chosen — before the user hits "Start" — means the actual send only
// pays for the piping signaling exchange. Purely client-side: nothing is POSTed
// to the relay until a real transfer begins, so it adds no server/relay traffic.
let _prewarm = null; // { sigPath, pc, dc, createdAt, ready }

// Build a send-side PeerConnection + ordered DataChannel. Single seam so the
// prewarm and inline paths can't drift in PC/DC config.
async function buildSendPc() {
  const pc = new RTCPeerConnection({ iceServers: await fetchIceServers() });
  const dc = pc.createDataChannel('pipe', { ordered: true });
  return { pc, dc };
}

function discardPrewarm() {
  if (!_prewarm) return;
  const p = _prewarm;
  _prewarm = null;
  try { p.dc?.close(); } catch {}
  try { p.pc?.close(); } catch {}
}

async function prewarmSendSession(sigPath) {
  if (!sigPath || (_prewarm && _prewarm.sigPath === sigPath)) return;
  discardPrewarm();
  const entry = { sigPath, pc: null, dc: null, createdAt: performance.now(), ready: false };
  _prewarm = entry;
  try {
    const { pc, dc } = await buildSendPc();
    if (_prewarm !== entry) { try { pc.close(); } catch {} return; } // superseded while awaiting
    entry.pc = pc;
    entry.dc = dc;
    await pc.setLocalDescription(await pc.createOffer());
    await waitForIce(pc);
    if (_prewarm !== entry) { try { pc.close(); } catch {} return; }
    entry.ready = true;
  } catch {
    if (_prewarm === entry) discardPrewarm();
  }
}

// Hand a fresh, fully-gathered prewarm to the caller (ownership transfers), or null.
function takePrewarm(sigPath) {
  const e = _prewarm;
  if (!e || !e.ready || e.sigPath !== sigPath || !e.pc?.localDescription) return null;
  if (performance.now() - e.createdAt > PREWARM_TTL) { discardPrewarm(); return null; }
  _prewarm = null;
  return e;
}

async function initSendRtcSession(path) {
  const warm = takePrewarm(path);
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), SIG_TIMEOUT);
  let pc, dc;
  if (warm) {
    pc = warm.pc; dc = warm.dc;
  } else {
    discardPrewarm(); // drop any stale/half-ready prewarm; we're going fresh
    ({ pc, dc } = await buildSendPc());
  }
  _sendPC = pc;
  const session = { kind: 'send', ac, pc, dc, startedAt: performance.now(), chunkSize: 0 };
  // Learn whether the receiver acks the final frame (recv-caps, sent as soon as
  // its channel opens) and whether it rejected data (recv-nack). Listen before
  // the channel can open: attaching after awaiting `open` sometimes missed the
  // caps frame, and the sender then reported success without waiting for the
  // receiver's verdict (#574).
  session.peerAcks = false;
  session.peerNack = false;
  dc.addEventListener('message', e => {
    if (typeof e.data !== 'string') return;
    let m;
    try { m = JSON.parse(e.data); } catch { return; }
    if (m.t === 'recv-caps' && m.ack) session.peerAcks = true;
    else if (m.t === 'recv-nack') session.peerNack = true;
  });
  try {
    if (!warm) {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await waitForIce(pc);
    }

    fetch(`${PIPE}/${path}.__offer`, {
      method: 'POST', signal: ac.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(pc.localDescription)
    }).catch(() => {});

    const res = await fetch(`${PIPE}/${path}.__answer`, { signal: ac.signal });
    if (!res.ok) throw new Error('no answer');
    await pc.setRemoteDescription(await res.json());

    await withTimeout(new Promise((resolve, reject) => {
      dc.onopen  = resolve;
      dc.onerror = reject;
    }), DC_TIMEOUT, 'DataChannel timeout');

    clearTimeout(timer);
    const cfg = resolveChunking(pc);
    dc.bufferedAmountLowThreshold = cfg.flowLow;
    Object.assign(session, cfg);
    session.readyAt = performance.now();
    session.handshakeMs = session.readyAt - session.startedAt;
    _activeSendSession = session;
    return session;
  } catch (e) {
    clearTimeout(timer);
    ac.abort();
    try { pc.close(); } catch {}
    throw e;
  }
}

async function initRecvRtcSession(path) {
  const ac = new AbortController();
  _recvAC = ac;
  const timer = setTimeout(() => ac.abort(), SIG_TIMEOUT);
  const pc = new RTCPeerConnection({ iceServers: await fetchIceServers() });
  _recvPC = pc;
  const session = { kind: 'recv', ac, pc, startedAt: performance.now() };
  try {
    const res = await fetch(`${PIPE}/${path}.__offer`, { signal: ac.signal });
    if (!res.ok) throw new Error('no offer');

    const offer = await res.json();
    await pc.setRemoteDescription(offer);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await waitForIce(pc);

    fetch(`${PIPE}/${path}.__answer`, {
      method: 'POST', signal: ac.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(pc.localDescription)
    }).catch(() => {});

    const dc = await withTimeout(new Promise((resolve, reject) => {
      pc.ondatachannel = e => resolve(e.channel);
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed') reject(new Error('connection failed'));
      };
    }), DC_TIMEOUT, 'DataChannel timeout');
    dc.binaryType = 'arraybuffer';

    clearTimeout(timer);
    session.dc = dc;
    session.readyAt = performance.now();
    session.handshakeMs = session.readyAt - session.startedAt;
    _activeRecvSession = session;
    return session;
  } catch (e) {
    clearTimeout(timer);
    ac.abort();
    try { pc.close(); } catch {}
    throw e;
  }
}

// ── WebRTC send ───────────────────────────────────────────────────────────────
// onProgress(loaded, total), onDone(message)
// Returns true if P2P succeeded, false to fall back to HTTP
async function trySendWebRTC(body, path, onProgress, onDone, onReady) {
  let session = null;
  let success = false;
  try {
    session = await initSendRtcSession(path);
    const { pc, dc } = session;
    let chunkSize = session.chunkSize;
    let flowHigh = session.flowHigh;
    let flowLow = session.flowLow;
    const refreshChunks = () => {
      chunkSize = session.chunkSize;
      flowHigh = session.flowHigh;
      flowLow = session.flowLow;
    };

    if (typeof onReady === 'function') onReady();

    const filename = body instanceof File ? body.name : 'file';
    const mime     = body instanceof Blob ? (body.type || 'application/octet-stream') : 'application/octet-stream';
    const total    = body instanceof Blob ? body.size : payloadLength(body);

    const streamHash = total > HASH_MAX_BYTES ? await createStreamHash() : null;
    dc.send(JSON.stringify({ t: 'meta', name: filename, mime, size: total, streamSha256: streamHash ? true : undefined }));

    const t0   = performance.now();
    let sent   = 0;
    const feed = async view => {
      let offset = 0;
      while (offset < view.byteLength) {
        if (pc.connectionState === 'closed' || pc.connectionState === 'failed') throw new Error('cancelled');
        if (dc.bufferedAmount > flowHigh) {
          const stallStart = performance.now();
          await waitForBufferDrain(dc, flowHigh, flowLow);
          const stall = performance.now() - stallStart;
          if (stall > FLOW_STALL_MS && shrinkChunk(session)) {
            refreshChunks();
            dc.bufferedAmountLowThreshold = flowLow;
          }
        }
        const size  = Math.min(chunkSize, view.byteLength - offset);
        const chunk = view.subarray(offset, offset + size);
        streamHash?.update(chunk);
        dc.send(chunk);
        offset += size;
        sent   += size;
        onProgress(sent, total);
      }
    };

    if (body instanceof Blob && typeof body.stream === 'function') {
      const reader = body.stream().getReader();
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          await feed(value);
        }
      } finally {
        reader.releaseLock?.();
      }
    } else {
      const raw = body instanceof ArrayBuffer
        ? new Uint8Array(body)
        : ArrayBuffer.isView(body)
          ? new Uint8Array(body.buffer, body.byteOffset, body.byteLength)
          : new TextEncoder().encode(String(body ?? ''));
      await feed(raw);
    }

    await sendDoneFrame(dc, body, streamHash);
    const elapsed = (performance.now() - t0) / 1000;
    const speed   = sent / elapsed;
    if (session.peerNack) throw new Error('receiver rejected data');
    if (session.peerAcks) await waitForAck(dc);
    onDone(t('p2pSendDone')(fmt(sent), elapsed.toFixed(2), fmt(speed)));
    reportTransfer('p2p', sent, {
      chunkSize: session.chunkSize,
      profile: CHUNK_PROFILE,
      handshakeMs: Math.round(session.handshakeMs || 0),
      transferMs: Math.round(elapsed * 1000),
      files: 1
    });
    success = true;
    return true;
  } catch (e) {
    return false;
  } finally {
    disposeRtcSession(session, { force: !success });
  }
}

// ── WebRTC send (multi-file) ──────────────────────────────────────────────────
// fileEntries: [{file, path}] — uses first path for signaling
// onProgress(fileIdx, loaded, total), onFileDone(fileIdx), onAllDone(totalSent, elapsed)
async function trySendWebRTCFiles(fileEntries, onProgress, onFileDone, onAllDone, onReady, onFileStart) {
  const sigPath = fileEntries[0].path;
  let session = null;
  let success = false;
  try {
    session = await initSendRtcSession(sigPath);
    const { pc, dc } = session;
    let chunkSize = session.chunkSize;
    let flowHigh = session.flowHigh;
    let flowLow = session.flowLow;
    const refreshChunks = () => {
      chunkSize = session.chunkSize;
      flowHigh = session.flowHigh;
      flowLow = session.flowLow;
    };

    if (typeof onReady === 'function') onReady();

    let totalSent = 0;
    const t0 = performance.now();

    for (let i = 0; i < fileEntries.length; i++) {
      const { file } = fileEntries[i];
      const mime  = file.type || 'application/octet-stream';
      const total = file.size;

      const streamHash = total > HASH_MAX_BYTES ? await createStreamHash() : null;
      dc.send(JSON.stringify({ t: 'meta', name: file.name, mime, size: total, streamSha256: streamHash ? true : undefined, index: i, count: fileEntries.length, resumable: true }));

      // Wait briefly for a resume message from the receiver
      let resumeOffset = 0;
      try {
        resumeOffset = await new Promise((resolve) => {
          const timer = setTimeout(() => {
            dc.removeEventListener('message', handler);
            resolve(0);
          }, 500);
          const handler = (e) => {
            if (typeof e.data === 'string') {
              try {
                const msg = JSON.parse(e.data);
                if (msg.t === 'resume' && msg.index === i) {
                  clearTimeout(timer);
                  dc.removeEventListener('message', handler);
                  resolve(msg.offset || 0);
                }
              } catch {}
            }
          };
          dc.addEventListener('message', handler);
        });
      } catch { resumeOffset = 0; }

      if (typeof onFileStart === 'function') onFileStart(i, resumeOffset, total);

      // Read the file in chunkSize-sized slices and send each as one DataChannel
      // message. Reading via Blob.slice (not Blob.stream) lets us emit full
      // chunkSize messages instead of the ~64 KB segments Blob.stream() yields,
      // cutting message count (and per-message SCTP/JS overhead) ~4× on LAN.
      if (streamHash && resumeOffset) await hashPrefix(streamHash, file, resumeOffset);
      let pos = resumeOffset;
      const tick = makeProgressThrottle();
      while (pos < total) {
        if (pc.connectionState === 'closed' || pc.connectionState === 'failed') throw new Error('cancelled');
        if (session.peerNack) throw new Error('receiver rejected data');
        if (dc.bufferedAmount > flowHigh) {
          const stallStart = performance.now();
          await waitForBufferDrain(dc, flowHigh, flowLow);
          const stall = performance.now() - stallStart;
          if (stall > FLOW_STALL_MS && shrinkChunk(session)) {
            refreshChunks();
            dc.bufferedAmountLowThreshold = flowLow;
          }
        }
        const end = Math.min(pos + chunkSize, total);
        const buf = await file.slice(pos, end).arrayBuffer();
        streamHash?.update(new Uint8Array(buf));
        dc.send(buf);
        totalSent += end - pos;
        pos = end;
        tick(() => onProgress(i, pos, total), pos >= total);
      }

      await sendDoneFrame(dc, file, streamHash);
      onFileDone(i);
    }

    dc.send(JSON.stringify({ t: 'all-done' }));
    const elapsed = (performance.now() - t0) / 1000;
    if (session.peerNack) throw new Error('receiver rejected data');
    if (session.peerAcks) await waitForAck(dc);
    onAllDone(totalSent, elapsed);
    reportTransfer('p2p', totalSent, {
      chunkSize: session.chunkSize,
      profile: CHUNK_PROFILE,
      handshakeMs: Math.round(session.handshakeMs || 0),
      transferMs: Math.round(elapsed * 1000),
      files: fileEntries.length
    });
    success = true;
    return true;
  } catch (e) {
    return false;
  } finally {
    disposeRtcSession(session, { force: !success });
  }
}

// ── WebRTC receive ────────────────────────────────────────────────────────────
// onStatus(message), onDone(message, blob, filename), onProgress(received, total)
// Returns true if P2P succeeded
async function tryRecvWebRTC(path, onStatus, onDone, onProgress, onFileStart) {
  let session = null;
  let success = false;
  try {
    session = await initRecvRtcSession(path);
    const { dc } = session;
    _recvAC = session.ac;
    onStatus(t('p2pConnected'));

    // Advertise that this receiver acks the final frame (recv-ack). The sender
    // only waits for the ack when it has seen this frame, so pairing with an
    // older sender (which ignores unknown string frames) stays harmless, and an
    // older receiver never triggers a pointless ACK_TIMEOUT wait on the sender.
    const sendCaps = () => { try { dc.send(JSON.stringify({ t: 'recv-caps', ack: 1 })); } catch {} };
    if (dc.readyState === 'open') sendCaps();
    else dc.addEventListener('open', sendCaps, { once: true });

    await new Promise((resolve, reject) => {
      let meta = null, recvd = 0, streamHash = null;
      let t0 = null, isMulti = false;
      const tick = makeProgressThrottle();
      // Bound memory: fold incoming ArrayBuffers into disk-backed Blobs as we go
      // instead of holding the whole file in RAM (peak ~2× file size used to OOM
      // large receives, especially on mobile).
      let parts = [];        // Array<Blob> already folded
      let pending = [];       // Array<ArrayBuffer> not yet folded
      let pendingBytes = 0;
      const foldPending = () => {
        if (pending.length) { parts.push(new Blob(pending)); pending = []; pendingBytes = 0; }
      };
      const resetBuffers = () => { parts = []; pending = []; pendingBytes = 0; recvd = 0; };
      const assembleBlob = type => { foldPending(); return new Blob(parts, { type }); };

      // Inactivity watchdog: if the stream stalls (peer gone) give up so the
      // caller falls back to HTTP instead of freezing forever.
      let watchdog = null;
      const clearWatch = () => { if (watchdog) { clearTimeout(watchdog); watchdog = null; } };
      const arm  = () => { clearWatch(); watchdog = setTimeout(() => { clearWatch(); reject(new Error('p2p stalled')); }, RECV_INACTIVITY); };
      const done = () => { clearWatch(); resolve(); };
      const fail = err => { clearWatch(); reject(err instanceof Error ? err : new Error('p2p error')); };
      arm();

      // Verification runs asynchronously (hashing), so serialize it: a file is
      // delivered and the final recv-ack sent only after every earlier file
      // passed. A failure sends recv-nack and rejects (→ HTTP fallback) instead
      // of saving bad data as a success.
      let verified = Promise.resolve(true);
      const verifyFile = async (blob, expectedSize, expectedHash) => {
        if (Number.isFinite(expectedSize) && blob.size !== expectedSize) return 'size';
        if (expectedHash) {
          let got = null;
          try { got = await hashBlob(blob); } catch {}
          if (got !== expectedHash) return 'sha256';
        }
        return null;
      };
      const reject_ = (index, reason) => {
        console.warn('[p2p] received data failed verification', { index, reason });
        try { dc.send(JSON.stringify({ t: 'recv-nack', index, reason })); } catch {}
        fail(new Error('integrity: ' + reason));
        return false;
      };

      dc.onmessage = e => {
        arm();
        if (typeof e.data === 'string') {
          let msg;
          try { msg = JSON.parse(e.data); } catch { return; }
          if (msg.t === 'meta') {
            // If we have leftover chunks from a previous attempt for
            // the same file name + index, keep them for resume
            if (meta && meta.name === msg.name && meta.index === msg.index && recvd > 0 && msg.resumable) {
              dc.send(JSON.stringify({ t: 'resume', index: msg.index, offset: recvd }));
            } else {
              resetBuffers();
              streamHash = msg.streamSha256 === true ? receiveStreamHash() : null;
              // Fresh files have nothing to resume. Reply explicitly so a
              // resumable sender need not wait for its legacy-peer timeout.
              if (msg.resumable) dc.send(JSON.stringify({ t: 'resume', index: msg.index, offset: 0 }));
            }
            meta = msg;
            t0 = null;
            isMulti = (msg.count > 1);
            onStatus(t('p2pReceiving')(meta.name));
            // Preserve resumed bytes in progress, but exclude them from the new rate.
            if (typeof onFileStart === 'function') onFileStart(meta.index, recvd, meta.size);
            if (onProgress) tick(() => onProgress(recvd, meta.size), true);
          } else if (msg.t === 'done') {
            if (!meta) { fail(new Error('done before meta')); return; }
            const elapsed = t0 ? (performance.now() - t0) / 1000 : 0;
            const speed   = elapsed > 0 ? recvd / elapsed : 0;
            const blob    = assembleBlob(meta.mime);
            const file    = meta, fileBytes = recvd, single = !isMulti;
            const digest = streamHash;
            verified = verified.then(async ok => {
              if (!ok) return false;
              if (digest || file.streamSha256 || msg.streamSha256 !== undefined) {
                if (!digest || !await digest.matches(msg.streamSha256)) return reject_(file.index ?? 0, 'sha256');
              }
              const bad = await verifyFile(blob, file.size, digest ? undefined : msg.sha256);
              if (bad) return reject_(file.index ?? 0, bad);
              if (onProgress) tick(() => onProgress(fileBytes, file.size), true); // ensure bar hits 100%
              onDone(t('p2pRecvDone')(fmt(fileBytes), elapsed.toFixed(2), fmt(speed)), blob, file.name);
              if (single) {
                try { dc.send(JSON.stringify({ t: 'recv-ack' })); } catch {}
                done();
              }
              return true;
            });
          } else if (msg.t === 'all-done') {
            verified = verified.then(ok => {
              if (!ok) return false;
              try { dc.send(JSON.stringify({ t: 'recv-ack' })); } catch {}
              done();
              return true;
            });
          }
        } else {
          if (!t0) t0 = performance.now();
          streamHash?.update(e.data);
          pending.push(e.data);
          pendingBytes += e.data.byteLength;
          recvd += e.data.byteLength;
          if (pendingBytes >= RECV_FOLD_BYTES) foldPending();
          if (meta) {
            // Throttle progress UI so per-message DOM writes don't throttle the
            // receive loop on a fast LAN.
            tick(() => {
              onStatus(t('p2pProgress')(fmt(recvd), fmt(meta.size)));
              if (onProgress) onProgress(recvd, meta.size);
            });
          }
        }
      };
      dc.onerror = () => fail(new Error('datachannel error'));
      session.pc.onconnectionstatechange = () => {
        if (session.pc.connectionState === 'failed') fail(new Error('connection failed'));
      };
    });
    success = true;
    return true;
  } catch (e) {
    return false;
  } finally {
    disposeRtcSession(session, { force: !success });
  }
}

// ── Init: auto-receive if URL has hash ────────────────────────────────────────
(function () {
  const hash = location.hash.slice(1);
  if (!hash) return;
  const path = decodeURIComponent(hash);
  // Clear hash without reload
  history.replaceState(null, '', location.pathname);
  // Switch to receive tab and auto-start
  switchTab('receive');
  const input = document.getElementById('recv-path');
  input.value = path;
  document.getElementById('recv-btn').disabled = false;
  startReceive();
})();

// ── Text receive history ──────────────────────────────────────────────────────
const HISTORY_KEY = 'pipe.textHistory';
const MAX_HISTORY = 50;

function loadHistory() {
  try { return JSON.parse(localStorage.getItem(HISTORY_KEY)) || []; } catch { return []; }
}
function saveHistory(arr) { localStorage.setItem(HISTORY_KEY, JSON.stringify(arr)); }

function addToHistory(text, sender = null) {
  if (!text.trim()) return;
  const arr = loadHistory();
  arr.unshift({ text, ts: Date.now(), sender: sender || null });
  if (arr.length > MAX_HISTORY) arr.splice(MAX_HISTORY);
  saveHistory(arr);
  renderHistory();
}

function removeFromHistory(idx) {
  const arr = loadHistory();
  arr.splice(idx, 1);
  saveHistory(arr);
  renderHistory();
}

function clearHistory() {
  saveHistory([]);
  renderHistory();
}

function copyHistItem(idx) {
  const arr = loadHistory();
  if (arr[idx]) navigator.clipboard.writeText(arr[idx].text).catch(() => {});
}

function renderHistory() {
  const container = document.getElementById('txt-history');
  if (!container) return;
  const arr = loadHistory();
  container.innerHTML = '';

  if (!arr.length) {
    const empty = document.createElement('div');
    empty.className = 'hist-empty';
    empty.textContent = currentLang === 'ja' ? '受信履歴はありません' : 'No history yet';
    container.appendChild(empty);
    return;
  }

  const copyLabel = currentLang === 'ja' ? 'コピー' : 'Copy';
  arr.forEach((item, i) => {
    const el = document.createElement('div');
    el.className = 'hist-item';
    const trimmed = item.text.trim();
    const preview = trimmed.length > 120 ? trimmed.slice(0, 120) + '…' : trimmed;
    const bodyHtml = isUrl(trimmed)
      ? `<a href="${escHtml(trimmed)}" target="_blank" rel="noopener">${escHtml(preview)}</a>`
      : escHtml(preview);
    el.innerHTML =
      `<div class="hist-header">` +
        `<span class="hist-time">${escHtml(fmtLastSeen(item.ts))}${item.sender ? ` · ${escHtml(item.sender)}` : ''}</span>` +
        `<div class="hist-btns">` +
          `<button class="hist-btn" onclick="copyHistItem(${i})">${copyLabel}</button>` +
          `<button class="hist-btn hist-del" onclick="removeFromHistory(${i})">×</button>` +
        `</div>` +
      `</div>` +
      `<div class="hist-body" onclick="copyHistItem(${i})">${bodyHtml}</div>`;
    container.appendChild(el);
  });
}

// ── Lang init ─────────────────────────────────────────────────────────────────
initSwarmModule({
  clearTransferSpeed: direction => (direction === 'send' ? sendSpeed : recvSpeed).hide(),
  presenceState,
  swarmState,
  localSeedInfoHashes,
  localCatalog,
  t,
  fmt,
  logSwarm,
  setStatus,
  switchTab,
  setRecvSender,
  extractInfoHash,
  fetchIceServers,
  PIPE,
  reportTransfer,
  triggerDownload,
  getDeviceName: () => deviceName,
  getSelFiles: () => selFiles,
  getCurrentSwarmMagnet: () => currentSwarmMagnet,
  setCurrentSwarmMagnet: value => { currentSwarmMagnet = value; },
  getCurrentLang: () => currentLang,
});

initStreamModule({
  t,
  fetchIceServers,
  getStreamBase: () => STREAM_BASE,
  getActiveRoomCode: () => activeRoomCode,
  getPresenceRoom: () => presenceRoomId,
  sendPresenceHello,
  setStreamingActive,
});

languageManager.init();
renderHistory();
renderSwarmList();

// Pre-load Google APIs in background so the OAuth popup fires synchronously
// within the user gesture when the button is clicked (required on iOS Safari).
loadGoogleAPIs().then(() => {
  // Also pre-initialize the token client after APIs are ready.
  if (!_gdriveTokenClient) {
    _gdriveTokenClient = google.accounts.oauth2.initTokenClient({
      client_id: GDRIVE_CLIENT_ID,
      scope: 'https://www.googleapis.com/auth/drive.readonly',
      callback: () => {},  // replaced at request time
    });
  }
}).catch(() => {});

Object.assign(window, {
  copyField,
  startSend,
  cancelSend,
  resetSend,
  sendFilesToAllPeers,
  seedFilesAsTorrent,
  stopSeeding,
  startReceive,
  cancelRecv,
  sendText,
  cancelTxtSend,
  sendTextToAllPeers,
  receiveText,
  cancelTxtRecv,
  clearHistory,
  copyHistItem,
  removeFromHistory,
  closePreviewModal,
  startBroadcast,
  stopBroadcast,
  startScreenShare,
  startWatch,
  stopWatch,
  flipCamera,
  selectCamera,
});

window.addEventListener('beforeunload', () => {
  unregisterAllLocalSeeders();
  cleanupStream();
  discardPrewarm();
});
