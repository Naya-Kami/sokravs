import { io, type Socket } from 'socket.io-client';
import type { ServerToClientEvents, ClientToServerEvents } from '../types';

// 接続先は「このページを開いたのと同じホスト」にする
// → PCで開けば localhost:3000、iPadで開けば 192.168.3.136:3000 に接続
// → Vite の proxy 設定で /socket.io を :3001 に転送してくれる
const SERVER_URL = window.location.origin;

export const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io(SERVER_URL, {
  autoConnect: false,
  path: '/socket.io',
});

export function connectSocket() {
  if (!socket.connected) socket.connect();
}

export function disconnectSocket() {
  socket.disconnect();
}
