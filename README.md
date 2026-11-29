# キメラ偉人バトル (`sokravs`)

『ソクラテスラ 〜キメラティック偉人バトル〜』風のルールを再現した、Webブラウザ／Discord Activity 対応のリアルタイムオンライン対戦カードゲームです。

詳細は [handoff.md](./handoff.md) を参照してください。

---

## ディレクトリ構成

```text
sokravs/
├── handoff.md   # 引き継ぎ書・設計仕様・実装済みルール詳細
├── client/      # フロントエンド (React 19 + TypeScript + Vite 8 + Tailwind CSS 4)
└── server/      # バックエンド (Node.js + Express 5 + Socket.io 4 + TypeScript)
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

---

## やるべきこと（残タスク）

- [ ] **1. ローカルビルド・動作確認（最優先）**
  - `server/` の TypeScript 型チェック・起動確認（`npm ci && npm run start`）
  - `client/` の型チェック・ビルド確認（`npm ci && npm run build`）
  - ブラウザ 2 タブでの通し対戦テスト（ターン制・相手指名・勝ち抜きバトル・手札交換・装備カード・聖杯判定・再接続復帰）
  - Windows ファイアウォール許可（TCP `3000`, `3001`）を設定し、PC・iPad 間の LAN 疎通確認
- [ ] **2. イラストの差し替え（任意）**
  - 現在 SVG で補完している 12 体の偉人＋装備 8 種を、必要に応じてリアル油絵画像へ差し替え
- [ ] **3. Discord Activities (SDK) 連携**
  - Discord Developer Portal でのアプリ／Activity 登録
  - `@discord/embedded-app-sdk` の `discordSdk.ready()` 初期化、参加者名・アイコンの取得と反映
  - `cloudflared` や `ngrok` 等を用いた HTTPS トンネルでのボイスチャンネル実機テスト
- [ ] **4. 仕上げ・演出強化**
  - 効果音・BGM の追加
  - 召喚・殿堂入りアニメーションの追加
  - 3〜4 人対戦の最終テスト