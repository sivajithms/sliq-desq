import { useCallback, useEffect, useState } from 'react';
import { API_ROUTES, SOCKET_EVENTS, type MemberDto } from '@sliqdesk/shared';
import { apiRequest, ApiError } from '../../api/httpClient';
import { useAuth } from '../auth/AuthContext';

export function useMembers() {
  const { socket } = useAuth();
  const [members, setMembers] = useState<MemberDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchMembers = useCallback(async () => {
    try {
      setError(null);
      const data = await apiRequest<{ items: MemberDto[] }>(API_ROUTES.MEMBERS.BASE);
      setMembers(data.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load members');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchMembers();
  }, [fetchMembers]);

  useEffect(() => {
    if (!socket) {
      return;
    }
    const handleChanged = () => {
      void fetchMembers();
    };
    socket.on(SOCKET_EVENTS.MEMBER_CHANGED, handleChanged);
    return () => {
      socket.off(SOCKET_EVENTS.MEMBER_CHANGED, handleChanged);
    };
  }, [socket, fetchMembers]);

  return { members, loading, error, refresh: fetchMembers };
}
