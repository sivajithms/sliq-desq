import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiRequest } from './httpClient';

describe('client/api/httpClient', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sends credentials and JSON Content-Type header when body is present', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const data = await apiRequest<{ ok: boolean }>('/api/test', {
      method: 'POST',
      body: JSON.stringify({ hello: 'world' }),
    });

    expect(data).toEqual({ ok: true });
    const [, init] = fetchSpy.mock.calls[0]!;
    expect(init?.credentials).toBe('include');
    expect((init?.headers as Headers).get('Content-Type')).toBe('application/json');
  });

  it('returns undefined on 204 No Content', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }));
    const data = await apiRequest<void>('/api/auth/logout', { method: 'POST' });
    expect(data).toBeUndefined();
  });

  it('throws ApiError with structured server error fields', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: 'INVALID_STATUS_TRANSITION',
            message: 'Cannot reopen closed ticket',
            details: { status: ['closed'] },
          },
        }),
        { status: 409, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    await expect(apiRequest('/api/tickets/1')).rejects.toMatchObject({
      name: 'ApiError',
      status: 409,
      code: 'INVALID_STATUS_TRANSITION',
      message: 'Cannot reopen closed ticket',
      details: { status: ['closed'] },
    });
  });

  it('falls back cleanly when error response is non-JSON', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('Bad Gateway', { status: 502 }),
    );

    let caught: unknown;
    try {
      await apiRequest('/api/health');
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ApiError);
    expect(caught).toMatchObject({
      status: 502,
      code: 'REQUEST_FAILED',
      message: 'Request failed with status 502',
    });
  });
});
