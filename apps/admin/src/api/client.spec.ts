import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSession, getSession, setTokens } from '../auth/session';
import { apiRequest, login } from './client';

describe('API client', () => {
  afterEach(() => {
    clearSession();
    vi.unstubAllGlobals();
  });

  it('stores tokens after login', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            accessToken: 'access',
            refreshToken: 'refresh',
            tokenType: 'Bearer',
            expiresIn: 900,
            sessionFamilyId: 'family',
          }),
      }),
    );

    await login('admin@example.com', 'correct-horse-battery');
    expect(getSession().accessToken).toBe('access');
    expect(getSession().refreshToken).toBe('refresh');
  });

  it('refreshes the access token after a 401 and retries the request', async () => {
    setTokens({
      accessToken: 'expired',
      refreshToken: 'refresh',
      tokenType: 'Bearer',
      expiresIn: 900,
      sessionFamilyId: 'family',
    });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        text: async () => JSON.stringify({ message: 'expired' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          accessToken: 'next-access',
          refreshToken: 'next-refresh',
          tokenType: 'Bearer',
          expiresIn: 900,
          sessionFamilyId: 'family',
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ status: 'ok' }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const result = await apiRequest<{ status: string }>('/api/v1/admin/dashboard');
    expect(result.status).toBe('ok');
    expect(getSession().accessToken).toBe('next-access');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
