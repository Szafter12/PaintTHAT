/// <reference types="cypress" />

/**
 * UAT: pełny scenariusz gry (host + gracz) z zamockowanym REST API i WebSocketem.
 *
 * UWAGA: kod hooka useGameSocket nie był w załączonych plikach, więc format
 * pakietów serwera jest w jednym miejscu (PACKETS). Dopasuj nazwy/kształt do
 * tego, co faktycznie parsuje useGameSocket. Jeśli Twój hook używa innych
 * nazw pakietów, zmień tylko ten obiekt.
 */

const PIN = '123456';

const PACKETS = {
  lobbyUpdate: (players: unknown[]) => ({ type: 'LOBBY_UPDATE', payload: { players } }),
  gameStarted: () => ({ type: 'GAME_STARTED', payload: {} }),
  playerGuessed: (nickname: string, earnedPoints: number) => ({
    type: 'PLAYER_GUESSED',
    payload: { nickname, earnedPoints },
  }),
};

const PLAYERS = [
  { nickname: 'Ala', avatar: '', points: 0, isGuessed: false, isDrawer: false },
  { nickname: 'Olek', avatar: '', points: 0, isGuessed: false, isDrawer: false },
];

// ---------- Fałszywy WebSocket wstrzykiwany przed załadowaniem aplikacji ----------
function installFakeWebSocket(win: Window & typeof globalThis) {
  const w = win as any;
  w.__ws = [] as any[];
  w.__wsSent = [] as string[];

  class FakeWebSocket {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSING = 2;
    static CLOSED = 3;
    CONNECTING = 0;
    OPEN = 1;
    CLOSING = 2;
    CLOSED = 3;

    url: string;
    readyState = 0;
    onopen: ((e: any) => void) | null = null;
    onmessage: ((e: any) => void) | null = null;
    onclose: ((e: any) => void) | null = null;
    onerror: ((e: any) => void) | null = null;
    private listeners: Record<string, Function[]> = {};

    constructor(url: string) {
      this.url = url;
      w.__ws.push(this);
      setTimeout(() => {
        this.readyState = 1;
        this.emit('open', {});
      }, 0);
    }

    addEventListener(type: string, cb: Function) {
      (this.listeners[type] ||= []).push(cb);
    }
    removeEventListener(type: string, cb: Function) {
      this.listeners[type] = (this.listeners[type] || []).filter((f) => f !== cb);
    }
    emit(type: string, ev: any) {
      (this as any)[`on${type}`]?.(ev);
      (this.listeners[type] || []).forEach((f) => f(ev));
    }
    send(data: string) {
      w.__wsSent.push(data);
    }
    close() {
      this.readyState = 3;
      this.emit('close', {});
    }
  }

  w.WebSocket = FakeWebSocket;

  // Dźwięki nie mogą wywalać testu (autoplay itp.)
  win.HTMLMediaElement.prototype.play = () => Promise.resolve();
}

/** Serwer „wysyła” pakiet do aplikacji. */
function serverSend(packet: unknown) {
  cy.window().then((win) => {
    const sockets: any[] = (win as any).__ws;
    expect(sockets.length, 'otwarte połączenie WebSocket').to.be.greaterThan(0);
    const ws = sockets[sockets.length - 1];
    ws.emit('message', { data: JSON.stringify(packet) });
  });
}

/** Zdarzenia window, na które nasłuchuje App.tsx (emitowane normalnie przez hook). */
function appEvent(name: string, detail?: unknown) {
  cy.window().then((win) => {
    win.dispatchEvent(new win.CustomEvent(name, { detail }));
  });
}

const visit = (path: string) =>
  cy.visit(path, { onBeforeLoad: installFakeWebSocket });

describe('UAT – Rysuj i zgaduj', () => {
  beforeEach(() => {
    // Mock tworzenia pokoju: każde POST (poza zasobami Vite) zwraca pin.
    cy.intercept({ method: 'POST', url: '**' }, (req) => {
      if (req.url.includes('localhost:5173') && !/room|api/i.test(req.url)) return;
      req.reply({
        statusCode: 200,
        body: { pin: PIN, roomCode: PIN, id: PIN },
      });
    }).as('createRoom');
  });

  it('HOST: logowanie → pokój → lobby → gra → wyniki', () => {
    visit('/');

    // Menu główne -> wybór logowania hosta
    cy.get('.logo').should('be.visible');
    cy.get('.host-button').click();

    // Zakładka „Sign in”, formularz
    cy.get('.host-choice-buttons .signin-button').click().should('have.class', 'active');
    cy.get('#username').type('Nauczyciel');
    cy.get('#password').type('haslo123');
    cy.get('.auth-section .signin-button').click();

    // Utworzenie pokoju przez zamockowane API
    cy.wait('@createRoom');
    cy.location('pathname').should('eq', '/host-room');
    cy.location('search').should('contain', `id=${PIN}`);

    // Aplikacja otworzyła (fałszywy) WebSocket
    cy.window().its('__ws.length').should('be.greaterThan', 0);

    // Serwer informuje o graczach w lobby
    serverSend(PACKETS.lobbyUpdate(PLAYERS));
    cy.contains('Ala').should('exist');
    cy.contains('Olek').should('exist');

    // Start gry (serwer potwierdza) -> widok gry hosta
    serverSend(PACKETS.gameStarted());

    // Rozpoczęcie rundy
    appEvent('waiting-for-word', 'Ala');
    appEvent('time-left', 60);
    appEvent('time-left', 59);

    // Nietrafione hasło i trafienie pojawiają się w czacie
    appEvent('guess-miss', { nickname: 'Olek', guessWord: 'pies' });
    cy.contains('pies').should('exist');
    serverSend(PACKETS.playerGuessed('Olek', 100));
    cy.contains('Odgadł(a) hasło!').should('exist');

    // Koniec gry -> ekran wyników (App czeka 2 s)
    appEvent('game-over');
    cy.contains('Olek', { timeout: 6000 }).should('exist');
  });

  it('GRACZ: walidacja nicku, dołączenie, oczekiwanie na rundę', () => {
    visit(`/room?id=${PIN}`);

    // Widok dołączania z wypełnionym numerem pokoju
    cy.get('#login-section-player').should('be.visible');
    cy.get('#room-code').should('have.value', PIN);

    // Walidacja: brak nicku
    cy.get('.start-button').click();
    cy.contains('Wpisz swój nick!').should('be.visible');
    cy.contains('button', /ok|zamknij|rozumiem/i).click({ force: true });

    // Zmiana awatara i poprawne dołączenie
    cy.get('.right-avatar-btn').click();
    cy.get('#player-nick').type('Ala');
    cy.get('.start-button').click();

    cy.window().its('__ws.length').should('be.greaterThan', 0);

    // Serwer wpuszcza gracza do lobby -> pokój gracza
    serverSend(PACKETS.lobbyUpdate(PLAYERS));
    cy.location('pathname').should('eq', '/room');
    cy.contains('Olek').should('exist');

    // Start gry -> ekran „Ładowanie rundy…”
    serverSend(PACKETS.gameStarted());
    cy.contains('Ładowanie rundy...').should('be.visible');

    // Rysuje ktoś inny -> widok zgadywania
    appEvent('waiting-for-word', 'Olek');
    cy.contains('Ładowanie rundy...').should('not.exist');
    appEvent('time-left', 45);

    // Gracz zostaje wyrzucony przez hosta -> wraca do menu z komunikatem
    appEvent('kicked');
    cy.contains('Host usunął Cię z pokoju.').should('be.visible');
    cy.location('pathname').should('eq', '/');
    cy.get('.host-button').should('be.visible');
  });

  it('GRACZ: wejście z menu głównego przez przycisk „Gracz”', () => {
    visit('/');
    cy.get('.player-button').click();
    cy.get('#login-section-player').should('be.visible');
    cy.get('#room-code').should('have.value', '');

    cy.get('#player-nick').type('Ala');
    cy.get('.start-button').click();
    cy.contains('Wpisz numer pokoju!').should('be.visible');
  });
});