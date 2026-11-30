# キメラ偉人バトル (`sokravs`)

『ソクラテスラ 〜キメラティック偉人バトル〜』風のルールを再現した、Webブラウザ／Discord Activity 対応のリアルタイムオンライン対戦カードゲームです。

* **テストプレイ（GitHub Pages・サーバー不要）**: https://naya-kami.github.io/sokravs/
* 詳細は [handoff.md](./handoff.md) を参照してください。

---

## ディレクトリ構成

```text
sokravs/
├── .github/workflows/ci.yml    # CI (typecheck / lint / test / build)
├── .github/workflows/pages.yml # GitHub Pages 自動デプロイ（ブラウザ内テストプレイ版）
├── handoff.md                  # 引き継ぎ書・設計仕様・実装済みルール詳細
├── client/                     # フロントエンド (React 19 + TypeScript + Vite 8 + Tailwind CSS 4)
└── server/                     # バックエンド (Node.js + Express 5 + Socket.io 4 + TypeScript)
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

- [x] **リロード復帰・再戦投票フロー・トースト通知UI**
  - `sessionStorage` に `playerToken` / `roomId` / `playerName` を保存し、F5 リロード時や一時切断からの自動再入室を実装（退室時・失敗時はクリア）
  - `window.alert()` を廃止し、Discord Activity iframe でも動作する画面内トースト通知（[ToastContainer.tsx](./client/src/components/ToastContainer.tsx)）へ置換
  - `restart_game` / `cancel_restart_game` を接続中プレイヤー全員同意の再戦投票方式に変更し、切断中プレイヤーを自動除外して開始するよう改善
- [x] **Discord Activities (SDK) コード連携**
  - `@discord/embedded-app-sdk` 初期化・OAuth2 認証・`instanceId`/`channelId` による自動ルーム参加と名前/アイコン反映（[discord.ts](./client/src/lib/discord.ts)）
  - サーバー側 OAuth2 トークン交換用 `POST /api/token` エンドポイント（[server/src/index.ts](./server/src/index.ts)）と Vite `/api` プロキシ、`.env.example` を追加
- [x] **演出・体験強化（効果音・アニメーション・バトル結果履歴）**
  - Web Audio API による効果音・アンビエント BGM（ミュート/BGM 切替付き、[sound.ts](./client/src/lib/sound.ts)）を追加
  - `framer-motion` によるパーツ合体・カード選択・召喚口上カットイン・殿堂入り祝福アニメーションを追加
  - 連戦中も上書きされないバトル結果履歴と聖杯ルール別計算内訳モーダル（[BattleHistoryModal.tsx](./client/src/components/BattleHistoryModal.tsx)）を追加
- [x] **サーバー統合テスト追加（2〜4人対戦・再接続・再戦投票・Discord `/api/token`）**
  - [integration.test.ts](./server/tests/integration.test.ts) に 2人戦完走・4人勝ち抜き連戦・途中再接続・再戦投票＆切断除外・`/api/token` の自動テストを追加
- [x] **ネット対戦強化・ラグ対策・オリジナル新要素（神ゲー化アップデート）**
  - **ラグ・放置・過疎対策**: サーバー時刻同期オフセット・ネット遅延グレース（+2秒）・思考時間貯金（フィッシャー加算）・Ping可視化・九死に一生自動防衛保険・迎え撃ち/次ターン事前予約・切断時AI代打・公開ロビー一覧・観戦モード・性格付きCPU追加（[botAi.ts](./server/src/botAi.ts)）
  - **オリジナルルール＆モード**: `カオスDX`（歴史コンボ・完全体+400・因縁ボーナス・変則聖杯4種・手札熟成・聖杯変異＆黒船イベント）・`同時スピード`（待ちゼロ一斉オープン）・覆面ブラフ召喚・聖杯書き換え（貢ぎ物）・現地調達・勝敗予想ベット・スタンプリアクション・カスタム自作パーツ追加
  - **ソロ・SNS映え・演出・運用**: 日替わりソロ歴史ボス討伐（[SoloBossModal.tsx](./client/src/components/SoloBossModal.tsx)）・キメラ図鑑/戦績/称号（[EncyclopediaModal.tsx](./client/src/components/EncyclopediaModal.tsx)）・部位別カラー・奥義/うそ年表・PNGカード出力（[cardExporter.ts](./client/src/lib/cardExporter.ts)）・口上読み上げTTS（[tts.ts](./client/src/lib/tts.ts)）・軽量モード・`ALLOWED_ORIGINS` CORS制限・ルーム数上限・放置ルーム自動掃除

### 今後のタスク（優先度順）

- [ ] **1. ブラウザ実機・LAN疎通・3〜4人対戦テスト（最優先）**
  - ブラウザ実画面で 2〜4 人の通し対戦（召喚・勝ち抜きバトル・奪取・効果無効・引き分け）を確認（サーバー自動統合テストは実装済）
  - Windows ファイアウォール許可（TCP `3000`, `3001`）を設定し、PC・iPad 間の LAN 疎通確認
- [ ] **2. Discord Activities の Portal 登録・本番デプロイ・実機テスト（高）**
  - Discord Developer Portal でのアプリ／Activity 登録および URL Mapping 設定、`.env` への `DISCORD_CLIENT_ID` / `DISCORD_CLIENT_SECRET` / `VITE_DISCORD_CLIENT_ID` 設定
  - 本番デプロイ先（Render / Railway / Fly.io / VPS 等）選定と `cloudflared` 等でのボイスチャンネル実機テスト
- [ ] **3. 保守性向上・アセット軽量化（中）**
  - `server/src/types.ts`・`gameLogic.ts`・`data.ts` と `client/src/` 側の二重管理を `shared/` へ統合（または同期チェックテスト追加）
  - 画像アセット軽量化：`client/public/images/` の既存 AI 生成 JPEG 8 枚（計約 5.4MB）を WebP 変換やリサイズで圧縮し、スマホ／Discord iframe での読み込みを高速化
  - Vite テンプレート由来の未使用ファイル（`client/src/assets/*`, `client/public/icons.svg`, `client/src/App.css`）および未使用パッケージ（`zustand` 等）の整理
- [ ] **4. 残りイラストの差し替え（任意）**
  - ジャンヌ・ダルク／マリー・アントワネット／卑弥呼の 3 体は油絵イラストへ差し替え済（計 11/20 体完了）。画像生成クォータ回復後、残り 9 体の偉人（ダ・ヴィンチ、チンギス・ハン、モーツァルト、豊臣秀吉、ガリレオ、徳川家康、ナイチンゲール、安倍晴明、ペリー）＋装備 8 種を差し替え