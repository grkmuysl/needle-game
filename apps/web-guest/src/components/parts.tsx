import { useEffect, useMemo, useRef, useState } from 'react';
import {
  isBundledAvatar,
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

// ---- avatar (bundled illustrated set, legacy emoji fallback) ----

export function Avatar({ id, size = 22 }: { id?: string | null; size?: number }) {
  if (!id) return null;
  if (isBundledAvatar(id)) {
    return <img className="avatar-img" src={`/avatars/${id}.png`} width={size} height={size} alt="" />;
  }
  return (
    <span className="avatar-emoji" style={{ fontSize: Math.round(size * 0.85) }}>
      {id}
    </span>
  );
}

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

const WHEEL_SLICE_COLORS = ['#ffd23f', '#ff9f1c', '#48cae4', '#2ec4b6', '#b249f8', '#ff8fa3'];

export function JokerWheel({ cardId, seed }: { cardId: JokerCardId; seed: string }) {
  const [angle, setAngle] = useState(0);
  const [done, setDone] = useState(false);
  const slice = 360 / JOKER_CARD_IDS.length;

  // deterministic from the server seed → every teammate sees the identical spin
  const { finalAngle, duration } = useMemo(() => {
    const seedNum = parseInt(seed.slice(0, 8), 16) || 1;
    const loops = 4 + (seedNum % 3);
    const index = Math.max(0, JOKER_CARD_IDS.indexOf(cardId));
    // spin clockwise until the chosen slice's midpoint lands under the top pointer
    return { finalAngle: 360 * loops - (index * slice + slice / 2), duration: 2600 + (seedNum % 900) };
  }, [cardId, seed, slice]);

  useEffect(() => {
    const t = setTimeout(() => setAngle(finalAngle), 60);
    const t2 = setTimeout(() => setDone(true), finalAngle > 0 ? duration + 200 : 0);
    playWheel(duration);
    return () => {
      clearTimeout(t);
      clearTimeout(t2);
    };
  }, [finalAngle, duration]);

  const card = JOKER_CARDS[cardId];
  const gradient = JOKER_CARD_IDS.map(
    (_, i) => `${WHEEL_SLICE_COLORS[i % WHEEL_SLICE_COLORS.length]} ${i * slice}deg ${(i + 1) * slice}deg`,
  ).join(', ');

  return (
    <div className="wheel-overlay">
      <strong className={done ? 'wheel-won' : ''}>
        {done ? `${card.emoji} ${card.name}!` : '🎰 Joker Çarkı dönüyor…'}
      </strong>
      <div className="spin-wheel-box">
        <div className="spin-pointer" />
        <div
          className="spin-wheel"
          style={{
            background: `conic-gradient(${gradient})`,
            transform: `rotate(${angle}deg)`,
            transition: angle > 0 ? `transform ${duration}ms cubic-bezier(0.12, 0.8, 0.2, 1)` : undefined,
          }}
        >
          {JOKER_CARD_IDS.map((id, i) => (
            <span
              key={id}
              className="spin-emoji"
              style={{ transform: `translate(-50%, -50%) rotate(${i * slice + slice / 2}deg) translateY(-64px)` }}
            >
              {JOKER_CARDS[id].emoji}
            </span>
          ))}
          <div className="spin-hub">🎰</div>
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
          <Avatar id={p.avatar} size={22} />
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
