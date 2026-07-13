/**
 * Tiny synthesized sound effects — WebAudio only, no asset files.
 * Every call is a no-op when muted or when the browser blocks audio,
 * so game logic never depends on sound succeeding.
 */

const MUTE_KEY = 'needle_muted';

let ctx: AudioContext | null = null;

export function isMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setMuted(muted: boolean): void {
  try {
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    /* private mode etc. — session just stays unmuted */
  }
}

function audio(): AudioContext | null {
  if (isMuted()) return null;
  try {
    if (!ctx) ctx = new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

interface ToneOpts {
  type?: OscillatorType;
  gain?: number;
  /** glide the pitch to this frequency over the tone's duration */
  slideTo?: number;
}

function tone(c: AudioContext, freq: number, at: number, dur: number, opts: ToneOpts = {}): void {
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = opts.type ?? 'sine';
  osc.frequency.setValueAtTime(freq, at);
  if (opts.slideTo) osc.frequency.exponentialRampToValueAtTime(opts.slideTo, at + dur);
  const peak = opts.gain ?? 0.08;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(g).connect(c.destination);
  osc.start(at);
  osc.stop(at + dur + 0.05);
}

/** needle locked in: a firm double thunk */
export function playLock(): void {
  const c = audio();
  if (!c) return;
  const t = c.currentTime;
  tone(c, 340, t, 0.07, { type: 'square', gain: 0.05 });
  tone(c, 150, t + 0.07, 0.16, { type: 'triangle', gain: 0.12, slideTo: 110 });
}

/** round reveal, scaled to how well the team did */
export function playResult(ring: 'bullseye' | 'inner' | 'outer' | 'miss'): void {
  const c = audio();
  if (!c) return;
  const t = c.currentTime;
  if (ring === 'miss') {
    tone(c, 220, t, 0.5, { type: 'sawtooth', gain: 0.045, slideTo: 90 });
    return;
  }
  const arpeggio = ring === 'bullseye' ? [523, 659, 784, 1047] : ring === 'inner' ? [523, 659, 784] : [523, 659];
  arpeggio.forEach((f, i) => tone(c, f, t + i * 0.11, 0.22, { type: 'triangle', gain: 0.09 }));
  if (ring === 'bullseye') tone(c, 1319, t + 4 * 0.11, 0.5, { type: 'triangle', gain: 0.07 });
}

/** joker wheel: ticks that thin out as the spin eases, then a ding on the result */
export function playWheel(durationMs: number): void {
  const c = audio();
  if (!c) return;
  const t = c.currentTime;
  const dur = durationMs / 1000;
  const TICKS = 18;
  for (let i = 0; i < TICKS; i++) {
    const u = i / (TICKS - 1);
    tone(c, 900, t + dur * Math.pow(u, 2.2), 0.03, { type: 'square', gain: 0.025 });
  }
  tone(c, 880, t + dur + 0.1, 0.14, { type: 'triangle', gain: 0.09 });
  tone(c, 1175, t + dur + 0.22, 0.3, { type: 'triangle', gain: 0.09 });
}

/** game over fanfare */
export function playFanfare(): void {
  const c = audio();
  if (!c) return;
  const t = c.currentTime;
  [392, 523, 659, 784].forEach((f, i) => tone(c, f, t + i * 0.14, 0.26, { type: 'triangle', gain: 0.09 }));
  [523, 659, 784, 1047].forEach((f) => tone(c, f, t + 0.62, 0.8, { type: 'triangle', gain: 0.05 }));
}
