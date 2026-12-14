import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, screen, waitFor } from '@testing-library/react';
import { MenuView } from './MenuView';
import { loginHostRequest, registerHostRequest } from '../api/authApi';
import { showNotice } from '../hooks/notice';

vi.mock('../api/authApi', () => ({
  loginHostRequest: vi.fn(),
  registerHostRequest: vi.fn(),
}));

vi.mock('../hooks/notice', () => ({
  showNotice: vi.fn(),
}));

const mockLogin = vi.mocked(loginHostRequest);
const mockRegister = vi.mocked(registerHostRequest);
const mockNotice = vi.mocked(showNotice);

const originalInnerWidth = window.innerWidth;

function setViewportWidth(width: number) {
  Object.defineProperty(window, 'innerWidth', {
    writable: true,
    configurable: true,
    value: width,
  });
  window.dispatchEvent(new Event('resize'));
}

beforeEach(() => {
  vi.clearAllMocks();
  setViewportWidth(1280);
});

afterEach(() => {
  setViewportWidth(originalInnerWidth);
});

describe('MenuView – blokada urządzeń mobilnych', () => {
  it('wyświetla komunikat blokady na wąskim ekranie telefonu i pozwala przejść do widoku gracza', () => {
    setViewportWidth(375);
    const onSwitchToPlayer = vi.fn();

    render(<MenuView onHOST={vi.fn()} onSwitchToPlayer={onSwitchToPlayer} />);

    expect(screen.getByText('Panel Hosta wymaga większego ekranu')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('Adres email')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Dołącz do gry jako Gracz' }));
    expect(onSwitchToPlayer).toHaveBeenCalledTimes(1);
  });
});

describe('MenuView – logowanie i rejestracja Hosta', () => {
  it('renderuje domyślnie formularz logowania bez pola powtórzenia hasła', () => {
    render(<MenuView onHOST={vi.fn()} onSwitchToPlayer={vi.fn()} />);

    expect(screen.getByText('Panel Hosta')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Adres email')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Hasło (min. 6 znaków)')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('Powtórz hasło')).not.toBeInTheDocument();
  });

  it('przełącza zakładkę na rejestrację i pokazuje pole powtórzenia hasła', () => {
    render(<MenuView onHOST={vi.fn()} onSwitchToPlayer={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Rejestracja' }));

    expect(screen.getByPlaceholderText('Powtórz hasło')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Zarejestruj i zaloguj' })).toBeInTheDocument();
  });

  it('blokuje rejestrację i wyświetla błąd, gdy hasła nie są identyczne', async () => {
    render(<MenuView onHOST={vi.fn()} onSwitchToPlayer={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Rejestracja' }));
    fireEvent.change(screen.getByPlaceholderText('Adres email'), {
      target: { value: 'host@paintthat.pl' },
    });
    fireEvent.change(screen.getByPlaceholderText('Hasło (min. 6 znaków)'), {
      target: { value: 'sekret123' },
    });
    fireEvent.change(screen.getByPlaceholderText('Powtórz hasło'), {
      target: { value: 'inneHaslo123' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Zarejestruj i zaloguj' }));

    expect(await screen.findByText('Hasła nie są identyczne.')).toBeInTheDocument();
    expect(mockRegister).not.toHaveBeenCalled();
  });

  it('logowanie: wysyła dane i przekazuje profil do onAuthSuccess', async () => {
    const profile = { userId: 'u-1', email: 'host@paintthat.pl' };
    mockLogin.mockResolvedValue(profile);
    const onAuthSuccess = vi.fn();

    render(
      <MenuView
        onHOST={vi.fn()}
        onSwitchToPlayer={vi.fn()}
        onAuthSuccess={onAuthSuccess}
      />
    );

    fireEvent.change(screen.getByPlaceholderText('Adres email'), {
      target: { value: '  host@paintthat.pl  ' },
    });
    fireEvent.change(screen.getByPlaceholderText('Hasło (min. 6 znaków)'), {
      target: { value: 'sekret123' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Zaloguj się' }));

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith('host@paintthat.pl', 'sekret123');
      expect(onAuthSuccess).toHaveBeenCalledWith(profile);
    });
  });

  it('logowanie: wyświetla komunikat błędu z API przy niepoprawnych danych', async () => {
    mockLogin.mockRejectedValue(new Error('Nieprawidłowy email lub hasło.'));

    render(<MenuView onHOST={vi.fn()} onSwitchToPlayer={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText('Adres email'), {
      target: { value: 'zly@paintthat.pl' },
    });
    fireEvent.change(screen.getByPlaceholderText('Hasło (min. 6 znaków)'), {
      target: { value: 'zlehaslo' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Zaloguj się' }));

    expect(await screen.findByText('Nieprawidłowy email lub hasło.')).toBeInTheDocument();
  });

  it('rejestracja: tworzy konto, wyświetla powiadomienie i automatycznie loguje', async () => {
    const profile = { userId: 'u-2', email: 'nowy@paintthat.pl' };
    mockRegister.mockResolvedValue(undefined);
    mockLogin.mockResolvedValue(profile);
    const onAuthSuccess = vi.fn();

    render(
      <MenuView
        onHOST={vi.fn()}
        onSwitchToPlayer={vi.fn()}
        onAuthSuccess={onAuthSuccess}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Rejestracja' }));
    fireEvent.change(screen.getByPlaceholderText('Adres email'), {
      target: { value: 'nowy@paintthat.pl' },
    });
    fireEvent.change(screen.getByPlaceholderText('Hasło (min. 6 znaków)'), {
      target: { value: 'haslo123' },
    });
    fireEvent.change(screen.getByPlaceholderText('Powtórz hasło'), {
      target: { value: 'haslo123' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Zarejestruj i zaloguj' }));

    await waitFor(() => {
      expect(mockRegister).toHaveBeenCalledWith('nowy@paintthat.pl', 'haslo123', 'haslo123');
      expect(mockNotice).toHaveBeenCalled();
      expect(mockLogin).toHaveBeenCalledWith('nowy@paintthat.pl', 'haslo123');
      expect(onAuthSuccess).toHaveBeenCalledWith(profile);
    });
  });

  it('link na dole przenosi na ekran gracza (onSwitchToPlayer)', () => {
    const onSwitchToPlayer = vi.fn();
    render(<MenuView onHOST={vi.fn()} onSwitchToPlayer={onSwitchToPlayer} />);

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Chcesz dołączyć do gry jako gracz? Przejdź na stronę główną',
      })
    );
    expect(onSwitchToPlayer).toHaveBeenCalledTimes(1);
  });
});

describe('MenuView – aktywna sesja Hosta', () => {
  it('wyświetla komunikat ładowania podczas weryfikacji tokenu', () => {
    render(<MenuView onHOST={vi.fn()} onSwitchToPlayer={vi.fn()} isAuthLoading={true} />);
    expect(screen.getByText('Sprawdzanie sesji...')).toBeInTheDocument();
  });

  it('wyświetla zalogowany email, pozwala utworzyć pokój i wylogować się', () => {
    const onHOST = vi.fn();
    const onAccountLogout = vi.fn();

    render(
      <MenuView
        onHOST={onHOST}
        onSwitchToPlayer={vi.fn()}
        authUser={{ userId: 'u-1', email: 'host@paintthat.pl' }}
        onAccountLogout={onAccountLogout}
      />
    );

    expect(screen.getByText('host@paintthat.pl')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Utwórz pokój' }));
    expect(onHOST).toHaveBeenCalledWith('host@paintthat.pl', '');

    fireEvent.click(screen.getByRole('button', { name: 'Wyloguj się z konta' }));
    expect(onAccountLogout).toHaveBeenCalledTimes(1);
  });
});