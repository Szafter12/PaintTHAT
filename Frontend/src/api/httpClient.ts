import { createCorrelationId, logger } from '../utils/logger';

export class ApiError extends Error {
  status: number;
  correlationId: string;
  isNetworkError: boolean;
  isTimeout: boolean;

  constructor(
    message: string,
    options: {
      status: number;
      correlationId: string;
      isNetworkError?: boolean;
      isTimeout?: boolean;
    }
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = options.status;
    this.correlationId = options.correlationId;
    this.isNetworkError = options.isNetworkError ?? false;
    this.isTimeout = options.isTimeout ?? false;
  }
}

export interface ApiFetchOptions extends RequestInit {
  timeoutMs?: number;
  retries?: number;
  skipAuthExpiryHandler?: boolean;
}

let unauthorizedHandler: (() => void) | null = null;

export function registerUnauthorizedHandler(handler: () => void): void {
  unauthorizedHandler = handler;
}

function extractProblemMessage(data: unknown, fallback: string): string {
  if (!data || typeof data !== 'object') return fallback;

  const payload = data as {
    detail?: string;
    message?: string;
    title?: string;
    errors?: Record<string, string[]>;
  };

  if (typeof payload.detail === 'string' && payload.detail.trim().length > 0) {
    return payload.detail;
  }
  if (typeof payload.message === 'string' && payload.message.trim().length > 0) {
    return payload.message;
  }
  if (payload.errors && typeof payload.errors === 'object') {
    const firstErrors = Object.values(payload.errors).find(
      (arr) => Array.isArray(arr) && arr.length > 0
    );
    if (firstErrors) return firstErrors[0];
  }
  if (typeof payload.title === 'string' && payload.title.trim().length > 0) {
    return payload.title;
  }
  return fallback;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function apiFetch<T>(url: string, options: ApiFetchOptions = {}): Promise<T> {
  const {
    timeoutMs = 10_000,
    retries,
    skipAuthExpiryHandler = false,
    headers,
    method = 'GET',
    ...rest
  } = options;

  const upperMethod = method.toUpperCase();
  const maxRetries = retries ?? (upperMethod === 'GET' || upperMethod === 'HEAD' ? 2 : 0);
  const correlationId = createCorrelationId();

  const mergedHeaders: Record<string, string> = {
    'X-Correlation-Id': correlationId,
    ...(headers as Record<string, string> | undefined),
  };

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        ...rest,
        method: upperMethod,
        headers: mergedHeaders,
        signal: controller.signal,
      });

      clearTimeout(timer);

      const responseCorrelationId = response.headers.get('X-Correlation-Id') || correlationId;

      if (response.ok) {
        if (response.status === 204) {
          return undefined as T;
        }
        const text = await response.text();
        return (text ? JSON.parse(text) : undefined) as T;
      }

      const errorBody = await response.json().catch(() => null);
      const message = extractProblemMessage(errorBody, `Błąd serwera (HTTP ${response.status}).`);

      if (response.status === 401 && !skipAuthExpiryHandler) {
        unauthorizedHandler?.();
      }

      const isTransient = response.status === 502 || response.status === 503 || response.status === 504;
      if (isTransient && attempt < maxRetries) {
        const delay = 300 * 2 ** attempt + Math.random() * 200;
        logger.warn(`Ponawiam ${upperMethod} ${url} po HTTP ${response.status}`, {
          component: 'httpClient',
          correlationId: responseCorrelationId,
        });
        await sleep(delay);
        continue;
      }

      if (response.status >= 500) {
        logger.error(`HTTP ${response.status} na ${upperMethod} ${url}: ${message}`, {
          component: 'httpClient',
          correlationId: responseCorrelationId,
        });
      }

      throw new ApiError(message, {
        status: response.status,
        correlationId: responseCorrelationId,
      });
    } catch (err) {
      clearTimeout(timer);

      if (err instanceof ApiError) {
        throw err;
      }

      const isTimeout = err instanceof DOMException && err.name === 'AbortError';
      if (attempt < maxRetries) {
        const delay = 300 * 2 ** attempt + Math.random() * 200;
        await sleep(delay);
        continue;
      }

      const msg = isTimeout
        ? 'Serwer nie odpowiedział na czas. Spróbuj ponownie.'
        : 'Brak połączenia z serwerem. Sprawdź internet.';

      logger.error(`${msg} (${upperMethod} ${url})`, {
        component: 'httpClient',
        correlationId,
        stack: err instanceof Error ? err.stack : undefined,
      });

      throw new ApiError(msg, {
        status: 0,
        correlationId,
        isNetworkError: !isTimeout,
        isTimeout,
      });
    }
  }

  throw new ApiError('Nie udało się wykonać żądania.', {
    status: 0,
    correlationId,
    isNetworkError: true,
  });
}