export const API_ROUTES = {
  HEALTH: '/api/health',
  AUTH: {
    SIGNUP: '/api/auth/signup',
    LOGIN: '/api/auth/login',
    LOGOUT: '/api/auth/logout',
    ME: '/api/auth/me',
  },
  MEMBERS: {
    BASE: '/api/members',
    byId: (id: string) => `/api/members/${id}`,
  },
  TICKETS: {
    BASE: '/api/tickets',
    byId: (id: string) => `/api/tickets/${id}`,
    comments: (id: string) => `/api/tickets/${id}/comments`,
  },
} as const;

export interface ApiErrorBody {
  code: string;
  message: string;
  details?: unknown;
}

export interface ApiErrorResponse {
  error: ApiErrorBody;
}
