import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, fireEvent, act, screen } from '@testing-library/react';
import { MenuView } from './MenuView';
import { signInWithGoogle } from '../api/googleAuth';
import { showNotice } from '../hooks/notice';

vi.mock('../assets', () => ({
  ASSETS: { logo: 'logo.png', avatars: ['a0.png', 'a1.png', 'a2.png'] },
}));
vi.mock('../api/googleAuth', () => ({ signInWithGoogle: vi.fn() }));
vi.mock('../hooks/notice', () => ({ showNotice: vi.fn() }));

const mockSignIn = vi.mocked(signInWithGoogle);
const mockNotice = vi.mocked(showNotice);

function setup() {
  const onHOST = vi.fn();
  const onPLAYER = vi.fn();
  const utils = render(<MenuView onHOST={onHOST} onPLAYER={onPLAYER} />);
  const q = (sel: string) => utils.container.querySelector(sel) as HTMLElement;
  const avatarSrc = () => q('.avatar').getAttribute('src');
  return { ...utils, onHOST, onPLAYER, q, avatarSrc };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('MenuView – menu główne', () => {
  it('renderuje logo, pierwszy avatar i przyciski', () => {
    const { q, avatarSrc } = setup();
    expect(screen.getByAltText('Logo')).toHaveAttribute('src', 'logo.png');
    expect(avatarSrc()).toBe('a0.png');
    expect(q('.host-button')).toBeInTheDocument();
    expect(q('.player-button')).toBeInTheDocument();
  });

  it('przełącza avatary w prawo i zawija na początek', () => {
    const { q, avatarSrc } = setup();
    fireEvent.click(q('.right-avatar-btn'));
    expect(avatarSrc()).toBe('a1.png');
    fireEvent.click(q('.right-avatar-btn'));
    fireEvent.click(q('.right-avatar-btn'));
    expect(avatarSrc()).toBe('a0.png');
  });

  it('przełącza avatary w lewo i zawija na koniec', () => {
    const { q, avatarSrc } = setup();
    fireEvent.click(q('.left-avatar-btn'));
    expect(avatarSrc()).toBe('a2.png');
  });

  it('PLAYER wywołuje onPLAYER z pustym kodem i wybranym avatarem', () => {
    const { q, onPLAYER } = setup();
    fireEvent.click(q('.right-avatar-btn'));
    fireEvent.click(q('.player-button'));
    expect(onPLAYER).toHaveBeenCalledWith('', 'a1.png');
  });
});

describe('MenuView – wybór logowania hosta', () => {
  it('HOST pokazuje ekran wyboru z avatarem', () => {
    const { q } = setup();
    fireEvent.click(q('.host-button'));
    expect(q('.host-choice')).toBeInTheDocument();
    expect(q('.avatar')).toBeInTheDocument();
    expect(q('.auth-section')).toBeNull();
  });

  it('Sign in pokazuje formularz i oznacza przycisk jako aktywny', () => {
    const { q } = setup();
    fireEvent.click(q('.host-button'));
    fireEvent.click(q('.host-choice-buttons .signin-button'));

    expect(q('#login-section-host')).toBeInTheDocument();
    expect(q('.host-choice-buttons .signin-button')).toHaveClass('active');
    expect(q('.host-choice-buttons .signup-button')).not.toHaveClass('active');
  });

  it('logowanie: wpisane dane trafiają do onHOST razem z avatarem', () => {
    const { q, onHOST } = setup();
    fireEvent.click(q('.right-avatar-btn'));
    fireEvent.click(q('.host-button'));
    fireEvent.click(q('.host-choice-buttons .signin-button'));

    fireEvent.change(screen.getByLabelText('Nick/Email:'), { target: { value: 'Jan' } });
    fireEvent.change(screen.getByLabelText('Hasło:'), { target: { value: 'tajne' } });
    fireEvent.click(q('.auth-section .signin-button'));

    expect(onHOST).toHaveBeenCalledWith('Jan', 'a1.png');
  });

  it('logowanie bez nicku używa domyślnego "Gracz"', () => {
    const { q, onHOST } = setup();
    fireEvent.click(q('.host-button'));
    fireEvent.click(q('.host-choice-buttons .signin-button'));
    fireEvent.click(q('.auth-section .signin-button'));
    expect(onHOST).toHaveBeenCalledWith('Gracz', 'a0.png');
  });

  it('rejestracja bez nicku używa domyślnego "NowyGracz"', () => {
    const { q, onHOST } = setup();
    fireEvent.click(q('.host-button'));
    fireEvent.click(q('.host-choice-buttons .signup-button'));

    expect(q('#register-section-host')).toBeInTheDocument();
    fireEvent.click(q('.auth-section .signup-button'));
    expect(onHOST).toHaveBeenCalledWith('NowyGracz', 'a0.png');
  });

  it('przycisk powrotu w formularzu wraca do wyboru z avatarem', () => {
    const { q } = setup();
    fireEvent.click(q('.host-button'));
    fireEvent.click(q('.host-choice-buttons .signin-button'));
    fireEvent.click(q('.auth-section .return-button'));

    expect(q('.auth-section')).toBeNull();
    expect(q('.avatar')).toBeInTheDocument();
  });

  it('przycisk powrotu na dole wraca do menu głównego', () => {
    const { q } = setup();
    fireEvent.click(q('.host-button'));
    fireEvent.click(q('.host-choice-return'));
    expect(q('.menu')).toBeInTheDocument();
    expect(q('.host-choice')).toBeNull();
  });
});

describe('MenuView – Google', () => {
  function openSignin(q: (s: string) => HTMLElement) {
    fireEvent.click(q('.host-button'));
    fireEvent.click(q('.host-choice-buttons .signin-button'));
  }

  it('sukces: wywołuje onHOST z nazwą profilu', async () => {
    mockSignIn.mockResolvedValue({ name: 'Anna', email: 'a@b.pl' } as never);
    const { q, onHOST } = setup();
    openSignin(q);

    await act(async () => {
      fireEvent.click(q('.google-button'));
    });

    expect(mockSignIn).toHaveBeenCalledWith('signin');
    expect(onHOST).toHaveBeenCalledWith('Anna', 'a0.png');
  });

  it('gdy brak name – używa email', async () => {
    mockSignIn.mockResolvedValue({ name: '', email: 'a@b.pl' } as never);
    const { q, onHOST } = setup();
    openSignin(q);

    await act(async () => {
      fireEvent.click(q('.google-button'));
    });

    expect(onHOST).toHaveBeenCalledWith('a@b.pl', 'a0.png');
  });

  it('rejestracja przekazuje tryb "signup"', async () => {
    mockSignIn.mockResolvedValue({ name: 'Ola', email: 'o@b.pl' } as never);
    const { q } = setup();
    fireEvent.click(q('.host-button'));
    fireEvent.click(q('.host-choice-buttons .signup-button'));

    await act(async () => {
      fireEvent.click(q('.google-button'));
    });

    expect(mockSignIn).toHaveBeenCalledWith('signup');
  });

  it('błąd: pokazuje notice z komunikatem błędu i nie loguje', async () => {
    mockSignIn.mockRejectedValue(new Error('Popup zablokowany'));
    const { q, onHOST } = setup();
    openSignin(q);

    await act(async () => {
      fireEvent.click(q('.google-button'));
    });

    expect(mockNotice).toHaveBeenCalledWith('Popup zablokowany', { title: 'Google' });
    expect(onHOST).not.toHaveBeenCalled();
    expect(q('.google-button')).not.toBeDisabled();
  });

  it('błąd nie-Error: pokazuje komunikat domyślny', async () => {
    mockSignIn.mockRejectedValue('dziwny błąd');
    const { q } = setup();
    openSignin(q);

    await act(async () => {
      fireEvent.click(q('.google-button'));
    });

    expect(mockNotice).toHaveBeenCalledWith('Nie udało się zalogować przez Google.', {
      title: 'Google',
    });
  });

  it('w trakcie logowania przycisk jest zablokowany i pokazuje "..."', async () => {
    let resolve!: (v: unknown) => void;
    mockSignIn.mockReturnValue(new Promise((r) => (resolve = r)) as never);
    const { q } = setup();
    openSignin(q);

    fireEvent.click(q('.google-button'));
    expect(q('.google-button')).toBeDisabled();
    expect(q('.google-button')).toHaveTextContent('...');

    // ponowne kliknięcie nie wywołuje drugiego logowania
    fireEvent.click(q('.google-button'));
    expect(mockSignIn).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolve({ name: 'Anna', email: 'a@b.pl' });
    });
    expect(q('.google-button')).not.toBeDisabled();
    expect(q('.google-button')).toHaveTextContent('Sign in with Google');
  });
});