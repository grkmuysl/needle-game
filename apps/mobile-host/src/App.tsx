import React, { useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  AVATARS,
  DEFAULT_SETTINGS,
  GAME_LIMITS,
  JOKER_CARDS,
  JOKER_CARD_IDS,
  type ClientRoomState,
  type ClientRound,
  type Player,
  type RoundResultPayload,
} from '@needle/shared';
import { useGame, type GameClient } from './useGame';
import { SERVER_URL } from './config';
import { Dial } from './components/Dial';
import { Avatar } from './components/Avatar';
import {
  BigButton,
  Card,
  ChatPanel,
  JokerBadge,
  JokerWheel,
  PlayerScoreboard,
  RoundTimer,
  Scoreboard,
} from './components/parts';
import { COLORS, RADIUS } from './theme';

const RING_NAMES: Record<RoundResultPayload['ringLabel'], string> = {
  bullseye: '🎯 TAM İSABET!',
  inner: '🌟 İÇ HALKA!',
  outer: '👌 DIŞ HALKA',
  miss: '💨 ISKALADINIZ',
};

export default function App() {
  const game = useGame();
  const { room } = game;

  return (
    <SafeAreaView style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor={COLORS.bg1} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={s.scroll}>
          <View style={{ alignItems: 'center' }}>
            <Text style={s.brand}>🎯 The Needle</Text>
            <Text style={s.brandSub}>SOSYAL PARTİ OYUNU — HOST</Text>
          </View>

          {!game.connected && (
            <Card>
              <Text style={s.muted}>Sunucuya bağlanılıyor… (src/config.ts içindeki SERVER_URL’i kontrol et)</Text>
            </Card>
          )}
          {game.connected && !room && <CreateRoomScreen game={game} />}
          {room?.status === 'lobby' && <LobbyScreen game={game} room={room} />}
          {room?.status === 'round_intro' && <RoundIntroScreen game={game} room={room} />}
          {(room?.status === 'clue_phase' || room?.status === 'guessing_phase') &&
            room.currentRound &&
            (room.settings.gameMode === 'solo' ? (
              <SoloPlayScreen game={game} room={room} round={room.currentRound} />
            ) : (
              <PlayScreen game={game} room={room} round={room.currentRound} />
            ))}
          {(room?.status === 'reveal_phase' || room?.status === 'agent_vote') &&
            room.currentRound &&
            (room.settings.gameMode === 'solo' ? (
              <SoloRevealScreen game={game} room={room} round={room.currentRound} />
            ) : (
              <RevealScreen game={game} room={room} round={room.currentRound} />
            ))}
          {room?.status === 'game_over' &&
            (room.settings.gameMode === 'solo' ? (
              <SoloGameOverScreen game={game} room={room} />
            ) : (
              <GameOverScreen game={game} room={room} />
            ))}
          {room != null && IN_GAME_STATUSES.includes(room.status) && <HostDisband game={game} room={room} />}
        </ScrollView>
      </KeyboardAvoidingView>
      {game.error && (
        <View style={s.errorToast}>
          <Text style={{ color: '#fff', fontWeight: '800' }}>{game.error}</Text>
        </View>
      )}
    </SafeAreaView>
  );
}

function useMe(game: GameClient): Player | null {
  return useMemo(
    () => game.room?.players.find((p) => p.id === game.playerId) ?? null,
    [game.room, game.playerId],
  );
}

const IN_GAME_STATUSES = ['round_intro', 'clue_phase', 'guessing_phase', 'reveal_phase', 'agent_vote'];

/** host-only: dissolve an in-progress room for everyone in one tap (with a confirm) */
function HostDisband({ game, room }: { game: GameClient; room: ClientRoomState }) {
  const me = useMe(game);
  const [confirming, setConfirming] = useState(false);
  if (!me?.isHost) return null;

  if (confirming) {
    return (
      <View style={s.disbandConfirm}>
        <Text style={{ color: '#fff', fontWeight: '700', textAlign: 'center', marginBottom: 10 }}>
          Oda dağılsın mı? Oyun biter, herkes giriş ekranına döner.
        </Text>
        <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center' }}>
          <View style={{ flex: 1 }}>
            <BigButton label="Evet, dağıt" color={COLORS.red} onPress={game.actions.leaveRoom} />
          </View>
          <View style={{ flex: 1 }}>
            <BigButton label="Vazgeç" color={COLORS.inkSoft} onPress={() => setConfirming(false)} />
          </View>
        </View>
      </View>
    );
  }
  return (
    <TouchableOpacity style={s.skipBtn} onPress={() => setConfirming(true)}>
      <Text style={{ color: '#fff', fontWeight: '800' }}>🧨 Odayı Dağıt</Text>
    </TouchableOpacity>
  );
}

function JokerInfoButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <TouchableOpacity onPress={() => setOpen(true)}>
        <Text style={s.jokerInfoLink}>ℹ️ Jokerler ne işe yarar?</Text>
      </TouchableOpacity>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={s.modalBackdrop}>
          <View style={s.modalCard}>
            <Text style={s.h2}>🎰 Joker Kartları</Text>
            {JOKER_CARD_IDS.map((id) => {
              const c = JOKER_CARDS[id];
              return (
                <View key={id} style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start', marginBottom: 10 }}>
                  <Text style={{ fontSize: 28 }}>{c.emoji}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '900', color: COLORS.ink }}>{c.name}</Text>
                    <Text style={s.muted}>{c.description}</Text>
                  </View>
                </View>
              );
            })}
            <BigButton label="Kapat" onPress={() => setOpen(false)} />
          </View>
        </View>
      </Modal>
    </>
  );
}

// ---- home / create room (§7.2 Host-1) ----

function CreateRoomScreen({ game }: { game: GameClient }) {
  const [name, setName] = useState('');
  const [agent, setAgent] = useState<boolean>(DEFAULT_SETTINGS.agentRoleEnabled);
  const [jokers, setJokers] = useState<boolean>(DEFAULT_SETTINGS.jokerCardsEnabled);
  const [seconds, setSeconds] = useState<number>(DEFAULT_SETTINGS.roundTimeSeconds);
  const [avatar, setAvatar] = useState(AVATARS[0]);
  const [teamMode, setTeamMode] = useState<'random' | 'manual'>('random');
  const [targetMode, setTargetMode] = useState<'auto' | 'manual'>('auto');
  const [gameMode, setGameMode] = useState<'teams' | 'solo'>('teams');

  return (
    <Card>
      <Text style={s.h2}>Oda Kur</Text>
      <Text style={s.label}>ADIN</Text>
      <TextInput
        style={s.input}
        value={name}
        maxLength={GAME_LIMITS.maxDisplayNameLength}
        placeholder="Örn: Görkem"
        placeholderTextColor={COLORS.inkSoft}
        onChangeText={setName}
      />
      <Text style={s.label}>AVATARIN</Text>
      <View style={s.avatarGrid}>
        {AVATARS.map((a) => (
          <TouchableOpacity
            key={a}
            style={[s.avatarOption, avatar === a && s.avatarSelected]}
            onPress={() => setAvatar(a)}
          >
            <Avatar id={a} size={34} />
          </TouchableOpacity>
        ))}
      </View>
      <View style={[s.toggleRow, { borderBottomWidth: 0 }]}>
        <Text style={s.toggleLabel}>🎮 Oyun Modu</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(
            [
              ['teams', '👥 Takımlar'],
              ['solo', '🎯 Herkes Tek'],
            ] as const
          ).map(([mode, label]) => (
            <TouchableOpacity
              key={mode}
              style={[s.timeChip, gameMode === mode && s.timeChipActive]}
              onPress={() => setGameMode(mode)}
            >
              <Text style={[s.timeChipText, gameMode === mode && { color: '#fff' }]}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
      <Text style={s.settingHint}>
        {gameMode === 'teams'
          ? 'İki takım yarışır; ibreyi Akıl Okuyucu’nun takımı oynatır.'
          : 'Takım yok — kelimeyi veren hedefi koyar, herkes kendi tahminini yapar, en yakın 2× puan alır.'}
      </Text>
      {gameMode === 'teams' && (
        <>
          <View style={s.toggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={s.toggleLabel}>🕵️ Ajan Rolü</Text>
              <Text style={s.muted}>Akıl Okuyucu'nun takımında hedefi bilen gizli bir ajan olur</Text>
            </View>
            <Switch value={agent} onValueChange={setAgent} trackColor={{ true: COLORS.green }} />
          </View>
          <View style={s.toggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={s.toggleLabel}>🎰 Joker Kartları</Text>
              <Text style={s.muted}>Her tur başında takımlara çarktan joker</Text>
            </View>
            <Switch value={jokers} onValueChange={setJokers} trackColor={{ true: COLORS.green }} />
          </View>
        </>
      )}
      <View style={s.toggleRow}>
        <Text style={s.toggleLabel}>⏱️ Tur Süresi</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {[45, 60, 90].map((v) => (
            <TouchableOpacity
              key={v}
              style={[s.timeChip, seconds === v && s.timeChipActive]}
              onPress={() => setSeconds(v)}
            >
              <Text style={[s.timeChipText, seconds === v && { color: '#fff' }]}>{v}s</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
      {gameMode === 'teams' && (
        <>
          <View style={[s.toggleRow, { borderBottomWidth: 0 }]}>
            <Text style={s.toggleLabel}>👥 Takımlar</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(
                [
                  ['random', '🎲 Rastgele'],
                  ['manual', '✋ Kendimiz'],
                ] as const
              ).map(([mode, label]) => (
                <TouchableOpacity
                  key={mode}
                  style={[s.timeChip, teamMode === mode && s.timeChipActive]}
                  onPress={() => setTeamMode(mode)}
                >
                  <Text style={[s.timeChipText, teamMode === mode && { color: '#fff' }]}>{label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
          <Text style={s.settingHint}>
            {teamMode === 'random'
              ? 'Katılan oyuncular iki takıma dengeli ve rastgele dağıtılır.'
              : 'Lobide herkes istediği takıma kendisi geçer.'}
          </Text>
          <View style={[s.toggleRow, { borderBottomWidth: 0 }]}>
            <Text style={s.toggleLabel}>🎯 Gizli Hedef</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(
                [
                  ['auto', '🎲 Oyun'],
                  ['manual', '✍️ Akıl Okuyucu'],
                ] as const
              ).map(([mode, label]) => (
                <TouchableOpacity
                  key={mode}
                  style={[s.timeChip, targetMode === mode && s.timeChipActive]}
                  onPress={() => setTargetMode(mode)}
                >
                  <Text style={[s.timeChipText, targetMode === mode && { color: '#fff' }]}>{label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
          <Text style={s.settingHint}>
            {targetMode === 'auto'
              ? 'Hedefi oyun rastgele belirler; Akıl Okuyucu ona uygun bir kelime bulur.'
              : 'Akıl Okuyucu hem kelimeyi hem de hedefin kadrandaki yerini kendisi seçer.'}
          </Text>
        </>
      )}
      <View style={{ height: 12 }} />
      <BigButton
        label="ODA KUR 🏠"
        disabled={!name.trim()}
        onPress={() =>
          game.actions.createRoom(
            name,
            {
              agentRoleEnabled: agent,
              jokerCardsEnabled: jokers,
              roundTimeSeconds: seconds,
              teamAssignment: teamMode,
              targetMode,
              gameMode,
            },
            avatar,
          )
        }
      />
    </Card>
  );
}

// ---- lobby (§7.2 Host-2) ----

const PACK_EMOJI: Record<string, string> = {
  Genel: '🌍',
  Kişilik: '🎭',
  'Pop Kültür': '🎬',
  'Günlük Hayat': '☕',
  Tartışmalı: '🔥',
  'Yeme & İçme': '🍕',
  'Aşk & İlişkiler': '💘',
  Absürt: '🤪',
  Spor: '⚽',
  Seyahat: '✈️',
  'İş & Para': '💼',
  Teknoloji: '📱',
  'Doğa & Hayvanlar': '🐾',
  Nostalji: '📼',
};

function MobilePackPicker({ game, room }: { game: GameClient; room: ClientRoomState }) {
  const [packs, setPacks] = useState<{ name: string; enabled: number }[]>([]);
  const [concepts, setConcepts] = useState<{ left: string; right: string; category: string }[]>([]);
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    fetch(`${SERVER_URL}/api/public/categories`)
      .then((r) => r.json())
      .then((d) => Array.isArray(d) && setPacks(d))
      .catch(() => {});
    fetch(`${SERVER_URL}/api/public/concepts`)
      .then((r) => r.json())
      .then((d) => Array.isArray(d) && setConcepts(d))
      .catch(() => {});
  }, []);

  const selected = room.settings.categories;
  const allOn = selected.length === 0;
  const toggle = (name: string) => {
    const next = selected.includes(name) ? selected.filter((c) => c !== name) : [...selected, name];
    game.actions.updateSettings({ categories: next });
  };
  const close = () => {
    setOpen(false);
    setPreview(null);
  };

  const previewWords = preview ? concepts.filter((c) => c.category === preview) : [];
  const previewOn = preview ? allOn || selected.includes(preview) : false;

  return (
    <>
      <TouchableOpacity style={s.packOpenBtn} onPress={() => setOpen(true)}>
        <Text style={s.packOpenBtnText}>{allOn ? 'Tüm paketler' : `${selected.length} paket seçili`} ▾</Text>
      </TouchableOpacity>
      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <View style={s.modalBackdrop}>
          <View style={s.modalCard}>
            {preview ? (
              <>
                <TouchableOpacity onPress={() => setPreview(null)}>
                  <Text style={s.packBack}>‹ Tüm paketler</Text>
                </TouchableOpacity>
                <Text style={s.h2}>
                  {PACK_EMOJI[preview] ?? '📦'} {preview}
                </Text>
                <Text style={[s.muted, { textAlign: 'center', marginBottom: 8 }]}>
                  {previewWords.length} kelime çifti — oyunda bunlardan biri gelir
                </Text>
                <ScrollView style={{ maxHeight: 340 }}>
                  {previewWords.map((c, i) => (
                    <View key={i} style={s.packWord}>
                      <Text style={s.pwLeft}>{c.left}</Text>
                      <Text style={s.pwArrow}>↔</Text>
                      <Text style={s.pwRight}>{c.right}</Text>
                    </View>
                  ))}
                </ScrollView>
                <BigButton
                  label={allOn ? '✓ Şu an açık (tüm paketler)' : previewOn ? '✓ Seçili — çıkarmak için dokun' : 'Bu paketi seç'}
                  color={previewOn ? COLORS.inkSoft : COLORS.green}
                  onPress={() => toggle(preview)}
                />
              </>
            ) : (
              <>
                <Text style={s.h2}>📚 Soru Paketleri</Text>
                <Text style={[s.muted, { textAlign: 'center', marginBottom: 10 }]}>
                  Bir pakete dokunup içindeki kelimeleri gör, sonra seç. Seçim yapılmazsa hepsi kullanılır.
                </Text>
                <TouchableOpacity
                  style={[s.packRow, s.packRowAll, allOn && s.packRowOn]}
                  onPress={() => game.actions.updateSettings({ categories: [] })}
                >
                  <Text style={s.packEmoji}>✨</Text>
                  <Text style={[s.packName, { flex: 1 }]}>Tüm Paketler</Text>
                  <View style={[s.packCheck, allOn && s.packCheckOn]}>
                    <Text style={s.packCheckText}>{allOn ? '✓' : ''}</Text>
                  </View>
                </TouchableOpacity>
                <ScrollView style={{ maxHeight: 360 }}>
                  {packs.map((p) => {
                    const on = allOn || selected.includes(p.name);
                    return (
                      <TouchableOpacity key={p.name} style={[s.packRow, on && s.packRowOn]} onPress={() => setPreview(p.name)}>
                        <Text style={s.packEmoji}>{PACK_EMOJI[p.name] ?? '📦'}</Text>
                        <View style={{ flex: 1 }}>
                          <Text style={s.packName}>{p.name}</Text>
                          <Text style={s.packCount}>{p.enabled} soru · göster ›</Text>
                        </View>
                        <TouchableOpacity
                          style={[s.packCheck, on && s.packCheckOn]}
                          onPress={() => toggle(p.name)}
                        >
                          <Text style={s.packCheckText}>{on ? '✓' : ''}</Text>
                        </TouchableOpacity>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
                <BigButton label="Kapat" onPress={close} />
              </>
            )}
          </View>
        </View>
      </Modal>
    </>
  );
}

function LobbyScreen({ game, room }: { game: GameClient; room: ClientRoomState }) {
  const me = useMe(game);
  const canStart = room.players.length >= GAME_LIMITS.minPlayers;
  const solo = room.settings.gameMode === 'solo';

  return (
    <>
      <View style={s.roomCode}>
        <Text style={s.roomCodeHint}>ODA KODU — misafirler tarayıcıdan katılır</Text>
        <Text style={s.roomCodeText}>{room.roomCode}</Text>
      </View>
      <Card>
        <Text style={s.h2}>Oyuncular ({room.players.length})</Text>
        {solo ? (
          <>
            <Text style={[s.muted, { marginBottom: 10 }]}>🎯 Herkes Tek — takım yok, herkes kendi için oynar.</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {room.players.map((p) => (
                <View key={p.id} style={[s.playerChip, { borderColor: 'transparent' }, !p.connected && { opacity: 0.4 }]}>
                  <Avatar id={p.avatar} size={22} />
                  <Text style={{ fontWeight: '800', color: COLORS.ink }}>
                    {p.displayName}
                    {p.userId != null ? ' ✓' : ''}
                    {p.isHost ? ' ★' : ''}
                  </Text>
                </View>
              ))}
            </View>
          </>
        ) : (
          <>
            <Text style={[s.muted, { marginBottom: 10 }]}>
              {room.settings.teamAssignment === 'manual'
                ? '✋ Takımlar elle seçiliyor — istediğin takıma geç!'
                : '🎲 Takımlar rastgele dağıtıldı.'}
            </Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {room.teams.map((team) => {
                const members = room.players.filter((p) => p.teamId === team.id);
                const canJoin = room.settings.teamAssignment === 'manual' && me != null && me.teamId !== team.id;
                const isRed = team.id === 'team_red';
                return (
                  <View key={team.id} style={[s.teamBox, { borderColor: isRed ? '#ff8fa3' : '#90caf9', backgroundColor: isRed ? '#fdeaea' : '#e7f4fb' }]}>
                    <View style={s.teamBoxHead}>
                      <Text style={{ fontWeight: '900', fontSize: 13, color: COLORS.ink }}>{team.name}</Text>
                      {canJoin && (
                        <TouchableOpacity style={s.switchTeamBtn} onPress={() => game.actions.switchTeam(team.id)}>
                          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 11 }}>Geç ⇄</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                    {members.length === 0 && <Text style={s.muted}>Henüz kimse yok</Text>}
                    {members.map((p) => (
                      <View key={p.id} style={[s.playerChip, { borderColor: 'transparent' }, !p.connected && { opacity: 0.4 }]}>
                        <Avatar id={p.avatar} size={22} />
                        <Text style={{ fontWeight: '800', color: COLORS.ink }}>
                          {p.displayName}
                          {p.userId != null ? ' ✓' : ''}
                          {p.isHost ? ' ★' : ''}
                        </Text>
                      </View>
                    ))}
                  </View>
                );
              })}
            </View>
          </>
        )}
      </Card>
      {me?.isHost && (
        <Card>
          <Text style={s.h2}>Ayarlar</Text>
          <View style={s.toggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={s.toggleLabel}>🎮 Oyun Modu</Text>
            </View>
            <Text style={{ fontWeight: '900', color: COLORS.ink }}>{solo ? '🎯 HERKES TEK' : '👥 TAKIMLAR'}</Text>
          </View>
          {!solo && (
          <View style={s.toggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={s.toggleLabel}>🕵️ Ajan Rolü</Text>
              <Text style={s.muted}>
                Akıl Okuyucu'nun takımında hedefi bilen gizli bir ajan; rakip takım onu arar.
                {room.settings.agentRoleEnabled && room.players.length < GAME_LIMITS.agentMinPlayers
                  ? ` En az ${GAME_LIMITS.agentMinPlayers} oyuncu gerekli!`
                  : ''}
              </Text>
            </View>
            <Switch
              value={room.settings.agentRoleEnabled}
              onValueChange={(v) => game.actions.updateSettings({ agentRoleEnabled: v })}
              trackColor={{ true: COLORS.green }}
            />
          </View>
          )}
          {!solo && (
          <View style={s.toggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={s.toggleLabel}>🎰 Joker Kartları</Text>
              <JokerInfoButton />
            </View>
            <Switch
              value={room.settings.jokerCardsEnabled}
              onValueChange={(v) => game.actions.updateSettings({ jokerCardsEnabled: v })}
              trackColor={{ true: COLORS.green }}
            />
          </View>
          )}
          <View style={s.toggleRow}>
            <Text style={s.toggleLabel}>⏱️ Tur Süresi</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {[45, 60, 90].map((v) => (
                <TouchableOpacity
                  key={v}
                  style={[s.timeChip, room.settings.roundTimeSeconds === v && s.timeChipActive]}
                  onPress={() => game.actions.updateSettings({ roundTimeSeconds: v })}
                >
                  <Text style={[s.timeChipText, room.settings.roundTimeSeconds === v && { color: '#fff' }]}>
                    {v}s
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
          <View style={s.toggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={s.toggleLabel}>🔁 Tur Sayısı</Text>
              <Text style={s.toggleSub}>Otomatik: herkes bir kez Akıl Okuyucu ({room.players.length} tur)</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <TouchableOpacity
                style={[s.timeChip, room.settings.roundCount === 0 && s.timeChipActive]}
                onPress={() => game.actions.updateSettings({ roundCount: 0 })}
              >
                <Text style={[s.timeChipText, room.settings.roundCount === 0 && { color: '#fff' }]}>Oto</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={s.stepBtn}
                onPress={() =>
                  game.actions.updateSettings({
                    roundCount: Math.max(1, (room.settings.roundCount || room.players.length) - 1),
                  })
                }
              >
                <Text style={s.stepBtnText}>−</Text>
              </TouchableOpacity>
              <Text style={[s.stepValue, room.settings.roundCount === 0 && { color: COLORS.inkSoft }]}>
                {room.settings.roundCount || room.players.length}
              </Text>
              <TouchableOpacity
                style={s.stepBtn}
                onPress={() =>
                  game.actions.updateSettings({
                    roundCount: Math.min(GAME_LIMITS.maxRoundCount, (room.settings.roundCount || room.players.length) + 1),
                  })
                }
              >
                <Text style={s.stepBtnText}>+</Text>
              </TouchableOpacity>
            </View>
          </View>
          {!solo && (
          <View style={[s.toggleRow, { borderBottomWidth: 0 }]}>
            <Text style={s.toggleLabel}>👥 Takımlar</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(
                [
                  ['random', '🎲 Rastgele'],
                  ['manual', '✋ Kendimiz'],
                ] as const
              ).map(([mode, label]) => (
                <TouchableOpacity
                  key={mode}
                  style={[s.timeChip, room.settings.teamAssignment === mode && s.timeChipActive]}
                  onPress={() => game.actions.updateSettings({ teamAssignment: mode })}
                >
                  <Text style={[s.timeChipText, room.settings.teamAssignment === mode && { color: '#fff' }]}>
                    {label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
          )}
          {!solo && (
          <Text style={s.settingHint}>
            {room.settings.teamAssignment === 'random'
              ? 'Katılan oyuncular iki takıma dengeli ve rastgele dağıtılır.'
              : 'Lobide herkes istediği takıma kendisi geçer (rastgeleye dönülürse takımlar yeniden karılır).'}
          </Text>
          )}
          {!solo && (
          <View style={[s.toggleRow, { borderBottomWidth: 0 }]}>
            <Text style={s.toggleLabel}>🎯 Gizli Hedef</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(
                [
                  ['auto', '🎲 Oyun'],
                  ['manual', '✍️ Akıl Okuyucu'],
                ] as const
              ).map(([mode, label]) => (
                <TouchableOpacity
                  key={mode}
                  style={[s.timeChip, room.settings.targetMode === mode && s.timeChipActive]}
                  onPress={() => game.actions.updateSettings({ targetMode: mode })}
                >
                  <Text style={[s.timeChipText, room.settings.targetMode === mode && { color: '#fff' }]}>
                    {label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
          )}
          {!solo && (
          <Text style={s.settingHint}>
            {room.settings.targetMode === 'auto'
              ? 'Hedefi oyun rastgele belirler; Akıl Okuyucu ona uygun bir kelime bulur.'
              : 'Akıl Okuyucu hem kelimeyi hem de hedefin kadrandaki yerini kendisi seçer.'}
          </Text>
          )}
          <View
            style={[
              s.toggleRow,
              { borderBottomWidth: 0, flexDirection: 'column', alignItems: 'stretch', gap: 8 },
            ]}
          >
            <Text style={s.toggleLabel}>📚 Soru Paketleri</Text>
            <MobilePackPicker game={game} room={room} />
          </View>
          <Text style={s.settingHint}>
            Hangi kategorilerden soru geleceğini seç; seçim yapılmazsa tüm paketler kullanılır.
          </Text>
        </Card>
      )}
      {me?.isHost && (
        <BigButton
          label={canStart ? 'OYUNU BAŞLAT 🎮' : `En az ${GAME_LIMITS.minPlayers} oyuncu gerekli…`}
          disabled={!canStart}
          color={COLORS.green}
          onPress={game.actions.startGame}
        />
      )}
      <TouchableOpacity style={s.skipBtn} onPress={game.actions.leaveRoom}>
        <Text style={{ color: '#fff', fontWeight: '800' }}>
          {me?.isHost ? '🚪 Odayı Kapat ve Çık' : '🚪 Odadan Çık'}
        </Text>
      </TouchableOpacity>
    </>
  );
}

// ---- round intro ----

function IntroCountdown({ deadlineAt }: { deadlineAt: number | null }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  if (!deadlineAt) return null;
  const secs = Math.max(0, Math.ceil((deadlineAt - now) / 1000));
  return <Text style={s.introCountdown}>⏳ {secs} saniye sonra başlıyor…</Text>;
}

/** clue-phase countdown — how long the Mind Reader has to deliver a clue */
function ClueTimer({ deadlineAt, label }: { deadlineAt: number | null; label: string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  if (!deadlineAt) return null;
  const secs = Math.max(0, Math.ceil((deadlineAt - now) / 1000));
  const urgent = secs <= 10;
  return (
    <Text style={[s.clueTimer, urgent && s.clueTimerUrgent]}>
      ⏱️ {label}: {secs}s
    </Text>
  );
}

function RoundIntroScreen({ game, room }: { game: GameClient; room: ClientRoomState }) {
  const round = room.currentRound!;
  const isMindReader = round.mindReaderPlayerId === game.playerId;
  const mindReader = room.players.find((p) => p.id === round.mindReaderPlayerId);
  const solo = room.settings.gameMode === 'solo';

  return (
    <>
      <Card style={{ alignItems: 'center' }}>
        <Text style={s.h2}>
          Tur {round.roundNumber} / {room.totalRounds}
        </Text>
        <Text style={s.muted}>
          {solo ? 'Kelimeyi veren' : 'Akıl Okuyucu'}: <Avatar id={mindReader?.avatar} size={16} /> {mindReader?.displayName}
        </Text>
        <IntroCountdown deadlineAt={round.introDeadlineAt} />
      </Card>
      {isMindReader ? (
        <Card style={{ alignItems: 'center', backgroundColor: '#fdf0d5' }}>
          <Text style={{ fontSize: 52 }}>🧠</Text>
          <Text style={s.roleTitle}>{solo ? 'Kelimeyi sen veriyorsun!' : 'Sen Akıl Okuyucusun!'}</Text>
          <Text style={[s.muted, { textAlign: 'center' }]}>
            {solo || room.settings.targetMode === 'manual'
              ? 'Gizli hedefi kadranda sen yerleştireceksin ve ona uyan ipucunu sen seçeceksin.'
              : 'Gizli hedefi yalnızca sen göreceksin. Grubu tam oraya çekecek tek bir ipucu bul.'}
          </Text>
        </Card>
      ) : solo ? (
        <Card style={{ alignItems: 'center', backgroundColor: '#e0fbf8' }}>
          <Text style={{ fontSize: 52 }}>🎯</Text>
          <Text style={s.roleTitle}>Herkes Tek!</Text>
          <Text style={[s.muted, { textAlign: 'center' }]}>
            İpucuna göre kendi tahminini yap. Hedefe en yakın olan 2× puan kapar!
          </Text>
        </Card>
      ) : game.myRole === 'agent' ? (
        <Card style={{ alignItems: 'center', backgroundColor: COLORS.ink }}>
          <Text style={{ fontSize: 52 }}>🕵️</Text>
          <Text style={[s.roleTitle, { color: '#fff' }]}>Sen AJANsın</Text>
          <Text style={{ color: '#cfc4f4', textAlign: 'center' }}>
            {game.hiddenTarget != null
              ? `Gizli hedef ${game.hiddenTarget}. Takımını oraya çek — ama belli etme, rakip takım seni arıyor!`
              : 'Gizli hedefi birazdan öğreneceksin. Takımını oraya çek — ama belli etme!'}
          </Text>
        </Card>
      ) : (
        <Card style={{ alignItems: 'center', backgroundColor: '#e0fbf8' }}>
          <Text style={{ fontSize: 52 }}>🙂</Text>
          <Text style={s.roleTitle}>Sen normal bir oyuncusun</Text>
          <Text style={[s.muted, { textAlign: 'center' }]}>
            İbreyi doğru yere taşı… ama içinizde bir ajan olabilir!
          </Text>
        </Card>
      )}
      {room.settings.jokerCardsEnabled && game.wheel && (
        <JokerWheel cardId={game.wheel.cardId} seed={game.wheel.animationSeed} />
      )}
    </>
  );
}

// ---- solo (free-for-all) play ----

function SoloPlayScreen({ game, room, round }: { game: GameClient; room: ClientRoomState; round: ClientRound }) {
  const me = useMe(game);
  const isClueGiver = round.mindReaderPlayerId === game.playerId;
  const clueGiver = room.players.find((p) => p.id === round.mindReaderPlayerId);
  const [clueInput, setClueInput] = useState('');
  const [chosenTarget, setChosenTarget] = useState(50);
  const [myGuess, setMyGuess] = useState(50);
  const guessers = room.players.filter((p) => p.id !== round.mindReaderPlayerId);
  const lockedCount = round.lockedGuesserIds.length;
  const iLocked = game.playerId != null && round.lockedGuesserIds.includes(game.playerId);

  const submitClue = () => {
    const c = clueInput.trim();
    if (!c) return;
    game.actions.submitClue(c, chosenTarget);
    setClueInput('');
  };

  return (
    <>
      <PlayerScoreboard players={room.players} meId={game.playerId} />
      <View style={s.mrBanner}>
        <Text style={{ color: '#fff', fontWeight: '800' }}>
          {isClueGiver
            ? round.clueText
              ? '🧠 Tahminler toplanıyor…'
              : '🧠 KELİMEYİ SEN VERİYORSUN — hedefi yerleştir, ipucu yaz'
            : <>🎯 Herkes Tek — <Avatar id={clueGiver?.avatar} size={16} /> {clueGiver?.displayName} kelimeyi veriyor</>}
        </Text>
      </View>

      {isClueGiver ? (
        <Card>
          {!round.clueText ? (
            <>
              <ClueTimer deadlineAt={round.clueDeadlineAt} label="Kelimeyi vermek için süren" />
              <Text style={s.clueLabel}>İPUCU</Text>
              <Text style={[s.muted, { textAlign: 'center' }]}>
                Kadranı sürükleyerek gizli hedefi yerleştir, sonra ipucunu yaz.
              </Text>
              <Dial
                value={chosenTarget}
                leftLabel={round.conceptLeftLabel}
                rightLabel={round.conceptRightLabel}
                target={chosenTarget}
                onChange={setChosenTarget}
                disabled={false}
                locked={false}
              />
              <Text style={[s.label, { marginTop: 10 }]}>HEDEF: {chosenTarget} — BU KONUMA UYAN İPUCUN</Text>
              <TextInput
                style={s.input}
                value={clueInput}
                maxLength={GAME_LIMITS.maxClueLength}
                placeholder="Örn: karpuz"
                placeholderTextColor={COLORS.inkSoft}
                onChangeText={setClueInput}
                onSubmitEditing={submitClue}
              />
              <BigButton label="İPUCUNU VER 💬" disabled={!clueInput.trim()} onPress={submitClue} />
            </>
          ) : (
            <>
              <Text style={s.clueLabel}>İPUCU</Text>
              <Text style={s.clueText}>“{round.clueText}”</Text>
              <Dial
                value={game.hiddenTarget ?? chosenTarget}
                leftLabel={round.conceptLeftLabel}
                rightLabel={round.conceptRightLabel}
                target={game.hiddenTarget}
                disabled
                locked
              />
              <Text style={[s.muted, { textAlign: 'center', marginTop: 8 }]}>
                Tahminler bekleniyor… {lockedCount}/{guessers.length} kilitledi
              </Text>
              <RoundTimer round={round} totalSeconds={room.settings.roundTimeSeconds} />
            </>
          )}
        </Card>
      ) : !round.clueText ? (
        <Card style={{ alignItems: 'center' }}>
          <Text style={{ fontSize: 34 }}>🧠</Text>
          <Text style={[s.muted, { textAlign: 'center', marginTop: 6 }]}>
            <Avatar id={clueGiver?.avatar} size={16} /> {clueGiver?.displayName} kelimeyi ve gizli hedefi seçiyor…
          </Text>
          <Text style={[s.muted, { textAlign: 'center', marginTop: 6 }]}>
            Kavram kartı: {round.conceptLeftLabel} ⟷ {round.conceptRightLabel}
          </Text>
          <ClueTimer deadlineAt={round.clueDeadlineAt} label="İpucu bekleniyor" />
        </Card>
      ) : iLocked ? (
        <Card style={{ alignItems: 'center' }}>
          <Text style={{ fontSize: 34 }}>🔒</Text>
          <Text style={[s.muted, { textAlign: 'center', marginTop: 6 }]}>
            Tahminini kilitledin! Diğerleri bekleniyor… {lockedCount}/{guessers.length}
          </Text>
        </Card>
      ) : (
        <Card>
          <Text style={s.clueLabel}>İPUCU</Text>
          <Text style={s.clueText}>“{round.clueText}”</Text>
          <Dial
            value={myGuess}
            leftLabel={round.conceptLeftLabel}
            rightLabel={round.conceptRightLabel}
            target={null}
            onChange={setMyGuess}
            disabled={false}
            locked={false}
          />
          <RoundTimer round={round} totalSeconds={room.settings.roundTimeSeconds} />
          <View style={{ height: 10 }} />
          <BigButton
            label={`TAHMİNİ KİLİTLE 🔒 (${myGuess})`}
            color={COLORS.green}
            onPress={() => game.actions.submitGuess(myGuess)}
          />
          <Text style={[s.muted, { textAlign: 'center', marginTop: 8 }]}>
            {lockedCount}/{guessers.length} oyuncu kilitledi
          </Text>
        </Card>
      )}

      <Card>
        <ChatPanel chat={game.chat} onSend={game.actions.sendChat} />
      </Card>
      {me?.isHost && (
        <TouchableOpacity style={s.skipBtn} onPress={game.actions.skipRound}>
          <Text style={{ color: '#fff', fontWeight: '800' }}>⏭️ Turu Atla (puan verilmez)</Text>
        </TouchableOpacity>
      )}
    </>
  );
}

function SoloRevealScreen({ game, room, round }: { game: GameClient; room: ClientRoomState; round: ClientRound }) {
  const me = useMe(game);
  const result = game.lastResult;
  if (!result) return null;
  const clueGiver = room.players.find((p) => p.id === round.mindReaderPlayerId);
  const byPoints = [...(result.soloResults ?? [])].sort((a, b) => b.points - a.points);

  return (
    <>
      <PlayerScoreboard players={room.players} meId={game.playerId} />
      <Card style={{ alignItems: 'center' }}>
        <Text style={s.ringName}>{RING_NAMES[result.ringLabel]}</Text>
        <Text style={s.muted}>Gizli hedef: {result.hiddenTarget}</Text>
        <View style={{ alignSelf: 'stretch' }}>
          <Dial
            value={result.hiddenTarget}
            leftLabel={round.conceptLeftLabel}
            rightLabel={round.conceptRightLabel}
            target={result.hiddenTarget}
            disabled
            locked
            showValue={false}
          />
        </View>
        <View style={{ alignSelf: 'stretch', gap: 6, marginTop: 12 }}>
          <View style={[s.soloRow, { backgroundColor: '#e7f6ff' }]}>
            <Avatar id={clueGiver?.avatar} size={22} />
            <Text style={s.soloName}>{clueGiver?.displayName} · kelimeyi verdi</Text>
            <Text style={s.soloPts}>+{result.soloMindReaderPoints ?? 0}</Text>
          </View>
          {byPoints.map((r) => {
            const p = room.players.find((x) => x.id === r.playerId);
            return (
              <View key={r.playerId} style={[s.soloRow, r.isClosest && { backgroundColor: '#fff3cf' }]}>
                <Avatar id={p?.avatar} size={22} />
                <Text style={s.soloName}>
                  {p?.displayName}
                  {r.isClosest ? ' 🏅' : ''} · {r.guess === null ? 'tahmin yok' : `${r.guess} ${RING_NAMES[r.ring]}`}
                </Text>
                <Text style={s.soloPts}>+{r.points}</Text>
              </View>
            );
          })}
        </View>
      </Card>
      {me?.isHost && (
        <BigButton
          label={round.roundNumber >= room.totalRounds ? 'SONUÇLARI GÖSTER 🏁' : 'SIRADAKİ TUR ▶️'}
          onPress={game.actions.nextRound}
        />
      )}
    </>
  );
}

function SoloGameOverScreen({ game, room }: { game: GameClient; room: ClientRoomState }) {
  const me = useMe(game);
  const sorted = [...room.players].sort((a, b) => b.score - a.score);
  const isTie = sorted.length > 1 && sorted[0].score === sorted[1].score;

  return (
    <>
      <Card style={{ alignItems: 'center' }}>
        <Text style={s.h2}>🏆 Oyun Bitti!</Text>
        <Text style={s.muted}>{isTie ? 'Berabere! 🤝' : <><Avatar id={sorted[0]?.avatar} size={18} /> {sorted[0]?.displayName} kazandı!</>}</Text>
      </Card>
      {sorted.map((p, i) => (
        <View
          key={p.id}
          style={[
            s.finalTeam,
            { backgroundColor: COLORS.purple },
            i === 0 && !isTie && { borderWidth: 4, borderColor: COLORS.accent },
          ]}
        >
          <Text style={{ color: '#fff', fontWeight: '900', fontSize: 18 }}>
            {i === 0 && !isTie ? '👑 ' : `${i + 1}. `}
            <Avatar id={p.avatar} size={18} /> {p.displayName}
            {p.id === game.playerId ? ' (sen)' : ''}
          </Text>
          <Text style={{ color: '#fff', fontWeight: '900', fontSize: 24 }}>{p.score}</Text>
        </View>
      ))}
      {me?.isHost && <BigButton label="TEKRAR OYNA 🔄" color={COLORS.green} onPress={game.actions.playAgain} />}
      <TouchableOpacity style={s.skipBtn} onPress={game.actions.leaveRoom}>
        <Text style={{ color: '#fff', fontWeight: '800' }}>🚪 Odayı Kapat ve Çık</Text>
      </TouchableOpacity>
    </>
  );
}

// ---- clue + guessing (§7.2 Host-3/4) ----

function PlayScreen({ game, room, round }: { game: GameClient; room: ClientRoomState; round: ClientRound }) {
  const me = useMe(game);
  const isMindReader = round.mindReaderPlayerId === game.playerId;
  const mindReader = room.players.find((p) => p.id === round.mindReaderPlayerId);
  const [clueInput, setClueInput] = useState('');
  const [chosenTarget, setChosenTarget] = useState(50);
  const locked = round.lockedNeedlePosition !== null;
  const iAmOpposing = me?.teamId != null && me.teamId !== (mindReader?.teamId ?? null);
  const cluesGiven = round.clueText ? round.clueText.split(' • ').length : 0;
  const canGiveAnotherClue = isMindReader && cluesGiven > 0 && cluesGiven < round.maxClues && !locked;
  // manual target mode: before the clue is in, the Mind Reader drags the dial to place the target
  const pickingTarget = isMindReader && room.settings.targetMode === 'manual' && !round.clueText;
  // only the Mind Reader's teammates guess; if the MR has no connected teammate, everyone does
  const mrTeammates = room.players.filter(
    (p) => p.teamId === mindReader?.teamId && p.id !== round.mindReaderPlayerId && p.connected,
  );
  const canDrag = !isMindReader && (mrTeammates.length === 0 || me?.teamId === mindReader?.teamId);
  const wideRings = round.activeJokerCards.some((j) => j.cardId === 'wide_rings' && j.used);
  const isAgent = game.myRole === 'agent'; // hidden helper on the MR's team who knows the target
  // Sabotage can be played after the lock too — the opposing team shifts the locked needle
  const myJoker = round.activeJokerCards.find((j) => j.teamId === me?.teamId);
  const canSabotageNow =
    room.settings.jokerCardsEnabled && iAmOpposing && myJoker?.cardId === 'sabotage' && !myJoker.used;

  const submitClue = () => {
    const c = clueInput.trim();
    if (!c) return;
    game.actions.submitClue(c, pickingTarget ? chosenTarget : undefined);
    setClueInput('');
  };

  return (
    <>
      <Scoreboard teams={room.teams} />
      {isMindReader && (
        <View style={s.mrBanner}>
          <Text style={{ color: '#fff', fontWeight: '800' }}>
            {pickingTarget
              ? '🧠 AKIL OKUYUCU — kelimeyi VE gizli hedefi sen seçiyorsun'
              : '🧠 AKIL OKUYUCU — hedefi sadece sen görüyorsun'}
          </Text>
        </View>
      )}
      {isAgent && (
        <View style={[s.mrBanner, { backgroundColor: COLORS.ink }]}>
          <Text style={{ color: '#fff', fontWeight: '800' }}>
            🕵️ AJAN — gizli hedef {game.hiddenTarget ?? '…'}. Takımını oraya çek, belli etme!
          </Text>
        </View>
      )}

      {!round.clueText && !isMindReader ? (
        // the dial stays hidden until the word is in — no peeking at the Mind Reader's work
        <Card style={{ alignItems: 'center' }}>
          <Text style={{ fontSize: 34 }}>🧠</Text>
          <Text style={[s.muted, { textAlign: 'center', marginTop: 6 }]}>
            {room.settings.targetMode === 'manual'
              ? <><Avatar id={mindReader?.avatar} size={16} /> {mindReader?.displayName} kelimeyi ve gizli hedefi seçiyor…</>
              : <><Avatar id={mindReader?.avatar} size={16} /> {mindReader?.displayName} kelimesini seçiyor…</>}
          </Text>
          <Text style={[s.muted, { textAlign: 'center', marginTop: 6 }]}>
            Kavram kartı: {round.conceptLeftLabel} ⟷ {round.conceptRightLabel}
          </Text>
          <ClueTimer deadlineAt={round.clueDeadlineAt} label="İpucu bekleniyor" />
        </Card>
      ) : (
        <Card>
          <Text style={s.clueLabel}>İPUCU</Text>
          {round.clueText ? (
            <Text style={s.clueText}>“{round.clueText}”</Text>
          ) : (
            <Text style={[s.muted, { textAlign: 'center' }]}>
              {pickingTarget
                ? 'Kadranı sürükleyerek gizli hedefi yerleştir, sonra ipucunu yaz.'
                : 'İpucunu yaz ve süreyi başlat!'}
            </Text>
          )}
          <Dial
            value={
              pickingTarget
                ? chosenTarget
                : locked
                  ? round.lockedNeedlePosition!
                  : isMindReader
                    ? (game.hiddenTarget ?? 50) // MR's big number shows the target, not the hidden needle
                    : game.needle
            }
            leftLabel={round.conceptLeftLabel}
            rightLabel={round.conceptRightLabel}
            // the Mind Reader and the agent both see the target zone
            target={pickingTarget ? chosenTarget : isMindReader || isAgent ? game.hiddenTarget : null}
            wide={wideRings}
            // the Mind Reader never moves the needle — hide it so only the target zone shows
            hideNeedle={isMindReader && !pickingTarget}
            onChange={
              pickingTarget
                ? setChosenTarget
                : canDrag && !locked && round.clueText
                  ? game.actions.moveNeedle
                  : undefined
            }
            disabled={pickingTarget ? false : !canDrag || locked || !round.clueText}
            locked={locked}
          />
          {round.clueText && !locked && !canDrag && !isMindReader && (
            <Text style={[s.muted, { textAlign: 'center', marginTop: 8 }]}>
              👀 İbreyi {mindReader?.displayName}'in takımı oynatıyor — kilitlenince sol/sağ bonus tahmini sende!
            </Text>
          )}
          {round.clueText && !locked && <RoundTimer round={round} totalSeconds={room.settings.roundTimeSeconds} />}
        </Card>
      )}

      {isMindReader && (!round.clueText || canGiveAnotherClue) && (
        <Card>
          {!round.clueText && <ClueTimer deadlineAt={round.clueDeadlineAt} label="Kelimeyi vermek için süren" />}
          <Text style={s.label}>
            {canGiveAnotherClue
              ? '💬 ÇİFT İPUCU HAKKIN VAR — İKİNCİ KELİME'
              : pickingTarget
                ? `HEDEF: ${chosenTarget} — BU KONUMA UYAN İPUCUN`
                : 'TEK KELİMELİK İPUCUN'}
          </Text>
          <TextInput
            style={s.input}
            value={clueInput}
            maxLength={GAME_LIMITS.maxClueLength}
            placeholder="Örn: karpuz"
            placeholderTextColor={COLORS.inkSoft}
            onChangeText={setClueInput}
            onSubmitEditing={submitClue}
          />
          <BigButton label="İPUCUNU VER 💬" disabled={!clueInput.trim()} onPress={submitClue} />
        </Card>
      )}

      {room.settings.jokerCardsEnabled && !locked && (
        <View style={{ gap: 6, alignItems: 'center' }}>
          <JokerBadge room={room} myTeamId={me?.teamId ?? null} onUse={game.actions.useJoker} />
          <JokerInfoButton />
        </View>
      )}

      {locked ? (
        iAmOpposing && round.opposingGuessSide === null ? (
          <Card>
            <Text style={s.h2}>Bonus Tahmin! 🎁</Text>
            <Text style={s.muted}>
              İbre {round.lockedNeedlePosition} üzerinde kilitlendi. Gerçek hedef hangi tarafta?
            </Text>
            {canSabotageNow && (
              <View style={{ marginTop: 12 }}>
                <Text style={s.muted}>🌀 Sabotaj hakkın var — kilitli ibreyi kaydır (isteğe bağlı):</Text>
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
                  <View style={{ flex: 1 }}>
                    <BigButton label="⬅️ SOLA 10" color={COLORS.ink} onPress={() => game.actions.useJoker('sabotage', 'left')} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <BigButton label="SAĞA 10 ➡️" color={COLORS.ink} onPress={() => game.actions.useJoker('sabotage', 'right')} />
                  </View>
                </View>
              </View>
            )}
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
              <View style={{ flex: 1 }}>
                <BigButton label="⬅️ SOLDA" onPress={() => game.actions.submitOpposingGuess('left')} />
              </View>
              <View style={{ flex: 1 }}>
                <BigButton label="SAĞDA ➡️" color={COLORS.cool2} onPress={() => game.actions.submitOpposingGuess('right')} />
              </View>
            </View>
          </Card>
        ) : (
          <Card style={{ alignItems: 'center' }}>
            <Text style={s.muted}>🤔 İbre kilitlendi! Rakip takımın bonus tahmini bekleniyor…</Text>
          </Card>
        )
      ) : (
        round.clueText &&
        canDrag && <BigButton label="İBREYİ KİLİTLE 🔒" color={COLORS.green} onPress={game.actions.lockNeedle} />
      )}

      <Card>
        <ChatPanel chat={game.chat} onSend={game.actions.sendChat} />
      </Card>

      {me?.isHost && (
        <TouchableOpacity style={s.skipBtn} onPress={game.actions.skipRound}>
          <Text style={{ color: '#fff', fontWeight: '800' }}>⏭️ Turu Atla (puan verilmez)</Text>
        </TouchableOpacity>
      )}
    </>
  );
}

// ---- reveal (§7.2 Host-6) ----

function RevealScreen({ game, room, round }: { game: GameClient; room: ClientRoomState; round: ClientRound }) {
  const me = useMe(game);
  const [myVote, setMyVote] = useState<string | null>(null);
  const result = game.lastResult;
  if (!result) return null;

  const voteResult = game.agentVoteResult;
  const voting = room.status === 'agent_vote';
  const mindReader = room.players.find((p) => p.id === round.mindReaderPlayerId);
  const mrTeam = room.teams.find((t) => t.id === mindReader?.teamId);
  // the agent hides on the Mind Reader's team; a single opposing-team member casts the vote
  const iAmVoter = game.playerId === round.agentVoterId;
  const voter = room.players.find((p) => p.id === round.agentVoterId);
  const agentSuspects = room.players.filter(
    (p) => p.teamId === mrTeam?.id && p.id !== round.mindReaderPlayerId,
  );
  const revealedAgent = voteResult ? room.players.find((p) => p.id === voteResult.agentPlayerId) : null;
  const mrAward = result.scoreAwarded.find((a) => a.teamId === mrTeam?.id);
  const oppTeam = room.teams.find((t) => t.id !== mrTeam?.id);
  const oppAward = result.scoreAwarded.find((a) => a.teamId === oppTeam?.id);
  // each team sees its own outcome: the guessing team its ring points, the watching team its bonus-guess points
  const iAmOppTeam = me?.teamId != null && oppTeam != null && me.teamId === oppTeam.id;
  const ringColor = { bullseye: COLORS.warm, inner: COLORS.green, outer: COLORS.cool, miss: COLORS.inkSoft }[result.ringLabel];

  return (
    <>
      <Scoreboard teams={room.teams} />
      <Card style={{ alignItems: 'center' }}>
        {iAmOppTeam ? (
          <>
            <Text style={s.ringName}>
              {round.opposingGuessSide
                ? `${round.opposingGuessSide === 'left' ? '⬅️ SOL' : 'SAĞ ➡️'} dediniz`
                : 'Bonus tahmin yapılmadı'}
            </Text>
            <Text style={[s.bigPoints, { color: oppAward?.points ? COLORS.green : COLORS.inkSoft }]}>
              +{oppAward?.points ?? 0}
            </Text>
            <Text style={s.muted}>{oppTeam?.name} — bonus tahmin puanınız</Text>
            {result.opposingGuessCorrect === true && (
              <Text style={s.muted}>✅ İbrenin hedefe göre yönünü doğru bildiniz!</Text>
            )}
            {result.opposingGuessCorrect === false && (
              <Text style={s.muted}>❌ Yön yanlıştı — bu tur bonus puan yok</Text>
            )}
            <Text style={[s.muted, { marginTop: 8 }]}>
              🧠 {mrTeam?.name} ipucu turunda +{mrAward?.points ?? 0} aldı.
            </Text>
          </>
        ) : (
          <>
            <Text style={s.ringName}>{RING_NAMES[result.ringLabel]}</Text>
            <Text style={[s.bigPoints, { color: ringColor }]}>+{mrAward?.points ?? 0}</Text>
            <Text style={s.muted}>🧠 {mrTeam?.name} — ipucu turu puanınız</Text>
            {result.timeDecayApplied && <Text style={{ color: COLORS.red, fontWeight: '800' }}>⏱️ Geç kilitlendi — puan tavanı düştü</Text>}
            {result.streakBonus.length > 0 && <Text style={s.muted}>🔥 Seri bonusu dahil: +{result.streakBonus[0].points}</Text>}
            {oppAward != null && oppAward.points > 0 && (
              <Text style={[s.muted, { marginTop: 8 }]}>
                🎯 {oppTeam?.name} bonus tahminini tutturup +{oppAward.points} aldı.
              </Text>
            )}
          </>
        )}
        <View style={{ alignSelf: 'stretch' }}>
          <Dial
            value={result.lockedNeedlePosition}
            leftLabel={round.conceptLeftLabel}
            rightLabel={round.conceptRightLabel}
            target={result.hiddenTarget}
            wide={result.wideRingsActive}
            disabled
            locked
            showValue={false}
          />
        </View>
        <Text style={[s.muted, { marginTop: 16 }]}>
          Gizli hedef: {result.hiddenTarget} · Kilitlenen: {result.lockedNeedlePosition}
        </Text>
        {result.wideRingsActive && <Text style={s.muted}>🟢 Geniş Halka oynandı — halkalar genişledi.</Text>}
        {result.sabotageOffset !== 0 && (
          <Text style={s.muted}>
            🌀 Sabotaj! İbre {result.sabotageOffset > 0 ? 'sağa' : 'sola'} {Math.abs(result.sabotageOffset)} birim kaydırıldı.
          </Text>
        )}
      </Card>
      {voting && (
        <Card>
          <Text style={s.h2}>🕵️ Ajanı Yakala!</Text>
          <Text style={[s.muted, { marginBottom: 10 }]}>
            Ajan, {mrTeam?.name} içinde ve gizli hedefi biliyordu. Oyu <Avatar id={voter?.avatar} size={16} /> {voter?.displayName} kullanacak — rakip takım tartışıp ajanı seçsin.
          </Text>
          {iAmVoter ? (
            myVote ? (
              <Text style={[s.muted, { textAlign: 'center' }]}>🗳️ Suçlamanı yaptın — sonuç açıklanıyor…</Text>
            ) : (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                {agentSuspects.map((p) => (
                  <TouchableOpacity
                    key={p.id}
                    style={s.voteOption}
                    onPress={() => {
                      setMyVote(p.id);
                      game.actions.submitAgentVote(p.id);
                    }}
                  >
                    <Avatar id={p.avatar} size={22} />
                    <Text style={{ fontWeight: '800', color: COLORS.ink }}>{p.displayName}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )
          ) : (
            <Text style={[s.muted, { textAlign: 'center' }]}>🗳️ {voter?.displayName} takımı adına oy kullanacak…</Text>
          )}
        </Card>
      )}
      {!voting && room.settings.agentRoleEnabled && (
        <Card style={{ backgroundColor: COLORS.ink, alignItems: 'center' }}>
          {voteResult ? (
            <>
              <Text style={{ color: '#fff', fontWeight: '800' }}>
                🕵️ Ajan: <Avatar id={revealedAgent?.avatar} size={16} /> {revealedAgent?.displayName} idi!
              </Text>
              <Text style={{ color: '#cfc4f4', fontSize: 13, marginTop: 6, textAlign: 'center' }}>
                {voteResult.correct
                  ? `✅ ${voter?.displayName} ajanı buldu! Rakip takıma +1, ${mrTeam?.name} takımına −1.`
                  : voteResult.suspectId
                    ? `❌ ${voter?.displayName} yanıldı — ajan sıyrıldı.`
                    : '❌ Oy kullanılmadı — ajan sıyrıldı.'}
              </Text>
            </>
          ) : (
            <Text style={{ color: '#fff', fontWeight: '800' }}>🚨 Bu turda ajan çıkmadı.</Text>
          )}
        </Card>
      )}
      {!voting && me?.isHost && (
        <BigButton
          label={round.roundNumber >= room.totalRounds ? 'SONUÇLARI GÖSTER 🏁' : 'SIRADAKİ TUR ▶️'}
          onPress={game.actions.nextRound}
        />
      )}
    </>
  );
}

// ---- game over (§7.2 Host-7) ----

function GameOverScreen({ game, room }: { game: GameClient; room: ClientRoomState }) {
  const me = useMe(game);
  const sorted = [...room.teams].sort((a, b) => b.score - a.score);
  const isTie = sorted.length > 1 && sorted[0].score === sorted[1].score;

  return (
    <>
      <Card style={{ alignItems: 'center' }}>
        <Text style={s.h2}>🏆 Oyun Bitti!</Text>
        <Text style={s.muted}>{isTie ? 'Berabere! Dostluk kazandı 🤝' : `${sorted[0].name} kazandı!`}</Text>
      </Card>
      {sorted.map((t, i) => (
        <View
          key={t.id}
          style={[
            s.finalTeam,
            { backgroundColor: t.id === 'team_red' ? COLORS.red : COLORS.cool2 },
            i === 0 && !isTie && { borderWidth: 4, borderColor: COLORS.accent },
          ]}
        >
          <Text style={{ color: '#fff', fontWeight: '900', fontSize: 18 }}>
            {i === 0 && !isTie ? '👑 ' : ''}
            {t.name}
          </Text>
          <Text style={{ color: '#fff', fontWeight: '900', fontSize: 24 }}>{t.score}</Text>
        </View>
      ))}
      {me?.isHost && <BigButton label="TEKRAR OYNA 🔄" color={COLORS.green} onPress={game.actions.playAgain} />}
      <TouchableOpacity style={s.skipBtn} onPress={game.actions.leaveRoom}>
        <Text style={{ color: '#fff', fontWeight: '800' }}>🚪 Odayı Kapat ve Çık</Text>
      </TouchableOpacity>
    </>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg1 },
  scroll: { padding: 16, gap: 14, paddingBottom: 40 },
  brand: { color: '#fff', fontSize: 26, fontWeight: '900' },
  brandSub: { color: '#cfc4f4', fontSize: 11, fontWeight: '700', letterSpacing: 2 },
  h2: { fontSize: 20, fontWeight: '800', color: COLORS.ink, marginBottom: 8 },
  muted: { color: COLORS.inkSoft, fontSize: 13 },
  label: { fontSize: 12, fontWeight: '800', color: COLORS.inkSoft, letterSpacing: 1, marginBottom: 6 },
  input: {
    borderWidth: 3,
    borderColor: '#e4defa',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 17,
    fontWeight: '700',
    color: COLORS.ink,
    backgroundColor: '#faf8ff',
    marginBottom: 12,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#efeafd',
    gap: 10,
  },
  toggleLabel: { fontWeight: '800', fontSize: 15, color: COLORS.ink },
  toggleSub: { fontSize: 12, color: COLORS.inkSoft, marginTop: 2 },
  stepBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#ece7fb',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnText: { color: COLORS.ink, fontWeight: '900', fontSize: 20, lineHeight: 22 },
  stepValue: { minWidth: 24, textAlign: 'center', fontWeight: '900', fontSize: 17, color: COLORS.ink },
  timeChip: {
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 12,
    backgroundColor: '#ece7fb',
  },
  timeChipActive: { backgroundColor: COLORS.ink },
  timeChipText: { fontWeight: '800', color: COLORS.inkSoft },
  packOpenBtn: { borderRadius: 999, paddingVertical: 8, paddingHorizontal: 14, backgroundColor: COLORS.ink },
  packOpenBtnText: { fontWeight: '800', color: '#fff', fontSize: 13 },
  packRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 3,
    borderColor: '#e4defa',
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 12,
    backgroundColor: '#faf8ff',
    marginBottom: 8,
  },
  packRowAll: { borderStyle: 'dashed' },
  packRowOn: { borderColor: COLORS.green, backgroundColor: '#eafaf7' },
  packEmoji: { fontSize: 24 },
  packName: { fontWeight: '900', fontSize: 15, color: COLORS.ink },
  packCount: { fontSize: 12, fontWeight: '700', color: COLORS.inkSoft },
  packCheck: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#ece7fb',
    alignItems: 'center',
    justifyContent: 'center',
  },
  packCheckOn: { backgroundColor: COLORS.green },
  packCheckText: { color: '#fff', fontWeight: '900', fontSize: 15 },
  packBack: { color: COLORS.cool, fontWeight: '800', fontSize: 14, marginBottom: 4 },
  packWord: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#f7f4ff',
    borderRadius: 10,
    paddingVertical: 9,
    paddingHorizontal: 12,
    marginBottom: 6,
  },
  pwLeft: { flex: 1, textAlign: 'right', fontWeight: '800', fontSize: 13, color: COLORS.ink },
  pwArrow: { color: COLORS.inkSoft },
  pwRight: { flex: 1, textAlign: 'left', fontWeight: '800', fontSize: 13, color: COLORS.ink },
  roomCode: {
    borderRadius: RADIUS,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: 'rgba(255,255,255,0.5)',
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    padding: 14,
  },
  roomCodeHint: { color: '#d8cef5', fontSize: 12 },
  roomCodeText: { color: COLORS.accent, fontSize: 42, fontWeight: '900', letterSpacing: 10 },
  playerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.chipBg,
    borderRadius: 999,
    borderWidth: 2,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  mrBanner: {
    backgroundColor: COLORS.purple,
    borderRadius: 14,
    padding: 12,
  },
  clueLabel: {
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 2,
    color: COLORS.inkSoft,
  },
  clueText: { textAlign: 'center', fontSize: 30, fontWeight: '900', color: COLORS.ink },
  roleTitle: { fontSize: 22, fontWeight: '900', color: COLORS.ink, marginVertical: 6 },
  avatarGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  avatarOption: {
    padding: 8,
    borderRadius: 12,
    backgroundColor: '#ece7fb',
    borderWidth: 3,
    borderColor: 'transparent',
  },
  avatarSelected: { borderColor: COLORS.cool, backgroundColor: '#fff' },
  teamBox: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 2,
    padding: 10,
    gap: 8,
    alignItems: 'flex-start',
  },
  teamBoxHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    alignSelf: 'stretch',
  },
  switchTeamBtn: {
    backgroundColor: COLORS.ink,
    borderRadius: 999,
    paddingVertical: 4,
    paddingHorizontal: 10,
  },
  voteOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 3,
    borderColor: '#e4defa',
    borderRadius: 999,
    backgroundColor: '#faf8ff',
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  settingHint: {
    fontSize: 12,
    color: COLORS.inkSoft,
    marginTop: 4,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#efeafd',
  },
  skipBtn: {
    alignSelf: 'center',
    borderRadius: 999,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.35)',
    backgroundColor: 'rgba(255,255,255,0.12)',
    paddingVertical: 9,
    paddingHorizontal: 18,
  },
  ringName: { fontSize: 14, fontWeight: '900', letterSpacing: 2, color: COLORS.inkSoft },
  bigPoints: { fontSize: 56, fontWeight: '900' },
  disbandConfirm: {
    alignSelf: 'center',
    maxWidth: 360,
    backgroundColor: 'rgba(230, 57, 70, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
    borderRadius: 14,
    padding: 14,
    marginTop: 4,
  },
  soloRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#f3f0fc',
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  soloName: { flex: 1, color: COLORS.ink, fontWeight: '700', fontSize: 13 },
  soloPts: { color: COLORS.warm, fontWeight: '900', fontSize: 16 },
  introCountdown: { marginTop: 8, color: COLORS.accent, fontWeight: '900', fontSize: 15 },
  clueTimer: {
    textAlign: 'center',
    fontWeight: '900',
    fontSize: 16,
    color: COLORS.ink,
    backgroundColor: '#fff3cf',
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginBottom: 10,
    overflow: 'hidden',
  },
  clueTimerUrgent: { backgroundColor: '#ffe0e0', color: COLORS.red },
  jokerInfoLink: { color: COLORS.cool2, fontWeight: '800', fontSize: 12, textDecorationLine: 'underline', marginTop: 4 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(20,8,60,0.62)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: { backgroundColor: '#fff', borderRadius: 18, padding: 20, width: '100%', maxWidth: 420 },
  finalTeam: {
    borderRadius: 14,
    padding: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  errorToast: {
    position: 'absolute',
    bottom: 20,
    alignSelf: 'center',
    backgroundColor: COLORS.red,
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 20,
  },
});
