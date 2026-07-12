/**
 * Account system types shared by the server (REST API) and the web client.
 * Auth is optional: guests still quick-join with just a name, while registered
 * users get a persistent profile (username + avatar) and match statistics.
 */

/** A registered user's public profile — NEVER carries the password hash. */
export interface AccountUser {
  id: number;
  username: string;
  avatar: string;
  gamesPlayed: number;
  gamesWon: number;
  totalScore: number;
  createdAt: string;
}

/** One finished game recorded against a user. */
export interface MatchRecord {
  id: number;
  playedAt: string;
  gameMode: 'teams' | 'solo';
  won: boolean;
  score: number; // the user's final score (team score in teams mode, personal in solo)
  players: number; // headcount when the game ended
}

/** POST /api/auth/register and /api/auth/login response. */
export interface AuthResponse {
  token: string;
  user: AccountUser;
}

/** GET /api/auth/me response. */
export interface ProfileResponse {
  user: AccountUser;
  recentMatches: MatchRecord[];
}

export const AUTH_LIMITS = {
  usernameMin: 3,
  usernameMax: 16,
  passwordMin: 6,
  passwordMax: 100,
} as const;

/** username: letters, digits and underscore only, 3–16 chars */
export const USERNAME_PATTERN = /^[a-zA-Z0-9_]{3,16}$/;
