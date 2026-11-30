import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import { createGameServer, type GameServerOptions } from '../src/index';
import type {
  BattleResultData,
  ClientToServerEvents,
  PartCard,
  PublicGameState,
  ServerToClientEvents,
} from '../src/types';

type TypedClient = ClientSocket<ServerToClientEvents, ClientToServerEvents>;

class TestPlayer {
  socket: TypedClient;
  playerId = '';
  state: PublicGameState | null = null;
  errors: string[] = [];
  battleResults: BattleResultData[] = [];
  leftCount = 0;

  private stateWaiters: Array<(s: PublicGameState) => void> = [];
  private errorWaiters: Array<(msg: string) => void> = [];
  private battleWaiters: Array<(b: BattleResultData) => void> = [];

  constructor(url: string) {
    this.socket = ioClient(url, {
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
    });
    this.socket.on('room_joined', ({ playerId }) => {
      this.playerId = playerId;
    });
    this.socket.on('left_room', () => {
      this.leftCount += 1;
    });
    this.socket.on('game_state', state => {
      this.state = state;
      const waiters = this.stateWaiters;
      this.stateWaiters = [];
      waiters.forEach(fn => fn(state));
    });
    this.socket.on('error', msg => {
      this.errors.push(msg);
      const waiters = this.errorWaiters;
      this.errorWaiters = [];
      waiters.forEach(fn => fn(msg));
    });
    this.socket.on('battle_result', result => {
      this.battleResults.push(result);
      const waiters = this.battleWaiters;
      this.battleWaiters = [];
      waiters.forEach(fn => fn(result));
    });
  }

  async waitConnected(): Promise<void> {
    if (this.socket.connected) return;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for socket connect')), 5000);
      this.socket.once('connect', () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }

  async waitForState(
    predicate: (state: PublicGameState) => boolean,
    timeoutMs = 5000
  ): Promise<PublicGameState> {
    if (this.state && predicate(this.state)) {
      return this.state;
    }
    return await new Promise<PublicGameState>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`Timed out waiting for state (last phase: ${this.state?.phase})`));
      }, timeoutMs);
      const check = (s: PublicGameState) => {
        if (predicate(s)) {
          clearTimeout(timer);
          resolve(s);
        } else {
          this.stateWaiters.push(check);
        }
      };
      this.stateWaiters.push(check);
    });
  }

  async waitForError(timeoutMs = 5000): Promise<string> {
    return await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for error')), timeoutMs);
      this.errorWaiters.push(msg => {
        clearTimeout(timer);
        resolve(msg);
      });
    });
  }

  async waitForBattleResult(
    predicate: (b: BattleResultData) => boolean,
    timeoutMs = 5000
  ): Promise<BattleResultData> {
    const existing = this.battleResults.find(predicate);
    if (existing) return existing;
    return await new Promise<BattleResultData>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for battle_result')), timeoutMs);
      const check = (b: BattleResultData) => {
        if (predicate(b)) {
          clearTimeout(timer);
          resolve(b);
        } else {
          this.battleWaiters.push(check);
        }
      };
      this.battleWaiters.push(check);
    });
  }

  close() {
    this.socket.disconnect();
  }
}

async function startTestServer(options: GameServerOptions = {}) {
  const srv = createGameServer({ quiet: true, ...options });
  await new Promise<void>(resolve => srv.httpServer.listen(0, '127.0.0.1', resolve));
  const { port } = srv.httpServer.address() as AddressInfo;
  return { ...srv, url: `http://127.0.0.1:${port}` };
}

function pickSummonParts(hand: PartCard[]) {
  const right = hand.find(c => c.type === 'right_arm');
  const body = hand.find(c => c.type === 'body');
  const left = hand.find(c => c.type === 'left_arm');
  if (!right || !body || !left) return null;
  return { rightId: right.id, bodyId: body.id, leftId: left.id };
}

test('2-player full game flow: avatar sanitization, draw_on_defeat breakdown, exchange_hand, and win at 3 Hall of Fame', async () => {
  const srv = await startTestServer({ shuffleFn: arr => [...arr] });
  const p1 = new TestPlayer(srv.url);
  const p2 = new TestPlayer(srv.url);

  try {
    await Promise.all([p1.waitConnected(), p2.waitConnected()]);

    p1.socket.emit('join_room', {
      roomId: 'room-2p',
      playerName: 'アリス',
      playerToken: 'tok-p1',
      avatarUrl: 'https://cdn.discordapp.com/avatars/123/abc.png?size=64',
    });
    p2.socket.emit('join_room', {
      roomId: 'room-2p',
      playerName: 'ボブ',
      playerToken: 'tok-p2',
      avatarUrl: 'javascript:alert(1)',
    });

    const waitState = await p1.waitForState(s => s.players.length === 2);
    assert.equal(waitState.players[0].avatarUrl, 'https://cdn.discordapp.com/avatars/123/abc.png?size=64');
    assert.equal(waitState.players[1].avatarUrl, undefined);

    // ready -> unready -> both ready
    p1.socket.emit('ready');
    await p1.waitForState(s => s.players[0].ready === true);
    p1.socket.emit('unready');
    await p1.waitForState(s => s.players[0].ready === false);
    p1.socket.emit('ready');
    p2.socket.emit('ready');

    const started = await p1.waitForState(s => s.phase === 'player_action');
    assert.equal(started.winTargetCount, 3);
    assert.equal(started.turnPlayerId, p1.playerId);
    assert.equal(started.myHand.length, 8); // 7 + 1 turn start draw
    assert.equal(started.currentGrail?.ruleType, 'highest_might');

    // P1 summons Nobunaga (might 2600), P2 intercepts with Einstein (draw_on_defeat -> draw!)
    p1.socket.emit('summon', {
      targetId: p2.playerId,
      rightId: 'nobunaga_right',
      bodyId: 'nobunaga_body',
      leftId: 'nobunaga_left',
    });

    await p2.waitForState(s => s.phase === 'intercept_wait' && s.pendingDefenderId === p2.playerId);
    p2.socket.emit('intercept', {
      rightId: 'einstein_right',
      bodyId: 'einstein_body',
      leftId: 'einstein_left',
    });

    const drawResult = await p1.waitForBattleResult(b => b.winner === 'draw');
    assert.ok(drawResult.breakdown);
    assert.equal(drawResult.breakdown.grailName, '剛力の聖杯');
    assert.equal(drawResult.breakdown.attackerFinal.might, 2600);
    assert.equal(drawResult.breakdown.defenderFinal?.might, 200); // 400 - 200 (Nobunaga)

    // Turn advances to P2; P2 exchanges hand keeping 1 card
    const p2Turn = await p2.waitForState(s => s.phase === 'player_action' && s.turnPlayerId === p2.playerId);
    const keepId = p2Turn.myHand[0].id;
    p2.socket.emit('exchange_hand', { keepCardId: keepId });

    const [p1Turn2, p2AfterExchange] = await Promise.all([
      p1.waitForState(s => s.phase === 'player_action' && s.turnPlayerId === p1.playerId),
      p2.waitForState(s => s.phase === 'player_action' && s.turnPlayerId === p1.playerId),
    ]);
    assert.ok(p2AfterExchange.myHand.some(c => c.id === keepId));
    assert.equal(p2AfterExchange.myHand.length, 7);

    // Drive P1 to 3 Hall of Fame wins via forfeit / hand exchange when needed
    let safety = 0;
    while (p1.state?.phase !== 'game_over' && safety < 20) {
      safety += 1;
      const curState = await p1.waitForState(s => s.phase === 'player_action' || s.phase === 'game_over');
      if (curState.phase === 'game_over') break;

      if (curState.turnPlayerId === p1.playerId) {
        const parts = pickSummonParts(curState.myHand);
        if (parts) {
          p1.socket.emit('summon', { targetId: p2.playerId, ...parts });
          await Promise.all([
            p1.waitForState(s => s.phase === 'intercept_wait' && s.pendingDefenderId === p2.playerId),
            p2.waitForState(s => s.phase === 'intercept_wait' && s.pendingDefenderId === p2.playerId),
          ]);
          p2.socket.emit('forfeit_intercept');
          await p1.waitForState(
            s => s.phase === 'game_over' || (s.phase === 'player_action' && s.turnPlayerId === p2.playerId)
          );
        } else {
          p1.socket.emit('exchange_hand', { keepCardId: curState.myHand[0]?.id ?? null });
          await Promise.all([
            p1.waitForState(s => s.turnPlayerId === p2.playerId || s.phase === 'game_over'),
            p2.waitForState(s => s.turnPlayerId === p2.playerId || s.phase === 'game_over'),
          ]);
        }
      } else {
        const p2s = await p2.waitForState(s => s.turnPlayerId === p2.playerId && s.phase === 'player_action');
        p2.socket.emit('exchange_hand', { keepCardId: p2s.myHand[0]?.id ?? null });
        await Promise.all([
          p1.waitForState(s => s.turnPlayerId === p1.playerId || s.phase === 'game_over'),
          p2.waitForState(s => s.turnPlayerId === p1.playerId || s.phase === 'game_over'),
        ]);
      }
    }

    assert.equal(p1Turn2.turnPlayerId, p1.playerId);
    assert.equal(p1.state?.phase, 'game_over');
    assert.equal(p1.state?.winner, 'アリス');
    assert.equal(p1.state?.isDraw, false);
    assert.equal(p1.state?.players.find(p => p.id === p1.playerId)?.hallOfFame.length, 3);
  } finally {
    p1.close();
    p2.close();
    await srv.close();
  }
});

test('4-player winning streak battle: target selection, intercept victory, steal_part, walkover, and Hall of Fame', async () => {
  const srv = await startTestServer({ shuffleFn: arr => [...arr] });
  const players = [
    new TestPlayer(srv.url),
    new TestPlayer(srv.url),
    new TestPlayer(srv.url),
    new TestPlayer(srv.url),
  ];

  try {
    await Promise.all(players.map(p => p.waitConnected()));
    players.forEach((p, idx) => {
      p.socket.emit('join_room', {
        roomId: 'room-4p',
        playerName: `P${idx + 1}`,
        playerToken: `tok-4p-${idx + 1}`,
      });
    });

    await players[0].waitForState(s => s.players.length === 4);
    players.forEach(p => p.socket.emit('ready'));

    const startState = await players[0].waitForState(s => s.phase === 'player_action');
    assert.equal(startState.winTargetCount, 2);
    assert.equal(startState.turnPlayerId, players[0].playerId);

    // P1 summons Nobunaga (might 2600) targeting P3 (non-adjacent!)
    players[0].socket.emit('summon', {
      targetId: players[2].playerId,
      rightId: 'nobunaga_right',
      bodyId: 'nobunaga_body',
      leftId: 'nobunaga_left',
    });

    const p3Intercept = await players[2].waitForState(
      s => s.phase === 'intercept_wait' && s.pendingDefenderId === players[2].playerId
    );
    const p3Parts = pickSummonParts(p3Intercept.myHand);
    assert.ok(p3Parts, 'P3 should have summonable parts');

    // P3 intercepts with Ryoma (base might 1900 +200 = 2100 -200 Nobunaga = 1900 < 2600) -> P1 wins!
    players[2].socket.emit('intercept', p3Parts);

    const stealState = await players[0].waitForState(s => s.phase === 'steal_part');
    assert.equal(stealState.stealableParts.length, 3);
    assert.equal(players[1].state?.stealableParts.length, 0); // only attacker sees stealableParts

    const stolenCardId = stealState.stealableParts[0].id;
    players[0].socket.emit('steal_part', { cardId: stolenCardId });

    // Next undefeated clockwise from P1 is P2!
    const [p0AfterSteal] = await Promise.all([
      players[0].waitForState(
        s => s.phase === 'intercept_wait' && s.pendingDefenderId === players[1].playerId
      ),
      players[1].waitForState(
        s => s.phase === 'intercept_wait' && s.pendingDefenderId === players[1].playerId
      ),
    ]);
    assert.ok(p0AfterSteal.myHand.some(c => c.id === stolenCardId));

    // P2 forfeits (walkover) -> advances to P4!
    players[1].socket.emit('forfeit_intercept');
    const walkover = await players[0].waitForBattleResult(b => b.winner === 'walkover');
    assert.equal(walkover.defenderChimera, null);
    assert.ok(walkover.breakdown);

    await players[3].waitForState(
      s => s.phase === 'intercept_wait' && s.pendingDefenderId === players[3].playerId
    );

    // P4 forfeits -> all 3 opponents beaten -> P1 gets Hall of Fame & turn moves to P2!
    players[3].socket.emit('forfeit_intercept');
    const afterHoF = await players[0].waitForState(
      s => s.phase === 'player_action' && s.turnPlayerId === players[1].playerId
    );
    assert.equal(afterHoF.players[0].hallOfFame.length, 1);
    assert.equal(afterHoF.grailDeckCount, 7);
  } finally {
    players.forEach(p => p.close());
    await srv.close();
  }
});

test('Reconnection mid-turn and mid-intercept preserves hand and updates socket IDs', async () => {
  const srv = await startTestServer({ shuffleFn: arr => [...arr] });
  const p1 = new TestPlayer(srv.url);
  const p2 = new TestPlayer(srv.url);
  let p1Reconnected: TestPlayer | null = null;
  let p2Reconnected: TestPlayer | null = null;

  try {
    await Promise.all([p1.waitConnected(), p2.waitConnected()]);
    p1.socket.emit('join_room', { roomId: 'room-rc', playerName: 'P1', playerToken: 'rc-tok-1' });
    p2.socket.emit('join_room', { roomId: 'room-rc', playerName: 'P2', playerToken: 'rc-tok-2' });
    await p1.waitForState(s => s.players.length === 2);
    p1.socket.emit('ready');
    p2.socket.emit('ready');

    const started = await p1.waitForState(s => s.phase === 'player_action');
    const originalHandIds = started.myHand.map(c => c.id);

    // P1 disconnects mid-turn
    p1.close();
    await p2.waitForState(s => s.players[0].connected === false);

    // P1 reconnects with same token on a fresh socket
    p1Reconnected = new TestPlayer(srv.url);
    await p1Reconnected.waitConnected();
    p1Reconnected.socket.emit('join_room', { roomId: 'room-rc', playerName: 'P1', playerToken: 'rc-tok-1' });

    const recovered = await p1Reconnected.waitForState(
      s => s.players[0].connected === true && s.turnPlayerId === p1Reconnected!.playerId
    );
    assert.deepEqual(recovered.myHand.map(c => c.id), originalHandIds);

    // P1 summons -> P2 disconnects during intercept_wait -> P2 reconnects and forfeits
    p1Reconnected.socket.emit('summon', {
      targetId: p2.playerId,
      rightId: 'nobunaga_right',
      bodyId: 'nobunaga_body',
      leftId: 'nobunaga_left',
    });
    await p2.waitForState(s => s.phase === 'intercept_wait');

    p2.close();
    await p1Reconnected.waitForState(s => s.players[1].connected === false);

    p2Reconnected = new TestPlayer(srv.url);
    await p2Reconnected.waitConnected();
    p2Reconnected.socket.emit('join_room', { roomId: 'room-rc', playerName: 'P2', playerToken: 'rc-tok-2' });

    const defRecovered = await p2Reconnected.waitForState(
      s => s.phase === 'intercept_wait' && s.pendingDefenderId === p2Reconnected!.playerId
    );
    assert.equal(defRecovered.pendingDefenderId, p2Reconnected.playerId);

    p2Reconnected.socket.emit('forfeit_intercept');
    const afterForfeit = await p1Reconnected.waitForState(s => s.phase === 'player_action');
    assert.equal(afterForfeit.players[0].hallOfFame.length, 1);
  } finally {
    p1.close();
    p2.close();
    p1Reconnected?.close();
    p2Reconnected?.close();
    await srv.close();
  }
});

test('Rematch voting prevents 1-player forced restart, supports cancel, and excludes disconnected players', async () => {
  const srv = await startTestServer({ shuffleFn: arr => [...arr] });
  const p1 = new TestPlayer(srv.url);
  const p2 = new TestPlayer(srv.url);
  const p3 = new TestPlayer(srv.url);

  try {
    await Promise.all([p1.waitConnected(), p2.waitConnected(), p3.waitConnected()]);
    p1.socket.emit('join_room', { roomId: 'room-rematch', playerName: 'P1', playerToken: 'rm-1' });
    p2.socket.emit('join_room', { roomId: 'room-rematch', playerName: 'P2', playerToken: 'rm-2' });
    p3.socket.emit('join_room', { roomId: 'room-rematch', playerName: 'P3', playerToken: 'rm-3' });
    await p1.waitForState(s => s.players.length === 3);
    p1.socket.emit('ready');
    p2.socket.emit('ready');
    p3.socket.emit('ready');
    await p1.waitForState(s => s.phase === 'player_action');

    // Fast-forward P1 to 2 Hall of Fame (game_over for 3 players)
    for (let round = 0; round < 2; round++) {
      // Ensure P1's turn
      while (p1.state?.turnPlayerId !== p1.playerId) {
        const currentTurnId = p1.state!.turnPlayerId;
        const curPlayer = [p1, p2, p3].find(p => p.playerId === currentTurnId)!;
        const curState = await curPlayer.waitForState(s => s.turnPlayerId === curPlayer.playerId);
        curPlayer.socket.emit('exchange_hand', { keepCardId: curState.myHand[0]?.id ?? null });
        await p1.waitForState(s => s.turnPlayerId !== currentTurnId);
      }

      const p1s = await p1.waitForState(s => s.turnPlayerId === p1.playerId && s.phase === 'player_action');
      const parts = pickSummonParts(p1s.myHand);
      assert.ok(parts);
      p1.socket.emit('summon', { targetId: p2.playerId, ...parts });

      await p2.waitForState(s => s.phase === 'intercept_wait' && s.pendingDefenderId === p2.playerId);
      p2.socket.emit('forfeit_intercept');

      await p3.waitForState(s => s.phase === 'intercept_wait' && s.pendingDefenderId === p3.playerId);
      p3.socket.emit('forfeit_intercept');

      await p1.waitForState(s => s.phase === 'game_over' || s.turnPlayerId !== p1.playerId);
    }

    const over = await p1.waitForState(s => s.phase === 'game_over');
    assert.equal(over.rematchVoterIds.length, 0);

    // 1 player voting must NOT restart
    p1.socket.emit('restart_game');
    const afterOneVote = await p1.waitForState(s => s.rematchVoterIds.includes(p1.playerId));
    assert.equal(afterOneVote.phase, 'game_over');
    assert.equal(afterOneVote.rematchVoterIds.length, 1);

    // Cancel vote works
    p1.socket.emit('cancel_restart_game');
    const afterCancel = await p1.waitForState(s => s.rematchVoterIds.length === 0);
    assert.equal(afterCancel.phase, 'game_over');

    // P3 disconnects; P1 and P2 both vote -> game restarts immediately with ONLY P1 and P2!
    p3.close();
    await p1.waitForState(s => s.players[2].connected === false);

    p1.socket.emit('restart_game');
    await p2.waitForState(s => s.rematchVoterIds.includes(p1.playerId));
    assert.equal(p2.state?.phase, 'game_over');

    p2.socket.emit('restart_game');
    const restarted = await p1.waitForState(s => s.phase === 'player_action');
    assert.equal(restarted.players.length, 2);
    assert.equal(restarted.winTargetCount, 3);
    assert.equal(restarted.players.every(p => p.connected), true);

    // Also verify error when <2 connected players in game_over
    const room = srv.rooms.get('room-rematch')!;
    room.phase = 'game_over';
    room.rematchVoterIds = [];
    p2.close();
    await p1.waitForState(s => s.players[1].connected === false);

    const errPromise = p1.waitForError();
    p1.socket.emit('restart_game');
    const errMsg = await errPromise;
    assert.match(errMsg, /2人以上/);
  } finally {
    p1.close();
    p2.close();
    p3.close();
    await srv.close();
  }
});

test('POST /api/token validates code, env credentials, and exchanges token with Discord endpoint', async () => {
  // Mock Discord OAuth2 endpoint
  const mockDiscord = http.createServer((req, res) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
    });
    req.on('end', () => {
      const params = new URLSearchParams(body);
      if (params.get('code') === 'valid-code' && params.get('client_secret') === 'test-secret') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ access_token: 'mock-access-token-123' }));
      } else {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'invalid_grant' }));
      }
    });
  });
  await new Promise<void>(resolve => mockDiscord.listen(0, '127.0.0.1', resolve));
  const mockPort = (mockDiscord.address() as AddressInfo).port;

  const srv = await startTestServer({
    discordTokenEndpoint: `http://127.0.0.1:${mockPort}/oauth2/token`,
  });

  const prevId = process.env.DISCORD_CLIENT_ID;
  const prevSecret = process.env.DISCORD_CLIENT_SECRET;

  try {
    // 1. Missing code -> 400
    const res400 = await fetch(`${srv.url}/api/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(res400.status, 400);

    // 2. Missing server credentials -> 500
    delete process.env.DISCORD_CLIENT_ID;
    delete process.env.DISCORD_CLIENT_SECRET;
    const res500 = await fetch(`${srv.url}/api/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'valid-code' }),
    });
    assert.equal(res500.status, 500);

    // 3. Valid credentials + code -> 200
    process.env.DISCORD_CLIENT_ID = 'test-client-id';
    process.env.DISCORD_CLIENT_SECRET = 'test-secret';
    const res200 = await fetch(`${srv.url}/api/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'valid-code' }),
    });
    assert.equal(res200.status, 200);
    const data = (await res200.json()) as { access_token: string };
    assert.equal(data.access_token, 'mock-access-token-123');
  } finally {
    if (prevId === undefined) delete process.env.DISCORD_CLIENT_ID;
    else process.env.DISCORD_CLIENT_ID = prevId;
    if (prevSecret === undefined) delete process.env.DISCORD_CLIENT_SECRET;
    else process.env.DISCORD_CLIENT_SECRET = prevSecret;

    await srv.close();
    await new Promise<void>(resolve => mockDiscord.close(() => resolve()));
  }
});

test('Public lobby, CPU bot, custom card, bluff masking, grail tribute, and simultaneous mode', async () => {
  const srv = await startTestServer({
    shuffleFn: arr => [...arr],
    botActionDelayMs: 40,
    interceptTimeoutMs: 120,
    timerGraceMs: 0,
  });

  const p1 = new TestPlayer(srv.url);
  const spec = new TestPlayer(srv.url);
  const sim1 = new TestPlayer(srv.url);
  const sim2 = new TestPlayer(srv.url);

  try {
    await Promise.all([p1.waitConnected(), spec.waitConnected(), sim1.waitConnected(), sim2.waitConnected()]);

    // 1. Public chaos room + bot + custom card + spectator
    p1.socket.emit('join_room', {
      roomId: 'room-chaos-bot',
      playerName: 'ホスト',
      playerToken: 'tok-host',
      mode: 'chaos',
      isPublic: true,
      roomName: '公開カオス部屋',
    });
    await p1.waitForState(s => s.players.length === 1);

    const roomsRes = await fetch(`${srv.url}/api/rooms`);
    const roomsJson = (await roomsRes.json()) as { rooms: Array<{ roomId: string; roomName: string }> };
    assert.ok(roomsJson.rooms.some(r => r.roomId === 'room-chaos-bot' && r.roomName === '公開カオス部屋'));

    p1.socket.emit('add_custom_card', {
      type: 'body',
      originName: '部長',
      partName: '・部・',
      might: 500,
      wisdom: 500,
      description: '徹夜で会議を乗り切り、',
    });
    await p1.waitForState(s => s.customCardsCount === 1);

    p1.socket.emit('add_bot', { personality: 'brawn' });
    await p1.waitForState(s => s.players.length === 2 && s.players[1].isBot === true);

    spec.socket.emit('join_room', {
      roomId: 'room-chaos-bot',
      playerName: '観客A',
      playerToken: 'tok-spec',
      spectate: true,
    });
    const specJoined = await spec.waitForState(s => s.isSpectator === true);
    assert.equal(specJoined.myHand.length, 0);

    p1.socket.emit('ready');
    const started = await p1.waitForState(s => s.phase === 'player_action');

    // Tribute grail once
    const oldGrailId = started.currentGrail?.id;
    const sacrificeId = started.myHand[0].id;
    p1.socket.emit('tribute_grail', { discardCardId: sacrificeId });
    const afterTribute = await p1.waitForState(s => s.currentGrail?.id !== oldGrailId);
    assert.equal(afterTribute.players[0].tributeUsed, true);

    // Bluff summon targeting Bot
    const botId = afterTribute.players[1].id;
    const summonParts = pickSummonParts(afterTribute.myHand);
    assert.ok(summonParts);
    p1.socket.emit('summon', {
      targetId: botId,
      ...summonParts,
      isBluff: true,
      shout: 'くらえ！',
    });

    // Spectator sees masked bluff during intercept_wait
    const specWait = await spec.waitForState(s => s.phase === 'intercept_wait');
    assert.equal(specWait.pendingChimera?.body.partName, '・？？？・');
    spec.socket.emit('place_bet', { pick: 'attacker' });

    // Bot auto-intercepts and battle_result reveals full chimera
    const battleRes = await p1.waitForBattleResult(() => true);
    assert.equal(battleRes.attackerChimera.isBluff, false);
    assert.notEqual(battleRes.attackerChimera.body.partName, '・？？？・');

    // 2. Simultaneous mode round test
    sim1.socket.emit('join_room', {
      roomId: 'room-sim',
      playerName: 'S1',
      playerToken: 'tok-sim1',
      mode: 'simultaneous',
    });
    sim2.socket.emit('join_room', {
      roomId: 'room-sim',
      playerName: 'S2',
      playerToken: 'tok-sim2',
      mode: 'simultaneous',
    });
    await sim1.waitForState(s => s.players.length === 2);
    sim1.socket.emit('ready');
    sim2.socket.emit('ready');

    const [s1Pick, s2Pick] = await Promise.all([
      sim1.waitForState(s => s.phase === 'simultaneous_pick'),
      sim2.waitForState(s => s.phase === 'simultaneous_pick'),
    ]);
    const s1Parts = pickSummonParts(s1Pick.myHand);
    const s2Parts = pickSummonParts(s2Pick.myHand);
    assert.ok(s1Parts && s2Parts);

    sim1.socket.emit('submit_simultaneous', s1Parts);
    sim2.socket.emit('submit_simultaneous', s2Parts);

    const simNextRound = await sim1.waitForState(s => (s.turnNumber ?? 1) >= 2 || s.phase === 'game_over');
    const totalHoF = simNextRound.players.reduce((sum, p) => sum + p.hallOfFame.length, 0);
    assert.equal(totalHoF, 1);
  } finally {
    p1.close();
    spec.close();
    sim1.close();
    sim2.close();
    await srv.close();
  }
});

test('Timeout insurance saves lagging defender once instead of walkover forfeit', async () => {
  const srv = await startTestServer({
    shuffleFn: arr => [...arr],
    interceptTimeoutMs: 120,
    timerGraceMs: 0,
  });
  const p1 = new TestPlayer(srv.url);
  const p2 = new TestPlayer(srv.url);

  try {
    await Promise.all([p1.waitConnected(), p2.waitConnected()]);
    p1.socket.emit('join_room', { roomId: 'room-ins', playerName: 'Att', playerToken: 'ins-1' });
    p2.socket.emit('join_room', { roomId: 'room-ins', playerName: 'Def', playerToken: 'ins-2' });
    await p1.waitForState(s => s.players.length === 2);
    p1.socket.emit('ready');
    p2.socket.emit('ready');
    await p1.waitForState(s => s.phase === 'player_action');

    p1.socket.emit('summon', {
      targetId: p2.playerId,
      rightId: 'nobunaga_right',
      bodyId: 'nobunaga_body',
      leftId: 'nobunaga_left',
    });

    // Wait for intercept timeout -> insurance auto-intercepts instead of walkover!
    const res = await p1.waitForBattleResult(() => true);
    assert.notEqual(res.winner, 'walkover');
    assert.ok(res.defenderChimera !== null);
  } finally {
    p1.close();
    p2.close();
    await srv.close();
  }
});
