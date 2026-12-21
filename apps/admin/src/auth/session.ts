import { reactive } from 'vue';
import type { AdminMe, AuthTokens, UserMe } from '../api/types';

const ACCESS_KEY = 'wah.admin.access';
const REFRESH_KEY = 'wah.admin.refresh';

export interface SessionState {
  accessToken: string | null;
  refreshToken: string | null;
  user: UserMe | null;
  admin: AdminMe | null;
}

const state: SessionState = reactive({
  accessToken: readStorage(ACCESS_KEY),
  refreshToken: readStorage(REFRESH_KEY),
  user: null,
  admin: null,
});

function readStorage(key: string): string | null {
  if (typeof sessionStorage === 'undefined') {
    return null;
  }
  return sessionStorage.getItem(key);
}

function writeStorage(key: string, value: string | null): void {
  if (typeof sessionStorage === 'undefined') {
    return;
  }
  if (value) {
    sessionStorage.setItem(key, value);
    return;
  }
  sessionStorage.removeItem(key);
}

export function getSession(): SessionState {
  return state;
}

export function setTokens(tokens: AuthTokens): void {
  state.accessToken = tokens.accessToken;
  state.refreshToken = tokens.refreshToken;
  writeStorage(ACCESS_KEY, tokens.accessToken);
  writeStorage(REFRESH_KEY, tokens.refreshToken);
}

export function setIdentity(user: UserMe, admin: AdminMe): void {
  state.user = user;
  state.admin = admin;
}

export function clearSession(): void {
  state.accessToken = null;
  state.refreshToken = null;
  state.user = null;
  state.admin = null;
  writeStorage(ACCESS_KEY, null);
  writeStorage(REFRESH_KEY, null);
}

export function isAuthenticated(): boolean {
  return Boolean(state.accessToken);
}
