import { API_CONFIG } from './config';
import { getAuthHeaders } from './authApi';

export interface CreateRoomResponse {
  gameId?: string;
  pin: string;
}

export interface SaveRoundRequest {
  pin: string;
  roundNumber: number;
  word: string;
  drawerNickname: string;
  imageBase64: string;
}

export async function createRoomRequest(hostUsername: string): Promise<CreateRoomResponse> {
  try {
    const response = await fetch(`${API_CONFIG.ASPNET_BASE_URL}/rooms/create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify({ hostUsername }),
    });

    if (!response.ok) {
      throw new Error('Błąd tworzenia pokoju w API');
    }

    const data = await response.json();
    return {
      gameId: data.gameId,
      pin: String(data.pin),
    };
  } catch (err) {
    console.warn('API niedostępne, generuję lokalny kod PIN:', err);
    const fallbackPin = Math.floor(1000 + Math.random() * 9000).toString();
    return { pin: fallbackPin };
  }
}

export async function closeRoomRequest(pin: string): Promise<void> {
  try {
    await fetch(`${API_CONFIG.ASPNET_BASE_URL}/rooms/${encodeURIComponent(pin)}/close`, {
      method: 'POST',
      headers: {
        ...getAuthHeaders(),
      },
      keepalive: true,
    });
  } catch {
    // 
  }
}

export async function saveRoundDrawingRequest(payload: SaveRoundRequest): Promise<string | null> {
  try {
    const response = await fetch(`${API_CONFIG.ASPNET_BASE_URL}/history/save-round`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      throw new Error('Błąd zapisu rysunku rundy');
    }

    const data = await response.json();
    return data.imageUrl ?? null;
  } catch (err) {
    console.warn('Nie udało się zapisać rysunku rundy:', err);
    return null;
  }
}