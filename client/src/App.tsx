import { useState, useEffect, useCallback, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { socket, connectSocket } from './lib/socket';
import { initDiscordActivity } from './lib/discord';
import { soundManager } from './lib/sound';
import type { PublicGameState, BattleResultData, Chimera } from './types';
import GameBoard from './components/GameBoard';
import ToastContainer, { type ToastItem } from './components/ToastContainer';

const TOKEN_STORAGE_KEY = 'socratesla_player_token';
const SESSION_STORAGE_KEY = 'socratesla_session';

interface SavedSession {
  roomId: string;
  playerName: string;
  playerToken: string;
  avatarUrl?: string;
}

// 再接続用トークンを取得/生成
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
// スタート画面
// -------------------------------------------------------
function StartScreen({
  initialName,
  initialRoom,
  isDiscord,
  onStart,
}: {
  initialName: string;
  initialRoom: string;
  isDiscord: boolean;
  onStart: (name: string, room: string) => void;
}) {
  const [playerName, setPlayerName] = useState(initialName);
  const [roomId, setRoomId] = useState(initialRoom);

  return (
    <div className="min-h-screen bg-gray-950 text-white flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-gray-800 rounded-2xl p-8 border-4 border-yellow-600 max-w-md w-full shadow-2xl"
      >
        {isDiscord && (
          <div className="text-center mb-3">
            <span className="inline-block text-xs font-bold bg-indigo-900/80 border border-indigo-500 text-indigo-200 px-3 py-0.5 rounded-full">
              Discord Activity
            </span>
          </div>
        )}
        <h1 className="text-3xl sm:text-4xl font-black text-center text-yellow-400 mb-2">
          キメラ偉人バトル
        </h1>
        <p className="text-center text-gray-300 text-sm mb-8">
          歴史上の偉人のパーツを合体させて戦わせよう！
        </p>
        <div className="flex flex-col gap-4">
          <div>
            <label className="text-gray-300 text-sm font-bold block mb-1">プレイヤー名</label>
            <input
              className="w-full bg-gray-700 text-white rounded-lg p-2.5 border border-gray-600 focus:border-yellow-500 focus:outline-none"
              value={playerName}
              onChange={e => setPlayerName(e.target.value)}
              placeholder="名前を入力"
            />
          </div>
          <div>
            <label className="text-gray-300 text-sm font-bold block mb-1">ルームID（合言葉）</label>
            <input
              className="w-full bg-gray-700 text-white rounded-lg p-2.5 border border-gray-600 focus:border-yellow-500 focus:outline-none"
              value={roomId}
              onChange={e => setRoomId(e.target.value)}
              placeholder="例: room-1"
            />
          </div>
          <button
            onClick={() => onStart(playerName.trim() || 'プレイヤー', roomId.trim() || 'room-1')}
            className="w-full bg-yellow-500 hover:bg-yellow-400 text-black font-black py-3 rounded-xl text-xl mt-2 transition-colors"
          >
            入室する！
          </button>
        </div>
        <p className="text-center text-gray-400 text-xs mt-5">
          同じルームIDを入力した2〜4人で対戦できます
        </p>
      </motion.div>
    </div>
  );
}

// -------------------------------------------------------
// 待合室画面
// -------------------------------------------------------
function WaitingRoom({
  gameState,
  myId,
  isDiscord,
  seMuted,
  bgmEnabled,
  onToggleSeMute,
  onToggleBgm,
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
  onReady: () => void;
  onUnready: () => void;
  onLeave: () => void;
}) {
  const me = gameState.players.find(p => p.id === myId);
  const winTarget = gameState.players.length <= 2 ? 3 : 2;

  return (
    <div className="min-h-screen bg-gray-950 text-white flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        className="bg-gray-800 rounded-2xl p-8 border-4 border-blue-600 max-w-md w-full shadow-2xl"
      >
        <div className="flex items-center justify-between mb-2">
          {isDiscord ? (
            <span className="text-[11px] font-bold bg-indigo-900/80 border border-indigo-500 text-indigo-200 px-2.5 py-0.5 rounded-full">
              Discord Activity 連携中
            </span>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-1.5">
            <button
              onClick={onToggleSeMute}
              className={`text-xs px-2 py-1 rounded ${seMuted ? 'bg-gray-700 text-gray-400' : 'bg-emerald-900/70 text-emerald-200'}`}
              title="効果音切替"
            >
              {seMuted ? '🔇 SE' : '🔊 SE'}
            </button>
            <button
              onClick={onToggleBgm}
              className={`text-xs px-2 py-1 rounded ${bgmEnabled ? 'bg-indigo-800 text-indigo-100' : 'bg-gray-700 text-gray-400'}`}
              title="BGM切替"
            >
              🎵 BGM
            </button>
          </div>
        </div>

        <h2 className="text-2xl font-black text-center text-blue-400 mb-2">
          ルーム: {gameState.roomId}
        </h2>
        <p className="text-center text-gray-300 text-sm mb-1">
          {gameState.players.length}/4人 参加中（2人以上で開始可能）
        </p>
        <p className="text-center text-yellow-400 text-xs mb-6">
          現在の人数での勝利条件: 先に {winTarget}体 殿堂入りで優勝
        </p>

        <div className="flex flex-col gap-2 mb-6">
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
              <span className={p.ready ? 'text-green-400 text-sm font-bold flex-shrink-0' : 'text-gray-400 text-sm flex-shrink-0'}>
                {p.ready ? '✅ 準備完了' : '⏳ 待機中'}
              </span>
            </div>
          ))}
        </div>

        <div className="flex flex-col gap-2">
          {!me?.ready ? (
            <button
              onClick={onReady}
              className="w-full bg-green-500 hover:bg-green-400 text-black font-black py-3 rounded-xl text-xl transition-colors"
            >
              準備完了！
            </button>
          ) : (
            <>
              <p className="text-center text-green-400 font-bold py-1">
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
            ルームから退出する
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
  const [battleHistory, setBattleHistory] = useState<BattleResultData[]>([]);
  const [activeBattleToast, setActiveBattleToast] = useState<BattleResultData | null>(null);
  const [showBattleHistory, setShowBattleHistory] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [initializing, setInitializing] = useState(true);
  const [isDiscord, setIsDiscord] = useState(false);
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

  const myIdRef = useRef<string>('');
  const screenRef = useRef<'start' | 'waiting' | 'game'>('start');
  const activeSessionRef = useRef<SavedSession | null>(null);
  const prevGameStateRef = useRef<PublicGameState | null>(null);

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
    });
  }, []);

  // Socket イベント購読
  useEffect(() => {
    const handleConnect = () => {
      // 通信切断からの自動再接続時、ルーム参加中であれば自動で join_room を再送
      if (activeSessionRef.current && screenRef.current !== 'start') {
        socket.emit('join_room', {
          roomId: activeSessionRef.current.roomId,
          playerName: activeSessionRef.current.playerName,
          playerToken: activeSessionRef.current.playerToken,
          avatarUrl: activeSessionRef.current.avatarUrl,
        });
      }
    };

    const handleRoomJoined = ({ playerId }: { roomId: string; playerId: string }) => {
      myIdRef.current = playerId;
      setMyId(playerId);
      setInitializing(false);
      if (activeSessionRef.current) {
        saveSession(activeSessionRef.current);
      }
      if (screenRef.current === 'start') {
        screenRef.current = 'waiting';
        setScreen('waiting');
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
    };

    const handleGameState = (state: PublicGameState) => {
      const prev = prevGameStateRef.current;

      // 新規試合・再戦開始時は履歴をクリア
      if (
        state.phase === 'player_action' &&
        (prev?.phase === 'waiting' || prev?.phase === 'game_over')
      ) {
        setBattleHistory([]);
        setActiveBattleToast(null);
      }

      // 召喚口上カットイン検知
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
          soundManager.playSummon();
        }
      }

      // 殿堂入り達成検知
      if (prev) {
        for (const p of state.players) {
          const prevPlayer = prev.players.find(pp => pp.id === p.id || pp.name === p.name);
          if (prevPlayer && p.hallOfFame.length > prevPlayer.hallOfFame.length) {
            const latest = p.hallOfFame[p.hallOfFame.length - 1];
            if (latest) {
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

      // 自分のターン開始SE
      const nowMyTurn = state.phase === 'player_action' && state.turnPlayerId === myIdRef.current;
      const wasMyTurn = prev?.phase === 'player_action' && prev.turnPlayerId === myIdRef.current;
      if (nowMyTurn && !wasMyTurn) {
        soundManager.playTurnStart();
      }

      // ゲーム終了SE
      if (state.phase === 'game_over' && prev?.phase !== 'game_over') {
        const me = state.players.find(p => p.id === myIdRef.current);
        soundManager.playGameOver(Boolean(me && state.winner === me.name && !state.isDraw));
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

    const handleError = (msg: string) => {
      addToast(msg, 'error');
      // 自動復帰・入室中に失敗した場合は保存セッションをクリアしてスタート画面へ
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
    socket.on('room_joined', handleRoomJoined);
    socket.on('left_room', handleLeftRoom);
    socket.on('game_state', handleGameState);
    socket.on('battle_result', handleBattleResult);
    socket.on('error', handleError);
    socket.on('connect_error', handleConnectError);

    return () => {
      socket.off('connect', handleConnect);
      socket.off('room_joined', handleRoomJoined);
      socket.off('left_room', handleLeftRoom);
      socket.off('game_state', handleGameState);
      socket.off('battle_result', handleBattleResult);
      socket.off('error', handleError);
      socket.off('connect_error', handleConnectError);
    };
  }, [addToast]);

  // 初回起動時: Discord Activity SDK 初期化 または sessionStorage からの自動再入室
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

      const saved = loadSavedSession();
      if (saved) {
        setStartDefaults({ name: saved.playerName, room: saved.roomId });
        addToast(`ルーム「${saved.roomId}」へ自動復帰中...`, 'info');
        joinWithSession(saved);
        return;
      }

      setInitializing(false);
    };

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [addToast, joinWithSession]);

  // バトル結果トースト自動消去タイマー（履歴モーダルには残る）
  useEffect(() => {
    if (!activeBattleToast) return;
    const t = setTimeout(() => setActiveBattleToast(null), 6500);
    return () => clearTimeout(t);
  }, [activeBattleToast]);

  // 召喚口上バナー自動消去タイマー
  useEffect(() => {
    if (!summonBanner) return;
    const t = setTimeout(() => setSummonBanner(null), 2600);
    return () => clearTimeout(t);
  }, [summonBanner]);

  // 殿堂入りバナー自動消去タイマー
  useEffect(() => {
    if (!hallOfFameBanner) return;
    const t = setTimeout(() => setHallOfFameBanner(null), 3400);
    return () => clearTimeout(t);
  }, [hallOfFameBanner]);

  const handleStart = (name: string, room: string) => {
    soundManager.playSelect();
    setStartDefaults({ name, room });
    joinWithSession({
      roomId: room,
      playerName: name,
      playerToken: getPlayerToken(),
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

  const handleReady = () => {
    soundManager.playSelect();
    socket.emit('ready');
  };
  const handleUnready = () => {
    soundManager.playSelect();
    socket.emit('unready');
  };
  const handleLeaveRoom = useCallback(() => {
    soundManager.playSelect();
    socket.emit('leave_room');
  }, []);
  const handleRestart = useCallback(() => {
    soundManager.playSelect();
    socket.emit('restart_game');
  }, []);
  const handleCancelRestart = useCallback(() => {
    soundManager.playSelect();
    socket.emit('cancel_restart_game');
  }, []);

  const handleSummon = useCallback((
    targetId: string,
    rightId: string,
    bodyId: string,
    leftId: string,
    equipmentId?: string | null
  ) => {
    socket.emit('summon', { targetId, rightId, bodyId, leftId, equipmentId });
  }, []);

  const handleIntercept = useCallback((
    rightId: string,
    bodyId: string,
    leftId: string,
    equipmentId?: string | null
  ) => {
    socket.emit('intercept', { rightId, bodyId, leftId, equipmentId });
  }, []);

  const handleForfeit = useCallback(() => socket.emit('forfeit_intercept'), []);
  const handleExchangeHand = useCallback((keepCardId: string | null) => {
    socket.emit('exchange_hand', { keepCardId });
  }, []);
  const handleStealPart = useCallback((cardId: string) => {
    socket.emit('steal_part', { cardId });
  }, []);

  return (
    <div className="relative">
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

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
          onStart={handleStart}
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
          {/* バトル結果オーバーレイ（連戦時も履歴モーダルから全件閲覧可能） */}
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
                    </div>
                  )}
                <div className="flex flex-col gap-0.5">
                  {activeBattleToast.log.map((l, i) => (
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
            battleHistory={battleHistory}
            showBattleHistory={showBattleHistory}
            onOpenBattleHistory={() => setShowBattleHistory(true)}
            onCloseBattleHistory={() => setShowBattleHistory(false)}
            summonBanner={summonBanner}
            onDismissSummonBanner={() => setSummonBanner(null)}
            hallOfFameBanner={hallOfFameBanner}
            onDismissHallOfFameBanner={() => setHallOfFameBanner(null)}
            seMuted={seMuted}
            bgmEnabled={bgmEnabled}
            onToggleSeMute={handleToggleSeMute}
            onToggleBgm={handleToggleBgm}
            onSummon={handleSummon}
            onIntercept={handleIntercept}
            onForfeit={handleForfeit}
            onExchangeHand={handleExchangeHand}
            onStealPart={handleStealPart}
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
