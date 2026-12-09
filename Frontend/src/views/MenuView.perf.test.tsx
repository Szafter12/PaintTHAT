import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import { MenuView } from './MenuView';

vi.mock('../assets', () => ({
  ASSETS: {
    logo: 'logo.png',
    avatars: Array.from({ length: 1000 }, (_, i) => `avatar-${i}.png`),
  },
}));
vi.mock('../api/googleAuth', () => ({ signInWithGoogle: vi.fn() }));
vi.mock('../hooks/notice', () => ({ showNotice: vi.fn() }));

describe('MenuView – wydajność', () => {
  it('średni czas montowania widoku (20 renderów) < 100 ms', () => {
    const RUNS = 20;
    render(<MenuView onHOST={vi.fn()} onPLAYER={vi.fn()} />); // rozgrzewka JIT
    cleanup();

    const start = performance.now();
    for (let i = 0; i < RUNS; i++) {
      render(<MenuView onHOST={vi.fn()} onPLAYER={vi.fn()} />);
      cleanup();
    }
    const avg = (performance.now() - start) / RUNS;

    console.info(`MenuView mount avg: ${avg.toFixed(2)} ms`);
    expect(avg).toBeLessThan(100);
  });

  it('1000 kliknięć w przełącznik avatara (pełny obrót) < 3000 ms', () => {
    const { container } = render(<MenuView onHOST={vi.fn()} onPLAYER={vi.fn()} />);
    const right = container.querySelector('.right-avatar-btn') as HTMLElement;

    const start = performance.now();
    for (let i = 0; i < 1000; i++) fireEvent.click(right);
    const elapsed = performance.now() - start;

    console.info(`1000 avatar clicks: ${elapsed.toFixed(0)} ms`);
    expect(elapsed).toBeLessThan(3000);
    // po 1000 kliknięciach przy 1000 avatarach wracamy do pierwszego
    expect(container.querySelector('.avatar')?.getAttribute('src')).toBe('avatar-0.png');
  });

  it('500 zmian wartości w polu nicku < 2000 ms', () => {
    const { container } = render(<MenuView onHOST={vi.fn()} onPLAYER={vi.fn()} />);
    fireEvent.click(container.querySelector('.host-button') as HTMLElement);
    fireEvent.click(container.querySelector('.host-choice-buttons .signin-button') as HTMLElement);
    const input = container.querySelector('#username') as HTMLInputElement;

    const start = performance.now();
    for (let i = 0; i < 500; i++) {
      fireEvent.change(input, { target: { value: `gracz-${i}` } });
    }
    const elapsed = performance.now() - start;

    console.info(`500 input changes: ${elapsed.toFixed(0)} ms`);
    expect(elapsed).toBeLessThan(2000);
    expect(input.value).toBe('gracz-499');
  });
});