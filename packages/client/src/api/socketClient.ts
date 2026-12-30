import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@sliqdesk/shared';

export type SliqDeskSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export function createRealtimeSocket(): SliqDeskSocket {
  return io({
    path: '/socket.io',
    withCredentials: true,
    autoConnect: true,
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });
}
