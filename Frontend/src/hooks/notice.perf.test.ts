import { describe, it, expect } from 'vitest';
import { showNotice, NOTICE_EVENT } from './notice';

describe('showNotice – wydajność', () => {
  it('10 000 powiadomień z 5 nasłuchującymi < 500 ms', () => {
    let count = 0;
    // osobna funkcja dla każdego nasłuchującego, bo ta sama referencja
    // dodana wielokrotnie jest rejestrowana tylko raz
    const handlers = Array.from({ length: 5 }, () => () => {
      count++;
    });
    handlers.forEach((h) => window.addEventListener(NOTICE_EVENT, h));

    const start = performance.now();
    for (let i = 0; i < 10_000; i++) showNotice(`Komunikat ${i}`, { type: 'info' });
    const elapsed = performance.now() - start;

    handlers.forEach((h) => window.removeEventListener(NOTICE_EVENT, h));

    console.info(`10k notices: ${elapsed.toFixed(1)} ms`);
    expect(count).toBe(50_000);
    expect(elapsed).toBeLessThan(500);
  });
});