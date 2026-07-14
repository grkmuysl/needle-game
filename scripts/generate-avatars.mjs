/**
 * Generates the bundled human avatar set (p01…p16) as PNGs.
 * Dev-time only — the game never generates avatars at runtime.
 *
 *   node scripts/generate-avatars.mjs
 *
 * Output: apps/web-guest/public/avatars/*.png (served at /avatars/…)
 *         apps/mobile-host/src/assets/avatars/*.png (bundled via require)
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAvatar } from '@dicebear/core';
import { avataaars } from '@dicebear/collection';
import sharp from 'sharp';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT_DIRS = [
  path.join(root, 'apps', 'web-guest', 'public', 'avatars'),
  path.join(root, 'apps', 'mobile-host', 'src', 'assets', 'avatars'),
];

// hand-picked seeds → a varied, friendly line-up (skin, hair, accessories)
const SEEDS = [
  'Deniz', 'Elif', 'Baran', 'Zeynep-x', 'Kerem7', 'Melis', 'Arda-3', 'Selin',
  'Cem!', 'Naz42', 'Emir-k', 'Duru', 'Tuna9', 'Asli-m', 'Kaan2', 'Peri',
];

const BG = ['b6e3f4', 'c0aede', 'ffd5dc', 'ffdfbf', 'd1f4d1', 'f4e1b6'];

const SIZE = 128;

for (const dir of OUT_DIRS) await mkdir(dir, { recursive: true });

for (let i = 0; i < SEEDS.length; i++) {
  const id = `p${String(i + 1).padStart(2, '0')}`;
  const svg = createAvatar(avataaars, {
    seed: SEEDS[i],
    backgroundColor: [BG[i % BG.length]],
    radius: 50, // pre-rounded so square <img>/<Image> renders still look like coins
    // keep the line-up friendly: no crying/zombie-style face combos
    eyes: ['default', 'happy', 'wink', 'squint', 'surprised', 'hearts'],
    mouth: ['smile', 'default', 'twinkle', 'tongue'],
    eyebrows: ['default', 'defaultNatural', 'raisedExcited', 'raisedExcitedNatural', 'upDown'],
    // mix of short/long styles so the line-up isn't all one look
    top: [
      'shortFlat', 'shortRound', 'shortWaved', 'shortCurly', 'theCaesar', 'dreads01',
      'bob', 'bun', 'curly', 'straight01', 'straight02', 'fro', 'winterHat02', 'hijab',
    ],
  }).toString();
  const png = await sharp(Buffer.from(svg)).resize(SIZE, SIZE).png().toBuffer();
  for (const dir of OUT_DIRS) await writeFile(path.join(dir, `${id}.png`), png);
  console.log(`✔ ${id} (${SEEDS[i]}) → ${png.length} bytes`);
}
console.log(`done: ${SEEDS.length} avatars → ${OUT_DIRS.join(' + ')}`);
