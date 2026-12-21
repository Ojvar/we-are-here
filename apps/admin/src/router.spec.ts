import { describe, expect, it } from 'vitest';
import { clearSession } from './auth/session';
import { router } from './router';

describe('Admin route guard', () => {
  it('redirects unauthenticated users to login', async () => {
    clearSession();
    await router.push('/');
    await router.isReady();
    expect(router.currentRoute.value.name).toBe('login');
  });
});
