import { API_CONFIG } from './config';
import { ApiError, apiFetch } from './httpClient';

const TOKEN_STORAGE_KEY = 'paintthat_host_token';

export interface AuthHostProfile {
  userId: string;
  email: string;
}

export function getStoredAuthToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredAuthToken(token: string): void {
  localStorage.setItem(TOKEN_STORAGE_KEY, token);
}

export function clearStoredAuthToken(): void {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
}

export function getAuthHeaders(): Record<string, string> {
  const token = getStoredAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function registerHostRequest(
  email: string,
  password: string,
  passwordRepeat: string
): Promise<void> {
  await apiFetch<void>(`${API_CONFIG.ASPNET_BASE_URL}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, passwordRepeat }),
    skipAuthExpiryHandler: true,
  });
}

export async function loginHostRequest(email: string, password: string): Promise<AuthHostProfile> {
  const data = await apiFetch<{ token?: string }>(`${API_CONFIG.ASPNET_BASE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
    skipAuthExpiryHandler: true,
  });

  return finalizeSession(data?.token);
}

export async function googleLoginHostRequest(
  idToken: string,
  rememberMe = true
): Promise<AuthHostProfile> {
  const data = await apiFetch<{ token?: string }>(`${API_CONFIG.ASPNET_BASE_URL}/auth/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken, rememberMe }),
    skipAuthExpiryHandler: true,
  });

  return finalizeSession(data?.token);
}

async function finalizeSession(token?: string): Promise<AuthHostProfile> {
  if (!token) {
    throw new Error('Serwer nie zwrócił tokenu logowania.');
  }

  setStoredAuthToken(token);
  const profile = await fetchCurrentHostRequest(token);
  if (!profile) {
    clearStoredAuthToken();
    throw new Error('Nie udało się pobrać profilu użytkownika.');
  }
  return profile;
}

export async function fetchCurrentHostRequest(tokenOverride?: string): Promise<AuthHostProfile | null> {
  const token = tokenOverride ?? getStoredAuthToken();
  if (!token) return null;

  try {
    const data = await apiFetch<AuthHostProfile>(`${API_CONFIG.ASPNET_BASE_URL}/auth/me`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
      skipAuthExpiryHandler: true,
    });
    return {
      userId: data.userId,
      email: data.email,
    };
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      clearStoredAuthToken();
    }
    return null;
  }
}