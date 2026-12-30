import { useCallback, useEffect, useState } from 'react';
import {
  API_ROUTES,
  SOCKET_EVENTS,
  type PaginatedResponse,
  type TicketDto,
  type TicketPriority,
  type TicketStatus,
} from '@sliqdesk/shared';
import { apiRequest, ApiError } from '../../api/httpClient';
import { useAuth } from '../auth/AuthContext';

export interface TicketFiltersState {
  status: TicketStatus | '';
  priority: TicketPriority | '';
  assigneeId: string;
  page: number;
  limit: number;
}

export function useTickets(filters: TicketFiltersState) {
  const { socket } = useAuth();
  const [data, setData] = useState<PaginatedResponse<TicketDto>>({
    items: [],
    total: 0,
    page: 1,
    limit: filters.limit,
    totalPages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchTickets = useCallback(async () => {
    const params = new URLSearchParams();
    if (filters.status) params.set('status', filters.status);
    if (filters.priority) params.set('priority', filters.priority);
    if (filters.assigneeId) params.set('assigneeId', filters.assigneeId);
    params.set('page', String(filters.page));
    params.set('limit', String(filters.limit));

    try {
      setError(null);
      const response = await apiRequest<PaginatedResponse<TicketDto>>(
        `${API_ROUTES.TICKETS.BASE}?${params.toString()}`,
      );
      setData(response);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load tickets');
    } finally {
      setLoading(false);
    }
  }, [filters.status, filters.priority, filters.assigneeId, filters.page, filters.limit]);

  useEffect(() => {
    void fetchTickets();
  }, [fetchTickets]);

  useEffect(() => {
    if (!socket) {
      return;
    }
    const handleRefresh = () => {
      void fetchTickets();
    };
    socket.on(SOCKET_EVENTS.TICKET_CREATED, handleRefresh);
    socket.on(SOCKET_EVENTS.TICKET_UPDATED, handleRefresh);
    socket.on(SOCKET_EVENTS.SLA_OVERDUE, handleRefresh);

    return () => {
      socket.off(SOCKET_EVENTS.TICKET_CREATED, handleRefresh);
      socket.off(SOCKET_EVENTS.TICKET_UPDATED, handleRefresh);
      socket.off(SOCKET_EVENTS.SLA_OVERDUE, handleRefresh);
    };
  }, [socket, fetchTickets]);

  return { data, loading, error, refresh: fetchTickets };
}
