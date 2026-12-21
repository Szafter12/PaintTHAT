import { useEffect, useRef, useState } from 'react';

const GIS_SCRIPT_ID = 'google-gsi-client-script';
const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

interface GoogleCredentialResponse {
  credential?: string;
  select_by?: string;
}

interface GoogleIdConfiguration {
  client_id: string;
  callback: (response: GoogleCredentialResponse) => void;
  auto_select?: boolean;
  cancel_on_tap_outside?: boolean;
}

interface GoogleButtonConfiguration {
  type?: 'standard' | 'icon';
  theme?: 'outline' | 'filled_blue' | 'filled_black';
  size?: 'large' | 'medium' | 'small';
  text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
  shape?: 'rectangular' | 'pill' | 'circle' | 'square';
  logo_alignment?: 'left' | 'center';
  width?: number;
  locale?: string;
}

interface GoogleAccountsId {
  initialize: (config: GoogleIdConfiguration) => void;
  renderButton: (parent: HTMLElement, options: GoogleButtonConfiguration) => void;
}

function getGoogleId(): GoogleAccountsId | undefined {
  if (typeof window === 'undefined') return undefined;
  const win = window as unknown as {
    google?: {
      accounts?: {
        id?: GoogleAccountsId;
      };
    };
  };
  return win.google?.accounts?.id;
}

let initializedClientId: string | null = null;
let activeCredentialCallback: ((idToken: string) => void) | null = null;

function loadGoogleScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (getGoogleId()) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const existing = document.getElementById(GIS_SCRIPT_ID) as HTMLScriptElement | null;
    if (existing) {
      if (getGoogleId()) {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => reject(new Error('Nie udało się załadować skryptu Google.')),
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.id = GIS_SCRIPT_ID;
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Nie udało się załadować skryptu Google.'));
    document.head.appendChild(script);
  });
}

interface GoogleSignInButtonProps {
  mode: 'login' | 'register';
  disabled?: boolean;
  onCredential: (idToken: string) => void;
  onError?: (message: string) => void;
}

export function GoogleSignInButton({
  mode,
  disabled = false,
  onCredential,
  onError,
}: GoogleSignInButtonProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onCredentialRef = useRef(onCredential);
  onCredentialRef.current = onCredential;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const clientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() || '';
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    if (!clientId) return;

    activeCredentialCallback = (idToken: string) => {
      onCredentialRef.current(idToken);
    };

    let cancelled = false;
    setLoadFailed(false);

    loadGoogleScript()
      .then(() => {
        const googleId = getGoogleId();
        if (cancelled || !containerRef.current || !googleId) return;

        if (initializedClientId !== clientId) {
          googleId.initialize({
            client_id: clientId,
            callback: (response) => {
              if (response.credential) {
                activeCredentialCallback?.(response.credential);
              } else {
                onErrorRef.current?.('Google nie zwrócił tokenu logowania.');
              }
            },
            cancel_on_tap_outside: true,
          });
          initializedClientId = clientId;
        }

        const measuredWidth = Math.min(400, Math.max(240, containerRef.current.clientWidth || 360));
        containerRef.current.innerHTML = '';
        googleId.renderButton(containerRef.current, {
          type: 'standard',
          theme: 'filled_black',
          size: 'large',
          text: mode === 'register' ? 'signup_with' : 'continue_with',
          shape: 'rectangular',
          logo_alignment: 'left',
          width: measuredWidth,
          locale: 'pl',
        });
      })
      .catch(() => {
        if (!cancelled) {
          setLoadFailed(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [clientId, mode]);

  if (!clientId) {
    return (
      <div
        style={{
          textAlign: 'center',
          fontSize: '13px',
          color: '#64748b',
          padding: '8px 0',
        }}
      >
        Logowanie Google nie jest skonfigurowane (brak VITE_GOOGLE_CLIENT_ID).
      </div>
    );
  }

  if (loadFailed) {
    return (
      <div
        style={{
          textAlign: 'center',
          fontSize: '13px',
          color: '#ff6b6b',
          padding: '8px 0',
        }}
      >
        Nie udało się wczytać przycisku Google. Sprawdź połączenie lub blokadę reklam.
      </div>
    );
  }

  return (
    <div
      style={{
        width: '100%',
        display: 'flex',
        justifyContent: 'center',
        opacity: disabled ? 0.5 : 1,
        pointerEvents: disabled ? 'none' : 'auto',
        minHeight: '44px',
      }}
    >
      <div
        ref={containerRef}
        style={{ width: '100%', maxWidth: '400px', display: 'flex', justifyContent: 'center' }}
      />
    </div>
  );
}