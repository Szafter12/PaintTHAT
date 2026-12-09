import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoomRequest, saveRoundDrawingRequest, type SaveRoundRequest } from './roomsApi';

vi.mock('./config', () => ({
  API_CONFIG: { ASPNET_BASE_URL: 'http://api.test' },
}));

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('createRoomRequest', () => {
  it('wysyła POST z hostUsername i zwraca odpowiedź serwera', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ gameId: 'g1', pin: '1234' }),
    });

    const result = await createRoomRequest('Jan');

    expect(result).toEqual({ gameId: 'g1', pin: '1234' });
    expect(fetchMock).toHaveBeenCalledWith('http://api.test/rooms/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hostUsername: 'Jan' }),
    });
  });

  it('przy HTTP != 2xx używa lokalnego PIN-u (4 cyfry)', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500 });

    const result = await createRoomRequest('Jan');

    expect(result.pin).toMatch(/^\d{4}$/);
    expect(result.gameId).toBeUndefined();
    expect(console.warn).toHaveBeenCalled();
  });

  it('przy błędzie sieci używa lokalnego PIN-u', async () => {
    fetchMock.mockRejectedValue(new Error('network down'));

    const result = await createRoomRequest('Jan');

    expect(result.pin).toMatch(/^\d{4}$/);
    expect(console.warn).toHaveBeenCalled();
  });

  it('PIN mieści się w zakresie 1000–9999', async () => {
    fetchMock.mockRejectedValue(new Error('x'));
    const rnd = vi.spyOn(Math, 'random');

    rnd.mockReturnValue(0);
    expect((await createRoomRequest('a')).pin).toBe('1000');

    rnd.mockReturnValue(0.999999);
    expect((await createRoomRequest('a')).pin).toBe('9999');
  });
});

describe('saveRoundDrawingRequest', () => {
  const payload: SaveRoundRequest = {
    pin: '1234',
    roundNumber: 2,
    word: 'kot',
    drawerNickname: 'Jan',
    imageBase64: 'data:image/png;base64,AAAA',
  };

  it('wysyła dane i zwraca imageUrl', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ imageUrl: 'http://img/1.png' }),
    });

    const result = await saveRoundDrawingRequest(payload);

    expect(result).toEqual({ imageUrl: 'http://img/1.png' });
    expect(fetchMock).toHaveBeenCalledWith('http://api.test/history/save-round', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  });

  it('rzuca błąd, gdy odpowiedź nie jest OK', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 400 });

    await expect(saveRoundDrawingRequest(payload)).rejects.toThrow(
      'Nie udało się zapisać rysunku z rundy w ASP.NET.',
    );
  });
});