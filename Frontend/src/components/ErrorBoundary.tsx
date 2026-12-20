import { Component, type ErrorInfo, type ReactNode } from 'react';
import { createCorrelationId, logger } from '../utils/logger';

interface ErrorBoundaryProps {
  children: ReactNode;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorId: string | null;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorId: null,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorId: createCorrelationId(),
      errorMessage: error.message || 'Nieoczekiwany błąd interfejsu.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    logger.fatal(error.message || 'Crash renderowania React', {
      component: 'ErrorBoundary',
      correlationId: this.state.errorId ?? undefined,
      stack: `${error.stack ?? ''}\n${info.componentStack ?? ''}`,
    });
  }

  private handleRetry = (): void => {
    this.setState({ hasError: false, errorId: null, errorMessage: '' });
    this.props.onReset?.();
  };

  private handleGoHome = (): void => {
    const target = window.location.pathname.toLowerCase().startsWith('/host') ? '/host' : '/';
    window.location.assign(target);
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        className="menu"
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
          boxSizing: 'border-box',
        }}
      >
        <section
          className="panel"
          style={{
            width: '100%',
            maxWidth: '520px',
            padding: '36px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'stretch',
            gap: '16px',
            textAlign: 'center',
            boxSizing: 'border-box',
          }}
        >
          <h2 style={{ margin: 0, fontSize: '28px', color: '#ff5c7c' }}>Coś poszło nie tak</h2>
          <p style={{ margin: 0, color: '#cbd5e1', fontSize: '16px', lineHeight: 1.5 }}>
            Aplikacja napotkała nieoczekiwany błąd i została zatrzymana, aby zabezpieczyć sesję.
          </p>
          {this.state.errorId && (
            <div
              style={{
                padding: '10px 14px',
                borderRadius: '8px',
                background: 'rgba(255, 255, 255, 0.06)',
                color: '#94a3b8',
                fontSize: '13px',
                fontFamily: 'monospace',
              }}
            >
              ID zgłoszenia: {this.state.errorId}
            </div>
          )}
          <div style={{ display: 'flex', gap: '12px', marginTop: '8px' }}>
            <button
              type="button"
              className="game-btn"
              style={{ flex: 1, padding: '13px', fontSize: '16px', cursor: 'pointer' }}
              onClick={this.handleRetry}
            >
              Spróbuj ponownie
            </button>
            <button
              type="button"
              style={{
                flex: 1,
                padding: '13px',
                fontSize: '16px',
                borderRadius: '10px',
                border: '1px solid rgba(255,255,255,0.25)',
                background: 'transparent',
                color: '#fff',
                cursor: 'pointer',
              }}
              onClick={this.handleGoHome}
            >
              Strona główna
            </button>
          </div>
        </section>
      </div>
    );
  }
}