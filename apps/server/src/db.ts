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

  // first run: seed from the bundled deck so the game is playable immediately
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM concepts').get() as { n: number };
  if (n === 0) {
    const insert = db.prepare('INSERT INTO concepts (left_label, right_label, category) VALUES (?, ?, ?)');
    for (const card of CONCEPT_CARDS) insert.run(card.left, card.right, card.category ?? DEFAULT_CATEGORY);
    console.log(`🃏 seeded ${CONCEPT_CARDS.length} concept cards into the database`);
  }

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
