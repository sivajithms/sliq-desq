import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  API_ROUTES,
  SOCKET_EVENTS,
  type AuthSessionDto,
  type LoginInput,
  type SignupInput,
  type SlaOverduePayload,
} from '@sliqdesk/shared';
import { apiRequest } from '../../api/httpClient';
import { createRealtimeSocket, type SliqDeskSocket } from '../../api/socketClient';

interface AuthContextValue {
  session: AuthSessionDto | null;
  loading: boolean;
  socket: SliqDeskSocket | null;
  socketConnected: boolean;
  slaAlerts: SlaOverduePayload[];
  revokedMessage: string | null;
  dismissSlaAlert: (ticketId: string) => void;
  clearRevokedMessage: () => void;
  login: (input: LoginInput) => Promise<void>;
  signup: (input: SignupInput) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSessionDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [socket, setSocket] = useState<SliqDeskSocket | null>(null);
  const [socketConnected, setSocketConnected] = useState(false);
  const [slaAlerts, setSlaAlerts] = useState<SlaOverduePayload[]>([]);
  const [revokedMessage, setRevokedMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<AuthSessionDto>(API_ROUTES.AUTH.ME)
      .then((data) => {
        if (active) setSession(data);
      })
      .catch(() => {
        if (active) setSession(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const userId = session?.user.id ?? null;

  useEffect(() => {
    if (!userId) {
      setSocket(null);
      setSocketConnected(false);
      setSlaAlerts([]);
      return;
    }

    const client = createRealtimeSocket();
    setSocket(client);

    const handleConnect = () => setSocketConnected(true);
    const handleDisconnect = () => setSocketConnected(false);
    const handleSlaOverdue = (payload: SlaOverduePayload) => {
      setSlaAlerts((prev) => {
        if (prev.some((item) => item.ticketId === payload.ticketId)) {
          return prev;
        }
        return [payload, ...prev].slice(0, 5);
      });
    };
    const handleRevoked = ({ reason }: { reason: string }) => {
      setRevokedMessage(reason);
      setSession(null);
      client.disconnect();
    };

    client.on('connect', handleConnect);
    client.on('disconnect', handleDisconnect);
    client.on(SOCKET_EVENTS.SLA_OVERDUE, handleSlaOverdue);
    client.on(SOCKET_EVENTS.SESSION_REVOKED, handleRevoked);

    return () => {
      client.off('connect', handleConnect);
      client.off('disconnect', handleDisconnect);
      client.off(SOCKET_EVENTS.SLA_OVERDUE, handleSlaOverdue);
      client.off(SOCKET_EVENTS.SESSION_REVOKED, handleRevoked);
      client.disconnect();
    };
  }, [userId]);

  const login = useCallback(async (input: LoginInput) => {
    const data = await apiRequest<AuthSessionDto>(API_ROUTES.AUTH.LOGIN, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    setRevokedMessage(null);
    setSession(data);
  }, []);

  const signup = useCallback(async (input: SignupInput) => {
    const data = await apiRequest<AuthSessionDto>(API_ROUTES.AUTH.SIGNUP, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    setRevokedMessage(null);
    setSession(data);
  }, []);

  const logout = useCallback(async () => {
    await apiRequest<void>(API_ROUTES.AUTH.LOGOUT, { method: 'POST' }).catch(
      () => undefined,
    );
    setSession(null);
    setSlaAlerts([]);
  }, []);

  const dismissSlaAlert = useCallback((ticketId: string) => {
    setSlaAlerts((prev) => prev.filter((item) => item.ticketId !== ticketId));
  }, []);

  const clearRevokedMessage = useCallback(() => {
    setRevokedMessage(null);
  }, []);

  const value = useMemo(
    () => ({
      session,
      loading,
      socket,
      socketConnected,
      slaAlerts,
      revokedMessage,
      dismissSlaAlert,
      clearRevokedMessage,
      login,
      signup,
      logout,
    }),
    [
      session,
      loading,
      socket,
      socketConnected,
      slaAlerts,
      revokedMessage,
      dismissSlaAlert,
      clearRevokedMessage,
      login,
      signup,
      logout,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
