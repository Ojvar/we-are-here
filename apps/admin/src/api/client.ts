import { clearSession, getSession, setTokens } from '../auth/session';
import type { ApiErrorBody, AuthTokens } from './types';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string | undefined;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export function apiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL;
  if (typeof configured === 'string' && configured.length > 0) {
    return configured.replace(/\/$/, '');
  }
  return 'http://localhost:3000';
}

function errorMessage(body: ApiErrorBody, fallback: string): string {
  if (typeof body.message === 'string' && body.message.length > 0) {
    return body.message;
  }
  if (Array.isArray(body.message) && body.message[0]) {
    return body.message[0];
  }
  return fallback;
}

async function parseBody(response: Response): Promise<unknown> {
  if (response.status === 204) {
    return null;
  }
  const text = await response.text();
  if (!text) {
    return null;
  }
  return JSON.parse(text) as unknown;
}

let refreshInFlight: Promise<boolean> | null = null;

async function refreshTokens(): Promise<boolean> {
  const refreshToken = getSession().refreshToken;
  if (!refreshToken) {
    return false;
  }
  const response = await fetch(`${apiBaseUrl()}/api/v1/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });
  if (!response.ok) {
    clearSession();
    return false;
  }
  const tokens = (await response.json()) as AuthTokens;
  setTokens(tokens);
  return true;
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    auth?: boolean;
    retry?: boolean;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.auth !== false) {
    const accessToken = getSession().accessToken;
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
  }

  const response = await fetch(`${apiBaseUrl()}${path}`, {
    method: options.method ?? 'GET',
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });

  if (response.status === 401 && options.auth !== false && options.retry !== false) {
    refreshInFlight ??= refreshTokens().finally(() => {
      refreshInFlight = null;
    });
    const refreshed = await refreshInFlight;
    if (refreshed) {
      return apiRequest<T>(path, { ...options, retry: false });
    }
  }

  const payload = await parseBody(response);
  if (!response.ok) {
    const body = (payload ?? {}) as ApiErrorBody;
    throw new ApiError(response.status, errorMessage(body, 'Request failed'), body.code);
  }
  return payload as T;
}

export async function apiDownload(path: string): Promise<Blob> {
  const headers: Record<string, string> = {};
  const accessToken = getSession().accessToken;
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  const response = await fetch(`${apiBaseUrl()}${path}`, { headers });
  if (!response.ok) {
    throw new ApiError(response.status, 'Export failed');
  }
  return response.blob();
}

export async function login(email: string, password: string): Promise<AuthTokens> {
  const tokens = await apiRequest<AuthTokens>('/api/v1/auth/login', {
    method: 'POST',
    auth: false,
    body: { email, password },
  });
  setTokens(tokens);
  return tokens;
}

export async function logout(): Promise<void> {
  try {
    await apiRequest<null>('/api/v1/auth/logout', { method: 'POST' });
  } finally {
    clearSession();
  }
}
