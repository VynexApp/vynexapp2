import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';

const userSockets = new Map<string, Set<WebSocket>>();

export interface VerifiedTokenUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

export async function verifyFirebaseIdToken(
  idToken: string,
  firebaseApiKey: string
): Promise<VerifiedTokenUser | null> {
  if (!idToken || idToken.length < 20 || !firebaseApiKey) return null;
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const u = data.users?.[0];
    if (!u?.localId) return null;
    return {
      uid: u.localId,
      email: u.email || '',
      emailVerified: Boolean(u.emailVerified),
    };
  } catch {
    return null;
  }
}

export function attachWebSocketServer(httpServer: HttpServer, firebaseApiKey: string): void {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', async (ws, req) => {
    const url = new URL(req.url || '/ws', 'http://localhost');
    const token = url.searchParams.get('token') || '';
    const verified = await verifyFirebaseIdToken(token, firebaseApiKey);

    if (!verified) {
      ws.close(4001, 'Unauthorized');
      return;
    }

    const userId = verified.uid;
    let set = userSockets.get(userId);
    if (!set) {
      set = new Set();
      userSockets.set(userId, set);
    }
    set.add(ws);

    broadcastToAllExcept(userId, { type: 'presence:update', userId, online: true, ts: Date.now() });

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; [k: string]: unknown };
        if (!msg || typeof msg.type !== 'string') return;

        switch (msg.type) {
          case 'chat:typing': {
            const targetUserIds = Array.isArray(msg.targetUserIds)
              ? msg.targetUserIds.filter((id): id is string => typeof id === 'string')
              : [];
            const conversationId = typeof msg.conversationId === 'string' ? msg.conversationId : '';
            if (!conversationId) return;
            for (const targetId of targetUserIds) {
              if (targetId !== userId) {
                sendToUser(targetId, {
                  type: 'chat:typing',
                  conversationId,
                  userId,
                  isTyping: Boolean(msg.isTyping),
                });
              }
            }
            break;
          }

          case 'presence:query': {
            const ids = Array.isArray(msg.userIds)
              ? msg.userIds.filter((id): id is string => typeof id === 'string').slice(0, 100)
              : [];
            const onlineMap: Record<string, boolean> = {};
            for (const id of ids) {
              onlineMap[id] = isUserOnline(id);
            }
            ws.send(JSON.stringify({ type: 'presence:snapshot', onlineMap }));
            break;
          }

          case 'ping':
            ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
            break;
        }
      } catch {
        // Ignore malformed payloads
      }
    });

    ws.on('close', () => {
      const currentSet = userSockets.get(userId);
      if (currentSet) {
        currentSet.delete(ws);
        if (currentSet.size === 0) {
          userSockets.delete(userId);
          broadcastToAllExcept(userId, {
            type: 'presence:update',
            userId,
            online: false,
            ts: Date.now(),
          });
        }
      }
    });
  });
}

export function isUserOnline(userId: string): boolean {
  const set = userSockets.get(userId);
  return Boolean(set && set.size > 0);
}

export function sendToUser(userId: string, payload: unknown): void {
  const set = userSockets.get(userId);
  if (!set) return;
  const serialized = JSON.stringify(payload);
  for (const client of set) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(serialized);
    }
  }
}

function broadcastToAllExcept(excludeUserId: string, payload: unknown): void {
  const serialized = JSON.stringify(payload);
  for (const [uid, sockets] of userSockets.entries()) {
    if (uid === excludeUserId) continue;
    for (const ws of sockets) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(serialized);
      }
    }
  }
}
