import { useState, useEffect, useCallback, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Eye, LogOut, Music, Plus, RefreshCw, Volume2, VolumeX } from 'lucide-react';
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
import GameIcon from './components/GameIcon';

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
// タイトル画面（木製ゲーム盤＋二面見開き魔導書・集会所台帳）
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
    <div className="min-h-screen tabletop-wood text-[#efe4ce] flex flex-col justify-between p-3 sm:p-6">
      <div className="max-w-5xl w-full mx-auto my-auto space-y-4">
        {/* 上部紋章ヘッダー＋三連キメラ実例プレビュー */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="baize-mat kenney-frame-ornate p-4 sm:p-6 text-center relative overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-xs">
            <span className="inline-flex items-center gap-1.5 bg-[#1b130c]/85 border border-[#8c6b32] text-[#ebd089] px-3 py-1 rounded-[3px] font-serif-jp font-bold">
              <GameIcon name="laurel" className="w-3.5 h-3.5" />
              <span>{isDiscord ? 'Discord Activity 接続' : `称号：${profile.activeTitle}`}</span>
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onOpenSolo}
                className="btn-wood text-xs font-serif-jp font-bold px-3 py-1.5 rounded-[3px] inline-flex items-center gap-1.5"
              >
                <GameIcon name="helm" className="w-3.5 h-3.5 text-[#ebd089]" />
                <span>日替わり討伐戦</span>
              </button>
              <button
                type="button"
                onClick={onOpenEncyclopedia}
                className="btn-wood text-xs font-serif-jp font-bold px-3 py-1.5 rounded-[3px] inline-flex items-center gap-1.5"
              >
                <GameIcon name="quill" className="w-3.5 h-3.5 text-[#ebd089]" />
                <span>偉人図鑑・戦績</span>
              </button>
            </div>
          </div>

          {/* タイトル銘板＆実例三連カード */}
          <div className="flex flex-col md:flex-row items-center justify-center gap-5 md:gap-8 py-1">
            {/* ミニ三連合体見本（織田・テ・イン） */}
            <div className="hidden sm:flex flex-col items-center shrink-0">
              <div className="parchment-card rounded-[2px] px-2.5 py-0.5 mb-1 border border-[#8f6e3d] text-[11px] font-brush text-[#1d1208]">
                織田・テ・イン
              </div>
              <div className="inline-flex border-2 border-[#c8a256] bg-[#0e0906] shadow-[0_8px_18px_rgba(0,0,0,0.75)] rounded-[2px] overflow-hidden">
                <div
                  className="w-[52px] h-[80px] border-r border-[#c8a256]/40"
                  style={{
                    backgroundImage: `url(${resolveAssetUrl('/images/nobunaga_base_1787219462694.jpg')})`,
                    backgroundSize: '300% 100%',
                    backgroundPosition: 'left center',
                  }}
                />
                <div
                  className="w-[52px] h-[80px] border-r border-[#c8a256]/40"
                  style={{
                    backgroundImage: `url(${resolveAssetUrl('/images/socrates_base_1787219326006.jpg')})`,
                    backgroundSize: '300% 100%',
                    backgroundPosition: 'center center',
                  }}
                />
                <div
                  className="w-[52px] h-[80px]"
                  style={{
                    backgroundImage: `url(${resolveAssetUrl('/images/einstein_base_1787219483254.jpg')})`,
                    backgroundSize: '300% 100%',
                    backgroundPosition: 'right center',
                  }}
                />
              </div>
            </div>

            <div className="text-center md:text-left max-w-lg">
              <div className="text-[11px] tracking-[0.28em] text-[#d6ba78] font-serif-jp mb-1">
                偉人錬成テーブルトップカードゲーム
              </div>
              <h1 className="text-3xl sm:text-5xl font-brush text-[#f5e6c4] tracking-wider drop-shadow-[0_3px_8px_rgba(0,0,0,0.85)]">
                キメラ偉人バトル
              </h1>
              <div className="kenney-divider-gold my-2 md:mx-0 mx-auto" />
              <p className="text-xs sm:text-sm font-serif-jp text-[#d8e2da] leading-relaxed">
                バラバラになった偉人の「右腕・胴体・左腕」を繋ぎ合わせ、聖杯の掟に従い全召喚士を打ち破れ。
              </p>
            </div>
          </div>
        </motion.div>

        {/* 下段：左（着席・卓作成フォーム） ／ 右（集会所台帳：公開卓一覧・試遊案内） */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.04 }}
            className="lg:col-span-7 wood-panel kenney-frame-gold p-5 flex flex-col justify-between"
          >
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#5c4424] pb-2">
                <h2 className="font-serif-jp font-extrabold text-base text-[#ebd089] flex items-center gap-2 whitespace-nowrap">
                  <GameIcon name="seal" className="w-4 h-4 text-[#c94a38]" />
                  <span>対局卓へ着席する</span>
                </h2>
                <span className="text-[11px] text-[#baa684] font-serif-jp">2〜4人用（自動人形対戦対応）</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="player-name-input" className="text-[#d6c5a5] text-xs font-serif-jp font-bold block mb-1">
                    召喚士名
                  </label>
                  <input
                    id="player-name-input"
                    className="w-full input-antique rounded-[3px] px-3 py-2 text-sm"
                    value={playerName}
                    onChange={e => setPlayerName(e.target.value)}
                    placeholder="名前を入力"
                  />
                </div>
                <div>
                  <label htmlFor="room-id-input" className="text-[#d6c5a5] text-xs font-serif-jp font-bold block mb-1">
                    卓の合言葉（ルームID）
                  </label>
                  <input
                    id="room-id-input"
                    className="w-full input-antique rounded-[3px] px-3 py-2 text-sm font-mono"
                    value={roomId}
                    onChange={e => setRoomId(e.target.value)}
                    placeholder="例: room-1"
                  />
                </div>
              </div>

              <div>
                <span className="text-[#d6c5a5] text-xs font-serif-jp font-bold block mb-1.5">
                  対局規定（ルール選択）
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'chaos', icon: 'grail' as const, title: 'カオスDX', desc: '歴史コンボ・因縁・変異聖杯' },
                      { id: 'standard', icon: 'swords' as const, title: '公式準拠', desc: '基本の勝ち抜き聖杯戦' },
                      { id: 'simultaneous', icon: 'hourglass' as const, title: '同時スピード', desc: '全員一斉召喚バトル' },
                    ] as const
                  ).map(opt => {
                    const active = mode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          soundManager.playSelect();
                          setMode(opt.id);
                        }}
                        className={`p-2.5 rounded-[4px] border text-left transition-colors cursor-pointer ${
                          active
                            ? 'parchment-card border-2 border-[#ebd089] text-[#1d1208]'
                            : 'bg-[#160f0a] border-[#523d22] text-[#d6c5a5] hover:border-[#9e7a38]'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-xs font-serif-jp font-extrabold">
                          <GameIcon
                            name={opt.icon}
                            className={`w-3.5 h-3.5 ${active ? 'text-[#7c221a]' : 'text-[#c8a256]'}`}
                          />
                          <span>{opt.title}</span>
                        </div>
                        <div className={`text-[10px] mt-1 ${active ? 'text-[#4f3a22]' : 'text-[#9e8e76]'}`}>
                          {opt.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {!isLocalDemoMode && (
                <div className="flex flex-wrap items-center justify-between gap-2 bg-[#160f0a] rounded-[3px] px-3 py-2 border border-[#4a361e]">
                  <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isPublic}
                      onChange={e => setIsPublic(e.target.checked)}
                    />
                    <span className="font-serif-jp font-bold text-[#e6d6b8]">集会所の公開卓一覧に掲示する</span>
                  </label>
                  {isPublic && (
                    <input
                      value={roomName}
                      onChange={e => setRoomName(e.target.value)}
                      placeholder="卓の看板名（任意）"
                      maxLength={28}
                      className="input-antique rounded-[3px] px-2.5 py-1 text-xs w-full sm:w-48"
                    />
                  )}
                </div>
              )}
            </div>

            <div className="pt-4">
              <button
                id="enter-room-button"
                type="button"
                onClick={() => onStart({ name: safeName, room: safeRoom, mode, isPublic, roomName })}
                className="w-full btn-brass font-serif-jp font-extrabold py-3 rounded-[4px] text-lg tracking-wider inline-flex items-center justify-center gap-2"
              >
                <GameIcon name="grail" className="w-5 h-5" />
                <span>卓へ入室する</span>
              </button>
              <p className="text-center text-[#9e8e76] text-[11px] font-serif-jp mt-2">
                待合席にて自動人形（CPU）を加えれば、お一人でもすぐに対局できます
              </p>
            </div>
          </motion.div>

          {/* 右：羊皮紙「召喚士集会所」台帳 */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.08 }}
            className="lg:col-span-5 parchment-panel kenney-frame-sepia p-5 flex flex-col justify-between"
          >
            {isLocalDemoMode ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-[#9e7d4b] pb-2">
                  <h2 className="font-serif-jp font-extrabold text-base text-[#21160d] flex items-center gap-1.5">
                    <GameIcon name="scroll" className="w-4 h-4 text-[#6e4920]" />
                    <span>試遊卓のご案内</span>
                  </h2>
                  <span className="text-[10px] font-bold bg-[#382713] text-[#f2dfae] px-2 py-0.5 rounded-[2px]">
                    ブラウザ単体動作
                  </span>
                </div>
                <div className="text-xs font-serif-jp text-[#2b1d11] space-y-2.5 leading-relaxed">
                  <p>
                    現在はブラウザ内エンジンで動作しているため、通信サーバー不要で<b>自動人形との2〜4人対局</b>および<b>日替わり討伐戦</b>をそのまま遊べます。
                  </p>
                  <div className="bg-[#e4d1ab]/75 border border-[#a88954] rounded-[3px] p-3 space-y-1.5 text-[11px]">
                    <div>・入室すると自動で対局相手が着席済みの状態で始まります（最大4人まで追加可）</div>
                    <div>・カオスDX（歴史シナジー・因縁・聖杯変異）や同時スピード戦もすべて体験可能</div>
                    <div>・召喚したキメラは図鑑への記録や版画風PNGカード保存に対応</div>
                  </div>
                  <p className="text-[10px] text-[#5c4630]">
                    ※友人同士での通信対戦を行う場合はバックエンドサーバー（server/）を起動して接続してください。
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col">
                <div className="flex items-center justify-between border-b border-[#9e7d4b] pb-2 mb-3">
                  <h2 className="font-serif-jp font-extrabold text-base text-[#21160d] flex items-center gap-1.5">
                    <GameIcon name="scroll" className="w-4 h-4 text-[#6e4920]" />
                    <span>召喚士集会所（公開卓）</span>
                  </h2>
                  <button
                    type="button"
                    onClick={onRefreshRooms}
                    className="btn-wood text-[11px] px-2.5 py-1 rounded-[3px] inline-flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>更新</span>
                  </button>
                </div>

                {publicRooms.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center text-center text-xs font-serif-jp text-[#5c4630] py-8 px-4 border border-dashed border-[#a88954] rounded-[3px]">
                    現在開かれている公開卓はありません。
                    <br />
                    左の帳面から新しい卓を立てるとここに掲示されます。
                  </div>
                ) : (
                  <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                    {publicRooms.map(r => (
                      <div
                        key={r.roomId}
                        className="bg-[#f8efe0]/80 border border-[#9e7d4b] rounded-[3px] p-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-serif-jp font-extrabold text-[#1d1208] truncate">
                            {r.roomName}
                          </div>
                          <div className="text-[11px] text-[#5c4630] flex gap-2.5 mt-0.5">
                            <span>{r.mode === 'chaos' ? 'カオスDX' : r.mode === 'simultaneous' ? '同時戦' : '公式準拠'}</span>
                            <span className="font-num">
                              {r.playerCount}/{r.maxPlayers}名
                            </span>
                            <span>{r.phase === 'waiting' ? '募集中' : '対局中'}</span>
                          </div>
                        </div>
                        <div className="flex gap-1.5 shrink-0">
                          {r.phase === 'waiting' && r.playerCount < r.maxPlayers && (
                            <button
                              type="button"
                              onClick={() =>
                                onStart({
                                  name: safeName,
                                  room: r.roomId,
                                  mode: r.mode,
                                  isPublic: true,
                                  roomName: r.roomName,
                                })
                              }
                              className="btn-brass text-xs font-bold px-2.5 py-1 rounded-[3px]"
                            >
                              着席
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onSpectate(safeName, r.roomId)}
                            className="btn-wood text-xs font-bold px-2.5 py-1 rounded-[3px] inline-flex items-center gap-1"
                          >
                            <Eye className="w-3 h-3" />
                            <span>観戦</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="pt-3 mt-3 border-t border-[#bfa477] text-[10px] text-[#5c4630] text-center">
              UI Borders: Kenney (CC0) · Ribbons: Free Game UI Assets (CC0) · Icons: Game-icons.net (CC BY 3.0)
            </div>
          </motion.div>
        </div>
      </div>
    </div>
  );
}

// -------------------------------------------------------
// 待合席画面（4席対局卓・自動人形召喚・特注パーツ鍛造）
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
  const seatLabels = ['第一席', '第二席', '第三席', '第四席'];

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
    <div className="min-h-screen tabletop-wood text-[#efe4ce] flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        className="wood-panel kenney-frame-ornate p-5 sm:p-7 max-w-2xl w-full"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-[#5c4424]">
          <span className="text-xs font-serif-jp font-bold text-[#ebd089] flex items-center gap-1.5">
            <GameIcon name="grail" className="w-4 h-4" />
            <span>
              {isDiscord
                ? 'Discord Activity 対局卓'
                : `規定：${gameState.mode === 'chaos' ? 'カオスDX' : gameState.mode === 'simultaneous' ? '同時スピード' : '公式準拠'}`}
            </span>
          </span>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleSeMute}
              className={`btn-wood text-xs px-2.5 py-1 rounded-[3px] inline-flex items-center gap-1 ${seMuted ? 'opacity-55' : 'text-[#ebd089]'}`}
            >
              {seMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              <span>効果音</span>
            </button>
            <button
              type="button"
              onClick={onToggleBgm}
              className={`btn-wood text-xs px-2.5 py-1 rounded-[3px] inline-flex items-center gap-1 ${bgmEnabled ? 'text-[#ebd089]' : 'opacity-55'}`}
            >
              <Music className="w-3.5 h-3.5" />
              <span>音楽</span>
            </button>
          </div>
        </div>

        <div className="text-center mb-4">
          <h2 className="text-2xl font-brush text-[#f5e6c4]">
            対局卓：{gameState.roomName || gameState.roomId}
          </h2>
          <p className="text-xs text-[#c7b392] mt-1 font-serif-jp">
            合言葉 <span className="font-mono text-[#ebd089]">{gameState.roomId}</span> ／ 着席{' '}
            <b className="font-num">{gameState.players.length}/4</b>名 ／ 先に{' '}
            <b className="text-[#ebd089]">{winTarget}体</b> 殿堂入りで優勝
            {(gameState.customCardsCount ?? 0) > 0 && ` ／ 特注カード ${gameState.customCardsCount}枚投入済`}
          </p>
        </div>

        {/* 4席の席次グリッド */}
        <div className="baize-mat rounded-[5px] p-3.5 mb-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {seatLabels.map((seatTitle, idx) => {
            const p = gameState.players[idx];
            if (p) {
              return (
                <div
                  key={p.id}
                  className="parchment-card rounded-[4px] p-3 border border-[#8f6e3d] flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-[10px] text-[#6e5638] font-serif-jp font-bold">{seatTitle}</div>
                    <div className="font-serif-jp font-extrabold text-sm text-[#1d1208] flex items-center gap-1.5 mt-0.5">
                      {p.avatarUrl && (
                        <img
                          src={p.avatarUrl}
                          alt={p.name}
                          className="w-5 h-5 rounded-full object-cover border border-[#7c5d27]"
                        />
                      )}
                      <span className="truncate">{p.name}</span>
                      {p.id === myId && <span className="text-[10px] text-[#78221a] shrink-0">（あなた）</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {p.ready ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-[#7c221a] text-[#fbf2e1] px-2 py-0.5 rounded-[2px]">
                        <GameIcon name="seal" className="w-3 h-3" />
                        <span>準備完了</span>
                      </span>
                    ) : (
                      <span className="text-[11px] text-[#6e5638] font-serif-jp">支度中</span>
                    )}
                    {p.isBot && !gameState.isSpectator && (
                      <button
                        type="button"
                        onClick={() => onRemoveBot(p.id)}
                        className="btn-wood text-[10px] px-2 py-0.5 rounded-[2px]"
                      >
                        離席
                      </button>
                    )}
                  </div>
                </div>
              );
            }
            return (
              <div
                key={seatTitle}
                className="rounded-[4px] p-3 border border-dashed border-[#c8a256]/40 bg-[#0d1912]/55 flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between text-xs text-[#9fb0a3] font-serif-jp">
                  <span>{seatTitle}</span>
                  <span>空席</span>
                </div>
                {!gameState.isSpectator && idx === gameState.players.length ? (
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={() => onAddBot('brawn')}
                      className="btn-wood text-[10px] font-bold px-2 py-1 rounded-[2px] inline-flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3 text-[#df6859]" />
                      <span>剛腕人形</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onAddBot('wisdom')}
                      className="btn-wood text-[10px] font-bold px-2 py-1 rounded-[2px] inline-flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3 text-[#6fa8dc]" />
                      <span>知略人形</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onAddBot('chaos')}
                      className="btn-wood text-[10px] font-bold px-2 py-1 rounded-[2px] inline-flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3 text-[#ebd089]" />
                      <span>混沌人形</span>
                    </button>
                  </div>
                ) : (
                  <div className="text-[10px] text-[#6c7d70] font-serif-jp">召喚士の入室を待っています</div>
                )}
              </div>
            );
          })}
        </div>

        {/* 特注パーツ鍛造フォーム */}
        {!gameState.isSpectator && (
          <div className="mb-4">
            <button
              type="button"
              onClick={() => setShowCustomForm(v => !v)}
              className="text-xs font-serif-jp font-bold text-[#d8b76c] hover:text-[#f5ebd6] underline cursor-pointer inline-flex items-center gap-1.5"
            >
              <GameIcon name="quill" className="w-3.5 h-3.5" />
              <span>{showCustomForm ? '特注パーツ鍛造帳を閉じる' : 'オリジナル部位カードを山札へ鍛造投入する'}</span>
            </button>
            {showCustomForm && (
              <div className="mt-2 parchment-panel rounded-[4px] p-3 grid grid-cols-2 gap-2 text-xs">
                <select
                  value={cType}
                  onChange={e => setCType(e.target.value as PartCard['type'])}
                  className="input-parchment rounded-[3px] p-1.5 font-bold"
                >
                  <option value="right_arm">◁ 右腕パーツ</option>
                  <option value="body">◇ 胴体パーツ</option>
                  <option value="left_arm">▷ 左腕パーツ</option>
                </select>
                <input
                  value={cOrigin}
                  onChange={e => setCOrigin(e.target.value)}
                  placeholder="人物名（例: 部長）"
                  className="input-parchment rounded-[3px] p-1.5"
                />
                <input
                  value={cPartName}
                  onChange={e => setCPartName(e.target.value)}
                  placeholder="接続部位名（例: ・部・）"
                  className="input-parchment rounded-[3px] p-1.5 col-span-2"
                />
                <label className="flex items-center gap-1.5 font-bold text-[#7c221a]">
                  <span>武力:</span>
                  <input
                    type="number"
                    min={0}
                    max={1300}
                    step={100}
                    value={cMight}
                    onChange={e => setCMight(Number(e.target.value))}
                    className="input-parchment rounded-[3px] p-1 w-20 font-num"
                  />
                </label>
                <label className="flex items-center gap-1.5 font-bold text-[#1c4469]">
                  <span>知力:</span>
                  <input
                    type="number"
                    min={0}
                    max={1300}
                    step={100}
                    value={cWisdom}
                    onChange={e => setCWisdom(Number(e.target.value))}
                    className="input-parchment rounded-[3px] p-1 w-20 font-num"
                  />
                </label>
                <input
                  value={cDesc}
                  onChange={e => setCDesc(e.target.value)}
                  placeholder="解説文の断片（例: 徹夜明けに珈琲を飲み干し、）"
                  className="input-parchment rounded-[3px] p-1.5 col-span-2"
                />
                <button
                  type="button"
                  onClick={handleSubmitCustom}
                  className="col-span-2 btn-crimson font-serif-jp font-bold py-1.5 rounded-[3px]"
                >
                  この部位カードを山札に加える
                </button>
              </div>
            )}
          </div>
        )}

        {/* 準備完了 / 退室アクション */}
        <div className="flex flex-col gap-2">
          {gameState.isSpectator ? (
            <p className="text-center text-[#d2e7f5] font-serif-jp font-bold py-2.5 text-sm bg-[#162733] border border-[#4c7591] rounded-[4px]">
              観戦席にて開局を待っています…
            </p>
          ) : !me?.ready ? (
            <button
              type="button"
              onClick={onReady}
              className="w-full btn-brass font-serif-jp font-extrabold py-3 rounded-[4px] text-lg inline-flex items-center justify-center gap-2"
            >
              <GameIcon name="seal" className="w-5 h-5 text-[#7c221a]" />
              <span>準備完了（封蝋を押す）</span>
            </button>
          ) : (
            <>
              <p className="text-center text-[#ebd089] font-serif-jp font-bold py-1 text-sm inline-flex items-center justify-center gap-1.5">
                <Check className="w-4 h-4" />
                <span>全召喚士の準備完了を待っています…</span>
              </p>
              <button
                type="button"
                onClick={onUnready}
                className="w-full btn-wood font-bold py-2 rounded-[4px] text-xs"
              >
                準備完了を取り消す
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onLeave}
            className="w-full btn-wood font-bold py-2 rounded-[4px] text-xs text-[#cbb894] inline-flex items-center justify-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{gameState.isSpectator ? '観戦をやめて戻る' : '卓から退席する'}</span>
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
        <div className="min-h-screen tabletop-wood text-[#efe4ce] flex flex-col items-center justify-center gap-3 p-4">
          <div className="w-8 h-8 border-2 border-[#ebd089] border-t-transparent rounded-full animate-spin" />
          <p className="text-[#d6c5a5] text-sm font-serif-jp font-bold">
            {isDiscord ? 'Discord Activity を初期化中…' : '対局卓を準備しています…'}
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
        <div className="min-h-screen tabletop-wood text-[#efe4ce] flex items-center justify-center">
          <p className="text-[#c7b392] font-serif-jp">対局卓へ接続しています…</p>
        </div>
      ) : (
        <>
          {/* 決闘結果羊皮紙通知 */}
          <AnimatePresence>
            {activeBattleToast && (
              <motion.div
                key={activeBattleToast.id ?? activeBattleToast.attackerChimera.name}
                initial={{ opacity: 0, y: 20, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 14, scale: 0.96 }}
                transition={{ duration: 0.22 }}
                onClick={() => setActiveBattleToast(null)}
                className="fixed bottom-4 right-4 z-50 parchment-panel kenney-frame-sepia p-4 max-w-sm w-[92%] cursor-pointer"
              >
                <div className="flex justify-between items-center mb-1.5 border-b border-[#9e7d4b] pb-1">
                  <span className="font-serif-jp font-extrabold text-[#78221a] text-sm inline-flex items-center gap-1.5">
                    <GameIcon name="swords" className="w-4 h-4" />
                    <span>決闘判定</span>
                    {activeBattleToast.breakdown && (
                      <span className="ml-1 text-[10px] font-bold text-[#fbf2e1] bg-[#5c3e1d] px-1.5 py-0.5 rounded-[2px]">
                        {activeBattleToast.breakdown.grailName}
                      </span>
                    )}
                  </span>
                  <span className="text-[10px] text-[#6e5638]">押して閉じる</span>
                </div>
                <div className="text-xs text-center font-serif-jp font-extrabold text-[#1d1208] mb-1.5">
                  {activeBattleToast.attackerName}「{activeBattleToast.attackerChimera.name}」
                  {activeBattleToast.defenderChimera
                    ? ` 対 ${activeBattleToast.defenderName}「${activeBattleToast.defenderChimera.name}」`
                    : ` → ${activeBattleToast.defenderName} 不戦敗`}
                </div>
                {activeBattleToast.breakdown &&
                  activeBattleToast.breakdown.attackerScore !== null &&
                  activeBattleToast.breakdown.defenderScore !== null && (
                    <div className="text-[11px] text-center font-bold bg-[#23180e] text-[#ebd089] rounded-[3px] px-2 py-1 mb-1.5 font-num">
                      判定値：{activeBattleToast.breakdown.attackerScore} vs{' '}
                      {activeBattleToast.breakdown.defenderScore}
                      {activeBattleToast.breakdown.nearMissDiff != null && (
                        <span className="ml-1.5 text-[#f0a89c]">
                          （{activeBattleToast.breakdown.nearMissDiff}差）
                        </span>
                      )}
                    </div>
                  )}
                <div className="flex flex-col gap-0.5 font-serif-jp">
                  {activeBattleToast.log.slice(-4).map((l, i) => (
                    <div key={i} className="text-xs text-[#2b1d11] text-center">
                      {l}
                    </div>
                  ))}
                </div>
                <div className="mt-2 pt-1.5 border-t border-[#bfa477] flex justify-end">
                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      setActiveBattleToast(null);
                      setShowBattleHistory(true);
                    }}
                    className="text-[11px] font-serif-jp font-bold text-[#78221a] hover:underline"
                  >
                    詳細な計算内訳を見る ({battleHistory.length}件)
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
