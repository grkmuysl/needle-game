import { useEffect, useMemo, useRef, useState } from 'react';
import {
  JOKER_CARDS,
  JOKER_CARD_IDS,
  TIME_DECAY,
  type ChatMessageReceivedPayload,
  type ClientRoomState,
  type ClientRound,
  type JokerCardId,
  type Player,
  type Team,
} from '@needle/shared';
import { playWheel } from '../sounds';

// ---- countdown timer with decay indicator (§2.7) ----

export function RoundTimer({ round, totalSeconds }: { round: ClientRound; totalSeconds: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);

  if (!round.deadlineAt || !round.startedAt) return null;
  const totalMs = totalSeconds * 1000;
  const remaining = Math.max(0, round.deadlineAt - now);
  const elapsedRatio = Math.min(1, (now - round.startedAt) / totalMs);
  const inDecay = elapsedRatio > TIME_DECAY.fullScoreUntilRatio;

  return (
    <div>
      <div className="timer">
        <div className="bar">
          <div
            className={`fill${inDecay ? ' decay' : ''}`}
            style={{ width: `${Math.min(100, (remaining / totalMs) * 100)}%` }}
          />
        </div>
        <div className="secs">{Math.ceil(remaining / 1000)}s</div>
      </div>
      {inDecay && <div className="timer-decay-note">⚠️ Süre azalıyor — maksimum puan artık {TIME_DECAY.cappedMaxPoints}!</div>}
    </div>
  );
}

// ---- chat panel (§3.5) ----

export function ChatPanel({
  chat,
  onSend,
}: {
  chat: ChatMessageReceivedPayload[];
  onSend: (msg: string) => void;
}) {
  const [text, setText] = useState('');
  const logRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [chat.length]);

  const send = () => {
    const t = text.trim();
    if (!t) return;
    onSend(t);
    setText('');
  };

  return (
    <div className="chat">
      <div className="chat-log" ref={logRef}>
        {chat.length === 0 && <div className="muted">Tartışma burada… ikna et, şüphelen, kazan! 🕵️</div>}
        {chat.map((m, i) =>
          m.playerId === 'system' ? (
            <div key={i} className="chat-msg system">{m.message}</div>
          ) : (
            <div key={i} className="chat-msg">
              <span className="who">{m.displayName}: </span>
              {m.message}
            </div>
          ),
        )}
      </div>
      <div className="chat-row">
        <input
          className="input"
          value={text}
          placeholder="Mesaj yaz…"
          maxLength={200}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && send()}
        />
        <button onClick={send}>➤</button>
      </div>
    </div>
  );
}

// ---- shared synced joker wheel (§2.6) ----

export function JokerWheel({ cardId, seed }: { cardId: JokerCardId; seed: string }) {
  const [offset, setOffset] = useState(0);
  const ITEM = 92;

  // deterministic from the server seed → every teammate sees the identical spin
  const { strip, finalIndex, duration } = useMemo(() => {
    const seedNum = parseInt(seed.slice(0, 8), 16) || 1;
    const loops = 3 + (seedNum % 3);
    const strip: JokerCardId[] = [];
    for (let i = 0; i < loops; i++) strip.push(...JOKER_CARD_IDS);
    strip.push(cardId);
    return { strip, finalIndex: strip.length - 1, duration: 2200 + (seedNum % 800) };
  }, [cardId, seed]);

  useEffect(() => {
    const t = setTimeout(() => setOffset(finalIndex * ITEM), 60);
    playWheel(duration);
    return () => clearTimeout(t);
  }, [finalIndex, duration]);

  const card = JOKER_CARDS[cardId];
  return (
    <div className="wheel-overlay">
      <strong>🎰 Joker Çarkı dönüyor…</strong>
      <div className="wheel-window">
        <div
          className="wheel-strip"
          style={{ transform: `translateY(-${offset}px)`, transition: `transform ${duration}ms cubic-bezier(0.15, 0.85, 0.25, 1)` }}
        >
          {strip.map((id, i) => (
            <div key={i} className="wheel-item">
              <span className="emoji">{JOKER_CARDS[id].emoji}</span>
              <span>{JOKER_CARDS[id].name}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="muted">{card.description}</div>
    </div>
  );
}

export function JokerBadge({
  room,
  myTeamId,
  onUse,
}: {
  room: ClientRoomState;
  myTeamId: string | null;
  onUse: (cardId: string, direction?: 'left' | 'right') => void;
}) {
  const assignment = room.currentRound?.activeJokerCards.find((j) => j.teamId === myTeamId);
  if (!assignment) return null;
  const card = JOKER_CARDS[assignment.cardId];
  const isSabotage = assignment.cardId === 'sabotage';
  return (
    <div className={`joker-badge${assignment.used ? ' used' : ''}`}>
      <span>
        {card.emoji} {card.name}
      </span>
      {!assignment.used &&
        (isSabotage ? (
          <span style={{ display: 'inline-flex', gap: 6 }}>
            <button onClick={() => onUse(assignment.cardId, 'left')}>⬅️ SOLA</button>
            <button onClick={() => onUse(assignment.cardId, 'right')}>SAĞA ➡️</button>
          </span>
        ) : (
          <button onClick={() => onUse(assignment.cardId)}>KULLAN</button>
        ))}
    </div>
  );
}

// ---- scoreboard ----

export function Scoreboard({ teams }: { teams: Team[] }) {
  return (
    <div className="scoreboard">
      {teams.map((t) => (
        <div key={t.id} className={`team-score ${t.id}`}>
          <div>
            {t.name}
            {t.streak > 1 && <div className="streak">🔥 {t.streak} seri</div>}
          </div>
          <div className="pts">{t.score}</div>
        </div>
      ))}
    </div>
  );
}

// ---- solo (free-for-all) scoreboard: players ranked by individual score ----

export function PlayerScoreboard({ players, meId }: { players: Player[]; meId: string | null }) {
  const ranked = [...players].sort((a, b) => b.score - a.score);
  return (
    <div className="player-scoreboard">
      {ranked.map((p, i) => (
        <div key={p.id} className={`player-score${p.id === meId ? ' me' : ''}`}>
          <span className="rank">{i + 1}.</span>
          <span className="avatar">{p.avatar}</span>
          <span className="pname">
            {p.displayName}
            {p.userId != null && <span className="verified" title="Kayıtlı oyuncu">✓</span>}
            {p.id === meId && ' (sen)'}
            {!p.connected && ' 💤'}
          </span>
          <span className="pts">{p.score}</span>
        </div>
      ))}
    </div>
  );
}

// ---- confetti (escalates with score tier, §7.1) ----

const CONFETTI_COLORS = ['#ff6b35', '#ffd23f', '#00b4d8', '#2ec4b6', '#e63946', '#b249f8'];

export function Confetti({ count }: { count: number }) {
  const pieces = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        left: Math.random() * 100,
        delay: Math.random() * 0.8,
        duration: 2 + Math.random() * 2,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        round: Math.random() > 0.5,
      })),
    [count],
  );
  if (count === 0) return null;
  return (
    <>
      {pieces.map((p, i) => (
        <div
          key={i}
          className="confetti-piece"
          style={{
            left: `${p.left}vw`,
            background: p.color,
            borderRadius: p.round ? '50%' : 2,
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.duration}s`,
          }}
        />
      ))}
    </>
  );
}
