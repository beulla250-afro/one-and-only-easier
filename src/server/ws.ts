import type { Server as HttpServer } from 'http';
import { WebSocket, WebSocketServer } from 'ws';
import {
  canUserAccessChat,
  canUserAccessJob,
  resolveUserFromToken,
  sanitizeJobCardForUser,
  type AuthUser,
} from './auth.ts';

interface ConnectedClient {
  ws: WebSocket;
  user: AuthUser;
}

const clients = new Set<ConnectedClient>();

export function initWebSocketServer(httpServer: HttpServer): void {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url || '/', 'http://localhost:3000');
    const token = url.searchParams.get('token');
    const user = resolveUserFromToken(token);

    if (!user) {
      ws.close(4001, 'Unauthorized');
      return;
    }

    const client: ConnectedClient = { ws, user };
    clients.add(client);

    ws.send(JSON.stringify({ type: 'connected', userId: user.id, role: user.role }));

    ws.on('message', (raw) => {
      try {
        const data = JSON.parse(raw.toString());
        if (data?.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong' }));
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    ws.on('close', () => {
      clients.delete(client);
    });
  });
}

export function broadcastChatEvent(
  companyId: string,
  chatId: string,
  eventType: string,
  payload: Record<string, unknown>
): void {
  const msg = JSON.stringify({ type: eventType, chatId, ...payload });
  for (const client of clients) {
    if (client.ws.readyState !== WebSocket.OPEN) continue;
    if (client.user.company_id !== companyId) continue;
    if (!canUserAccessChat(client.user, chatId)) continue;
    client.ws.send(msg);
  }
}

export function broadcastJobEvent(
  companyId: string,
  job: Record<string, unknown> & { company_id: string; client_id?: string | null; assigned_worker_id?: string | null },
  eventType: string
): void {
  for (const client of clients) {
    if (client.ws.readyState !== WebSocket.OPEN) continue;
    if (client.user.company_id !== companyId) continue;
    if (!canUserAccessJob(client.user, job)) continue;
    client.ws.send(
      JSON.stringify({
        type: eventType,
        job: sanitizeJobCardForUser(job, client.user),
      })
    );
  }
}

export function broadcastToUsers(
  companyId: string,
  userIds: string[],
  eventType: string,
  payload: Record<string, unknown>
): void {
  const targetSet = new Set(userIds);
  const msg = JSON.stringify({ type: eventType, ...payload });
  for (const client of clients) {
    if (client.ws.readyState !== WebSocket.OPEN) continue;
    if (client.user.company_id !== companyId) continue;
    if (targetSet.has(client.user.id)) {
      client.ws.send(msg);
    }
  }
}

export function broadcastToStaff(
  companyId: string,
  eventType: string,
  payloadBuilder: (user: AuthUser) => Record<string, unknown>
): void {
  for (const client of clients) {
    if (client.ws.readyState !== WebSocket.OPEN) continue;
    if (client.user.company_id !== companyId) continue;
    if (client.user.role === 'client') continue;
    const payload = payloadBuilder(client.user);
    client.ws.send(JSON.stringify({ type: eventType, ...payload }));
  }
}
