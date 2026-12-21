import { API_CONFIG } from './config';

const TOKEN_STORAGE_KEY = 'paintthat_host_token';

export interface AuthHostProfile {
  userId: string;
  email: string;
}

function extractApiError(data: unknown, fallback: string): string {
  if (!data || typeof data !== 'object') return fallback;

  const payload = data as {
    message?: string;
    errors?: Record<string, string[]>;
  };

  if (typeof payload.message === 'string' && payload.message.trim().length > 0) {
    return payload.message;
  }

  if (payload.errors && typeof payload.errors === 'object') {
    const firstFieldErrors = Object.values(payload.errors).find(
      (arr) => Array.isArray(arr) && arr.length > 0
    );
    if (firstFieldErrors) {
      return firstFieldErrors[0];
    }
  }

  return fallback;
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
  const response = await fetch(`${API_CONFIG.ASPNET_BASE_URL}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, passwordRepeat }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(extractApiError(data, 'Nie udało się zarejestrować konta.'));
  }
}

export async function loginHostRequest(email: string, password: string): Promise<AuthHostProfile> {
  const response = await fetch(`${API_CONFIG.ASPNET_BASE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.token) {
    throw new Error(extractApiError(data, 'Nieprawidłowy email lub hasło.'));
  }

  setStoredAuthToken(data.token);
  const profile = await fetchCurrentHostRequest(data.token);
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
    const response = await fetch(`${API_CONFIG.ASPNET_BASE_URL}/auth/me`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (!response.ok) {
      clearStoredAuthToken();
      return null;
    }

    const data = await response.json();
    return {
      userId: data.userId,
      email: data.email,
    };
  } catch {
    return null;
  }
}