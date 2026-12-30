import type { ApiErrorResponse } from '@sliqdesk/shared';

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const data = (await response.json().catch(() => null)) as T | ApiErrorResponse | null;

  if (!response.ok) {
    const errBody = (data as ApiErrorResponse | null)?.error;
    throw new ApiError(
      response.status,
      errBody?.code ?? 'REQUEST_FAILED',
      errBody?.message ?? `Request failed with status ${response.status}`,
      errBody?.details,
    );
  }

  return data as T;
}
