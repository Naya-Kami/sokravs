import { useState, useEffect, useCallback } from 'react';
import { socket, connectSocket } from './lib/socket';
import type { PublicGameState, BattleResultData } from './types';
import GameBoard from './components/GameBoard';

// 再接続用トークンを取得/生成
function getPlayerToken(): string {
  const key = 'socratesla_player_token';
  let token = sessionStorage.getItem(key);
  if (!token) {
    token = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(key, token);
  }
  return token;
}

// -------------------------------------------------------
// スタート画面
// -------------------------------------------------------
function StartScreen({ onStart }: { onStart: (name: string, room: string) => void }) {
  const [playerName, setPlayerName] = useState('プレイヤー1');
  const [roomId, setRoomId] = useState('room-1');

  return (
    <div className="min-h-screen bg-gray-950 text-white flex items-center justify-center p-4">
      <div className="bg-gray-800 rounded-2xl p-8 border-4 border-yellow-600 max-w-md w-full shadow-2xl">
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
      </div>
    </div>
  );
}

// -------------------------------------------------------
// 待合室画面
// -------------------------------------------------------
function WaitingRoom({
  gameState,
  myId,
  onReady,
  onUnready,
  onLeave,
}: {
  gameState: PublicGameState;
  myId: string;
  onReady: () => void;
  onUnready: () => void;
  onLeave: () => void;
}) {
  const me = gameState.players.find(p => p.id === myId);
  const winTarget = gameState.players.length <= 2 ? 3 : 2;

  return (
    <div className="min-h-screen bg-gray-950 text-white flex items-center justify-center p-4">
      <div className="bg-gray-800 rounded-2xl p-8 border-4 border-blue-600 max-w-md w-full shadow-2xl">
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
            <div key={p.id} className="flex justify-between items-center bg-gray-700 p-3 rounded-lg">
              <span className="font-bold">
                {p.name} {p.id === myId ? <span className="text-yellow-300 text-xs">(あなた)</span> : ''}
              </span>
              <span className={p.ready ? 'text-green-400 text-sm font-bold' : 'text-gray-400 text-sm'}>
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
      </div>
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
  const [battleResult, setBattleResult] = useState<BattleResultData | null>(null);

  useEffect(() => {
    socket.on('room_joined', ({ playerId }) => {
      setMyId(playerId);
      setScreen('waiting');
    });

    socket.on('left_room', () => {
      setGameState(null);
      setBattleResult(null);
      setScreen('start');
    });

    socket.on('game_state', state => {
      setGameState(state);
      if (state.phase === 'waiting') {
        setScreen('waiting');
      } else {
        setScreen('game');
      }
    });

    socket.on('battle_result', result => {
      setBattleResult(result);
    });

    socket.on('error', msg => alert(`エラー: ${msg}`));

    return () => {
      socket.off('room_joined');
      socket.off('left_room');
      socket.off('game_state');
      socket.off('battle_result');
      socket.off('error');
    };
  }, []);

  // バトル結果表示の自動消去タイマー
  useEffect(() => {
    if (!battleResult) return;
    const t = setTimeout(() => setBattleResult(null), 6000);
    return () => clearTimeout(t);
  }, [battleResult]);

  const handleStart = (name: string, room: string) => {
    connectSocket();
    socket.emit('join_room', {
      roomId: room,
      playerName: name,
      playerToken: getPlayerToken(),
    });
  };

  const handleReady = () => socket.emit('ready');
  const handleUnready = () => socket.emit('unready');
  const handleLeaveRoom = useCallback(() => socket.emit('leave_room'), []);
  const handleRestart = useCallback(() => socket.emit('restart_game'), []);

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

  if (screen === 'start') return <StartScreen onStart={handleStart} />;

  if (screen === 'waiting' && gameState) {
    return (
      <WaitingRoom
        gameState={gameState}
        myId={myId}
        onReady={handleReady}
        onUnready={handleUnready}
        onLeave={handleLeaveRoom}
      />
    );
  }

  if (!gameState) {
    return (
      <div className="min-h-screen bg-gray-950 text-white flex items-center justify-center">
        <p className="text-gray-400">サーバーへ接続中...</p>
      </div>
    );
  }

  return (
    <div className="relative">
      {/* バトル結果オーバーレイ */}
      {battleResult && (
        <div
          onClick={() => setBattleResult(null)}
          className="fixed bottom-4 right-4 z-50 bg-gray-900/95 border-2 border-yellow-500 rounded-xl p-4 shadow-2xl max-w-sm w-[92%] cursor-pointer"
        >
          <div className="flex justify-between items-center mb-2">
            <span className="font-black text-yellow-400 text-sm">⚔️ バトル結果！</span>
            <span className="text-[10px] text-gray-400">クリックで閉じる</span>
          </div>
          <div className="text-xs text-center font-bold text-white mb-2">
            {battleResult.attackerName}「{battleResult.attackerChimera.name}」
            {battleResult.defenderChimera
              ? ` VS ${battleResult.defenderName}「${battleResult.defenderChimera.name}」`
              : ` → ${battleResult.defenderName} 不戦敗`}
          </div>
          <div className="flex flex-col gap-0.5">
            {battleResult.log.map((l, i) => (
              <div key={i} className="text-xs text-gray-300 text-center">{l}</div>
            ))}
          </div>
        </div>
      )}

      <GameBoard
        gameState={gameState}
        myId={myId}
        onSummon={handleSummon}
        onIntercept={handleIntercept}
        onForfeit={handleForfeit}
        onExchangeHand={handleExchangeHand}
        onStealPart={handleStealPart}
        onRestart={handleRestart}
        onLeaveRoom={handleLeaveRoom}
      />
    </div>
  );
}

export default App;
