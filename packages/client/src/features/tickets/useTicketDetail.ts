import { useCallback, useEffect, useState } from 'react';
import {
  API_ROUTES,
  SOCKET_EVENTS,
  type CommentCreatedPayload,
  type SlaOverduePayload,
  type TicketDetailDto,
  type TicketDto,
} from '@sliqdesk/shared';
import { apiRequest, ApiError } from '../../api/httpClient';
import { useAuth } from '../auth/AuthContext';

export function useTicketDetail(ticketId: string | undefined) {
  const { socket } = useAuth();
  const [detail, setDetail] = useState<TicketDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchDetail = useCallback(async () => {
    if (!ticketId) {
      return;
    }
    try {
      setError(null);
      const data = await apiRequest<TicketDetailDto>(API_ROUTES.TICKETS.byId(ticketId));
      setDetail(data);
    } catch (err) {
      setDetail(null);
      setError(err instanceof ApiError ? err.message : 'Failed to load ticket');
    } finally {
      setLoading(false);
    }
  }, [ticketId]);

  useEffect(() => {
    setLoading(true);
    void fetchDetail();
  }, [fetchDetail]);

  useEffect(() => {
    if (!socket || !ticketId) {
      return;
    }

    const handleTicketUpdated = (updated: TicketDto) => {
      if (updated.id !== ticketId) return;
      setDetail((prev) => (prev ? { ...prev, ticket: updated } : prev));
    };

    const handleCommentCreated = ({
      ticketId: eventTicketId,
      comment,
    }: CommentCreatedPayload) => {
      if (eventTicketId !== ticketId) return;
      setDetail((prev) => {
        if (!prev || prev.comments.some((item) => item.id === comment.id)) {
          return prev;
        }
        return { ...prev, comments: [...prev.comments, comment] };
      });
    };

    const handleSlaOverdue = (payload: SlaOverduePayload) => {
      if (payload.ticketId !== ticketId) return;
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              ticket: { ...prev.ticket, slaOverdueAt: payload.slaOverdueAt },
            }
          : prev,
      );
    };

    socket.on(SOCKET_EVENTS.TICKET_UPDATED, handleTicketUpdated);
    socket.on(SOCKET_EVENTS.COMMENT_CREATED, handleCommentCreated);
    socket.on(SOCKET_EVENTS.SLA_OVERDUE, handleSlaOverdue);

    return () => {
      socket.off(SOCKET_EVENTS.TICKET_UPDATED, handleTicketUpdated);
      socket.off(SOCKET_EVENTS.COMMENT_CREATED, handleCommentCreated);
      socket.off(SOCKET_EVENTS.SLA_OVERDUE, handleSlaOverdue);
    };
  }, [socket, ticketId]);

  return { detail, loading, error, refresh: fetchDetail };
}
