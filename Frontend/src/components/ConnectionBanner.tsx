import { useEffect, useState } from 'react';
import type { SocketConnectionState } from '../utils/reconnectingSocket';

interface ConnectionBannerProps {
  wsState?: SocketConnectionState;
  attempt?: number;
  maxAttempts?: number;
}

export function ConnectionBanner({
  wsState = 'idle',
  attempt = 0,
  maxAttempts = 5,
}: ConnectionBannerProps) {
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  useEffect(() => {
    const goOnline = () => setIsOffline(false);
    const goOffline = () => setIsOffline(true);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  if (!isOffline && wsState !== 'reconnecting' && wsState !== 'failed') {
    return null;
  }

  const isFailed = wsState === 'failed';
  const text = isOffline
    ? 'Brak połączenia z internetem. Oczekiwanie na sieć...'
    : isFailed
    ? 'Utracono połączenie z serwerem gry.'
    : `Ponowne łączenie z serwerem gry... (próba ${attempt}/${maxAttempts})`;

  return (
    <div
      role="status"
      style={{
        position: 'fixed',
        top: '12px',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 9999,
        padding: '10px 20px',
        borderRadius: '10px',
        background: isFailed || isOffline ? 'rgba(255, 46, 85, 0.92)' : 'rgba(255, 193, 7, 0.95)',
        color: isFailed || isOffline ? '#fff' : '#111',
        fontWeight: 700,
        fontSize: '15px',
        boxShadow: '0 6px 24px rgba(0, 0, 0, 0.45)',
        pointerEvents: 'none',
      }}
    >
      {text}
    </div>
  );
}