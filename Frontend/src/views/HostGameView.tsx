import { useEffect, useRef, useState } from 'react';
import type { PlayerInfo, ChatMessage, RoundResultPlayer } from '../types/game';
import type { DrawPoint, SendPacketFn } from '../types/websocket';
import '../styles/game.css';

interface HostGameViewProps {
  roomCode: string;
  nickname: string;
  avatar: string;
  players: PlayerInfo[];
  currentDrawer: string | null;
  isRoundActive: boolean;
  timeLeft: number;
  chatMessages: ChatMessage[];
  currentRound: number;
  maxRounds: number;
  sendPacket: SendPacketFn;
  onLeave: () => void;
}

function ScoreAvatar({ src, nickname }: { src?: string; nickname: string }) {
  const [failed, setFailed] = useState(false);

  const avatarStyle: React.CSSProperties = {
    width: '38px',
    height: '38px',
    minWidth: '38px',
    minHeight: '38px',
    flexShrink: 0,
  };

  if (!src || failed) {
    return (
      <div className="avatar-round lg avatar-fallback" style={avatarStyle}>
        {nickname.charAt(0).toUpperCase() || '?'}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={nickname}
      className="avatar-round lg"
      style={avatarStyle}
      onError={() => setFailed(true)}
    />
  );
}

export function HostGameView({
  players,
  currentDrawer,
  isRoundActive,
  timeLeft,
  chatMessages,
  currentRound,
  maxRounds,
  sendPacket,
}: HostGameViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chatBottomRef = useRef<HTMLDivElement>(null);
  const [showStart, setShowStart] = useState(false);
  const [roundEndData, setRoundEndData] = useState<{
    word: string;
    isLastTurn: boolean;
    leaderboard: RoundResultPlayer[];
  } | null>(null);

  const clearCanvasBoard = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  useEffect(() => {
    setRoundEndData(null);
    clearCanvasBoard();
  }, [currentRound, currentDrawer]);

  useEffect(() => {
    if (!isRoundActive) return;
    setRoundEndData(null);
    clearCanvasBoard();
    setShowStart(true);
    const t = window.setTimeout(() => setShowStart(false), 1400);
    return () => window.clearTimeout(t);
  }, [isRoundActive, currentDrawer]);

  useEffect(() => {
    const handleRoundEnd = (e: Event) => {
      const detail = (
        e as CustomEvent<{
          word: string;
          isLastTurn?: boolean;
          leaderboard: RoundResultPlayer[];
        }>
      ).detail;

      clearCanvasBoard();
      if (detail) {
        const sorted = [...(detail.leaderboard || [])].sort(
          (a, b) => (b.roundScore ?? 0) - (a.roundScore ?? 0)
        );
        setRoundEndData({
          word: detail.word || '',
          isLastTurn: Boolean(detail.isLastTurn),
          leaderboard: sorted,
        });
      }
    };

    const handleWaiting = () => {
      setRoundEndData(null);
      clearCanvasBoard();
    };

    window.addEventListener('round-end', handleRoundEnd);
    window.addEventListener('waiting-for-word', handleWaiting);
    return () => {
      window.removeEventListener('round-end', handleRoundEnd);
      window.removeEventListener('waiting-for-word', handleWaiting);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const handleStroke = (e: CustomEvent) => {
      const { x, y, prevX, prevY, color, size, isEraser, points } = e.detail as {
        x: number;
        y: number;
        prevX: number;
        prevY: number;
        color: string;
        size: number;
        isEraser: boolean;
        points?: DrawPoint[];
      };

      if (x === -1 && y === -1) {
        ctx.globalCompositeOperation = 'source-over';
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        return;
      }

      const scaledSize = size * (canvas.width / 800);
      ctx.lineWidth = scaledSize;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (isEraser) {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.strokeStyle = '#000000';
        ctx.fillStyle = '#000000';
      } else {
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
      }

      if (Array.isArray(points) && points.length >= 2) {
        const firstX = points[0].x * canvas.width;
        const firstY = points[0].y * canvas.height;
        const lastX = points[points.length - 1].x * canvas.width;
        const lastY = points[points.length - 1].y * canvas.height;

        if (points.length === 2 && firstX === lastX && firstY === lastY) {
          ctx.beginPath();
          ctx.arc(firstX, firstY, scaledSize / 2, 0, Math.PI * 2);
          ctx.fill();
          return;
        }

        ctx.beginPath();
        ctx.moveTo(firstX, firstY);
        for (let i = 1; i < points.length; i++) {
          ctx.lineTo(points[i].x * canvas.width, points[i].y * canvas.height);
        }
        ctx.stroke();
      } else {
        const realX = x * canvas.width;
        const realY = y * canvas.height;
        const realPrevX = prevX * canvas.width;
        const realPrevY = prevY * canvas.height;

        ctx.beginPath();
        ctx.moveTo(realPrevX, realPrevY);
        ctx.lineTo(realX, realY);
        ctx.stroke();
      }
    };

    const handleClear = () => {
      clearCanvasBoard();
    };

    window.addEventListener('draw-broadcast', handleStroke as EventListener);
    window.addEventListener('clear-canvas', handleClear);

    return () => {
      window.removeEventListener('draw-broadcast', handleStroke as EventListener);
      window.removeEventListener('clear-canvas', handleClear);
    };
  }, []);

  const handleNextRound = () => {
    setRoundEndData(null);
    clearCanvasBoard();
    sendPacket('NEXT_ROUND', {});
  };

  const sortedPlayers = [...players].sort((a, b) => b.points - a.points);
  const drawerLabel = currentDrawer || 'Rysownik';

  const sidebarStyle: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    width: '100%',
    maxWidth: '100%',
    minWidth: 0,
    height: '100%',
    maxHeight: '100%',
    minHeight: 0,
    overflow: 'hidden',
    boxSizing: 'border-box',
  };

  return (
    <div
      className="game-host"
      style={{
        display: 'grid',
        gridTemplateColumns: '280px minmax(0, 1fr) 310px',
        gap: '16px',
        width: '100vw',
        height: '100vh',
        padding: '16px',
        boxSizing: 'border-box',
        overflow: 'hidden',
      }}
    >
      {showStart && <div className="round-start-flash">START!</div>}

      {/* LEWA KOLUMNA: GRACZE */}
      <aside className="scoreboard" style={sidebarStyle}>
        <h3 className="scoreboard-title" style={{ flexShrink: 0 }}>
          GRACZE ({players.length})
        </h3>
        <ul
          className="score-list"
          style={{
            flex: '1 1 0%',
            minHeight: 0,
            maxHeight: '100%',
            overflowY: 'auto',
            overflowX: 'hidden',
            margin: 0,
            padding: '0 4px 0 0',
            listStyle: 'none',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            boxSizing: 'border-box',
          }}
        >
          {sortedPlayers.map((p, i) => {
            const isDrawing = p.nickname === currentDrawer;
            return (
              <li
                key={p.nickname || i}
                className={`score-item ${p.isGuessed ? 'guessed' : ''}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  width: '100%',
                  maxWidth: '100%',
                  minWidth: 0,
                  padding: '8px 10px',
                  boxSizing: 'border-box',
                  overflow: 'hidden',
                  flexShrink: 0,
                  ...(isDrawing
                    ? {
                        border: '1px solid rgba(255, 216, 0, 0.7)',
                        background: 'rgba(255, 216, 0, 0.12)',
                      }
                    : {}),
                }}
              >
                <span
                  style={{
                    fontWeight: 800,
                    fontSize: '13px',
                    color: '#aaa',
                    minWidth: '22px',
                    flexShrink: 0,
                  }}
                >
                  #{i + 1}
                </span>
                <ScoreAvatar src={p.avatar} nickname={p.nickname} />
                <div
                  className="score-info"
                  style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}
                >
                  <div
                    className="score-nick"
                    title={p.nickname}
                    style={{
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {p.nickname}
                    {isDrawing && <span style={{ marginLeft: '5px' }}>✏️</span>}
                  </div>
                  <div className="score-points" style={{ fontSize: '13px' }}>
                    {p.points} pkt
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </aside>

      {/* ŚRODEK: PASEK STATUSU I PŁÓTNO */}
      <main
        className="game-host-main"
        style={{
          display: 'flex',
          flexDirection: 'column',
          minWidth: 0,
          minHeight: 0,
          height: '100%',
          boxSizing: 'border-box',
        }}
      >
        <div
          className="game-stage"
          style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}
        >
          <div
            className="game-stage-inner"
            style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}
          >
            <div className="game-topbar" style={{ flexShrink: 0 }}>
              <h2 className="game-status">
                {roundEndData
                  ? 'Koniec tury!'
                  : !isRoundActive
                  ? `${drawerLabel} wybiera słowo...`
                  : `Rysuje: ${drawerLabel}`}
              </h2>
              <h2 className={`game-timer ${timeLeft <= 10 && !roundEndData ? 'low' : ''}`}>
                Runda {currentRound}/{maxRounds} &nbsp;|&nbsp; ⏱ {timeLeft}s
              </h2>
            </div>

            <div
              className="canvas-frame"
              style={{
                position: 'relative',
                flex: 1,
                minHeight: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <canvas
                ref={canvasRef}
                width={1024}
                height={768}
                className="game-canvas"
                style={{
                  maxWidth: '100%',
                  maxHeight: '100%',
                  width: 'auto',
                  height: 'auto',
                  aspectRatio: '4 / 3',
                }}
              />

              {roundEndData && (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    backgroundColor: 'rgba(15, 15, 22, 0.92)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '24px',
                    borderRadius: 'inherit',
                    zIndex: 10,
                    color: '#fff',
                  }}
                >
                  <h2 style={{ fontSize: '28px', margin: '0 0 8px 0', color: '#aaa' }}>
                    Runda {currentRound} z {maxRounds}
                  </h2>
                  <div style={{ fontSize: '36px', fontWeight: 'bold', marginBottom: '20px' }}>
                    Hasło to:{' '}
                    <span style={{ color: '#ffd800', textTransform: 'uppercase' }}>
                      {roundEndData.word}
                    </span>
                  </div>

                  <ul
                    style={{
                      listStyle: 'none',
                      padding: 0,
                      margin: '0 0 24px 0',
                      width: '100%',
                      maxWidth: '480px',
                      maxHeight: '220px',
                      overflowY: 'auto',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                    }}
                  >
                    {roundEndData.leaderboard.map((entry, idx) => (
                      <li
                        key={entry.nickname}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          background: 'rgba(255, 255, 255, 0.08)',
                          padding: '12px 18px',
                          borderRadius: '10px',
                          fontSize: '20px',
                        }}
                      >
                        <span>
                          <strong>{idx + 1}.</strong> {entry.nickname}
                        </span>
                        <span
                          style={{
                            color: entry.roundScore > 0 ? '#00e676' : '#aaa',
                            fontWeight: 'bold',
                          }}
                        >
                          +{entry.roundScore} pkt
                        </span>
                      </li>
                    ))}
                  </ul>

                  <button
                    className="game-btn"
                    onClick={handleNextRound}
                    style={{
                      fontSize: '22px',
                      padding: '14px 32px',
                      cursor: 'pointer',
                    }}
                  >
                    {roundEndData.isLastTurn ? 'Wyniki końcowe 🏆' : 'Następna tura ➔'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* PRAWA KOLUMNA: CZAT */}
      <aside className="scoreboard" style={sidebarStyle}>
        <h3 className="scoreboard-title" style={{ flexShrink: 0 }}>
          CZAT
        </h3>
        <div
          style={{
            flex: '1 1 0%',
            minHeight: 0,
            maxHeight: '100%',
            overflowY: 'auto',
            overflowX: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
            padding: '6px 4px',
            boxSizing: 'border-box',
          }}
        >
          {chatMessages.map((msg, idx) => (
            <div
              key={msg.id}
              style={{
                padding: '7px 10px',
                borderRadius: '8px',
                fontSize: '15px',
                lineHeight: 1.35,
                wordBreak: 'break-word',
                flexShrink: 0,
                background:
                  msg.type === 'correct'
                    ? 'rgba(0, 230, 118, 0.22)'
                    : msg.type === 'system'
                    ? 'transparent'
                    : idx % 2 === 1
                    ? 'rgba(255, 255, 255, 0.1)'
                    : 'rgba(255, 255, 255, 0.06)',
                borderLeft: msg.type === 'correct' ? '3px solid #00e676' : 'none',
                color:
                  msg.type === 'correct'
                    ? '#69f0ae'
                    : msg.type === 'system'
                    ? '#94a3b8'
                    : '#f1f5f9',
                fontStyle: msg.type === 'system' ? 'italic' : 'normal',
                fontWeight: msg.type === 'correct' ? 700 : 400,
              }}
            >
              {msg.type === 'correct' ? (
                <span>🎉 {msg.text}</span>
              ) : msg.type === 'system' ? (
                <span>{msg.text}</span>
              ) : (
                <>
                  <strong style={{ color: '#ffd800' }}>{msg.nickname}:</strong>{' '}
                  <span>{msg.text}</span>
                </>
              )}
            </div>
          ))}
          <div ref={chatBottomRef} />
        </div>
      </aside>
    </div>
  );
}