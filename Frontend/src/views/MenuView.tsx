import { useEffect, useState, type FormEvent } from 'react';
import {
  googleLoginHostRequest,
  loginHostRequest,
  registerHostRequest,
  type AuthHostProfile,
} from '../api/authApi';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { showNotice } from '../hooks/notice';

interface MenuViewProps {
  onHOST: (username: string, avatar: string) => void;
  onPLAYER?: (code: string, avatar: string) => void;
  onSwitchToPlayer?: () => void;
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
  onPLAYER,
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

  const handleGoToPlayer = () => {
    if (onSwitchToPlayer) {
      onSwitchToPlayer();
    } else if (onPLAYER) {
      onPLAYER('', '');
    }
  };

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

  const handleGoogleCredential = async (idToken: string) => {
    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      const profile = await googleLoginHostRequest(idToken, true);
      onAuthSuccess?.(profile);
      showNotice(`Zalogowano jako ${profile.email}.`, {
        title: 'Logowanie Google',
        type: 'info',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Nie udało się zalogować przez Google.';
      setErrorMsg(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const fullWidthInputStyle: React.CSSProperties = {
    width: '100%',
    maxWidth: '100%',
    boxSizing: 'border-box',
    padding: '15px 18px',
    fontSize: '19px',
    margin: 0,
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
            maxWidth: '460px',
            padding: '32px',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'stretch',
            gap: '18px',
            boxSizing: 'border-box',
          }}
        >
          <div style={{ fontSize: '46px' }}>🖥️</div>
          <h2 style={{ margin: 0, fontSize: '26px' }}>Panel Hosta wymaga większego ekranu</h2>
          <p style={{ color: '#cbd5e1', fontSize: '16px', lineHeight: 1.5, margin: 0 }}>
            Hostowanie rozgrywki (tablica do rysowania, kod QR i tabela wyników) nie jest
            dostępne na telefonie. Uruchom adres <strong>/host</strong> na komputerze, laptopie
            lub telewizorze.
          </p>
          <button
            type="button"
            className="game-btn"
            style={{
              width: '100%',
              maxWidth: '100%',
              padding: '15px',
              fontSize: '18px',
              cursor: 'pointer',
              boxSizing: 'border-box',
            }}
            onClick={handleGoToPlayer}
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
        padding: '32px',
        boxSizing: 'border-box',
      }}
    >
      <section
        className="panel"
        style={{
          width: '100%',
          maxWidth: '580px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'stretch',
          gap: '22px',
          padding: '42px 48px',
          boxSizing: 'border-box',
        }}
      >
        <div style={{ textAlign: 'center', width: '100%' }}>
          <h2 style={{ margin: '0 0 8px 0', fontSize: '36px' }}>Panel Hosta</h2>
          <p style={{ margin: 0, color: '#94a3b8', fontSize: '16px' }}>
            Zaloguj się, aby utworzyć pokój i zapisywać historię gier
          </p>
        </div>

        {isAuthLoading ? (
          <p style={{ color: '#aaa', textAlign: 'center', fontSize: '18px' }}>
            Sprawdzanie sesji...
          </p>
        ) : authUser ? (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'stretch',
              gap: '18px',
              width: '100%',
            }}
          >
            <div
              style={{
                width: '100%',
                padding: '18px 20px',
                borderRadius: '12px',
                background: 'rgba(0, 230, 118, 0.14)',
                border: '2px solid rgba(0, 230, 118, 0.65)',
                boxShadow: '0 0 18px rgba(0, 230, 118, 0.18)',
                textAlign: 'center',
                boxSizing: 'border-box',
              }}
            >
              <div style={{ fontSize: '14px', color: '#94a3b8' }}>Zalogowano jako:</div>
              <div
                style={{
                  fontSize: '22px',
                  fontWeight: 700,
                  color: '#69f0ae',
                  marginTop: '6px',
                  wordBreak: 'break-all',
                }}
              >
                {authUser.email}
              </div>
            </div>

            <button
              type="button"
              className="game-btn"
              style={{
                width: '100%',
                maxWidth: '100%',
                padding: '16px',
                fontSize: '21px',
                cursor: 'pointer',
                boxSizing: 'border-box',
              }}
              onClick={() => onHOST(authUser.email, '')}
            >
              Utwórz pokój
            </button>

            <button
              type="button"
              onClick={onAccountLogout}
              style={{
                width: '100%',
                maxWidth: '100%',
                padding: '15px',
                fontSize: '19px',
                fontWeight: 700,
                borderRadius: '12px',
                background: 'rgba(255, 46, 85, 0.14)',
                border: '2px solid rgba(255, 46, 85, 0.78)',
                boxShadow: '0 0 18px rgba(255, 46, 85, 0.22)',
                color: '#ff5c7c',
                cursor: 'pointer',
                boxSizing: 'border-box',
                transition: 'transform 0.15s ease, background 0.15s ease',
              }}
            >
              Wyloguj się z konta
            </button>
          </div>
        ) : (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'stretch',
              gap: '18px',
              width: '100%',
            }}
          >
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '12px',
                width: '100%',
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setErrorMsg(null);
                }}
                style={{
                  width: '100%',
                  padding: '14px',
                  borderRadius: '10px',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '19px',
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
                  width: '100%',
                  padding: '14px',
                  borderRadius: '10px',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '19px',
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
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'stretch',
                gap: '14px',
                width: '100%',
              }}
            >
              <input
                type="email"
                className="game-input"
                placeholder="Adres email"
                style={fullWidthInputStyle}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />

              <input
                type="password"
                className="game-input"
                placeholder="Hasło (min. 6 znaków)"
                minLength={6}
                style={fullWidthInputStyle}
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
                  style={fullWidthInputStyle}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              )}

              {errorMsg && (
                <div
                  style={{
                    width: '100%',
                    color: '#ff6b6b',
                    background: 'rgba(255, 107, 107, 0.14)',
                    border: '1px solid rgba(255, 107, 107, 0.45)',
                    padding: '12px 14px',
                    borderRadius: '10px',
                    fontSize: '15px',
                    boxSizing: 'border-box',
                  }}
                >
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                className="game-btn"
                disabled={isSubmitting}
                style={{
                  width: '100%',
                  maxWidth: '100%',
                  padding: '15px',
                  fontSize: '20px',
                  marginTop: '4px',
                  cursor: 'pointer',
                  boxSizing: 'border-box',
                }}
              >
                {isSubmitting
                  ? 'Przetwarzanie...'
                  : authMode === 'login'
                  ? 'Zaloguj się'
                  : 'Zarejestruj i zaloguj'}
              </button>
            </form>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                color: '#64748b',
                fontSize: '14px',
                margin: '4px 0',
              }}
            >
              <div style={{ flex: 1, height: '1px', background: 'rgba(255,255,255,0.14)' }} />
              <span>lub</span>
              <div style={{ flex: 1, height: '1px', background: 'rgba(255,255,255,0.14)' }} />
            </div>

            <GoogleSignInButton
              mode={authMode}
              disabled={isSubmitting}
              onCredential={handleGoogleCredential}
              onError={(msg) => setErrorMsg(msg)}
            />
          </div>
        )}

        <div style={{ textAlign: 'center', marginTop: '4px', width: '100%' }}>
          <button
            type="button"
            onClick={handleGoToPlayer}
            style={{
              background: 'none',
              border: 'none',
              color: '#94a3b8',
              textDecoration: 'underline',
              cursor: 'pointer',
              fontSize: '15px',
            }}
          >
            Chcesz dołączyć do gry jako gracz? Przejdź na stronę główną
          </button>
        </div>
      </section>
    </div>
  );
}