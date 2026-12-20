import { logger } from './logger';

export function registerGlobalErrorHandlers(): () => void {
  const handleError = (event: ErrorEvent) => {
    const err = event.error instanceof Error ? event.error : undefined;
    logger.error(event.message || 'Nieobsłużony błąd JS', {
      component: 'window.onerror',
      stack: err?.stack,
      data: {
        filename: event.filename,
        line: event.lineno,
        column: event.colno,
      },
    });
  };

  const handleRejection = (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    const message =
      reason instanceof Error ? reason.message : typeof reason === 'string' ? reason : 'Nieznany błąd Promise';

    logger.error(message, {
      component: 'unhandledrejection',
      stack: reason instanceof Error ? reason.stack : undefined,
    });
  };

  window.addEventListener('error', handleError);
  window.addEventListener('unhandledrejection', handleRejection);

  // Podstawowy pomiar czasu ładowania strony
  try {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    if (nav && nav.loadEventEnd > 0) {
      logger.info('Page navigation timing', {
        component: 'perf',
        data: {
          ttfbMs: Math.round(nav.responseStart - nav.requestStart),
          domReadyMs: Math.round(nav.domContentLoadedEventEnd),
        },
      });
    }
  } catch {
    // Brak wsparcia w starszych przeglądarkach / jsdom
  }

  return () => {
    window.removeEventListener('error', handleError);
    window.removeEventListener('unhandledrejection', handleRejection);
  };
}