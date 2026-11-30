import { io, type Socket } from 'socket.io-client';
import type { ServerToClientEvents, ClientToServerEvents } from '../types';
import { LocalDemoSocket } from './localGameEngine';

const configuredServerUrl = (import.meta.env.VITE_SERVER_URL as string | undefined)?.trim();

// GitHub Pages などの静的ホスティング（サーバーなし）では自動的にローカルテストプレイエンジンを使用
export const isLocalDemoMode =
  import.meta.env.VITE_STATIC_DEMO === 'true' ||
  (!configuredServerUrl &&
    typeof window !== 'undefined' &&
    window.location.hostname.endsWith('.github.io'));

const SERVER_URL = configuredServerUrl || window.location.origin;

export const socket: Socket<ServerToClientEvents, ClientToServerEvents> = isLocalDemoMode
  ? (new LocalDemoSocket() as unknown as Socket<ServerToClientEvents, ClientToServerEvents>)
  : io(SERVER_URL, {
      autoConnect: false,
      path: '/socket.io',
    });

export function connectSocket() {
  if (!socket.connected) socket.connect();
}

export function disconnectSocket() {
  socket.disconnect();
}
