import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, fireEvent, cleanup, screen } from '@testing-library/react';
import { MenuView } from './MenuView';

vi.mock('../api/authApi', () => ({
  loginHostRequest: vi.fn(),
  registerHostRequest: vi.fn(),
}));

vi.mock('../hooks/notice', () => ({
  showNotice: vi.fn(),
}));

beforeEach(() => {
  Object.defineProperty(window, 'innerWidth', {
    writable: true,
    configurable: true,
    value: 1280,
  });
});

describe('MenuView – wydajność', () => {
  it('średni czas montowania widoku (20 renderów) < 100 ms', () => {
    const RUNS = 20;
    render(<MenuView onHOST={vi.fn()} onSwitchToPlayer={vi.fn()} />); // rozgrzewka JIT
    cleanup();

    const start = performance.now();
    for (let i = 0; i < RUNS; i++) {
      render(<MenuView onHOST={vi.fn()} onSwitchToPlayer={vi.fn()} />);
      cleanup();
    }
    const avg = (performance.now() - start) / RUNS;

    console.info(`MenuView mount avg: ${avg.toFixed(2)} ms`);
    expect(avg).toBeLessThan(100);
  });

  it('500 przełączeń zakładek Logowanie / Rejestracja < 2000 ms', () => {
    render(<MenuView onHOST={vi.fn()} onSwitchToPlayer={vi.fn()} />);
    const loginTab = screen.getByRole('button', { name: 'Logowanie' });
    const registerTab = screen.getByRole('button', { name: 'Rejestracja' });

    const start = performance.now();
    for (let i = 0; i < 500; i++) {
      fireEvent.click(i % 2 === 0 ? registerTab : loginTab);
    }
    const elapsed = performance.now() - start;

    console.info(`500 auth tab switches: ${elapsed.toFixed(0)} ms`);
    expect(elapsed).toBeLessThan(2000);
    expect(screen.queryByPlaceholderText('Powtórz hasło')).not.toBeInTheDocument();
  });

  it('500 zmian wartości w polu email < 2000 ms', () => {
    render(<MenuView onHOST={vi.fn()} onSwitchToPlayer={vi.fn()} />);
    const emailInput = screen.getByPlaceholderText('Adres email') as HTMLInputElement;

    const start = performance.now();
    for (let i = 0; i < 500; i++) {
      fireEvent.change(emailInput, { target: { value: `host-${i}@paintthat.pl` } });
    }
    const elapsed = performance.now() - start;

    console.info(`500 email input changes: ${elapsed.toFixed(0)} ms`);
    expect(elapsed).toBeLessThan(2000);
    expect(emailInput.value).toBe('host-499@paintthat.pl');
  });
});