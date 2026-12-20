import { logger } from './logger';

export type SocketConnectionState = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'failed';

export interface ReconnectingSocketOptions {
  url: string;
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  onOpen?: (socket: WebSocket, isReconnect: boolean) => void;
  onMessage?: (event: MessageEvent<string>) => void;
  onStateChange?: (state: SocketConnectionState, attempt: number, maxAttempts: number) => void;
  onExhausted?: () => void;
}

export class ReconnectingSocket {
  private readonly url: string;
  private readonly maxAttempts: number;
  private readonly baseDelayMs: number;
  private readonly maxDelayMs: number;
  private readonly options: ReconnectingSocketOptions;

  private ws: WebSocket | null = null;
  private manualClose = false;
  private hasOpenedOnce = false;
  private attempt = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  private handleOnline = (): void => {
    if (this.manualClose || this.ws?.readyState === WebSocket.OPEN) return;
    logger.info('Odzyskano sieć — ponawiam połączenie WS natychmiast.', {
      component: 'ReconnectingSocket',
    });
    this.clearRetryTimer();
    this.connect();
  };

  constructor(options: ReconnectingSocketOptions) {
    this.url = options.url;
    this.maxAttempts = options.maxAttempts ?? 5;
    this.baseDelayMs = options.baseDelayMs ?? 1000;
    this.maxDelayMs = options.maxDelayMs ?? 8000;
    this.options = options;

    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.handleOnline);
    }
    this.connect();
  }

  private setState(state: SocketConnectionState): void {
    this.options.onStateChange?.(state, this.attempt, this.maxAttempts);
  }

  private clearRetryTimer(): void {
    if (this.retryTimer !== null) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private connect(): void {
    if (this.manualClose) return;

    this.setState(this.hasOpenedOnce ? 'reconnecting' : 'connecting');

    try {
      const socket = new WebSocket(this.url);
      this.ws = socket;

      socket.onopen = () => {
        const isReconnect = this.hasOpenedOnce;
        this.hasOpenedOnce = true;
        this.attempt = 0;
        this.setState('open');
        this.options.onOpen?.(socket, isReconnect);
      };

      socket.onmessage = (event) => {
        this.options.onMessage?.(event as MessageEvent<string>);
      };

      socket.onerror = () => {
        logger.warn('Błąd połączenia WebSocket.', {
          component: 'ReconnectingSocket',
        });
      };

      socket.onclose = (event) => {
        this.ws = null;
        if (this.manualClose) {
          this.setState('idle');
          return;
        }

        // Normalne zamknięcie przez serwer (np. brak pokoju / wyrzucenie) — nie ponawiaj
        if (event.code === 1000 && event.reason) {
          this.setState('idle');
          this.options.onExhausted?.();
          return;
        }

        this.scheduleReconnect();
      };
    } catch (err) {
      logger.error('Wyjątek podczas tworzenia WebSocket', {
        component: 'ReconnectingSocket',
        stack: err instanceof Error ? err.stack : undefined,
      });
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.attempt >= this.maxAttempts) {
      logger.error('Wyczerpano limit prób ponownego połączenia WS.', {
        component: 'ReconnectingSocket',
      });
      this.setState('failed');
      this.options.onExhausted?.();
      return;
    }

    this.attempt += 1;
    const expDelay = Math.min(this.maxDelayMs, this.baseDelayMs * 2 ** (this.attempt - 1));
    const jitter = Math.random() * 400;
    const delayMs = Math.round(expDelay + jitter);

    this.setState('reconnecting');
    logger.warn(`Ponawiam WebSocket (próba ${this.attempt}/${this.maxAttempts}) za ${delayMs} ms`, {
      component: 'ReconnectingSocket',
    });

    this.clearRetryTimer();
    this.retryTimer = setTimeout(() => this.connect(), delayMs);
  }

  send(data: string): boolean {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(data);
      return true;
    }
    return false;
  }

  close(): void {
    this.manualClose = true;
    this.clearRetryTimer();
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.handleOnline);
    }
    if (this.ws) {
      this.ws.close(1000, 'client_closed');
      this.ws = null;
    }
    this.setState('idle');
  }
}