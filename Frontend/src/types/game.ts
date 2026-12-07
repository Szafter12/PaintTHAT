export type AppView = 'menu' | 'host' | 'player' | 'playerRoom' | 'playerGuess' | 'hostGame' | 'hostResults';

export type UserRole = 'host' | 'player';

export interface PlayerInfo {
  nickname: string;
  avatar: string;
  points: number;
  isDrawer: boolean;
  isGuessed: boolean;
}

export interface HostSession {
  username: string;
  avatar: string;
}

export interface PlayerSession {
  nickname: string;
  avatar: string;
}

export interface GameSettings {
  maxRounds: number;
  roundTime: number;
  words: string[];
  /** Tylko dla frontendu (zapamiętanie ustawień po grze) – nie jest wysyłane do serwera. */
  customWords?: string[];
}

export interface ChatMessage {
  id: number;
  nickname: string;
  text: string;
  type: 'miss' | 'almost' | 'correct' | 'system';
}

export interface RoundResultPlayer {
  nickname: string;
  avatar?: string;
  score: number;
  roundScore: number;
}

export interface FinalResultPlayer {
  place: number;
  nickname: string;
  avatar?: string;
  score: number;
}