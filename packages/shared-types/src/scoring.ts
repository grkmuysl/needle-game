/** Ring-based scoring thresholds — tune here, nowhere else. */
export const SCORING_RINGS = {
  bullseye: { maxDistance: 2, points: 4 },
  inner: { maxDistance: 6, points: 2 },
  outer: { maxDistance: 12, points: 1 },
} as const;

/**
 * "Geniş Halka" (Wide Rings) joker: same points, but the rings are wider so a
 * hit is easier. Only the distances change — the point values stay 4/2/1.
 */
export const WIDE_SCORING_RINGS = {
  bullseye: { maxDistance: 3, points: 4 },
  inner: { maxDistance: 9, points: 2 },
  outer: { maxDistance: 16, points: 1 },
} as const;

export type RingLabel = 'bullseye' | 'inner' | 'outer' | 'miss';

/**
 * Time-pressure decay (two-stage, per spec §2.7):
 * full score value until 75% of the timer has elapsed,
 * afterwards the max score is capped at the Inner Ring value.
 */
export const TIME_DECAY = {
  fullScoreUntilRatio: 0.75,
  cappedMaxPoints: SCORING_RINGS.inner.points,
} as const;

/** Combo/streak (§2.8): Bullseye or Inner Ring extends the streak, a total miss resets it. */
export const STREAK = {
  minPointsToExtend: SCORING_RINGS.inner.points,
  bonusCap: 3,
} as const;

export const GAME_LIMITS = {
  minPlayers: 3,
  /** agent role needs a hidden agent among ≥2 teammates + an opposing team to hunt them */
  agentMinPlayers: 6,
  maxPlayers: 10,
  roomCodeLength: 4,
  maxClueLength: 40,
  maxChatLength: 200,
  maxDisplayNameLength: 16,
  /** upper bound on a host-chosen custom round count */
  maxRoundCount: 20,
} as const;

export const DEFAULT_SETTINGS = {
  agentRoleEnabled: true,
  jokerCardsEnabled: true,
  roundTimeSeconds: 60,
  targetRangeMin: 10,
  targetRangeMax: 90,
  teamAssignment: 'random',
  targetMode: 'auto',
  gameMode: 'teams',
  roundCount: 0, // auto: one round per player
  categories: [] as string[],
} as const;

export function ringForDistance(distance: number, wide = false): RingLabel {
  const rings = wide ? WIDE_SCORING_RINGS : SCORING_RINGS;
  const d = Math.abs(distance);
  if (d <= rings.bullseye.maxDistance) return 'bullseye';
  if (d <= rings.inner.maxDistance) return 'inner';
  if (d <= rings.outer.maxDistance) return 'outer';
  return 'miss';
}

export function pointsForRing(ring: RingLabel): number {
  if (ring === 'miss') return 0;
  return SCORING_RINGS[ring].points;
}

export interface RoundScoreInput {
  hiddenTarget: number;
  lockedPosition: number;
  /** ms elapsed in the guessing phase when the needle locked */
  elapsedMs: number;
  /** total guessing-phase duration in ms */
  totalMs: number;
  doubleOrNothingActive: boolean;
  /** "Geniş Halka" joker: widen the scoring rings for this round */
  wideRings?: boolean;
  /** the team's streak count BEFORE this round */
  streakBefore: number;
}

export interface RoundScoreResult {
  ring: RingLabel;
  basePoints: number;
  timeDecayApplied: boolean;
  doubled: boolean;
  streakAfter: number;
  streakBonus: number;
  totalPoints: number;
}

export function computeRoundScore(input: RoundScoreInput): RoundScoreResult {
  const ring = ringForDistance(input.lockedPosition - input.hiddenTarget, input.wideRings);
  let basePoints = pointsForRing(ring);

  const ratio = input.totalMs > 0 ? input.elapsedMs / input.totalMs : 0;
  const timeDecayApplied =
    ratio > TIME_DECAY.fullScoreUntilRatio && basePoints > TIME_DECAY.cappedMaxPoints;
  if (timeDecayApplied) basePoints = TIME_DECAY.cappedMaxPoints;

  // Double or Nothing: doubled on any hit, zero on a full miss (zero already)
  const doubled = input.doubleOrNothingActive && basePoints > 0;
  const afterJoker = doubled ? basePoints * 2 : basePoints;

  let streakAfter: number;
  if (basePoints >= STREAK.minPointsToExtend) streakAfter = input.streakBefore + 1;
  else if (basePoints === 0) streakAfter = 0;
  else streakAfter = input.streakBefore; // outer ring: keeps but does not extend

  const streakBonus = streakAfter > 1 ? Math.min(streakAfter - 1, STREAK.bonusCap) : 0;

  return {
    ring,
    basePoints,
    timeDecayApplied,
    doubled,
    streakAfter,
    streakBonus,
    totalPoints: afterJoker + streakBonus,
  };
}
