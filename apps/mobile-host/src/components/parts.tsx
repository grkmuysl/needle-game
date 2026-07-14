import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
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
import { COLORS, RADIUS } from '../theme';
import { Avatar } from './Avatar';

// ---- countdown timer (§2.7) ----

export function RoundTimer({ round, totalSeconds }: { round: ClientRound; totalSeconds: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);

  if (!round.deadlineAt || !round.startedAt) return null;
  const totalMs = totalSeconds * 1000;
  const remaining = Math.max(0, round.deadlineAt - now);
  const inDecay = (now - round.startedAt) / totalMs > TIME_DECAY.fullScoreUntilRatio;

  return (
    <View style={{ marginTop: 10 }}>
      <View style={s.timerRow}>
        <View style={s.timerBar}>
          <View
            style={[
              s.timerFill,
              { width: `${Math.min(100, (remaining / totalMs) * 100)}%` },
              inDecay && { backgroundColor: COLORS.red },
            ]}
          />
        </View>
        <Text style={s.timerSecs}>{Math.ceil(remaining / 1000)}s</Text>
      </View>
      {inDecay && <Text style={s.decayNote}>⚠️ Süre azalıyor — maks. puan artık {TIME_DECAY.cappedMaxPoints}!</Text>}
    </View>
  );
}

// ---- chat (§3.5) ----

export function ChatPanel({
  chat,
  onSend,
}: {
  chat: ChatMessageReceivedPayload[];
  onSend: (msg: string) => void;
}) {
  const [text, setText] = useState('');
  const scrollRef = useRef<ScrollView>(null);

  const send = () => {
    const t = text.trim();
    if (!t) return;
    onSend(t);
    setText('');
  };

  return (
    <View>
      <ScrollView
        ref={scrollRef}
        style={s.chatLog}
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
      >
        {chat.length === 0 && <Text style={s.muted}>Tartışma burada… ikna et, şüphelen, kazan! 🕵️</Text>}
        {chat.map((m, i) =>
          m.playerId === 'system' ? (
            <Text key={i} style={s.chatSystem}>{m.message}</Text>
          ) : (
            <Text key={i} style={s.chatMsg}>
              <Text style={s.chatWho}>{m.displayName}: </Text>
              {m.message}
            </Text>
          ),
        )}
      </ScrollView>
      <View style={s.chatRow}>
        <TextInput
          style={s.chatInput}
          value={text}
          placeholder="Mesaj yaz…"
          placeholderTextColor={COLORS.inkSoft}
          maxLength={200}
          onChangeText={setText}
          onSubmitEditing={send}
        />
        <TouchableOpacity style={s.chatSend} onPress={send}>
          <Text style={{ color: '#fff', fontWeight: '900' }}>➤</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ---- synced joker wheel (§2.6) ----


const WHEEL_SLICE_COLORS = ['#ffd23f', '#ff9f1c', '#48cae4', '#2ec4b6', '#b249f8', '#ff8fa3'];

export function JokerWheel({ cardId, seed }: { cardId: JokerCardId; seed: string }) {
  const spin = useRef(new Animated.Value(0)).current;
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
    Animated.timing(spin, {
      toValue: finalAngle,
      duration,
      easing: Easing.bezier(0.12, 0.8, 0.2, 1),
      useNativeDriver: true,
    }).start(() => setDone(true));
  }, [finalAngle, duration, spin]);

  const rotate = spin.interpolate({ inputRange: [0, 360], outputRange: ['0deg', '360deg'] });
  const card = JOKER_CARDS[cardId];

  return (
    <View style={s.wheelCard}>
      <Text style={s.wheelTitle}>{done ? `${card.emoji} ${card.name}!` : '🎰 Joker Çarkı dönüyor…'}</Text>
      <View style={s.spinBox}>
        <View style={s.spinPointer} />
        <Animated.View style={[s.spinWheel, { transform: [{ rotate }] }]}>
          {/* slice wedges are hard without SVG — colored chips behind each emoji instead */}
          {[0, 60, 120].map((deg) => (
            <View key={deg} style={[s.spinDivider, { transform: [{ rotate: `${deg}deg` }] }]} />
          ))}
          {JOKER_CARD_IDS.map((id, i) => (
            <View key={id} style={s.spinEmojiLayer} pointerEvents="none">
              <View
                style={[
                  s.spinChip,
                  {
                    backgroundColor: WHEEL_SLICE_COLORS[i % WHEEL_SLICE_COLORS.length],
                    transform: [{ rotate: `${i * slice + slice / 2}deg` }, { translateY: -62 }],
                  },
                ]}
              >
                <Text style={{ fontSize: 22 }}>{JOKER_CARDS[id].emoji}</Text>
              </View>
            </View>
          ))}
          <View style={s.spinHub}>
            <Text style={{ fontSize: 22 }}>🎰</Text>
          </View>
        </Animated.View>
      </View>
      <Text style={s.muted}>{card.description}</Text>
    </View>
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
    <View style={[s.jokerBadge, assignment.used && { opacity: 0.45 }]}>
      <Text style={{ fontWeight: '800', color: COLORS.ink }}>
        {card.emoji} {card.name}
      </Text>
      {!assignment.used &&
        (isSabotage ? (
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <TouchableOpacity style={s.jokerUseBtn} onPress={() => onUse(assignment.cardId, 'left')}>
              <Text style={{ color: '#fff', fontWeight: '900', fontSize: 12 }}>⬅️ SOLA</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.jokerUseBtn} onPress={() => onUse(assignment.cardId, 'right')}>
              <Text style={{ color: '#fff', fontWeight: '900', fontSize: 12 }}>SAĞA ➡️</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity style={s.jokerUseBtn} onPress={() => onUse(assignment.cardId)}>
            <Text style={{ color: '#fff', fontWeight: '900', fontSize: 12 }}>KULLAN</Text>
          </TouchableOpacity>
        ))}
    </View>
  );
}

// ---- scoreboard ----

export function Scoreboard({ teams }: { teams: Team[] }) {
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      {teams.map((t) => (
        <View
          key={t.id}
          style={[s.teamScore, { backgroundColor: t.id === 'team_red' ? COLORS.red : COLORS.cool2 }]}
        >
          <View>
            <Text style={{ color: '#fff', fontWeight: '800' }}>{t.name}</Text>
            {t.streak > 1 && <Text style={{ color: '#fff', fontSize: 11 }}>🔥 {t.streak} seri</Text>}
          </View>
          <Text style={{ color: '#fff', fontSize: 24, fontWeight: '900' }}>{t.score}</Text>
        </View>
      ))}
    </View>
  );
}

// ---- solo (free-for-all) scoreboard ----

export function PlayerScoreboard({ players, meId }: { players: Player[]; meId: string | null }) {
  const ranked = [...players].sort((a, b) => b.score - a.score);
  return (
    <View style={{ gap: 6 }}>
      {ranked.map((p, i) => (
        <View key={p.id} style={[s.playerScore, p.id === meId && s.playerScoreMe]}>
          <Text style={s.playerRank}>{i + 1}.</Text>
          <Avatar id={p.avatar} size={22} />
          <Text style={s.playerName}>
            {p.displayName}
            {p.id === meId ? ' (sen)' : ''}
            {p.connected ? '' : ' 💤'}
          </Text>
          <Text style={s.playerPts}>{p.score}</Text>
        </View>
      ))}
    </View>
  );
}

// ---- shared UI atoms ----

export function Card({ children, style }: { children: React.ReactNode; style?: object }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function BigButton({
  label,
  onPress,
  disabled,
  color = COLORS.warm,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  color?: string;
}) {
  return (
    <TouchableOpacity
      style={[s.bigBtn, { backgroundColor: color }, disabled && { opacity: 0.5 }]}
      disabled={disabled}
      onPress={onPress}
    >
      <Text style={s.bigBtnText}>{label}</Text>
    </TouchableOpacity>
  );
}

const s = StyleSheet.create({
  card: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS,
    padding: 18,
    shadowColor: '#14083c',
    shadowOpacity: 0.35,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  muted: { color: COLORS.inkSoft, fontSize: 13 },
  bigBtn: {
    borderRadius: 16,
    paddingVertical: 15,
    alignItems: 'center',
  },
  bigBtnText: { color: '#fff', fontWeight: '900', fontSize: 17 },
  timerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  timerBar: { flex: 1, height: 12, borderRadius: 999, backgroundColor: '#e8e2fa', overflow: 'hidden' },
  timerFill: { height: '100%', borderRadius: 999, backgroundColor: COLORS.green },
  timerSecs: { fontWeight: '900', fontSize: 18, color: COLORS.ink, minWidth: 44, textAlign: 'right' },
  decayNote: { color: COLORS.red, fontWeight: '800', fontSize: 12, marginTop: 4 },
  chatLog: { maxHeight: 170, marginBottom: 8 },
  chatMsg: { color: COLORS.ink, fontSize: 14, marginBottom: 5 },
  chatWho: { fontWeight: '900' },
  chatSystem: { color: '#8a3ffc', fontWeight: '700', fontSize: 13, marginBottom: 5 },
  chatRow: { flexDirection: 'row', gap: 8 },
  chatInput: {
    flex: 1,
    borderWidth: 3,
    borderColor: '#e4defa',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.ink,
    backgroundColor: '#faf8ff',
  },
  chatSend: {
    backgroundColor: COLORS.ink,
    borderRadius: 12,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  wheelCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS,
    padding: 16,
    alignItems: 'center',
    elevation: 6,
  },
  wheelTitle: { fontWeight: '900', color: COLORS.ink, marginBottom: 8 },
  spinBox: { alignItems: 'center', paddingTop: 10, marginBottom: 10 },
  spinPointer: {
    position: 'absolute',
    top: 0,
    zIndex: 2,
    borderLeftWidth: 12,
    borderRightWidth: 12,
    borderTopWidth: 18,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: COLORS.ink,
  },
  spinWheel: {
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: '#f2eefe',
    borderWidth: 7,
    borderColor: '#fff',
    elevation: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spinDivider: {
    position: 'absolute',
    width: 2,
    height: 186,
    backgroundColor: 'rgba(45, 35, 80, 0.15)',
    borderRadius: 1,
  },
  spinEmojiLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spinChip: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#fff',
  },
  spinHub: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
  },
  jokerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#fdf0d5',
    borderRadius: 999,
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  jokerUseBtn: {
    backgroundColor: COLORS.ink,
    borderRadius: 999,
    paddingVertical: 5,
    paddingHorizontal: 12,
  },
  teamScore: {
    flex: 1,
    borderRadius: 14,
    padding: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  playerScore: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  playerScoreMe: { backgroundColor: 'rgba(255,210,63,0.22)', borderWidth: 1, borderColor: COLORS.accent },
  playerRank: { color: '#fff', opacity: 0.7, fontWeight: '800', minWidth: 20 },
  playerName: { flex: 1, color: '#fff', fontWeight: '700' },
  playerPts: { color: COLORS.accent, fontWeight: '900', fontSize: 18 },
});
