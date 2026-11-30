# キメラ偉人バトル (`sokravs`)

『ソクラテスラ 〜キメラティック偉人バトル〜』風のルールを再現した、Webブラウザ／Discord Activity 対応のリアルタイムオンライン対戦カードゲームです。

詳細は [handoff.md](./handoff.md) を参照してください。

---

## ディレクトリ構成

```text
sokravs/
├── .github/workflows/ci.yml   # CI (typecheck / lint / test / build)
├── handoff.md                 # 引き継ぎ書・設計仕様・実装済みルール詳細
├── client/                    # フロントエンド (React 19 + TypeScript + Vite 8 + Tailwind CSS 4)
└── server/                    # バックエンド (Node.js + Express 5 + Socket.io 4 + TypeScript)
```

---

## 開発サーバーの起動手順

### 1. ゲームサーバー起動（ポート 3001）
```bash
cd server
npm ci
npm run start
```

### 2. クライアント起動（ポート 3000）
```bash
cd client
npm ci
npm run build   # 型チェックとビルド確認
npm run dev -- --host --port 3000
```

起動後、ブラウザで `http://localhost:3000` を2つのタブで開き、同じルームIDを入力して「準備完了！」を押すと対戦テストができます。

### 本番モード（単一ポート配信）
`client` をビルドした状態で `server` を起動すると、Express（デフォルト `PORT=3001`）が `client/dist` の静的ファイルと Socket.io を同一オリジンで配信します。

```bash
npm --prefix client ci && npm --prefix client run build
npm --prefix server ci && PORT=3001 npm --prefix server run start
```

### 検証コマンド
```bash
npm --prefix server run typecheck
npm --prefix server test
npm --prefix server run build
npm --prefix client run lint
npm --prefix client run build
```

---

## やるべきこと（残タスク）

### 完了済み
- [x] **サーバー・クライアント型チェック／ビルド／ユニットテスト基盤整備**
  - `server`: `typecheck` / `build` / `tsx --test`（[gameLogic.test.ts](./server/tests/gameLogic.test.ts)）を追加・パス確認
  - `client`: `oxlint` 警告 0 件化・`tsc -b && vite build` パス確認
  - GitHub Actions CI（[ci.yml](./.github/workflows/ci.yml)）を追加
- [x] **進行不能リスク・基本UXの修正**
  - 聖杯切れ・山札/捨て札完全枯渇時の同点判定（総ステ比較＋引き分け対応）
  - 切断プレイヤーのターン自動スキップ猶予（15秒）と接続中プレイヤー優先のターン進行
  - 待機室での「準備解除」「退室」およびゲーム終了後の「トップ画面に戻る」導線追加
  - `join_room` 入力バリデーション・単一ポート本番静的配信（`client/dist`）・ルール説明モーダル追加

### 今後のタスク（優先度順）

- [ ] **1. ブラウザ実機・LAN疎通・3〜4人対戦テスト（最優先）**
  - ブラウザ実画面で 2〜4 人の通し対戦（召喚・勝ち抜きバトル・奪取・効果無効・引き分け）を確認
  - Windows ファイアウォール許可（TCP `3000`, `3001`）を設定し、PC・iPad 間の LAN 疎通確認
- [ ] **2. リロード復帰・再戦フロー・通知UIの改善（高）**
  - `client/src/App.tsx`: `sessionStorage` に `playerToken` だけでなく `roomId` / `playerName` も保存し、F5 リロード時に手動再入力なしで自動再入室できるよう改善（退室時に削除）
  - `client/src/App.tsx`: `window.alert()` によるエラー表示を画面内トースト通知へ置換（Discord Activity の iframe 内では `alert()` が制限・ブロックされるため）
  - `server/src/index.ts`: `restart_game` で1人の操作による強制再戦・切断中プレイヤーの巻き込みを防ぎ、待機室へ戻す／全員同意または接続中プレイヤーのみで開始する仕様へ改善
- [ ] **3. Discord Activities (SDK) 連携（高）**
  - Discord Developer Portal でのアプリ／Activity 登録および URL Mapping 設定
  - `@discord/embedded-app-sdk` の `discordSdk.ready()` 初期化、OAuth2 トークン交換用 `/api/token` エンドポイント実装
  - `discordSdk.instanceId` を使ったボイスチャンネル単位の自動ルーム参加、参加者名・アイコンの反映
  - 本番デプロイ先（Render / Railway / Fly.io / VPS 等）選定と `cloudflared` 等でのボイスチャンネル実機テスト
- [ ] **4. 保守性向上・セキュリティ・アセット軽量化（中）**
  - `server/src/types.ts`・`gameLogic.ts`・`data.ts` と `client/src/` 側の二重管理を `shared/` へ統合（または同期チェックテスト追加、`client/src/data/cards.ts` の未参照整理）
  - 画像アセット軽量化：`client/public/images/` の AI 生成 JPEG 8 枚（計約 5.4MB）を WebP 変換やリサイズで圧縮し、スマホ／Discord iframe での読み込みを高速化
  - 本番環境向けの CORS オリジン制限、ルーム数上限、長時間放置ルームの自動クリーンアップ追加
  - Vite テンプレート由来の未使用ファイル（`client/src/assets/*`, `client/public/icons.svg`, `client/src/App.css`）および未使用パッケージ（`zustand` 等）の整理または活用
- [ ] **5. イラストの差し替え（任意）**
  - 現在 SVG で補完している 12 体の偉人＋装備 8 種を、必要に応じてリアル油絵画像へ差し替え
- [ ] **6. 演出・体験強化（低〜中）**
  - Web Audio API 等による効果音・BGM（ミュート切替付き）
  - `framer-motion` を活用した召喚・バトル・殿堂入りアニメーションと召喚口上演出
  - 勝ち抜き連戦中に上書きされにくいバトル結果履歴／詳細内訳（聖杯ルール別計算結果）の表示改善