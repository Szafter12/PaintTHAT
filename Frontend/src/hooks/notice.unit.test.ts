import { describe, it, expect, vi, afterEach } from 'vitest';
import { showNotice, NOTICE_EVENT, type NoticeItem } from './notice';

const listeners: Array<(e: Event) => void> = [];

function listen(): NoticeItem[] {
  const received: NoticeItem[] = [];
  const handler = (e: Event) => received.push((e as CustomEvent<NoticeItem>).detail);
  window.addEventListener(NOTICE_EVENT, handler);
  listeners.push(handler);
  return received;
}

afterEach(() => {
  listeners.splice(0).forEach((h) => window.removeEventListener(NOTICE_EVENT, h));
});

describe('showNotice', () => {
  it('wysyła zdarzenie game-notice z komunikatem', () => {
    const received = listen();
    showNotice('Nie znaleziono pokoju');

    expect(received).toHaveLength(1);
    expect(received[0].message).toBe('Nie znaleziono pokoju');
    expect(received[0].type).toBeUndefined(); // domyślny typ ustala NoticeHost
  });

  it('przekazuje opcje: title, type i onClose', () => {
    const received = listen();
    const onClose = vi.fn();

    showNotice('OK', { title: 'Sukces', type: 'success', onClose });

    expect(received[0]).toMatchObject({ message: 'OK', title: 'Sukces', type: 'success' });
    received[0].onClose?.();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('nadaje rosnące, unikalne id', () => {
    const received = listen();
    showNotice('a');
    showNotice('b');
    showNotice('c');

    const ids = received.map((n) => n.id);
    expect(new Set(ids).size).toBe(3);
    expect(ids[1]).toBe(ids[0] + 1);
    expect(ids[2]).toBe(ids[1] + 1);
  });

  it('dociera do wielu nasłuchujących', () => {
    const a = listen();
    const b = listen();
    showNotice('x');
    expect(a).toHaveLength(1);
    expect(b).toHaveLength(1);
  });
});