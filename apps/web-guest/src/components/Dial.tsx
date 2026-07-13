import { useCallback, useRef } from 'react';
import { SCORING_RINGS, WIDE_SCORING_RINGS } from '@needle/shared';

interface DialProps {
  value: number;
  leftLabel: string;
  rightLabel: string;
  onChange?: (v: number) => void;
  disabled?: boolean;
  locked?: boolean;
  /** Mind Reader / reveal: show the hidden target zone rings */
  target?: number | null;
  /** "Geniş Halka" joker: draw the widened scoring rings */
  wide?: boolean;
  /** hide the guess needle entirely (e.g. the Mind Reader, who never moves it) */
  hideNeedle?: boolean;
  showValue?: boolean;
}

export function Dial({ value, leftLabel, rightLabel, onChange, disabled, locked, target, wide, hideNeedle, showValue = true }: DialProps) {
  const rings = wide ? WIDE_SCORING_RINGS : SCORING_RINGS;
  const trackRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const posFromEvent = useCallback((clientX: number): number => {
    const rect = trackRef.current!.getBoundingClientRect();
    const ratio = (clientX - rect.left) / rect.width;
    return Math.round(Math.min(100, Math.max(0, ratio * 100)));
  }, []);

  const handlePointer = useCallback(
    (e: React.PointerEvent) => {
      if (disabled || !onChange) return;
      if (e.type === 'pointerdown') {
        dragging.current = true;
        try {
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
        } catch {
          /* capture can fail (e.g. released pointer) — dragging still works via move events */
        }
      }
      if (e.type === 'pointerup' || e.type === 'pointercancel') {
        dragging.current = false;
        return;
      }
      if (e.type === 'pointermove' && !dragging.current) return;
      onChange(posFromEvent(e.clientX));
    },
    [disabled, onChange, posFromEvent],
  );

  const zone = (dist: number) => ({
    left: `${Math.max(0, (target ?? 0) - dist)}%`,
    width: `${Math.min(100, (target ?? 0) + dist) - Math.max(0, (target ?? 0) - dist)}%`,
  });

  return (
    <div className="dial-wrap">
      <div className="concept">
        <div className="pole left">
          <span>
            <span className="num">0</span>
            {leftLabel}
          </span>
        </div>
        <div className="pole right">
          <span>
            <span className="num">100</span>
            {rightLabel}
          </span>
        </div>
      </div>
      <div style={{ height: 34 }} />
      <div
        ref={trackRef}
        className={`dial-track${disabled ? ' disabled' : ''}`}
        onPointerDown={handlePointer}
        onPointerMove={handlePointer}
        onPointerUp={handlePointer}
        onPointerCancel={handlePointer}
      >
        <div className="dial-ticks" />
        {target != null && (
          <>
            <div className="target-zone outer" style={zone(rings.outer.maxDistance)} />
            <div className="target-zone inner" style={zone(rings.inner.maxDistance)} />
            <div className="target-zone bullseye" style={zone(rings.bullseye.maxDistance)} />
            <div className="target-tick" style={{ left: `${target}%` }} />
          </>
        )}
        {!hideNeedle && (
          <div className={`dial-needle${locked ? ' locked' : ''}`} style={{ left: `${value}%` }}>
            {showValue && <div className="needle-bubble">{value}</div>}
            <div className="needle-knob" />
          </div>
        )}
      </div>
      <div style={{ height: hideNeedle ? 8 : 26 }} />
      {showValue && hideNeedle && <div className="dial-value">{value}</div>}
    </div>
  );
}
