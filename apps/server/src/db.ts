import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { CONCEPT_CARDS, type ConceptCard, type AccountUser, type MatchRecord } from '@needle/shared';
import { hashPassword, verifyPassword } from './auth';

/**
 * Persistent question pool. Everything else (rooms, rounds) stays in-memory
 * by design — the DB only owns the concept cards.
 *
 * DB_PATH: file path (Railway: /data/needle.db on a mounted volume),
 * ':memory:' in tests, defaults to ./data/needle.db for local dev.
 */

export interface ConceptRow {
  id: number;
  left: string;
  right: string;
  category: string;
  enabled: boolean;
  createdAt: string;
}

export interface CategoryInfo {
  name: string;
  total: number; // all questions in this category
  enabled: number; // how many of them are currently active
}

export const CONCEPT_LABEL_MAX = 60;
export const CONCEPT_CATEGORY_MAX = 40;
export const DEFAULT_CATEGORY = 'Genel';

let db: DatabaseSync;

export function initDb(): void {
  if (db) return;
  const dbPath = process.env.DB_PATH || path.resolve(process.cwd(), 'data', 'needle.db');
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  db = new DatabaseSync(dbPath);
  db.exec(`
    CREATE TABLE IF NOT EXISTS concepts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      left_label TEXT NOT NULL,
      right_label TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  // migration: older databases predate the category column — add it in place
  const cols = db.prepare('PRAGMA table_info(concepts)').all() as unknown as { name: string }[];
  if (!cols.some((c) => c.name === 'category')) {
    db.exec(`ALTER TABLE concepts ADD COLUMN category TEXT NOT NULL DEFAULT '${DEFAULT_CATEGORY}'`);
  }

  // seed/top-up from the bundled deck: insert any bundled card the database
  // doesn't have yet (matched by both labels), so shipping new cards in
  // CONCEPT_CARDS also reaches databases that were seeded earlier.
  const exists = db.prepare(
    'SELECT COUNT(*) AS n FROM concepts WHERE left_label = ? AND right_label = ?',
  );
  const insert = db.prepare('INSERT INTO concepts (left_label, right_label, category) VALUES (?, ?, ?)');
  let added = 0;
  for (const card of CONCEPT_CARDS) {
    const { n } = exists.get(card.left, card.right) as { n: number };
    if (n === 0) {
      insert.run(card.left, card.right, card.category ?? DEFAULT_CATEGORY);
      added++;
    }
  }
  if (added > 0) console.log(`🃏 seeded ${added} bundled concept cards into the database`);

  // backfill packs for databases seeded before categories existed: only touch rows
  // still on the default category that match a bundled card, so any manual
  // re-categorization the admin has done is preserved.
  const setCat = db.prepare(
    'UPDATE concepts SET category = ? WHERE left_label = ? AND right_label = ? AND category = ?',
  );
  for (const card of CONCEPT_CARDS) {
    if (card.category && card.category !== DEFAULT_CATEGORY) {
      setCat.run(card.category, card.left, card.right, DEFAULT_CATEGORY);
    }
  }

  // ---- account system: registered users + their match history ----
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL,
      username_lower TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      avatar TEXT NOT NULL,
      games_played INTEGER NOT NULL DEFAULT 0,
      games_won INTEGER NOT NULL DEFAULT 0,
      total_score INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  db.exec(`
    CREATE TABLE IF NOT EXISTS match_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      played_at TEXT NOT NULL DEFAULT (datetime('now')),
      game_mode TEXT NOT NULL,
      won INTEGER NOT NULL,
      score INTEGER NOT NULL,
      players INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);
  db.exec('CREATE INDEX IF NOT EXISTS idx_match_user ON match_history(user_id, played_at)');
}

// ---- account system ----

interface UserRaw {
  id: number;
  username: string;
  username_lower: string;
  password_hash: string;
  avatar: string;
  games_played: number;
  games_won: number;
  total_score: number;
  created_at: string;
}

function toAccountUser(r: UserRaw): AccountUser {
  return {
    id: r.id,
    username: r.username,
    avatar: r.avatar,
    gamesPlayed: r.games_played,
    gamesWon: r.games_won,
    totalScore: r.total_score,
    createdAt: r.created_at,
  };
}

/** Create a user; returns the new profile, or 'taken' if the username already exists. */
export function createUser(username: string, password: string, avatar: string): AccountUser | 'taken' {
  const lower = username.toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE username_lower = ?').get(lower);
  if (existing) return 'taken';
  const result = db
    .prepare('INSERT INTO users (username, username_lower, password_hash, avatar) VALUES (?, ?, ?, ?)')
    .run(username, lower, hashPassword(password), avatar);
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(result.lastInsertRowid as number) as unknown as UserRaw;
  return toAccountUser(row);
}

/** Verify credentials; returns the profile on success, null otherwise. */
export function authenticateUser(username: string, password: string): AccountUser | null {
  const row = db.prepare('SELECT * FROM users WHERE username_lower = ?').get(username.toLowerCase()) as unknown as
    | UserRaw
    | undefined;
  if (!row || !verifyPassword(password, row.password_hash)) return null;
  return toAccountUser(row);
}

export function getUserById(id: number): AccountUser | null {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as unknown as UserRaw | undefined;
  return row ? toAccountUser(row) : null;
}

/** Record a finished game against a user and roll it into their aggregate stats. */
export function recordMatch(
  userId: number,
  match: { gameMode: 'teams' | 'solo'; won: boolean; score: number; players: number },
): void {
  db.prepare(
    'INSERT INTO match_history (user_id, game_mode, won, score, players) VALUES (?, ?, ?, ?, ?)',
  ).run(userId, match.gameMode, match.won ? 1 : 0, match.score, match.players);
  db.prepare(
    'UPDATE users SET games_played = games_played + 1, games_won = games_won + ?, total_score = total_score + ? WHERE id = ?',
  ).run(match.won ? 1 : 0, match.score, userId);
}

export function getRecentMatches(userId: number, limit = 10): MatchRecord[] {
  const rows = db
    .prepare('SELECT * FROM match_history WHERE user_id = ? ORDER BY id DESC LIMIT ?')
    .all(userId, limit) as unknown as {
    id: number;
    played_at: string;
    game_mode: string;
    won: number;
    score: number;
    players: number;
  }[];
  return rows.map((r) => ({
    id: r.id,
    playedAt: r.played_at,
    gameMode: r.game_mode === 'solo' ? 'solo' : 'teams',
    won: r.won === 1,
    score: r.score,
    players: r.players,
  }));
}

interface RawRow {
  id: number;
  left_label: string;
  right_label: string;
  category: string;
  enabled: number;
  created_at: string;
}

function toRow(r: RawRow): ConceptRow {
  return {
    id: r.id,
    left: r.left_label,
    right: r.right_label,
    category: r.category,
    enabled: r.enabled === 1,
    createdAt: r.created_at,
  };
}

export function listConcepts(): ConceptRow[] {
  const rows = db.prepare('SELECT * FROM concepts ORDER BY category, id').all() as unknown as RawRow[];
  return rows.map(toRow);
}

/** Distinct categories with total/enabled counts — drives the admin filter and the host's pack picker. */
export function listCategories(): CategoryInfo[] {
  const rows = db
    .prepare(
      `SELECT category AS name,
              COUNT(*) AS total,
              SUM(CASE WHEN enabled = 1 THEN 1 ELSE 0 END) AS enabled
       FROM concepts GROUP BY category ORDER BY category`,
    )
    .all() as unknown as { name: string; total: number; enabled: number }[];
  return rows.map((r) => ({ name: r.name, total: r.total, enabled: r.enabled }));
}

/**
 * The deck rooms draw from. When `categories` is a non-empty list, only those
 * packs are used — but never brick a room: fall back to all enabled cards, then
 * to the bundled deck, if a selection turns out empty.
 */
export function getEnabledConcepts(categories?: string[]): ConceptCard[] {
  const all = db.prepare('SELECT * FROM concepts WHERE enabled = 1 ORDER BY id').all() as unknown as RawRow[];
  let rows = all;
  if (categories && categories.length > 0) {
    const wanted = new Set(categories);
    const filtered = all.filter((r) => wanted.has(r.category));
    if (filtered.length > 0) rows = filtered;
  }
  if (rows.length === 0) return [...CONCEPT_CARDS];
  return rows.map((r) => ({ left: r.left_label, right: r.right_label, category: r.category }));
}

function validLabel(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0 && v.trim().length <= CONCEPT_LABEL_MAX;
}

function normalizeCategory(v: unknown): string | null {
  if (v === undefined) return DEFAULT_CATEGORY;
  if (typeof v !== 'string') return null;
  const t = v.trim();
  if (t.length === 0) return DEFAULT_CATEGORY;
  if (t.length > CONCEPT_CATEGORY_MAX) return null;
  return t;
}

export function addConcept(left: unknown, right: unknown, category?: unknown): ConceptRow | null {
  if (!validLabel(left) || !validLabel(right)) return null;
  const cat = normalizeCategory(category);
  if (cat === null) return null;
  const result = db
    .prepare('INSERT INTO concepts (left_label, right_label, category) VALUES (?, ?, ?)')
    .run(left.trim(), right.trim(), cat);
  const row = db.prepare('SELECT * FROM concepts WHERE id = ?').get(result.lastInsertRowid as number) as unknown as RawRow;
  return toRow(row);
}

export function updateConcept(
  id: number,
  patch: { left?: unknown; right?: unknown; category?: unknown; enabled?: unknown },
): ConceptRow | null {
  const existing = db.prepare('SELECT * FROM concepts WHERE id = ?').get(id) as unknown as RawRow | undefined;
  if (!existing) return null;

  const left = patch.left !== undefined ? (validLabel(patch.left) ? patch.left.trim() : null) : existing.left_label;
  const right = patch.right !== undefined ? (validLabel(patch.right) ? patch.right.trim() : null) : existing.right_label;
  if (left === null || right === null) return null;
  const category = patch.category !== undefined ? normalizeCategory(patch.category) : existing.category;
  if (category === null) return null;
  const enabled =
    patch.enabled !== undefined ? (typeof patch.enabled === 'boolean' ? (patch.enabled ? 1 : 0) : null) : existing.enabled;
  if (enabled === null) return null;

  db.prepare('UPDATE concepts SET left_label = ?, right_label = ?, category = ?, enabled = ? WHERE id = ?').run(
    left,
    right,
    category,
    enabled,
    id,
  );
  const row = db.prepare('SELECT * FROM concepts WHERE id = ?').get(id) as unknown as RawRow;
  return toRow(row);
}

export function deleteConcept(id: number): boolean {
  const result = db.prepare('DELETE FROM concepts WHERE id = ?').run(id);
  return result.changes > 0;
}
