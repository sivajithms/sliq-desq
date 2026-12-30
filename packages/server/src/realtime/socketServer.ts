import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import {
  SOCKET_EVENTS,
  type ClientToServerEvents,
  type CommentDto,
  type MemberChangedPayload,
  type ServerToClientEvents,
  type SlaOverduePayload,
  type TicketDto,
} from '@sliqdesk/shared';
import type { AuthContext } from '../repositories/types.js';
import type { AuthService } from '../services/authService.js';
import type { RealtimePublisher } from './types.js';

interface SocketData {
  auth: AuthContext;
}

export type TypedSocketServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

function orgRoom(organizationId: string): string {
  return `org:${organizationId}`;
}

function userRoom(userId: string): string {
  return `user:${userId}`;
}

export function parseCookieHeader(header: string | undefined): Record<string, string> {
  if (!header) {
    return {};
  }
  const cookies: Record<string, string> = {};
  for (const part of header.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const key = part.slice(0, eqIndex).trim();
    const rawValue = part.slice(eqIndex + 1).trim();
    cookies[key] = decodeURIComponent(rawValue);
  }
  return cookies;
}

export function createSocketServer(
  httpServer: HttpServer,
  authService: AuthService,
  cookieName: string,
): { io: TypedSocketServer; publisher: RealtimePublisher } {
  const io: TypedSocketServer = new Server(httpServer, {
    path: '/socket.io',
    cors: {
      origin: true,
      credentials: true,
    },
  });

  // Authenticate every connection from the httpOnly session cookie.
  // Room membership is assigned exclusively by the server from DB-resolved auth context.
  io.use(async (socket, next) => {
    try {
      const cookies = parseCookieHeader(socket.handshake.headers.cookie);
      const token = cookies[cookieName];
      if (!token) {
        return next(new Error('UNAUTHORIZED'));
      }

      const resolved = await authService.authenticateToken(token);
      if (!resolved) {
        return next(new Error('UNAUTHORIZED'));
      }

      socket.data.auth = resolved.context;
      return next();
    } catch {
      return next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket) => {
    const { organizationId, userId } = socket.data.auth;
    socket.join(orgRoom(organizationId));
    socket.join(userRoom(userId));
  });

  const publisher: RealtimePublisher = {
    ticketCreated(organizationId: string, ticket: TicketDto) {
      io.to(orgRoom(organizationId)).emit(SOCKET_EVENTS.TICKET_CREATED, ticket);
    },
    ticketUpdated(organizationId: string, ticket: TicketDto) {
      io.to(orgRoom(organizationId)).emit(SOCKET_EVENTS.TICKET_UPDATED, ticket);
    },
    commentCreated(organizationId: string, ticketId: string, comment: CommentDto) {
      io.to(orgRoom(organizationId)).emit(SOCKET_EVENTS.COMMENT_CREATED, {
        ticketId,
        comment,
      });
    },
    slaOverdue(payload: SlaOverduePayload) {
      io.to(orgRoom(payload.organizationId)).emit(SOCKET_EVENTS.SLA_OVERDUE, payload);
    },
    memberChanged(organizationId: string, payload: MemberChangedPayload) {
      io.to(orgRoom(organizationId)).emit(SOCKET_EVENTS.MEMBER_CHANGED, payload);
    },
    revokeUserSessions(userId: string, reason: string) {
      const room = userRoom(userId);
      io.to(room).emit(SOCKET_EVENTS.SESSION_REVOKED, { reason });
      io.in(room).disconnectSockets(true);
    },
  };

  return { io, publisher };
}
