import { useState, useEffect, useCallback, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { socket, connectSocket, isLocalDemoMode } from './lib/socket';
import { initDiscordActivity } from './lib/discord';
import { soundManager } from './lib/sound';
import { ttsManager } from './lib/tts';
import { resolveAssetUrl } from './lib/assets';
import {
  loadProfile,
  recordSummonedChimera,
  recordGameFinished,
  isLightModeEnabled,
  setLightModeEnabled,
  type PlayerProfile,
} from './lib/profile';
import type {
  PublicGameState,
  BattleResultData,
  Chimera,
  GameMode,
  PublicRoomSummary,
  BotPersonality,
  PartCard,
  SummonPreset,
  ReactionEmoji,
  ReactionBroadcast,
} from './types';
import GameBoard from './components/GameBoard';
import ToastContainer, { type ToastItem } from './components/ToastContainer';
import SoloBossModal from './components/SoloBossModal';
import EncyclopediaModal from './components/EncyclopediaModal';

const TOKEN_STORAGE_KEY = 'socratesla_player_token';
const SESSION_STORAGE_KEY = 'socratesla_session';

interface SavedSession {
  roomId: string;
  playerName: string;
  playerToken: string;
  avatarUrl?: string;
  mode?: GameMode;
  isPublic?: boolean;
  roomName?: string;
  spectate?: boolean;
}

function getPlayerToken(): string {
  let token = sessionStorage.getItem(TOKEN_STORAGE_KEY);
  if (!token) {
    token = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
  }
  return token;
}

function loadSavedSession(): SavedSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedSession>;
    if (
      typeof parsed.roomId === 'string' &&
      parsed.roomId.trim() &&
      typeof parsed.playerName === 'string' &&
      parsed.playerName.trim()
    ) {
      return {
        roomId: parsed.roomId.trim(),
        playerName: parsed.playerName.trim(),
        playerToken:
          typeof parsed.playerToken === 'string' && parsed.playerToken.trim()
            ? parsed.playerToken.trim()
            : getPlayerToken(),
        avatarUrl: typeof parsed.avatarUrl === 'string' ? parsed.avatarUrl : undefined,
        mode: parsed.mode,
        isPublic: parsed.isPublic,
        roomName: parsed.roomName,
        spectate: parsed.spectate,
      };
    }
  } catch {
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
  }
  return null;
}

function saveSession(session: SavedSession) {
  sessionStorage.setItem(TOKEN_STORAGE_KEY, session.playerToken);
  sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
}

function clearSession() {
  sessionStorage.removeItem(SESSION_STORAGE_KEY);
}

// -------------------------------------------------------
// スタート画面（モード選択・公開ロビー・ソロ・図鑑）
// -------------------------------------------------------
function StartScreen({
  initialName,
  initialRoom,
  isDiscord,
  publicRooms,
  profile,
  onRefreshRooms,
  onStart,
  onSpectate,
  onOpenSolo,
  onOpenEncyclopedia,
}: {
  initialName: string;
  initialRoom: string;
  isDiscord: boolean;
  publicRooms: PublicRoomSummary[];
  profile: PlayerProfile;
  onRefreshRooms: () => void;
  onStart: (opts: { name: string; room: string; mode: GameMode; isPublic: boolean; roomName: string }) => void;
  onSpectate: (name: string, room: string) => void;
  onOpenSolo: () => void;
  onOpenEncyclopedia: () => void;
}) {
  const [playerName, setPlayerName] = useState(initialName);
  const [roomId, setRoomId] = useState(initialRoom);
  const [roomName, setRoomName] = useState('');
  const [mode, setMode] = useState<GameMode>('chaos');
  const [isPublic, setIsPublic] = useState(true);

  const safeName = playerName.trim() || 'プレイヤー';
  const safeRoom = roomId.trim() || 'room-1';

  return (
    <div className="min-h-screen bg-gray-950 text-white flex items-center justify-center p-4">
      <div className="max-w-4xl w-full grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          className="lg:col-span-7 bg-gray-800 rounded-2xl p-6 border-4 border-yellow-600 shadow-2xl"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            {isDiscord ? (
              <span className="inline-block text-xs font-bold bg-indigo-900/80 border border-indigo-500 text-indigo-200 px-3 py-0.5 rounded-full">
                Discord Activity
              </span>
            ) : (
              <span className="inline-block text-xs font-bold bg-amber-950/80 border border-amber-500/60 text-amber-200 px-2.5 py-0.5 rounded-full">
                🏅 {profile.activeTitle}
              </span>
            )}
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={onOpenSolo}
                className="text-xs font-bold bg-emerald-700 hover:bg-emerald-600 text-white px-3 py-1 rounded-lg"
              >
                ⚔️ ソロ討伐
              </button>
              <button
                type="button"
                onClick={onOpenEncyclopedia}
                className="text-xs font-bold bg-purple-700 hover:bg-purple-600 text-white px-3 py-1 rounded-lg"
              >
                📖 図鑑・戦績
              </button>
            </div>
          </div>

          <h1 className="text-3xl sm:text-4xl font-black text-center text-yellow-400 mb-1">
            キメラ偉人バトル
          </h1>
          <p className="text-center text-gray-300 text-xs sm:text-sm mb-5">
            歴史上の偉人を合体させろ！ラグ対策・CPU対戦・新ルール搭載版
          </p>

          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-gray-300 text-xs font-bold block mb-1">プレイヤー名</label>
                <input
                  className="w-full bg-gray-700 text-white rounded-lg p-2.5 border border-gray-600 focus:border-yellow-500 focus:outline-none text-sm"
                  value={playerName}
                  onChange={e => setPlayerName(e.target.value)}
                  placeholder="名前を入力"
                />
              </div>
              <div>
                <label className="text-gray-300 text-xs font-bold block mb-1">ルームID（合言葉）</label>
                <input
                  className="w-full bg-gray-700 text-white rounded-lg p-2.5 border border-gray-600 focus:border-yellow-500 focus:outline-none text-sm"
                  value={roomId}
                  onChange={e => setRoomId(e.target.value)}
                  placeholder="例: room-1"
                />
              </div>
            </div>

            <div>
              <label className="text-gray-300 text-xs font-bold block mb-1">対戦ルールモード</label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {([
                  { id: 'chaos', title: '🔥 カオスDX', desc: 'コンボ・因縁・変異聖杯' },
                  { id: 'standard', title: '⚔️ スタンダード', desc: '公式ルール準拠' },
                  { id: 'simultaneous', title: '⚡ 同時スピード', desc: '待ちゼロ一斉オープン' },
                ] as const).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      soundManager.playSelect();
                      setMode(opt.id);
                    }}
                    className={`p-2 rounded-xl border text-left transition-colors ${
                      mode === opt.id
                        ? 'bg-yellow-500/20 border-yellow-400 text-yellow-200'
                        : 'bg-gray-900/70 border-gray-700 text-gray-300 hover:border-gray-500'
                    }`}
                  >
                    <div className="text-xs font-black whitespace-nowrap">{opt.title}</div>
                    <div className="text-[10px] text-gray-400 mt-0.5">{opt.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 bg-gray-900/60 rounded-xl p-2.5 border border-gray-700">
              <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPublic}
                  onChange={e => setIsPublic(e.target.checked)}
                />
                <span className="font-bold text-gray-200">🌐 公開ロビーに表示する</span>
              </label>
              {isPublic && (
                <input
                  value={roomName}
                  onChange={e => setRoomName(e.target.value)}
                  placeholder="公開部屋名（任意）"
                  maxLength={28}
                  className="bg-gray-800 border border-gray-600 rounded px-2 py-1 text-xs text-white w-full sm:w-44 focus:outline-none"
                />
              )}
            </div>

            <button
              onClick={() => onStart({ name: safeName, room: safeRoom, mode, isPublic, roomName })}
              className="w-full bg-yellow-500 hover:bg-yellow-400 text-black font-black py-3 rounded-xl text-xl mt-1 transition-colors"
            >
              入室する！（CPU対戦も可）
            </button>
          </div>
          <p className="text-center text-gray-400 text-[11px] mt-3">
            待合室から🤖CPUを追加して1人でもすぐ対戦できます
          </p>
        </motion.div>

        {/* 公開ロビー一覧 / テストプレイ案内 */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05 }}
          className="lg:col-span-5 bg-gray-800 rounded-2xl p-5 border-2 border-blue-600/70 shadow-xl"
        >
          {isLocalDemoMode ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm sm:text-base font-black text-emerald-300">🧪 GitHub Pages テストプレイ版</h2>
                <span className="text-[10px] font-bold bg-emerald-900/70 border border-emerald-500/60 text-emerald-200 px-2 py-0.5 rounded-full whitespace-nowrap flex-shrink-0">
                  サーバー不要
                </span>
              </div>
              <div className="bg-gray-900/80 rounded-xl p-3.5 text-xs text-gray-300 space-y-2 leading-relaxed border border-gray-700">
                <p>
                  ブラウザ内エンジンで動作しているため、このまま <b>CPU対戦（2〜4人）</b> と <b>ソロ日替わりボス討伐</b> をすぐテストプレイできます！
                </p>
                <ul className="list-disc pl-4 space-y-1 text-[11px] text-gray-300">
                  <li>「入室する！」を押すと自動で <b>🤖剛腕AI</b> が待機済み。最大3体までCPU追加して4人戦も可能</li>
                  <li><b>カオスDX</b>（歴史コンボ・因縁・変則聖杯・聖杯変異）や <b>同時スピード戦</b> も全対応</li>
                  <li>覆面ブラフ召喚・聖杯書き換え・現地調達・カードPNG保存・口上読み上げもそのまま体験可能</li>
                </ul>
                <p className="text-[10px] text-gray-400 pt-1 border-t border-gray-800">
                  ※ 人間同士のオンライン対戦は Node.js サーバー（server/）を起動して接続すると有効になります。
                </p>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-base font-black text-blue-300">🌐 公開ロビー一覧</h2>
                <button
                  type="button"
                  onClick={onRefreshRooms}
                  className="text-xs bg-gray-700 hover:bg-gray-600 text-gray-200 px-2.5 py-1 rounded-lg font-bold"
                >
                  🔄 更新
                </button>
              </div>

              {publicRooms.length === 0 ? (
                <div className="bg-gray-900/70 rounded-xl p-6 text-center text-xs text-gray-400">
                  現在公開中のルームはありません。<br />左のフォームから部屋を作成するとここに表示されます！
                </div>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto">
                  {publicRooms.map(r => (
                    <div key={r.roomId} className="bg-gray-900/90 border border-gray-700 rounded-xl p-3 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-black text-white truncate">{r.roomName}</div>
                        <div className="text-[11px] text-gray-400 flex gap-2 mt-0.5">
                          <span>{r.mode}</span>
                          <span>👥 {r.playerCount}/{r.maxPlayers}</span>
                          <span>{r.phase === 'waiting' ? '⏳ 募集中' : '⚔️ 対戦中'}</span>
                        </div>
                      </div>
                      <div className="flex gap-1.5 flex-shrink-0">
                        {r.phase === 'waiting' && r.playerCount < r.maxPlayers && (
                          <button
                            type="button"
                            onClick={() => onStart({ name: safeName, room: r.roomId, mode: r.mode, isPublic: true, roomName: r.roomName })}
                            className="text-xs bg-yellow-500 hover:bg-yellow-400 text-black font-black px-2.5 py-1.5 rounded-lg"
                          >
                            参加
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onSpectate(safeName, r.roomId)}
                          className="text-xs bg-cyan-800 hover:bg-cyan-700 text-cyan-100 font-bold px-2.5 py-1.5 rounded-lg"
                        >
                          👁️ 観戦
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </motion.div>
      </div>
    </div>
  );
}

// -------------------------------------------------------
// 待合室画面（CPU追加・カスタムカード作成対応）
// -------------------------------------------------------
function WaitingRoom({
  gameState,
  myId,
  isDiscord,
  seMuted,
  bgmEnabled,
  onToggleSeMute,
  onToggleBgm,
  onAddBot,
  onRemoveBot,
  onAddCustomCard,
  onReady,
  onUnready,
  onLeave,
}: {
  gameState: PublicGameState;
  myId: string;
  isDiscord: boolean;
  seMuted: boolean;
  bgmEnabled: boolean;
  onToggleSeMute: () => void;
  onToggleBgm: () => void;
  onAddBot: (personality: BotPersonality) => void;
  onRemoveBot: (botId: string) => void;
  onAddCustomCard: (data: {
    type: PartCard['type'];
    originName: string;
    partName: string;
    might: number;
    wisdom: number;
    description: string;
  }) => void;
  onReady: () => void;
  onUnready: () => void;
  onLeave: () => void;
}) {
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [cType, setCType] = useState<PartCard['type']>('body');
  const [cOrigin, setCOrigin] = useState('');
  const [cPartName, setCPartName] = useState('');
  const [cMight, setCMight] = useState(700);
  const [cWisdom, setCWisdom] = useState(700);
  const [cDesc, setCDesc] = useState('');

  const me = gameState.players.find(p => p.id === myId);
  const winTarget = gameState.players.length <= 2 ? 3 : 2;

  const handleSubmitCustom = () => {
    if (!cOrigin.trim() || !cPartName.trim() || !cDesc.trim()) return;
    onAddCustomCard({
      type: cType,
      originName: cOrigin.trim(),
      partName: cPartName.trim(),
      might: cMight,
      wisdom: cWisdom,
      description: cDesc.trim(),
    });
    setCOrigin('');
    setCPartName('');
    setCDesc('');
    setShowCustomForm(false);
  };

  return (
    <div className="min-h-screen bg-gray-950 text-white flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        className="bg-gray-800 rounded-2xl p-6 sm:p-8 border-4 border-blue-600 max-w-lg w-full shadow-2xl"
      >
        <div className="flex items-center justify-between mb-2">
          {isDiscord ? (
            <span className="text-[11px] font-bold bg-indigo-900/80 border border-indigo-500 text-indigo-200 px-2.5 py-0.5 rounded-full">
              Discord Activity 連携中
            </span>
          ) : (
            <span className="text-[11px] font-bold bg-indigo-900/70 text-indigo-200 px-2.5 py-0.5 rounded-full">
              モード: {gameState.mode === 'chaos' ? '🔥 カオスDX' : gameState.mode === 'simultaneous' ? '⚡ 同時スピード' : '⚔️ スタンダード'}
            </span>
          )}
          <div className="flex items-center gap-1.5">
            <button
              onClick={onToggleSeMute}
              className={`text-xs px-2 py-1 rounded ${seMuted ? 'bg-gray-700 text-gray-400' : 'bg-emerald-900/70 text-emerald-200'}`}
            >
              {seMuted ? '🔇 SE' : '🔊 SE'}
            </button>
            <button
              onClick={onToggleBgm}
              className={`text-xs px-2 py-1 rounded ${bgmEnabled ? 'bg-indigo-800 text-indigo-100' : 'bg-gray-700 text-gray-400'}`}
            >
              🎵 BGM
            </button>
          </div>
        </div>

        <h2 className="text-2xl font-black text-center text-blue-400 mb-1">
          ルーム: {gameState.roomName || gameState.roomId}
        </h2>
        <p className="text-center text-gray-300 text-xs mb-1">
          ID: {gameState.roomId} / {gameState.players.length}/4人参加中
          {(gameState.customCardsCount ?? 0) > 0 && ` / ⭐自作パーツ ${gameState.customCardsCount}枚`}
        </p>
        <p className="text-center text-yellow-400 text-xs mb-4">
          勝利条件: 先に {winTarget}体 殿堂入りで優勝
        </p>

        <div className="flex flex-col gap-2 mb-4">
          {gameState.players.map(p => (
            <div key={p.id} className="flex justify-between items-center bg-gray-700 p-3 rounded-lg gap-2">
              <span className="font-bold flex items-center gap-2 min-w-0">
                {p.avatarUrl && (
                  <img
                    src={p.avatarUrl}
                    alt={p.name}
                    className="w-6 h-6 rounded-full object-cover border border-gray-500 flex-shrink-0"
                  />
                )}
                <span className="truncate">{p.name}</span>
                {p.id === myId ? <span className="text-yellow-300 text-xs flex-shrink-0">(あなた)</span> : null}
              </span>
              <div className="flex items-center gap-2 flex-shrink-0">
                <span className={p.ready ? 'text-green-400 text-xs font-bold' : 'text-gray-400 text-xs'}>
                  {p.ready ? '✅ 準備完了' : '⏳ 待機中'}
                </span>
                {p.isBot && (
                  <button
                    onClick={() => onRemoveBot(p.id)}
                    className="text-[10px] bg-red-900/70 hover:bg-red-800 text-red-200 px-1.5 py-0.5 rounded"
                  >
                    外す
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* CPU追加 & 自作カード追加（観戦者には非表示） */}
        {!gameState.isSpectator && (
        <div className="bg-gray-900/70 rounded-xl p-3 mb-4 border border-gray-700 space-y-2">
          {gameState.players.length < 4 && (
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="text-xs font-bold text-gray-300">🤖 CPUを追加:</span>
              <div className="flex gap-1.5">
                <button
                  onClick={() => onAddBot('brawn')}
                  className="text-[11px] bg-red-800/80 hover:bg-red-700 text-red-100 font-bold px-2.5 py-1 rounded-lg"
                >
                  +剛腕AI
                </button>
                <button
                  onClick={() => onAddBot('wisdom')}
                  className="text-[11px] bg-blue-800/80 hover:bg-blue-700 text-blue-100 font-bold px-2.5 py-1 rounded-lg"
                >
                  +知略AI
                </button>
                <button
                  onClick={() => onAddBot('chaos')}
                  className="text-[11px] bg-purple-800/80 hover:bg-purple-700 text-purple-100 font-bold px-2.5 py-1 rounded-lg"
                >
                  +カオスAI
                </button>
              </div>
            </div>
          )}

          <div>
            <button
              type="button"
              onClick={() => setShowCustomForm(v => !v)}
              className="text-xs font-bold text-pink-300 hover:text-pink-200 underline"
            >
              {showCustomForm ? '▲ 自作パーツ作成を閉じる' : '✨ 身内ネタ・オリジナルパーツを山札に混ぜる'}
            </button>
            {showCustomForm && (
              <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                <select
                  value={cType}
                  onChange={e => setCType(e.target.value as PartCard['type'])}
                  className="bg-gray-800 border border-gray-600 rounded p-1.5 text-white"
                >
                  <option value="right_arm">右腕パーツ</option>
                  <option value="body">胴体パーツ</option>
                  <option value="left_arm">左腕パーツ</option>
                </select>
                <input
                  value={cOrigin}
                  onChange={e => setCOrigin(e.target.value)}
                  placeholder="元ネタ名（例: 部長）"
                  className="bg-gray-800 border border-gray-600 rounded p-1.5 text-white"
                />
                <input
                  value={cPartName}
                  onChange={e => setCPartName(e.target.value)}
                  placeholder="部位名（例: ・部・）"
                  className="bg-gray-800 border border-gray-600 rounded p-1.5 text-white col-span-2"
                />
                <label className="flex items-center gap-1 text-red-300">
                  ⚔️武力:
                  <input
                    type="number"
                    min={0}
                    max={1300}
                    step={100}
                    value={cMight}
                    onChange={e => setCMight(Number(e.target.value))}
                    className="bg-gray-800 border border-gray-600 rounded p-1 w-20 text-white"
                  />
                </label>
                <label className="flex items-center gap-1 text-blue-300">
                  🧠知力:
                  <input
                    type="number"
                    min={0}
                    max={1300}
                    step={100}
                    value={cWisdom}
                    onChange={e => setCWisdom(Number(e.target.value))}
                    className="bg-gray-800 border border-gray-600 rounded p-1 w-20 text-white"
                  />
                </label>
                <input
                  value={cDesc}
                  onChange={e => setCDesc(e.target.value)}
                  placeholder="解説文断片（例: 徹夜明けにコーヒーを飲み干し、）"
                  className="bg-gray-800 border border-gray-600 rounded p-1.5 text-white col-span-2"
                />
                <button
                  type="button"
                  onClick={handleSubmitCustom}
                  className="col-span-2 bg-pink-600 hover:bg-pink-500 text-white font-bold py-1.5 rounded-lg"
                >
                  山札に追加する！
                </button>
              </div>
            )}
          </div>
        </div>
        )}

        <div className="flex flex-col gap-2">
          {gameState.isSpectator ? (
            <p className="text-center text-cyan-300 font-bold py-2 text-sm bg-cyan-950/50 border border-cyan-700/60 rounded-xl">
              👁️ 観戦待機中 — 参加者の準備完了を待っています...
            </p>
          ) : !me?.ready ? (
            <button
              onClick={onReady}
              className="w-full bg-green-500 hover:bg-green-400 text-black font-black py-3 rounded-xl text-xl transition-colors"
            >
              準備完了！
            </button>
          ) : (
            <>
              <p className="text-center text-green-400 font-bold py-1 text-sm">
                全員の準備完了を待っています...
              </p>
              <button
                onClick={onUnready}
                className="w-full bg-gray-700 hover:bg-gray-600 text-gray-200 font-bold py-2 rounded-xl text-sm transition-colors"
              >
                準備を解除する
              </button>
            </>
          )}
          <button
            onClick={onLeave}
            className="w-full bg-transparent hover:bg-gray-700/60 text-gray-400 hover:text-gray-200 font-bold py-2 rounded-xl text-xs transition-colors border border-gray-700 mt-1"
          >
            {gameState.isSpectator ? '観戦をやめて戻る' : 'ルームから退出する'}
          </button>
        </div>
      </motion.div>
    </div>
  );
}

// -------------------------------------------------------
// メインApp
// -------------------------------------------------------
function App() {
  const [myId, setMyId] = useState<string>('');
  const [screen, setScreen] = useState<'start' | 'waiting' | 'game'>('start');
  const [gameState, setGameState] = useState<PublicGameState | null>(null);
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [battleHistory, setBattleHistory] = useState<BattleResultData[]>([]);
  const [floatingReactions, setFloatingReactions] = useState<ReactionBroadcast[]>([]);
  const [activeBattleToast, setActiveBattleToast] = useState<BattleResultData | null>(null);
  const [showBattleHistory, setShowBattleHistory] = useState(false);
  const [showSoloBoss, setShowSoloBoss] = useState(false);
  const [showEncyclopedia, setShowEncyclopedia] = useState(false);
  const [profile, setProfile] = useState<PlayerProfile>(() => loadProfile());
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [initializing, setInitializing] = useState(true);
  const [isDiscord, setIsDiscord] = useState(false);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [startDefaults, setStartDefaults] = useState<{ name: string; room: string }>({
    name: 'プレイヤー1',
    room: 'room-1',
  });
  const [summonBanner, setSummonBanner] = useState<{
    key: string;
    attackerName: string;
    chimera: Chimera;
  } | null>(null);
  const [hallOfFameBanner, setHallOfFameBanner] = useState<{
    key: string;
    playerName: string;
    chimeraName: string;
  } | null>(null);
  const [seMuted, setSeMuted] = useState<boolean>(() => soundManager.isSeMuted());
  const [bgmEnabled, setBgmEnabled] = useState<boolean>(() => soundManager.isBgmEnabled());
  const [ttsEnabled, setTtsEnabled] = useState<boolean>(() => ttsManager.isEnabled());
  const [lightMode, setLightMode] = useState<boolean>(() => isLightModeEnabled());

  const myIdRef = useRef<string>('');
  const screenRef = useRef<'start' | 'waiting' | 'game'>('start');
  const activeSessionRef = useRef<SavedSession | null>(null);
  const prevGameStateRef = useRef<PublicGameState | null>(null);
  const preloadedUrlsRef = useRef<Set<string>>(new Set());

  const dismissToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const addToast = useCallback((message: string, variant: ToastItem['variant'] = 'info') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts(prev => [...prev.slice(-3), { id, message, variant }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 4500);
  }, []);

  const joinWithSession = useCallback((session: SavedSession) => {
    activeSessionRef.current = session;
    connectSocket();
    socket.emit('join_room', {
      roomId: session.roomId,
      playerName: session.playerName,
      playerToken: session.playerToken,
      avatarUrl: session.avatarUrl,
      mode: session.mode,
      isPublic: session.isPublic,
      roomName: session.roomName,
      spectate: session.spectate,
    });
  }, []);

  // 手札画像のバックグラウンド先読み
  useEffect(() => {
    if (!gameState || lightMode) return;
    for (const card of gameState.myHand) {
      const resolved = resolveAssetUrl(card.imageUrl);
      if (!preloadedUrlsRef.current.has(resolved)) {
        preloadedUrlsRef.current.add(resolved);
        const img = new Image();
        img.src = resolved;
      }
    }
  }, [gameState, lightMode]);

  // Socket イベント購読
  useEffect(() => {
    const handleConnect = () => {
      socket.emit('list_rooms');
      if (activeSessionRef.current && screenRef.current !== 'start') {
        socket.emit('join_room', {
          roomId: activeSessionRef.current.roomId,
          playerName: activeSessionRef.current.playerName,
          playerToken: activeSessionRef.current.playerToken,
          avatarUrl: activeSessionRef.current.avatarUrl,
          mode: activeSessionRef.current.mode,
          isPublic: activeSessionRef.current.isPublic,
          roomName: activeSessionRef.current.roomName,
          spectate: activeSessionRef.current.spectate,
        });
      }
    };

    const handleRoomsList = (list: PublicRoomSummary[]) => {
      setPublicRooms(list);
    };

    const handleRoomJoined = ({ playerId, isSpectator }: { roomId: string; playerId: string; isSpectator?: boolean }) => {
      myIdRef.current = playerId;
      setMyId(playerId);
      setInitializing(false);
      if (activeSessionRef.current && !isSpectator) {
        saveSession(activeSessionRef.current);
      }
      if (screenRef.current === 'start') {
        screenRef.current = isSpectator ? 'game' : 'waiting';
        setScreen(isSpectator ? 'game' : 'waiting');
      }
    };

    const handleLeftRoom = () => {
      clearSession();
      activeSessionRef.current = null;
      prevGameStateRef.current = null;
      screenRef.current = 'start';
      setGameState(null);
      setBattleHistory([]);
      setActiveBattleToast(null);
      setShowBattleHistory(false);
      setSummonBanner(null);
      setHallOfFameBanner(null);
      setScreen('start');
      socket.emit('list_rooms');
    };

    const handleGameState = (state: PublicGameState) => {
      const prev = prevGameStateRef.current;

      if (typeof state.serverTime === 'number') {
        setServerOffsetMs(state.serverTime - Date.now());
      }

      if (
        (state.phase === 'player_action' || state.phase === 'simultaneous_pick') &&
        (prev?.phase === 'waiting' || prev?.phase === 'game_over')
      ) {
        setBattleHistory([]);
        setActiveBattleToast(null);
      }

      // 召喚口上カットイン & TTS読み上げ & 図鑑記録
      if (state.phase === 'intercept_wait' && state.pendingChimera) {
        const summonKey = `${state.pendingAttackerId}-${state.pendingChimera.name}-${state.defeatedPlayerIds.length}`;
        const prevKey =
          prev?.phase === 'intercept_wait' && prev.pendingChimera
            ? `${prev.pendingAttackerId}-${prev.pendingChimera.name}-${prev.defeatedPlayerIds.length}`
            : '';
        if (summonKey !== prevKey) {
          const attacker = state.players.find(p => p.id === state.pendingAttackerId);
          setSummonBanner({
            key: summonKey,
            attackerName: attacker?.name ?? '攻撃側',
            chimera: state.pendingChimera,
          });
          soundManager.playSummon(state.pendingChimera.stats.total);

          if (!state.pendingChimera.isBluff) {
            ttsManager.speak(
              `${attacker?.name ?? ''}の召喚！${state.pendingChimera.name}！${state.pendingChimera.description}${state.pendingChimera.shout ? `。${state.pendingChimera.shout}` : ''}`
            );
            if (state.pendingAttackerId === myIdRef.current) {
              setProfile(recordSummonedChimera(state.pendingChimera));
            }
          }
        }
      }

      // 殿堂入り達成検知
      if (prev) {
        for (const p of state.players) {
          const prevPlayer = prev.players.find(pp => pp.id === p.id || pp.name === p.name);
          if (prevPlayer && p.hallOfFame.length > prevPlayer.hallOfFame.length) {
            const latest = p.hallOfFame[p.hallOfFame.length - 1];
            if (latest) {
              setSummonBanner(null);
              setHallOfFameBanner({
                key: `hof-${p.id}-${p.hallOfFame.length}-${Date.now()}`,
                playerName: p.name,
                chimeraName: latest.name,
              });
              soundManager.playHallOfFame();
            }
          }
        }
      }

      const nowMyTurn = state.phase === 'player_action' && state.turnPlayerId === myIdRef.current;
      const wasMyTurn = prev?.phase === 'player_action' && prev.turnPlayerId === myIdRef.current;
      if (nowMyTurn && !wasMyTurn) {
        soundManager.playTurnStart();
      }

      if (state.phase === 'game_over' && prev?.phase !== 'game_over' && !state.isSpectator) {
        const me = state.players.find(p => p.id === myIdRef.current);
        const won = Boolean(me && state.winner === me.name && !state.isDraw);
        soundManager.playGameOver(won);
        setProfile(recordGameFinished(won));
      }

      prevGameStateRef.current = state;
      setGameState(state);
      const nextScreen = state.phase === 'waiting' ? 'waiting' : 'game';
      screenRef.current = nextScreen;
      setScreen(nextScreen);
      setInitializing(false);
    };

    const handleBattleResult = (result: BattleResultData) => {
      setBattleHistory(prev => [result, ...prev].slice(0, 30));
      setActiveBattleToast(result);
      if (result.winner === 'attacker') {
        soundManager.playVictory();
      } else if (result.winner === 'defender') {
        soundManager.playIntercept();
      } else if (result.winner === 'walkover') {
        soundManager.playSteal();
      } else {
        soundManager.playDraw();
      }
    };

    const handleReaction = (reaction: ReactionBroadcast) => {
      setFloatingReactions(prev => [...prev.slice(-6), reaction]);
      setTimeout(() => {
        setFloatingReactions(prev => prev.filter(r => r.id !== reaction.id));
      }, 2800);
    };

    const handlePongReply = ({ serverTs }: { clientTs: number; serverTs: number }) => {
      setServerOffsetMs(serverTs - Date.now());
    };

    const handleError = (msg: string) => {
      addToast(msg, 'error');
      if (screenRef.current === 'start') {
        clearSession();
        activeSessionRef.current = null;
        setInitializing(false);
      }
    };

    const handleConnectError = () => {
      addToast('サーバーへの接続に失敗しました。再接続を試みています...', 'error');
      if (screenRef.current === 'start') {
        setInitializing(false);
      }
    };

    socket.on('connect', handleConnect);
    socket.on('rooms_list', handleRoomsList);
    socket.on('room_joined', handleRoomJoined);
    socket.on('left_room', handleLeftRoom);
    socket.on('game_state', handleGameState);
    socket.on('battle_result', handleBattleResult);
    socket.on('reaction_received', handleReaction);
    socket.on('pong_reply', handlePongReply);
    socket.on('error', handleError);
    socket.on('connect_error', handleConnectError);

    return () => {
      socket.off('connect', handleConnect);
      socket.off('rooms_list', handleRoomsList);
      socket.off('room_joined', handleRoomJoined);
      socket.off('left_room', handleLeftRoom);
      socket.off('game_state', handleGameState);
      socket.off('battle_result', handleBattleResult);
      socket.off('reaction_received', handleReaction);
      socket.off('pong_reply', handlePongReply);
      socket.off('error', handleError);
      socket.off('connect_error', handleConnectError);
    };
  }, [addToast]);

  // 定期 Ping ハートビート
  useEffect(() => {
    const id = setInterval(() => {
      if (socket.connected) {
        socket.emit('ping_check', { clientTs: Date.now() });
      }
    }, 5000);
    return () => clearInterval(id);
  }, []);

  // 初回起動時: Discord Activity SDK 初期化 / 保存セッション自動復帰 / 公開ロビー取得
  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      const discordResult = await initDiscordActivity();
      if (cancelled) return;

      if (discordResult.isDiscord) {
        setIsDiscord(true);
        if (discordResult.error) {
          addToast(discordResult.error, 'info');
        }
        if (discordResult.session) {
          const session: SavedSession = {
            roomId: discordResult.session.roomId,
            playerName: discordResult.session.playerName,
            playerToken: discordResult.session.playerToken,
            avatarUrl: discordResult.session.avatarUrl,
            mode: 'chaos',
          };
          setStartDefaults({ name: session.playerName, room: session.roomId });
          joinWithSession(session);
          return;
        }
        if (discordResult.fallbackRoomId) {
          setStartDefaults(prev => ({ ...prev, room: discordResult.fallbackRoomId! }));
        }
        setInitializing(false);
        return;
      }

      if (!isLocalDemoMode) {
        const saved = loadSavedSession();
        if (saved) {
          setStartDefaults({ name: saved.playerName, room: saved.roomId });
          addToast(`ルーム「${saved.roomId}」へ自動復帰中...`, 'info');
          joinWithSession(saved);
          return;
        }
      }

      connectSocket();
      socket.emit('list_rooms');
      setInitializing(false);
    };

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [addToast, joinWithSession]);

  useEffect(() => {
    if (!activeBattleToast) return;
    const t = setTimeout(() => setActiveBattleToast(null), 6500);
    return () => clearTimeout(t);
  }, [activeBattleToast]);

  useEffect(() => {
    if (!summonBanner) return;
    const t = setTimeout(() => setSummonBanner(null), 2600);
    return () => clearTimeout(t);
  }, [summonBanner]);

  useEffect(() => {
    if (!hallOfFameBanner) return;
    const t = setTimeout(() => setHallOfFameBanner(null), 3400);
    return () => clearTimeout(t);
  }, [hallOfFameBanner]);

  const handleStart = ({ name, room, mode, isPublic, roomName }: {
    name: string;
    room: string;
    mode: GameMode;
    isPublic: boolean;
    roomName: string;
  }) => {
    soundManager.playSelect();
    const displayName = profile.activeTitle && profile.activeTitle !== '駆け出し召喚師'
      ? `${name}`
      : name;
    setStartDefaults({ name: displayName, room });
    joinWithSession({
      roomId: room,
      playerName: displayName,
      playerToken: getPlayerToken(),
      mode,
      isPublic,
      roomName,
    });
  };

  const handleSpectate = (name: string, room: string) => {
    soundManager.playSelect();
    joinWithSession({
      roomId: room,
      playerName: name,
      playerToken: getPlayerToken(),
      spectate: true,
    });
  };

  const handleToggleSeMute = useCallback(() => {
    const next = !soundManager.isSeMuted();
    soundManager.setSeMuted(next);
    setSeMuted(next);
  }, []);

  const handleToggleBgm = useCallback(() => {
    const next = !soundManager.isBgmEnabled();
    soundManager.setBgmEnabled(next);
    setBgmEnabled(next);
  }, []);

  const handleToggleTts = useCallback(() => {
    const next = !ttsManager.isEnabled();
    ttsManager.setEnabled(next);
    setTtsEnabled(next);
  }, []);

  const handleToggleLightMode = useCallback(() => {
    setLightMode(prev => {
      const next = !prev;
      setLightModeEnabled(next);
      return next;
    });
  }, []);

  const handleReady = () => { soundManager.playSelect(); socket.emit('ready'); };
  const handleUnready = () => { soundManager.playSelect(); socket.emit('unready'); };
  const handleLeaveRoom = useCallback(() => { soundManager.playSelect(); socket.emit('leave_room'); }, []);
  const handleRestart = useCallback(() => { soundManager.playSelect(); socket.emit('restart_game'); }, []);
  const handleCancelRestart = useCallback(() => { soundManager.playSelect(); socket.emit('cancel_restart_game'); }, []);
  const handleAddBot = useCallback((personality: BotPersonality) => {
    soundManager.playSelect();
    socket.emit('add_bot', { personality });
  }, []);
  const handleRemoveBot = useCallback((botId: string) => {
    soundManager.playSelect();
    socket.emit('remove_bot', { botId });
  }, []);
  const handleAddCustomCard = useCallback((data: {
    type: PartCard['type'];
    originName: string;
    partName: string;
    might: number;
    wisdom: number;
    description: string;
  }) => {
    soundManager.playSelect();
    socket.emit('add_custom_card', data);
  }, []);

  const handleSummon = useCallback((
    targetId: string,
    rightId: string,
    bodyId: string,
    leftId: string,
    equipmentId?: string | null,
    isBluff?: boolean,
    shout?: string
  ) => {
    socket.emit('summon', { targetId, rightId, bodyId, leftId, equipmentId, isBluff, shout });
  }, []);

  const handleIntercept = useCallback((
    rightId: string,
    bodyId: string,
    leftId: string,
    equipmentId?: string | null,
    isBluff?: boolean,
    shout?: string
  ) => {
    socket.emit('intercept', { rightId, bodyId, leftId, equipmentId, isBluff, shout });
  }, []);

  const handleForfeit = useCallback(() => socket.emit('forfeit_intercept'), []);
  const handleExchangeHand = useCallback((keepCardId: string | null) => {
    socket.emit('exchange_hand', { keepCardId });
  }, []);
  const handleStealPart = useCallback((cardId: string, equipImmediately?: boolean) => {
    socket.emit('steal_part', { cardId, equipImmediately });
  }, []);
  const handleTributeGrail = useCallback((discardCardId: string) => {
    socket.emit('tribute_grail', { discardCardId });
  }, []);
  const handleSetInterceptPreset = useCallback((preset: SummonPreset | null) => {
    socket.emit('set_intercept_preset', { preset });
  }, []);
  const handleSetNextTurnQueue = useCallback((queue: SummonPreset | null) => {
    socket.emit('set_next_turn_queue', { queue });
  }, []);
  const handleSubmitSimultaneous = useCallback((payload: {
    rightId?: string;
    bodyId?: string;
    leftId?: string;
    equipmentId?: string | null;
    shout?: string;
    exchangeKeepCardId?: string | null;
  }) => {
    socket.emit('submit_simultaneous', payload);
  }, []);
  const handlePlaceBet = useCallback((pick: 'attacker' | 'defender' | 'draw') => {
    socket.emit('place_bet', { pick });
  }, []);
  const handleSendReaction = useCallback((emoji: ReactionEmoji, targetChimera?: boolean) => {
    socket.emit('send_reaction', { emoji, targetChimera });
  }, []);

  return (
    <div className="relative">
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      {showSoloBoss && (
        <SoloBossModal
          onClose={() => setShowSoloBoss(false)}
          onCleared={() => setProfile(loadProfile())}
        />
      )}

      {showEncyclopedia && (
        <EncyclopediaModal
          onClose={() => setShowEncyclopedia(false)}
          onProfileChange={setProfile}
        />
      )}

      {initializing ? (
        <div className="min-h-screen bg-gray-950 text-white flex flex-col items-center justify-center gap-3 p-4">
          <div className="w-8 h-8 border-4 border-yellow-400 border-t-transparent rounded-full animate-spin" />
          <p className="text-gray-300 text-sm font-bold">
            {isDiscord ? 'Discord Activity を初期化中...' : 'セッションを確認・サーバーへ接続中...'}
          </p>
        </div>
      ) : screen === 'start' ? (
        <StartScreen
          key={`${startDefaults.name}-${startDefaults.room}`}
          initialName={startDefaults.name}
          initialRoom={startDefaults.room}
          isDiscord={isDiscord}
          publicRooms={publicRooms}
          profile={profile}
          onRefreshRooms={() => {
            connectSocket();
            socket.emit('list_rooms');
          }}
          onStart={handleStart}
          onSpectate={handleSpectate}
          onOpenSolo={() => setShowSoloBoss(true)}
          onOpenEncyclopedia={() => setShowEncyclopedia(true)}
        />
      ) : screen === 'waiting' && gameState ? (
        <WaitingRoom
          gameState={gameState}
          myId={myId}
          isDiscord={isDiscord}
          seMuted={seMuted}
          bgmEnabled={bgmEnabled}
          onToggleSeMute={handleToggleSeMute}
          onToggleBgm={handleToggleBgm}
          onAddBot={handleAddBot}
          onRemoveBot={handleRemoveBot}
          onAddCustomCard={handleAddCustomCard}
          onReady={handleReady}
          onUnready={handleUnready}
          onLeave={handleLeaveRoom}
        />
      ) : !gameState ? (
        <div className="min-h-screen bg-gray-950 text-white flex items-center justify-center">
          <p className="text-gray-400">サーバーへ接続中...</p>
        </div>
      ) : (
        <>
          {/* バトル結果トースト */}
          <AnimatePresence>
            {activeBattleToast && (
              <motion.div
                key={activeBattleToast.id ?? activeBattleToast.attackerChimera.name}
                initial={{ opacity: 0, y: 24, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 16, scale: 0.96 }}
                transition={{ duration: 0.22 }}
                onClick={() => setActiveBattleToast(null)}
                className="fixed bottom-4 right-4 z-50 bg-gray-900/95 border-2 border-yellow-500 rounded-xl p-4 shadow-2xl max-w-sm w-[92%] cursor-pointer backdrop-blur-sm"
              >
                <div className="flex justify-between items-center mb-1.5">
                  <span className="font-black text-yellow-400 text-sm">
                    ⚔️ バトル結果！
                    {activeBattleToast.breakdown && (
                      <span className="ml-1.5 text-[10px] font-bold text-yellow-200 bg-yellow-950/80 px-1.5 py-0.5 rounded">
                        {activeBattleToast.breakdown.grailName}
                      </span>
                    )}
                  </span>
                  <span className="text-[10px] text-gray-400">クリックで閉じる</span>
                </div>
                <div className="text-xs text-center font-bold text-white mb-1.5">
                  {activeBattleToast.attackerName}「{activeBattleToast.attackerChimera.name}」
                  {activeBattleToast.defenderChimera
                    ? ` VS ${activeBattleToast.defenderName}「${activeBattleToast.defenderChimera.name}」`
                    : ` → ${activeBattleToast.defenderName} 不戦敗`}
                </div>
                {activeBattleToast.breakdown &&
                  activeBattleToast.breakdown.attackerScore !== null &&
                  activeBattleToast.breakdown.defenderScore !== null && (
                    <div className="text-[11px] text-center font-black bg-gray-800 rounded px-2 py-1 mb-1.5 text-yellow-300">
                      判定スコア: {activeBattleToast.breakdown.attackerScore} vs{' '}
                      {activeBattleToast.breakdown.defenderScore}
                      {activeBattleToast.breakdown.nearMissDiff != null && (
                        <span className="ml-1.5 text-orange-300">
                          (🔥{activeBattleToast.breakdown.nearMissDiff}差!)
                        </span>
                      )}
                    </div>
                  )}
                <div className="flex flex-col gap-0.5">
                  {activeBattleToast.log.slice(-4).map((l, i) => (
                    <div key={i} className="text-xs text-gray-300 text-center">{l}</div>
                  ))}
                </div>
                <div className="mt-2 pt-1.5 border-t border-gray-800 flex justify-end">
                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      setActiveBattleToast(null);
                      setShowBattleHistory(true);
                    }}
                    className="text-[11px] font-bold text-yellow-300 hover:text-yellow-200 underline"
                  >
                    📋 履歴・詳細内訳を見る ({battleHistory.length}件)
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <GameBoard
            gameState={gameState}
            myId={myId}
            serverOffsetMs={serverOffsetMs}
            battleHistory={battleHistory}
            floatingReactions={floatingReactions}
            showBattleHistory={showBattleHistory}
            onOpenBattleHistory={() => setShowBattleHistory(true)}
            onCloseBattleHistory={() => setShowBattleHistory(false)}
            onOpenEncyclopedia={() => setShowEncyclopedia(true)}
            summonBanner={summonBanner}
            onDismissSummonBanner={() => setSummonBanner(null)}
            hallOfFameBanner={hallOfFameBanner}
            onDismissHallOfFameBanner={() => setHallOfFameBanner(null)}
            seMuted={seMuted}
            bgmEnabled={bgmEnabled}
            ttsEnabled={ttsEnabled}
            lightMode={lightMode}
            onToggleSeMute={handleToggleSeMute}
            onToggleBgm={handleToggleBgm}
            onToggleTts={handleToggleTts}
            onToggleLightMode={handleToggleLightMode}
            onSummon={handleSummon}
            onIntercept={handleIntercept}
            onForfeit={handleForfeit}
            onExchangeHand={handleExchangeHand}
            onStealPart={handleStealPart}
            onTributeGrail={handleTributeGrail}
            onSetInterceptPreset={handleSetInterceptPreset}
            onSetNextTurnQueue={handleSetNextTurnQueue}
            onSubmitSimultaneous={handleSubmitSimultaneous}
            onPlaceBet={handlePlaceBet}
            onSendReaction={handleSendReaction}
            onRestart={handleRestart}
            onCancelRestart={handleCancelRestart}
            onLeaveRoom={handleLeaveRoom}
          />
        </>
      )}
    </div>
  );
}

export default App;
