import React, { useRef, useState } from 'react';
import { PanResponder, StyleSheet, Text, View } from 'react-native';
import { SCORING_RINGS, WIDE_SCORING_RINGS } from '@needle/shared';
import { COLORS } from '../theme';

interface DialProps {
  value: number;
  leftLabel: string;
  rightLabel: string;
  onChange?: (v: number) => void;
  disabled?: boolean;
  locked?: boolean;
  target?: number | null;
  /** "Geniş Halka" joker: draw the widened scoring rings */
  wide?: boolean;
  /** hide the guess needle entirely (e.g. the Mind Reader, who never moves it) */
  hideNeedle?: boolean;
  showValue?: boolean;
}

export function Dial({ value, leftLabel, rightLabel, onChange, disabled, locked, target, wide, hideNeedle, showValue = true }: DialProps) {
  const rings = wide ? WIDE_SCORING_RINGS : SCORING_RINGS;
  const [trackWidth, setTrackWidth] = useState(0);
  const trackX = useRef(0);
  const widthRef = useRef(0);
  widthRef.current = trackWidth;

  const changeRef = useRef(onChange);
  changeRef.current = onChange;
  const disabledRef = useRef(!!disabled);
  disabledRef.current = !!disabled;

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !disabledRef.current,
      onMoveShouldSetPanResponder: () => !disabledRef.current,
      onPanResponderGrant: (evt) => report(evt.nativeEvent.pageX),
      onPanResponderMove: (evt) => report(evt.nativeEvent.pageX),
    }),
  ).current;

  const report = (pageX: number) => {
    if (disabledRef.current || !changeRef.current || widthRef.current === 0) return;
    const ratio = (pageX - trackX.current) / widthRef.current;
    changeRef.current(Math.round(Math.min(100, Math.max(0, ratio * 100))));
  };

  const zoneStyle = (dist: number) => {
    const t = target ?? 0;
    const left = Math.max(0, t - dist);
    const right = Math.min(100, t + dist);
    return { left: `${left}%` as const, width: `${right - left}%` as const };
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.concept}>
        <View style={[styles.pole, styles.poleLeft]}>
          <Text style={styles.poleNum}>0</Text>
          <Text style={styles.poleText}>{leftLabel}</Text>
        </View>
        <View style={[styles.pole, styles.poleRight]}>
          <Text style={[styles.poleNum, styles.right]}>100</Text>
          <Text style={[styles.poleText, styles.right]}>{rightLabel}</Text>
        </View>
      </View>
      <View
        style={styles.track}
        onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
        ref={(v) => v?.measureInWindow?.((x) => (trackX.current = x))}
        {...pan.panHandlers}
      >
        <View style={[styles.gradientSeg, { left: 0, width: '25%', backgroundColor: COLORS.warm }]} />
        <View style={[styles.gradientSeg, { left: '25%', width: '25%', backgroundColor: COLORS.warm2 }]} />
        <View style={[styles.gradientSeg, { left: '50%', width: '25%', backgroundColor: COLORS.cool }]} />
        <View style={[styles.gradientSeg, { left: '75%', width: '25%', backgroundColor: COLORS.cool2 }]} />
        {/* ruler ticks every 10 units, a taller mark at the midpoint */}
        {[10, 20, 30, 40, 50, 60, 70, 80, 90].map((t) => (
          <View key={t} style={[styles.rulerTick, t === 50 && styles.rulerTickMid, { left: `${t}%` }]} />
        ))}
        {target != null && (
          <>
            <View style={[styles.zone, { backgroundColor: 'rgba(255,255,255,0.35)' }, zoneStyle(rings.outer.maxDistance)]} />
            <View style={[styles.zone, { backgroundColor: 'rgba(255,255,255,0.55)' }, zoneStyle(rings.inner.maxDistance)]} />
            <View style={[styles.zone, { backgroundColor: '#fff' }, zoneStyle(rings.bullseye.maxDistance)]} />
            <View style={[styles.tick, { left: `${target}%` }]} />
          </>
        )}
        {!hideNeedle && (
          <View style={[styles.needle, { left: `${value}%` }, locked && styles.needleLocked]}>
            {showValue && (
              <View style={[styles.bubble, locked && styles.bubbleLocked]}>
                <Text style={styles.bubbleText}>{value}</Text>
              </View>
            )}
            <View style={[styles.knob, locked && styles.knobLocked]} />
          </View>
        )}
      </View>
      <View style={{ height: hideNeedle ? 4 : 20 }} />
      {showValue && hideNeedle && <Text style={styles.value}>{value}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingVertical: 8 },
  concept: { flexDirection: 'row', gap: 8, marginBottom: 34 },
  pole: { flex: 1, borderRadius: 14, padding: 12, minHeight: 56, justifyContent: 'center' },
  poleLeft: { backgroundColor: COLORS.warm },
  poleRight: { backgroundColor: COLORS.cool2 },
  poleText: { color: '#fff', fontWeight: '900', fontSize: 14 },
  poleNum: { color: 'rgba(255,255,255,0.8)', fontSize: 11, fontWeight: '700' },
  right: { textAlign: 'right' },
  track: {
    height: 48,
    borderRadius: 999,
    overflow: 'visible',
    justifyContent: 'center',
  },
  gradientSeg: { position: 'absolute', top: 0, bottom: 0, borderRadius: 0 },
  rulerTick: {
    position: 'absolute',
    top: 8,
    bottom: 8,
    width: 1,
    backgroundColor: 'rgba(255,255,255,0.4)',
  },
  rulerTickMid: { top: 4, bottom: 4, width: 2, marginLeft: -1, backgroundColor: 'rgba(255,255,255,0.55)' },
  zone: { position: 'absolute', top: 0, bottom: 0, borderRadius: 8 },
  tick: {
    position: 'absolute',
    top: -6,
    bottom: -6,
    width: 4,
    marginLeft: -2,
    backgroundColor: COLORS.accent,
    borderRadius: 2,
  },
  needle: {
    position: 'absolute',
    top: -10,
    bottom: -10,
    width: 6,
    marginLeft: -3,
    backgroundColor: COLORS.ink,
    borderRadius: 4,
  },
  needleLocked: { backgroundColor: COLORS.red },
  bubble: {
    position: 'absolute',
    bottom: '100%',
    marginBottom: 6,
    alignSelf: 'center',
    minWidth: 40,
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 10,
    backgroundColor: COLORS.ink,
  },
  bubbleLocked: { backgroundColor: COLORS.red },
  bubbleText: { color: '#fff', fontSize: 16, fontWeight: '900', textAlign: 'center' },
  knob: {
    position: 'absolute',
    top: '100%',
    marginTop: -4,
    alignSelf: 'center',
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#efeafd',
    borderWidth: 3,
    borderColor: COLORS.ink,
  },
  knobLocked: { borderColor: COLORS.red },
  value: { textAlign: 'center', fontSize: 30, fontWeight: '900', color: COLORS.ink, marginTop: 8 },
});
