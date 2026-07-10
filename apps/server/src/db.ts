import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { CONCEPT_CARDS, type ConceptCard } from '@needle/shared';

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
  enabled: boolean;
  createdAt: string;
}

export const CONCEPT_LABEL_MAX = 60;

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

  // first run: seed from the bundled deck so the game is playable immediately
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM concepts').get() as { n: number };
  if (n === 0) {
    const insert = db.prepare('INSERT INTO concepts (left_label, right_label) VALUES (?, ?)');
    for (const card of CONCEPT_CARDS) insert.run(card.left, card.right);
    console.log(`🃏 seeded ${CONCEPT_CARDS.length} concept cards into the database`);
  }
}

interface RawRow {
  id: number;
  left_label: string;
  right_label: string;
  enabled: number;
  created_at: string;
}

function toRow(r: RawRow): ConceptRow {
  return { id: r.id, left: r.left_label, right: r.right_label, enabled: r.enabled === 1, createdAt: r.created_at };
}

export function listConcepts(): ConceptRow[] {
  const rows = db.prepare('SELECT * FROM concepts ORDER BY id').all() as unknown as RawRow[];
  return rows.map(toRow);
}

/** The deck rooms draw from. Falls back to the bundled cards if everything got disabled. */
export function getEnabledConcepts(): ConceptCard[] {
  const rows = db.prepare('SELECT * FROM concepts WHERE enabled = 1 ORDER BY id').all() as unknown as RawRow[];
  if (rows.length === 0) return [...CONCEPT_CARDS];
  return rows.map((r) => ({ left: r.left_label, right: r.right_label }));
}

function validLabel(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0 && v.trim().length <= CONCEPT_LABEL_MAX;
}

export function addConcept(left: unknown, right: unknown): ConceptRow | null {
  if (!validLabel(left) || !validLabel(right)) return null;
  const result = db
    .prepare('INSERT INTO concepts (left_label, right_label) VALUES (?, ?)')
    .run(left.trim(), right.trim());
  const row = db.prepare('SELECT * FROM concepts WHERE id = ?').get(result.lastInsertRowid as number) as unknown as RawRow;
  return toRow(row);
}

export function updateConcept(
  id: number,
  patch: { left?: unknown; right?: unknown; enabled?: unknown },
): ConceptRow | null {
  const existing = db.prepare('SELECT * FROM concepts WHERE id = ?').get(id) as unknown as RawRow | undefined;
  if (!existing) return null;

  const left = patch.left !== undefined ? (validLabel(patch.left) ? patch.left.trim() : null) : existing.left_label;
  const right = patch.right !== undefined ? (validLabel(patch.right) ? patch.right.trim() : null) : existing.right_label;
  if (left === null || right === null) return null;
  const enabled =
    patch.enabled !== undefined ? (typeof patch.enabled === 'boolean' ? (patch.enabled ? 1 : 0) : null) : existing.enabled;
  if (enabled === null) return null;

  db.prepare('UPDATE concepts SET left_label = ?, right_label = ?, enabled = ? WHERE id = ?').run(left, right, enabled, id);
  const row = db.prepare('SELECT * FROM concepts WHERE id = ?').get(id) as unknown as RawRow;
  return toRow(row);
}

export function deleteConcept(id: number): boolean {
  const result = db.prepare('DELETE FROM concepts WHERE id = ?').run(id);
  return result.changes > 0;
}
