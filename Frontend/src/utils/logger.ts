import { API_CONFIG } from '../api/config';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'fatal';

interface Breadcrumb {
  timestamp: string;
  level: LogLevel;
  message: string;
}

export interface LogContext {
  component?: string;
  correlationId?: string;
  stack?: string;
  data?: Record<string, unknown>;
}

const MAX_BREADCRUMBS = 20;
const MAX_REMOTE_PER_MINUTE = 10;
const SENSITIVE_KEY_REGEX = /password|token|secret|authorization|cookie/i;

const breadcrumbs: Breadcrumb[] = [];
let sentTimestamps: number[] = [];

function randomId(length: number): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '').slice(0, length);
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`.slice(0, length);
}

export const SESSION_ID = randomId(12);

export function createCorrelationId(): string {
  return randomId(16);
}

function sanitizeData(data?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!data) return undefined;
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    cleaned[key] = SENSITIVE_KEY_REGEX.test(key) ? '[REDACTED]' : value;
  }
  return cleaned;
}

function recordBreadcrumb(level: LogLevel, message: string): void {
  breadcrumbs.push({
    timestamp: new Date().toISOString(),
    level,
    message: message.slice(0, 200),
  });
  if (breadcrumbs.length > MAX_BREADCRUMBS) {
    breadcrumbs.shift();
  }
}

function canSendRemote(): boolean {
  const now = Date.now();
  sentTimestamps = sentTimestamps.filter((ts) => now - ts < 60_000);
  if (sentTimestamps.length >= MAX_REMOTE_PER_MINUTE) {
    return false;
  }
  sentTimestamps.push(now);
  return true;
}

function shipToBackend(level: LogLevel, message: string, context?: LogContext): void {
  if (level !== 'error' && level !== 'fatal' && level !== 'warn') return;
  if (typeof window === 'undefined' || !canSendRemote()) return;

  const payload = {
    level,
    message: message.slice(0, 1000),
    stack: context?.stack?.slice(0, 4000),
    component: context?.component?.slice(0, 120),
    url: window.location.pathname + window.location.search,
    sessionId: SESSION_ID,
    correlationId: context?.correlationId,
    breadcrumbs: breadcrumbs.slice(-15).map((b) => `[${b.timestamp}] ${b.level}: ${b.message}`),
  };

  void fetch(`${API_CONFIG.ASPNET_BASE_URL}/client-logs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    keepalive: true,
  }).catch(() => {
    // Nigdy nie loguj błędu wysyłki logów, żeby uniknąć pętli nieskończonej
  });
}

function write(level: LogLevel, message: string, context?: LogContext): void {
  const safeData = sanitizeData(context?.data);
  recordBreadcrumb(level, context?.component ? `[${context.component}] ${message}` : message);

  const prefix = `[PaintThat][${level.toUpperCase()}]${context?.component ? `[${context.component}]` : ''}`;
  if (level === 'fatal' || level === 'error') {
    console.error(prefix, message, safeData ?? '', context?.stack ?? '');
  } else if (level === 'warn') {
    console.warn(prefix, message, safeData ?? '');
  } else if (import.meta.env.DEV) {
    console.info(prefix, message, safeData ?? '');
  }

  shipToBackend(level, message, context);
}

export const logger = {
  debug: (message: string, context?: LogContext) => write('debug', message, context),
  info: (message: string, context?: LogContext) => write('info', message, context),
  warn: (message: string, context?: LogContext) => write('warn', message, context),
  error: (message: string, context?: LogContext) => write('error', message, context),
  fatal: (message: string, context?: LogContext) => write('fatal', message, context),
};