import { useEffect, useState, type FormEvent } from 'react';
import {
  loginHostRequest,
  registerHostRequest,
  type AuthHostProfile,
} from '../api/authApi';
import { showNotice } from '../hooks/notice';

interface MenuViewProps {
  onHOST: (username: string, avatar: string) => void;
  onSwitchToPlayer: () => void;
  authUser?: AuthHostProfile | null;
  isAuthLoading?: boolean;
  onAuthSuccess?: (user: AuthHostProfile) => void;
  onAccountLogout?: () => void;
}

function checkIsMobilePhone(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isPhoneUserAgent =
    /Android.*Mobile|iPhone|iPod|Windows Phone|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  const isSmallViewport = window.innerWidth < 768;
  return isPhoneUserAgent || isSmallViewport;
}

export function MenuView({
  onHOST,
  onSwitchToPlayer,
  authUser = null,
  isAuthLoading = false,
  onAuthSuccess,
  onAccountLogout,
}: MenuViewProps) {
  const [isMobileBlocked, setIsMobileBlocked] = useState<boolean>(() => checkIsMobilePhone());
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const handleResize = () => {
      setIsMobileBlocked(checkIsMobilePhone());
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMsg('Podaj adres email oraz hasło.');
      return;
    }

    if (authMode === 'register' && password !== confirmPassword) {
      setErrorMsg('Hasła nie są identyczne.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (authMode === 'register') {
        await registerHostRequest(trimmedEmail, password, confirmPassword);
        showNotice('Konto zostało utworzone. Zalogowano automatycznie.', {
          title: 'Rejestracja udana',
          type: 'info',
        });
      }

      const profile = await loginHostRequest(trimmedEmail, password);
      onAuthSuccess?.(profile);
      setPassword('');
      setConfirmPassword('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Wystąpił błąd autoryzacji.';
      setErrorMsg(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isMobileBlocked) {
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
            maxWidth: '420px',
            padding: '28px',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px',
          }}
        >
          <div style={{ fontSize: '42px' }}>🖥️</div>
          <h2 style={{ margin: 0 }}>Panel Hosta wymaga większego ekranu</h2>
          <p style={{ color: '#cbd5e1', fontSize: '15px', lineHeight: 1.5, margin: 0 }}>
            Hostowanie rozgrywki (tablica do rysowania, kod QR i tabela wyników) nie jest
            dostępne na telefonie. Uruchom adres <strong>/host</strong> na komputerze, laptopie
            lub telewizorze.
          </p>
          <button
            type="button"
            className="game-btn"
            style={{ width: '100%', padding: '14px', fontSize: '17px', cursor: 'pointer' }}
            onClick={onSwitchToPlayer}
          >
            Dołącz do gry jako Gracz
          </button>
        </section>
      </div>
    );
  }

  return (
    <div
      className="menu"
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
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
          maxWidth: '460px',
          display: 'flex',
          flexDirection: 'column',
          gap: '18px',
          padding: '32px',
        }}
      >
        <div style={{ textAlign: 'center' }}>
          <h2 style={{ margin: '0 0 6px 0' }}>Panel Hosta</h2>
          <p style={{ margin: 0, color: '#94a3b8', fontSize: '14px' }}>
            Zaloguj się, aby utworzyć pokój i zapisywać historię gier
          </p>
        </div>

        {isAuthLoading ? (
          <p style={{ color: '#aaa', textAlign: 'center' }}>Sprawdzanie sesji...</p>
        ) : authUser ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div
              style={{
                padding: '14px',
                borderRadius: '10px',
                background: 'rgba(0, 230, 118, 0.12)',
                border: '1px solid rgba(0, 230, 118, 0.4)',
              }}
            >
              <div style={{ fontSize: '13px', color: '#94a3b8' }}>Zalogowano jako:</div>
              <div style={{ fontSize: '18px', fontWeight: 700, color: '#fff', marginTop: '4px' }}>
                {authUser.email}
              </div>
            </div>

            <button
              type="button"
              className="game-btn"
              style={{ width: '100%', padding: '14px', fontSize: '18px', cursor: 'pointer' }}
              onClick={() => onHOST(authUser.email, '')}
            >
              Utwórz pokój
            </button>

            <button
              type="button"
              onClick={onAccountLogout}
              style={{
                background: 'transparent',
                border: '1px solid rgba(255, 255, 255, 0.25)',
                color: '#cbd5e1',
                padding: '10px',
                borderRadius: '8px',
                cursor: 'pointer',
              }}
            >
              Wyloguj się z konta
            </button>
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setErrorMsg(null);
                }}
                style={{
                  flex: 1,
                  padding: '10px',
                  borderRadius: '8px',
                  border: 'none',
                  cursor: 'pointer',
                  fontWeight: 700,
                  background: authMode === 'login' ? '#ffd800' : 'rgba(255,255,255,0.1)',
                  color: authMode === 'login' ? '#111' : '#fff',
                }}
              >
                Logowanie
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('register');
                  setErrorMsg(null);
                }}
                style={{
                  flex: 1,
                  padding: '10px',
                  borderRadius: '8px',
                  border: 'none',
                  cursor: 'pointer',
                  fontWeight: 700,
                  background: authMode === 'register' ? '#ffd800' : 'rgba(255,255,255,0.1)',
                  color: authMode === 'register' ? '#111' : '#fff',
                }}
              >
                Rejestracja
              </button>
            </div>

            <form
              onSubmit={handleAuthSubmit}
              style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}
            >
              <input
                type="email"
                className="game-input"
                placeholder="Adres email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />

              <input
                type="password"
                className="game-input"
                placeholder="Hasło (min. 6 znaków)"
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />

              {authMode === 'register' && (
                <input
                  type="password"
                  className="game-input"
                  placeholder="Powtórz hasło"
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              )}

              {errorMsg && (
                <div
                  style={{
                    color: '#ff6b6b',
                    background: 'rgba(255, 107, 107, 0.12)',
                    padding: '10px',
                    borderRadius: '8px',
                    fontSize: '14px',
                  }}
                >
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                className="game-btn"
                disabled={isSubmitting}
                style={{ width: '100%', padding: '12px', fontSize: '17px', cursor: 'pointer' }}
              >
                {isSubmitting
                  ? 'Przetwarzanie...'
                  : authMode === 'login'
                  ? 'Zaloguj się'
                  : 'Zarejestruj i zaloguj'}
              </button>
            </form>
          </>
        )}

        <div style={{ textAlign: 'center', marginTop: '4px' }}>
          <button
            type="button"
            onClick={onSwitchToPlayer}
            style={{
              background: 'none',
              border: 'none',
              color: '#94a3b8',
              textDecoration: 'underline',
              cursor: 'pointer',
              fontSize: '13px',
            }}
          >
            Chcesz dołączyć do gry jako gracz? Przejdź na stronę główną
          </button>
        </div>
      </section>
    </div>
  );
}