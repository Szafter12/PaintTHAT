import type { PlayerInfo, RoundResultPlayer, FinalResultPlayer } from './game';

export interface DrawPoint {
  x: number;
  y: number;
}

export interface ClientPacketMap {
  HOST_INIT: Record<string, never>;
  PLAYER_JOIN: { nickname: string; avatar: string };
  START_GAME: { maxRounds: number; roundTime: number; words: string[] };
  PING: Record<string, never>;

  PICKED_WORD: { guessWord: string };
  NEXT_ROUND: Record<string, never>;
  BACK_TO_LOBBY: Record<string, never>;

  SUBMIT_GUESS: { guess: string };
  DRAW_BROADCAST: {
    x: number;
    y: number;
    prevX: number;
    prevY: number;
    color: string;
    size: number;
    isEraser: boolean;
    points?: DrawPoint[];
  };
  CLEAR_CANVAS: Record<string, never>;
  KICK_PLAYER: { nickname: string };
}

export type ClientPacketType = keyof ClientPacketMap;

export interface OutgoingPacket<T extends ClientPacketType = ClientPacketType> {
  type: T;
  pin: string;
  payload: ClientPacketMap[T];
}

export type SendPacketFn = <T extends ClientPacketType>(
  type: T,
  payload: ClientPacketMap[T]
) => void;

export type ServerPacket =
  | { type: 'ERROR'; payload: { code: string; message: string } }
  | { type: 'PONG'; payload: Record<string, never> }
  | { type: 'LOBBY_UPDATE'; payload: { pin: string; players: PlayerInfo[] } }
  | { type: 'CHOOSE_WORD'; payload: { words: string[]; currentRound?: number; maxRounds?: number } }
  | { type: 'GAME_STARTED'; payload: Record<string, never> }
  | { type: 'WAITING_FOR_WORD'; payload: { drawer: string; currentRound?: number; maxRounds?: number } }
  | { type: 'TIME_LEFT'; payload: { time: number } }
  | { type: 'LOBBY_INITIATED'; payload: { maxRounds: number; roundTime: number } }
  | { type: 'PLAYER_GUESSED_CORRECTLY'; payload: { nickname: string; pointAwarded: number; totalPoints: number } }
  | { type: 'PLAYER_GUESSED_MISS'; payload: { nickname: string; guessWord: string } }
  | { type: 'PLAYER_GUESSED_ALMOST'; payload: { nickname: string; guessWord: string } }
  | { type: 'DRAWER_QUIT'; payload: { nickname: string } }
  | { type: 'PLAYER_CLOSE'; payload: { playerNick: string } }
  | { type: 'DRAW_BROADCAST'; payload: ClientPacketMap['DRAW_BROADCAST'] }
  | { type: 'CLEAR_CANVAS'; payload: Record<string, never> }
  | {
      type: 'ROUND_END';
      payload: {
        word: string;
        currentRound?: number;
        maxRounds?: number;
        isLastTurn?: boolean;
        leaderboard: RoundResultPlayer[];
      };
    }
  | { type: 'KICKED'; payload: { reason?: string } }
  | { type: 'GAME_OVER'; payload: { leaderboard: FinalResultPlayer[] } }
  | { type: 'GAME_ENDED'; payload: { leaderboard?: FinalResultPlayer[] } }
  | { type: 'BACK_TO_LOBBY'; payload: Record<string, never> };