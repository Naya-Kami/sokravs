import { DiscordSDK } from '@discord/embedded-app-sdk';

export interface DiscordSession {
  isDiscord: true;
  roomId: string;
  playerName: string;
  playerToken: string;
  avatarUrl?: string;
  instanceId: string;
  channelId: string | null;
}

export interface DiscordInitResult {
  isDiscord: boolean;
  session?: DiscordSession;
  fallbackRoomId?: string;
  error?: string;
}

/**
 * Discord Activity の iframe 内かどうかを判定する。
 * Discord クライアントが Activity を開く際はクエリに frame_id / instance_id が付与される。
 */
export function isRunningInDiscord(): boolean {
  const params = new URLSearchParams(window.location.search);
  return params.has('frame_id') && params.has('instance_id');
}

function buildDiscordRoomId(instanceId: string, channelId: string | null): string {
  const source = channelId ? `dc-${channelId}` : `dc-${instanceId}`;
  return source.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'discord-room';
}

function buildDiscordAvatarUrl(userId: string, avatarHash?: string | null): string | undefined {
  if (!avatarHash) return undefined;
  return `https://cdn.discordapp.com/avatars/${encodeURIComponent(userId)}/${encodeURIComponent(avatarHash)}.png?size=64`;
}

/**
 * Discord Embedded App SDK を初期化し、OAuth2 認証・ユーザー情報・ボイスチャンネル単位の自動ルームIDを取得する。
 * 通常ブラウザから開かれた場合は即座に `{ isDiscord: false }` を返す。
 */
export async function initDiscordActivity(): Promise<DiscordInitResult> {
  if (!isRunningInDiscord()) {
    return { isDiscord: false };
  }

  const params = new URLSearchParams(window.location.search);
  const rawInstanceId = params.get('instance_id') ?? 'discord';
  const fallbackRoomId = buildDiscordRoomId(rawInstanceId, params.get('channel_id'));

  const clientId = (import.meta.env.VITE_DISCORD_CLIENT_ID as string | undefined)?.trim();
  if (!clientId) {
    return {
      isDiscord: true,
      fallbackRoomId,
      error: 'VITE_DISCORD_CLIENT_ID が未設定のため、手動入力モードで起動しました',
    };
  }

  try {
    const discordSdk = new DiscordSDK(clientId);
    await discordSdk.ready();

    const { code } = await discordSdk.commands.authorize({
      client_id: clientId,
      response_type: 'code',
      state: '',
      prompt: 'none',
      scope: ['identify', 'guilds'],
    });

    const tokenRes = await fetch('/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    });

    const tokenJson = (await tokenRes.json().catch(() => ({}))) as {
      access_token?: string;
      error?: string;
    };
    if (!tokenRes.ok || !tokenJson.access_token) {
      throw new Error(tokenJson.error || 'Discord OAuth2 トークン交換に失敗しました');
    }

    const auth = await discordSdk.commands.authenticate({
      access_token: tokenJson.access_token,
    });
    if (!auth) {
      throw new Error('Discord SDK authenticate に失敗しました');
    }

    const user = auth.user;
    const playerName = (user.global_name || user.username || 'Discordプレイヤー').slice(0, 24);
    const roomId = buildDiscordRoomId(discordSdk.instanceId, discordSdk.channelId);

    return {
      isDiscord: true,
      session: {
        isDiscord: true,
        roomId,
        playerName,
        playerToken: `discord-${user.id}`,
        avatarUrl: buildDiscordAvatarUrl(user.id, user.avatar),
        instanceId: discordSdk.instanceId,
        channelId: discordSdk.channelId,
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Discord Activity の初期化に失敗しました';
    return {
      isDiscord: true,
      fallbackRoomId,
      error: message,
    };
  }
}
