# AGENTS.md

## 目的

`afjk.jp` を Codex CLI や coding agents で継続開発するときの共通運用を定義します。  
この workspace には `afjk.jp/` と `loom/` が並ぶ可能性があるため、毎回どちらを触るかを明示してください。

## 推奨起動

```bash
codex -C . --sandbox workspace-write --ask-for-approval never
```

## 基本方針

- 作業開始時に対象 repo を明示する
- `main` に直接 push しない
- 作業 branch は `codex/<task-name>` を使う
- `git push --force` は使わない
- `--admin` merge は使わない
- ユーザーが対象の変更について「本番に反映して」などと明示的に依頼した場合に限り、agent は本番デプロイを実行できる
- secrets / token / `.env` の中身を表示しない
- repository settings は変更しない

## Experimental 開発フロー

- Codex CLI や agent は、原則として `codex/**` branch で作業する
- `experiment/**` branch を使ってもよい
- `codex/**` と `experiment/**` への push で staging deploy が自動実行される
- staging は実験環境であり、最後に deploy された branch で上書きされる
- agent は可能なら次まで完了する
  - branch push
  - PR 作成
  - squash merge
  - remote branch 削除

## 本番デプロイ

- 実装、PR 作成、マージ、staging 確認だけの依頼に本番デプロイは含めない
- 本番デプロイは GitHub Release を公開して `.github/workflows/deploy.yml` を起動する方法に限る
- 配信元は `origin/main`。Release の公開直前に、先頭が依頼された変更を含む検証済みコミットと一致し、必要な CI が通っていることを確認する
- 公開後は workflow の結果と本番 URL での動作を確認し、リリース番号と確認結果を報告する

## Scope の扱い

- 原則として、1つの作業 branch は1つの目的に集中する
- 実験中は同じ branch / PR を継続更新してよい
- 関連する小さな改善は同じ experimental branch に含めてよい
- 明らかに別 track の作業は `follow-up task` に分ける
- product behavior と platform workflow の変更はなるべく混ぜない
- 大きくなりすぎたら分割する

## 実務メモ

- staging 確認は人間が任意のタイミングで行う
- 問題があれば、追加指示、issue、revert で介入する
- issue 作成は有用だが常に必須ではない
