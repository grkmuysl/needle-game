import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AVATARS,
  AUTH_LIMITS,
  GAME_LIMITS,
  JOKER_CARDS,
  JOKER_CARD_IDS,
  type ClientRoomState,
  type ClientRound,
  type Player,
  type RoundResultPayload,
} from '@needle/shared';
import { useGame, type GameClient, SERVER_URL } from './useGame';
import { useAuth, type AuthClient } from './useAuth';
import { isMuted, setMuted, playFanfare, playLock, playResult } from './sounds';
import { Dial } from './components/Dial';
import {
  Avatar,
  ChatPanel,
  Confetti,
  JokerBadge,
  JokerWheel,
  PlayerScoreboard,
  RoundTimer,
  Scoreboard,
} from './components/parts';

const RING_NAMES: Record<RoundResultPayload['ringLabel'], string> = {
  bullseye: '🎯 TAM İSABET!',
  inner: '🌟 İÇ HALKA!',
  outer: '👌 DIŞ HALKA',
  miss: '💨 ISKALADINIZ',
};
const CONFETTI_BY_RING: Record<RoundResultPayload['ringLabel'], number> = {
  bullseye: 120,
  inner: 60,
  outer: 25,
  miss: 0,
};

export default function App() {
  const auth = useAuth();
  const game = useGame(auth.token);
  const { room } = game;
  useGameSounds(game);

  return (
    <div className="app">
      <div className="brand">
        🎯 The Needle
        <small>SOSYAL PARTİ OYUNU</small>
        <MuteButton />
      </div>
      {!game.connected && <div className="card muted">Sunucuya bağlanılıyor…</div>}
      {game.connected && !room && <JoinScreen game={game} auth={auth} />}
      {room?.status === 'lobby' && <LobbyScreen game={game} room={room} />}
      {room?.status === 'round_intro' && <RoundIntroScreen game={game} room={room} />}
      {(room?.status === 'clue_phase' || room?.status === 'guessing_phase') && room.currentRound && (
        room.settings.gameMode === 'solo' ? (
          <SoloPlayScreen game={game} room={room} round={room.currentRound} />
        ) : (
          <PlayScreen game={game} room={room} round={room.currentRound} />
        )
      )}
      {(room?.status === 'reveal_phase' || room?.status === 'agent_vote') && room.currentRound && (
        room.settings.gameMode === 'solo' ? (
          <SoloRevealScreen game={game} room={room} round={room.currentRound} />
        ) : (
          <RevealScreen game={game} room={room} round={room.currentRound} />
        )
      )}
      {room?.status === 'game_over' &&
        (room.settings.gameMode === 'solo' ? (
          <SoloGameOverScreen game={game} room={room} />
        ) : (
          <GameOverScreen game={game} room={room} />
        ))}
      {room && IN_GAME_STATUSES.includes(room.status) && <HostDisband game={game} room={room} />}
      {game.error && <div className="error-toast">{game.error}</div>}
    </div>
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
      <div className="disband-confirm">
        <span>Oda dağılsın mı? Oyun biter, herkes giriş ekranına döner.</span>
        <div className="disband-actions">
          <button className="btn red small" onClick={game.actions.leaveRoom}>
            Evet, dağıt
          </button>
          <button className="btn ghost small" onClick={() => setConfirming(false)}>
            Vazgeç
          </button>
        </div>
      </div>
    );
  }
  return (
    <button className="btn ghost small disband-btn" onClick={() => setConfirming(true)}>
      🧨 Odayı Dağıt
    </button>
  );
}

// ---- sounds ----

/** fire the synth effects on game-state transitions (lock, reveal, game over) */
function useGameSounds(game: GameClient) {
  const status = game.room?.status;
  const lockedPos = game.room?.currentRound?.lockedNeedlePosition ?? null;
  const { lastResult } = game;

  const prevLocked = useRef<number | null>(null);
  useEffect(() => {
    if (lockedPos !== null && prevLocked.current === null) playLock();
    prevLocked.current = lockedPos;
  }, [lockedPos]);

  const prevResult = useRef(lastResult);
  useEffect(() => {
    if (lastResult && lastResult !== prevResult.current && lastResult.ringLabel) {
      playResult(lastResult.ringLabel);
    }
    prevResult.current = lastResult;
  }, [lastResult]);

  const prevStatus = useRef(status);
  useEffect(() => {
    if (status === 'game_over' && prevStatus.current !== 'game_over') playFanfare();
    prevStatus.current = status;
  }, [status]);
}

function MuteButton() {
  const [muted, setMutedState] = useState(isMuted);
  const toggle = () => {
    setMuted(!muted);
    setMutedState(!muted);
  };
  return (
    <button className="mute-btn" title={muted ? 'Sesi aç' : 'Sesi kapat'} onClick={toggle}>
      {muted ? '🔇' : '🔊'}
    </button>
  );
}

// ---- helpers ----

function JokerInfoButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="joker-info-btn" onClick={() => setOpen(true)}>
        ℹ️ Jokerler ne işe yarar?
      </button>
      {open && (
        <div className="modal-backdrop" onClick={() => setOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>🎰 Joker Kartları</h2>
            {JOKER_CARD_IDS.map((id) => {
              const c = JOKER_CARDS[id];
              return (
                <div key={id} className="joker-info-row">
                  <span className="joker-info-emoji">{c.emoji}</span>
                  <div>
                    <div className="joker-info-name">{c.name}</div>
                    <div className="muted">{c.description}</div>
                  </div>
                </div>
              );
            })}
            <button className="btn" onClick={() => setOpen(false)}>
              Kapat
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function useMe(game: GameClient): Player | null {
  return useMemo(
    () => game.room?.players.find((p) => p.id === game.playerId) ?? null,
    [game.room, game.playerId],
  );
}

// ---- join ----

function JoinScreen({ game, auth }: { game: GameClient; auth: AuthClient }) {
  const [tab, setTab] = useState<'join' | 'host'>('join');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState(AVATARS[0]);
  const [teamMode, setTeamMode] = useState<'random' | 'manual'>('random');
  const [targetMode, setTargetMode] = useState<'auto' | 'manual'>('auto');
  const [gameMode, setGameMode] = useState<'teams' | 'solo'>('teams');
  const [showProfile, setShowProfile] = useState(false);

  // logged-in users always play under their account identity; guests pick per-game
  const loggedIn = !!auth.user;
  const effName = loggedIn ? auth.user!.username : name;
  const effAvatar = loggedIn ? auth.user!.avatar : avatar;

  return (
    <div className="card">
      {showProfile && <ProfileModal auth={auth} onClose={() => setShowProfile(false)} />}
      <AuthPanel auth={auth} onOpenProfile={() => setShowProfile(true)} />
      <div className="tabs">
        <button className={tab === 'join' ? 'active' : ''} onClick={() => setTab('join')}>
          Odaya Katıl
        </button>
        <button className={tab === 'host' ? 'active' : ''} onClick={() => setTab('host')}>
          Oda Kur
        </button>
      </div>
      {loggedIn ? (
        <div className="field">
          <label>Kimlik</label>
          <div className="account-identity">
            <Avatar id={auth.user!.avatar} /> {auth.user!.username} olarak oynuyorsun
          </div>
        </div>
      ) : (
        <>
          <div className="field">
            <label>Adın</label>
            <input
              className="input"
              value={name}
              maxLength={GAME_LIMITS.maxDisplayNameLength}
              placeholder="Örn: Deniz"
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="field">
            <label>Avatarın</label>
            <div className="avatar-grid">
              {AVATARS.map((a) => (
                <button
                  key={a}
                  type="button"
                  className={`avatar-option${avatar === a ? ' selected' : ''}`}
                  onClick={() => setAvatar(a)}
                >
                  <Avatar id={a} size={34} />
                </button>
              ))}
            </div>
          </div>
        </>
      )}
      {tab === 'join' ? (
        <>
          <div className="field">
            <label>Oda Kodu</label>
            <input
              className="input code"
              value={code}
              maxLength={GAME_LIMITS.roomCodeLength}
              placeholder="KZ7X"
              onChange={(e) => setCode(e.target.value.toUpperCase())}
            />
          </div>
          <button
            className="btn"
            disabled={!effName.trim() || code.length !== GAME_LIMITS.roomCodeLength}
            onClick={() => game.actions.joinRoom(code, effName, effAvatar)}
          >
            KATIL 🚀
          </button>
        </>
      ) : (
        <>
          <div className="field">
            <label>Oyun Modu</label>
            <div className="time-chips">
              <button className={gameMode === 'teams' ? 'active' : ''} onClick={() => setGameMode('teams')}>
                👥 Takımlar
              </button>
              <button className={gameMode === 'solo' ? 'active' : ''} onClick={() => setGameMode('solo')}>
                🎯 Herkes Tek
              </button>
            </div>
            <p className="muted">
              {gameMode === 'teams'
                ? 'İki takım yarışır; ibreyi Akıl Okuyucu’nun takımı oynatır.'
                : 'Takım yok — kelimeyi veren hedefi koyar, herkes kendi tahminini yapar, en yakın 2× puan alır.'}
            </p>
          </div>
          {gameMode === 'teams' && (
          <div className="field">
            <label>Takımlar</label>
            <div className="time-chips">
              <button className={teamMode === 'random' ? 'active' : ''} onClick={() => setTeamMode('random')}>
                🎲 Rastgele
              </button>
              <button className={teamMode === 'manual' ? 'active' : ''} onClick={() => setTeamMode('manual')}>
                ✋ Kendimiz Seçeriz
              </button>
            </div>
            <p className="muted">
              {teamMode === 'random'
                ? 'Katılan oyuncular iki takıma dengeli ve rastgele dağıtılır.'
                : 'Lobide herkes istediği takıma kendisi geçer.'}
            </p>
          </div>
          )}
          {gameMode === 'teams' && (
          <div className="field">
            <label>Gizli Hedef</label>
            <div className="time-chips">
              <button className={targetMode === 'auto' ? 'active' : ''} onClick={() => setTargetMode('auto')}>
                🎲 Oyun Versin
              </button>
              <button className={targetMode === 'manual' ? 'active' : ''} onClick={() => setTargetMode('manual')}>
                ✍️ Akıl Okuyucu Seçsin
              </button>
            </div>
            <p className="muted">
              {targetMode === 'auto'
                ? 'Hedefi oyun rastgele belirler; Akıl Okuyucu ona uygun bir kelime bulur.'
                : 'Akıl Okuyucu hem kelimeyi hem de hedefin kadrandaki yerini kendisi seçer.'}
            </p>
          </div>
          )}
          <p className="muted" style={{ marginBottom: 12 }}>
            Normalde oda mobil (host) uygulamadan kurulur — bu sekme tarayıcıdan hızlı deneme içindir.
          </p>
          <button
            className="btn cool"
            disabled={!effName.trim()}
            onClick={() =>
              game.actions.createRoom(effName, { gameMode, teamAssignment: teamMode, targetMode }, effAvatar)
            }
          >
            ODA KUR 🏠
          </button>
        </>
      )}
    </div>
  );
}

// ---- account: login/register panel + profile ----

function AuthPanel({ auth, onOpenProfile }: { auth: AuthClient; onOpenProfile: () => void }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [avatar, setAvatar] = useState(AVATARS[0]);

  if (auth.user) {
    return (
      <div className="auth-bar">
        <span className="auth-id">
          <Avatar id={auth.user.avatar} /> {auth.user.username}
        </span>
        <span className="auth-actions">
          <button className="btn ghost small" onClick={onOpenProfile}>
            📊 Profil
          </button>
          <button className="btn ghost small" onClick={auth.logout}>
            Çıkış
          </button>
        </span>
      </div>
    );
  }

  const submit = async () => {
    const ok =
      mode === 'login'
        ? await auth.login(username.trim(), password)
        : await auth.register(username.trim(), password, avatar);
    if (ok) {
      setOpen(false);
      setPassword('');
    }
  };

  if (!open) {
    return (
      <button
        className="auth-toggle"
        onClick={() => {
          auth.clearError();
          setOpen(true);
        }}
      >
        🔑 Hesabınla gir / kayıt ol <span className="muted">(opsiyonel)</span>
      </button>
    );
  }

  return (
    <div className="auth-panel">
      <div className="tabs">
        <button
          className={mode === 'login' ? 'active' : ''}
          onClick={() => {
            setMode('login');
            auth.clearError();
          }}
        >
          Giriş
        </button>
        <button
          className={mode === 'register' ? 'active' : ''}
          onClick={() => {
            setMode('register');
            auth.clearError();
          }}
        >
          Kayıt Ol
        </button>
      </div>
      <div className="field">
        <label>Kullanıcı adı</label>
        <input
          className="input"
          value={username}
          maxLength={AUTH_LIMITS.usernameMax}
          placeholder="ör: deniz_42"
          onChange={(e) => setUsername(e.target.value)}
        />
      </div>
      <div className="field">
        <label>Şifre</label>
        <input
          className="input"
          type="password"
          value={password}
          maxLength={AUTH_LIMITS.passwordMax}
          placeholder="en az 6 karakter"
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
        />
      </div>
      {mode === 'register' && (
        <div className="field">
          <label>Avatarın</label>
          <div className="avatar-grid">
            {AVATARS.map((a) => (
              <button
                key={a}
                type="button"
                className={`avatar-option${avatar === a ? ' selected' : ''}`}
                onClick={() => setAvatar(a)}
              >
                <Avatar id={a} size={34} />
              </button>
            ))}
          </div>
        </div>
      )}
      {auth.error && <div className="auth-error">{auth.error}</div>}
      <button
        className="btn"
        disabled={auth.busy || !username.trim() || password.length < AUTH_LIMITS.passwordMin}
        onClick={submit}
      >
        {auth.busy ? '…' : mode === 'login' ? 'GİRİŞ YAP' : 'KAYIT OL'}
      </button>
      <button className="auth-toggle" style={{ marginTop: 8 }} onClick={() => setOpen(false)}>
        ↓ Misafir olarak devam et
      </button>
    </div>
  );
}

function ProfileModal({ auth, onClose }: { auth: AuthClient; onClose: () => void }) {
  useEffect(() => {
    auth.refresh(); // freshen stats when the profile opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const u = auth.user;
  if (!u) return null;
  const winRate = u.gamesPlayed > 0 ? Math.round((u.gamesWon / u.gamesPlayed) * 100) : 0;
  const matches = auth.profile?.recentMatches ?? [];
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="profile-head">
          <Avatar id={u.avatar} size={48} />
          <h2>{u.username}</h2>
        </div>
        <div className="profile-stats">
          <div className="stat">
            <div className="stat-num">{u.gamesPlayed}</div>
            <div className="stat-label">Oyun</div>
          </div>
          <div className="stat">
            <div className="stat-num">{u.gamesWon}</div>
            <div className="stat-label">Galibiyet</div>
          </div>
          <div className="stat">
            <div className="stat-num">%{winRate}</div>
            <div className="stat-label">Kazanma</div>
          </div>
          <div className="stat">
            <div className="stat-num">{u.totalScore}</div>
            <div className="stat-label">Toplam Puan</div>
          </div>
        </div>
        <h3 style={{ marginTop: 16, marginBottom: 8 }}>Son Maçlar</h3>
        {matches.length === 0 ? (
          <div className="muted">Henüz maç yok — bir oyun oyna! 🎯</div>
        ) : (
          <div className="match-list">
            {matches.map((m) => (
              <div key={m.id} className={`match-row${m.won ? ' won' : ''}`}>
                <span>{m.gameMode === 'solo' ? '🎯 Herkes Tek' : '👥 Takımlar'}</span>
                <span>{m.won ? '🏆 Kazandı' : '— Kaybetti'}</span>
                <span>{m.score} puan</span>
                <span className="muted">{m.players} kişi</span>
              </div>
            ))}
          </div>
        )}
        <button className="btn" onClick={onClose} style={{ marginTop: 16 }}>
          Kapat
        </button>
      </div>
    </div>
  );
}

// ---- lobby ----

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

interface PreviewCard {
  left: string;
  right: string;
  category: string;
}

function PackPicker({ game, room, isHost }: { game: GameClient; room: ClientRoomState; isHost: boolean }) {
  const [packs, setPacks] = useState<{ name: string; enabled: number }[]>([]);
  const [concepts, setConcepts] = useState<PreviewCard[]>([]);
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<string | null>(null); // pack name whose words are shown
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
  const summary = allOn ? 'Tüm paketler' : `${selected.length} paket seçili`;

  const toggle = (name: string) => {
    if (!isHost) return;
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
      <button className="pack-open-btn" onClick={() => setOpen(true)}>
        {summary} ▾
      </button>
      {open && (
        <div className="modal-backdrop" onClick={close}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            {preview ? (
              <>
                <button className="pack-back" onClick={() => setPreview(null)}>
                  ‹ Tüm paketler
                </button>
                <h2>
                  {PACK_EMOJI[preview] ?? '📦'} {preview}
                </h2>
                <p className="muted" style={{ textAlign: 'center' }}>
                  {previewWords.length} kelime çifti — oyunda bunlardan biri gelir
                </p>
                <div className="pack-word-list">
                  {previewWords.map((c, i) => (
                    <div key={i} className="pack-word">
                      <span className="pw-left">{c.left}</span>
                      <span className="pw-arrow">↔</span>
                      <span className="pw-right">{c.right}</span>
                    </div>
                  ))}
                </div>
                {isHost && (
                  <button
                    className={`btn ${previewOn ? 'ghost' : 'green'}`}
                    onClick={() => toggle(preview)}
                    disabled={allOn && selected.length === 0 && previewOn}
                    title={allOn ? 'Şu an tüm paketler açık' : ''}
                  >
                    {allOn ? '✓ Şu an açık (tüm paketler)' : previewOn ? '✓ Seçili — çıkarmak için dokun' : 'Bu paketi seç'}
                  </button>
                )}
              </>
            ) : (
              <>
                <h2>📚 Soru Paketleri</h2>
                <p className="muted" style={{ textAlign: 'center' }}>
                  {isHost
                    ? 'Bir pakete dokunup içindeki kelimeleri gör, sonra seç. Seçim yapılmazsa hepsi kullanılır.'
                    : 'Paketleri oda sahibi seçer. Dokunup içindeki kelimeleri görebilirsin.'}
                </p>
                <div
                  className={`pack-row all${allOn ? ' on' : ''}${isHost ? '' : ' readonly'}`}
                  onClick={() => isHost && game.actions.updateSettings({ categories: [] })}
                >
                  <span className="pack-emoji">✨</span>
                  <div className="pack-name">Tüm Paketler</div>
                  <span className="pack-check">{allOn ? '✓' : ''}</span>
                </div>
                {packs.map((p) => {
                  const on = allOn || selected.includes(p.name);
                  return (
                    <div key={p.name} className={`pack-row${on ? ' on' : ''}`} onClick={() => setPreview(p.name)}>
                      <span className="pack-emoji">{PACK_EMOJI[p.name] ?? '📦'}</span>
                      <div className="pack-name">
                        {p.name}
                        <span className="pack-count">{p.enabled} soru · göster ›</span>
                      </div>
                      <button
                        className={`pack-check${isHost ? ' tappable' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggle(p.name);
                        }}
                        aria-label={on ? 'Paketi çıkar' : 'Paketi seç'}
                      >
                        {on ? '✓' : ''}
                      </button>
                    </div>
                  );
                })}
                <button className="btn" onClick={close}>
                  Kapat
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function LobbyScreen({ game, room }: { game: GameClient; room: ClientRoomState }) {
  const me = useMe(game);
  const canStart = room.players.length >= GAME_LIMITS.minPlayers;
  const solo = room.settings.gameMode === 'solo';

  return (
    <>
      <div className="room-code">
        <div className="hint">ODA KODU — arkadaşların tarayıcıdan katılsın</div>
        <div className="code">{room.roomCode}</div>
      </div>
      <div className="card">
        <h2>Oyuncular ({room.players.length})</h2>
        {solo ? (
          <>
            <p className="muted" style={{ marginBottom: 10 }}>
              🎯 Herkes Tek — takım yok, herkes kendi için oynar.
            </p>
            <div className="lobby-players">
              {room.players.map((p) => (
                <div key={p.id} className={`player-chip${p.connected ? '' : ' disconnected'}`}>
                  <Avatar id={p.avatar} size={22} />
                  {p.displayName}
                  {p.userId != null && <span className="verified" title="Kayıtlı oyuncu">✓</span>}
                  {p.isHost && <span className="host-star">★</span>}
                </div>
              ))}
            </div>
          </>
        ) : (
          <>
            <p className="muted" style={{ marginBottom: 10 }}>
              {room.settings.teamAssignment === 'manual'
                ? '✋ Takımlar elle seçiliyor — istediğin takıma geç!'
                : '🎲 Takımlar rastgele dağıtıldı.'}
            </p>
            <div className="teams-lobby">
              {room.teams.map((team) => {
                const members = room.players.filter((p) => p.teamId === team.id);
                const canJoin = room.settings.teamAssignment === 'manual' && me != null && me.teamId !== team.id;
                return (
                  <div key={team.id} className={`team-box ${team.id}`}>
                    <div className="team-box-head">
                      <span>{team.name}</span>
                      {canJoin && (
                        <button onClick={() => game.actions.switchTeam(team.id)}>Geç ⇄</button>
                      )}
                    </div>
                    {members.length === 0 && <div className="team-empty">Henüz kimse yok</div>}
                    {members.map((p) => (
                      <div key={p.id} className={`player-chip ${p.teamId ?? ''}${p.connected ? '' : ' disconnected'}`}>
                        <Avatar id={p.avatar} size={22} />
                        {p.displayName}
                        {p.userId != null && <span className="verified" title="Kayıtlı oyuncu">✓</span>}
                        {p.isHost && <span className="host-star">★</span>}
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
      <div className="card">
        <h2>Ayarlar</h2>
        <div className="toggle-row">
          <div>
            <div className="label">🎮 Oyun Modu</div>
            <div className="sub">Oda kurulurken seçildi</div>
          </div>
          <strong>{solo ? '🎯 HERKES TEK' : '👥 TAKIMLAR'}</strong>
        </div>
        {!solo && (
        <div className="toggle-row">
          <div>
            <div className="label">🕵️ Ajan Rolü</div>
            <div className="sub">
              Akıl Okuyucu'nun takımında gizli bir ajan olur; hedefi bilir ve takımını tam isabete çeker. Rakip takım ajanı bulmaya çalışır.
              {room.settings.agentRoleEnabled && room.players.length < GAME_LIMITS.agentMinPlayers && (
                <strong style={{ color: '#ff6b35' }}> En az {GAME_LIMITS.agentMinPlayers} oyuncu gerekli!</strong>
              )}
            </div>
          </div>
          {me?.isHost ? (
            <label className="switch">
              <input
                type="checkbox"
                checked={room.settings.agentRoleEnabled}
                onChange={(e) => game.actions.updateSettings({ agentRoleEnabled: e.target.checked })}
              />
              <span className="slider" />
            </label>
          ) : (
            <strong>{room.settings.agentRoleEnabled ? 'AÇIK' : 'KAPALI'}</strong>
          )}
        </div>
        )}
        {!solo && (
        <div className="toggle-row">
          <div>
            <div className="label">🎰 Joker Kartları</div>
            <div className="sub">Her tur başında takımlara çarktan joker</div>
            <JokerInfoButton />
          </div>
          {me?.isHost ? (
            <label className="switch">
              <input
                type="checkbox"
                checked={room.settings.jokerCardsEnabled}
                onChange={(e) => game.actions.updateSettings({ jokerCardsEnabled: e.target.checked })}
              />
              <span className="slider" />
            </label>
          ) : (
            <strong>{room.settings.jokerCardsEnabled ? 'AÇIK' : 'KAPALI'}</strong>
          )}
        </div>
        )}
        <div className="toggle-row">
          <div className="label">⏱️ Tur Süresi</div>
          {me?.isHost ? (
            <div className="time-chips">
              {[45, 60, 90].map((v) => (
                <button
                  key={v}
                  className={room.settings.roundTimeSeconds === v ? 'active' : ''}
                  onClick={() => game.actions.updateSettings({ roundTimeSeconds: v })}
                >
                  {v}s
                </button>
              ))}
            </div>
          ) : (
            <strong>{room.settings.roundTimeSeconds} sn</strong>
          )}
        </div>
        <div className="toggle-row">
          <div>
            <div className="label">🔁 Tur Sayısı</div>
            <div className="sub">
              Otomatik: her oyuncu bir kez Akıl Okuyucu olur ({room.players.length} tur)
            </div>
          </div>
          {me?.isHost ? (
            <div className="round-count">
              <button
                className={room.settings.roundCount === 0 ? 'active' : ''}
                onClick={() => game.actions.updateSettings({ roundCount: 0 })}
              >
                Otomatik
              </button>
              <div className="stepper">
                <button
                  aria-label="azalt"
                  onClick={() =>
                    game.actions.updateSettings({
                      roundCount: Math.max(1, (room.settings.roundCount || room.players.length) - 1),
                    })
                  }
                >
                  −
                </button>
                <span className={room.settings.roundCount === 0 ? 'muted' : ''}>
                  {room.settings.roundCount || room.players.length}
                </span>
                <button
                  aria-label="arttır"
                  onClick={() =>
                    game.actions.updateSettings({
                      roundCount: Math.min(
                        GAME_LIMITS.maxRoundCount,
                        (room.settings.roundCount || room.players.length) + 1,
                      ),
                    })
                  }
                >
                  +
                </button>
              </div>
            </div>
          ) : (
            <strong>
              {room.settings.roundCount === 0 ? `Otomatik (${room.players.length})` : `${room.settings.roundCount} tur`}
            </strong>
          )}
        </div>
        {!solo && (
        <div className="toggle-row">
          <div>
            <div className="label">🎯 Gizli Hedef</div>
            <div className="sub">
              Rastgele: hedefi oyun verir, Akıl Okuyucu ona uygun kelime bulur · Kendisi: kelimeyi de
              hedef konumunu da Akıl Okuyucu seçer
            </div>
          </div>
          {me?.isHost ? (
            <div className="time-chips">
              {(
                [
                  ['auto', '🎲 Rastgele'],
                  ['manual', '✍️ Kendisi'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  className={room.settings.targetMode === mode ? 'active' : ''}
                  onClick={() => game.actions.updateSettings({ targetMode: mode })}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : (
            <strong>{room.settings.targetMode === 'manual' ? 'KENDİSİ' : 'RASTGELE'}</strong>
          )}
        </div>
        )}
        {!solo && (
        <div className="toggle-row">
          <div>
            <div className="label">👥 Takımlar</div>
            <div className="sub">
              Rastgele: katılanlar iki takıma dengeli dağıtılır · Kendimiz: lobide herkes takımını
              kendisi seçer (rastgeleye dönülürse takımlar yeniden karılır)
            </div>
          </div>
          {me?.isHost ? (
            <div className="time-chips">
              {(
                [
                  ['random', '🎲 Rastgele'],
                  ['manual', '✋ Kendimiz'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  className={room.settings.teamAssignment === mode ? 'active' : ''}
                  onClick={() => game.actions.updateSettings({ teamAssignment: mode })}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : (
            <strong>{room.settings.teamAssignment === 'manual' ? 'ELLE' : 'RASTGELE'}</strong>
          )}
        </div>
        )}
        <div className="toggle-row">
          <div>
            <div className="label">📚 Soru Paketleri</div>
            <div className="sub">
              Hangi kategorilerden soru geleceğini seç · seçim yapılmazsa tüm paketler kullanılır
            </div>
          </div>
          <PackPicker game={game} room={room} isHost={!!me?.isHost} />
        </div>
      </div>
      {me?.isHost ? (
        <button className="btn green" disabled={!canStart} onClick={game.actions.startGame}>
          {canStart ? 'OYUNU BAŞLAT 🎮' : `En az ${GAME_LIMITS.minPlayers} oyuncu gerekli…`}
        </button>
      ) : (
        <div className="card waiting-pulse">
          <span className="dot">🎈</span>
          <div>Oda sahibi oyunu başlatana kadar bekleniyor…</div>
        </div>
      )}
      <button className="btn ghost small" style={{ alignSelf: 'center' }} onClick={game.actions.leaveRoom}>
        {me?.isHost ? '🚪 Odayı Kapat ve Çık' : '🚪 Odadan Çık'}
      </button>
    </>
  );
}

// ---- round intro: role reveal + wheel ----

function IntroCountdown({ deadlineAt }: { deadlineAt: number | null }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  if (!deadlineAt) return null;
  const secs = Math.max(0, Math.ceil((deadlineAt - now) / 1000));
  return <div className="intro-countdown">⏳ {secs} saniye sonra başlıyor…</div>;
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
  return <div className={`clue-timer${secs <= 10 ? ' urgent' : ''}`}>⏱️ {label}: {secs}s</div>;
}

function RoundIntroScreen({ game, room }: { game: GameClient; room: ClientRoomState }) {
  const me = useMe(game);
  const round = room.currentRound!;
  const isMindReader = round.mindReaderPlayerId === game.playerId;
  const mindReader = room.players.find((p) => p.id === round.mindReaderPlayerId);
  const solo = room.settings.gameMode === 'solo';

  return (
    <>
      <div className="card" style={{ textAlign: 'center' }}>
        <h2>
          Tur {round.roundNumber} / {room.totalRounds}
        </h2>
        <p className="muted">
          {solo ? 'Kelimeyi veren' : 'Akıl Okuyucu'}: <strong><Avatar id={mindReader?.avatar} size={18} /> {mindReader?.displayName}</strong>
        </p>
        <IntroCountdown deadlineAt={round.introDeadlineAt} />
      </div>
      {isMindReader ? (
        <div className="role-card mr">
          <div className="big">🧠</div>
          <h3>{solo ? 'Kelimeyi sen veriyorsun!' : 'Sen Akıl Okuyucusun!'}</h3>
          <p>
            {solo || room.settings.targetMode === 'manual'
              ? 'Gizli hedefi kadranda sen yerleştireceksin ve ona uyan ipucunu sen seçeceksin.'
              : 'Gizli hedefi yalnızca sen göreceksin. Grubu tam oraya çekecek tek bir ipucu bul.'}
          </p>
        </div>
      ) : solo ? (
        <div className="role-card player">
          <div className="big">🎯</div>
          <h3>Herkes Tek!</h3>
          <p>İpucuna göre kendi tahminini yap. Hedefe en yakın olan 2× puan kapar!</p>
        </div>
      ) : game.myRole === 'agent' ? (
        <div className="role-card agent">
          <div className="big">🕵️</div>
          <h3>Sen AJANsın</h3>
          <p>
            {game.hiddenTarget != null ? (
              <>
                Gizli hedef <strong>{game.hiddenTarget}</strong>. Takımını tam oraya çek — ama belli etme, rakip takım seni arıyor!
              </>
            ) : (
              'Gizli hedefi birazdan öğreneceksin. Takımını tam oraya çek — ama belli etme, rakip takım seni arıyor!'
            )}
          </p>
        </div>
      ) : (
        <div className="role-card player">
          <div className="big">🙂</div>
          <h3>Sen normal bir oyuncusun</h3>
          <p>Grupla tartış, ibreyi doğru yere taşı… ama içinizde bir ajan olabilir!</p>
        </div>
      )}
      {room.settings.jokerCardsEnabled && game.wheel && (
        <JokerWheel cardId={game.wheel.cardId} seed={game.wheel.animationSeed} />
      )}
    </>
  );
}

// ---- clue + guessing ----

// ---- solo (free-for-all) play: clue giver places the target, everyone guesses privately ----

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
      <div className="mr-banner">
        {isClueGiver
          ? round.clueText
            ? '🧠 Tahminler toplanıyor…'
            : '🧠 SEN KELİMEYİ VERİYORSUN — hedefi yerleştir, ipucunu yaz'
          : <>🎯 Herkes Tek — <Avatar id={clueGiver?.avatar} size={18} /> {clueGiver?.displayName} kelimeyi veriyor</>}
      </div>

      {isClueGiver ? (
        <div className="card">
          {!round.clueText ? (
            <>
              <ClueTimer deadlineAt={round.clueDeadlineAt} label="Kelimeyi vermek için süren" />
              <div className="clue-display">
                <div className="label">İPUCU</div>
                <div className="muted">Kadranı sürükleyerek gizli hedefi yerleştir, sonra ipucunu yaz.</div>
              </div>
              <Dial
                value={chosenTarget}
                leftLabel={round.conceptLeftLabel}
                rightLabel={round.conceptRightLabel}
                target={chosenTarget}
                onChange={setChosenTarget}
                disabled={false}
                locked={false}
              />
              <div className="field">
                <label>Hedef: {chosenTarget} — bu konuma uyan ipucun</label>
                <input
                  className="input"
                  value={clueInput}
                  maxLength={GAME_LIMITS.maxClueLength}
                  placeholder="Örn: karpuz"
                  onChange={(e) => setClueInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && submitClue()}
                />
              </div>
              <button className="btn" disabled={!clueInput.trim()} onClick={submitClue}>
                İPUCUNU VER 💬
              </button>
            </>
          ) : (
            <>
              <div className="clue-display">
                <div className="label">İPUCU</div>
                <div className="clue">“{round.clueText}”</div>
              </div>
              <Dial
                value={game.hiddenTarget ?? chosenTarget}
                leftLabel={round.conceptLeftLabel}
                rightLabel={round.conceptRightLabel}
                target={game.hiddenTarget}
                disabled
                locked
              />
              <p className="muted" style={{ textAlign: 'center', marginTop: 8 }}>
                Tahminler bekleniyor… <strong>{lockedCount}/{guessers.length}</strong> kilitledi
              </p>
              <RoundTimer round={round} totalSeconds={room.settings.roundTimeSeconds} />
            </>
          )}
        </div>
      ) : !round.clueText ? (
        <div className="card waiting-pulse">
          <span className="dot">🧠</span>
          <div>
            <Avatar id={clueGiver?.avatar} size={18} /> {clueGiver?.displayName} kelimeyi ve gizli hedefi seçiyor…
          </div>
          <div className="muted" style={{ marginTop: 6 }}>
            Kavram kartı: <strong>{round.conceptLeftLabel}</strong> ⟷ <strong>{round.conceptRightLabel}</strong>
          </div>
          <ClueTimer deadlineAt={round.clueDeadlineAt} label="İpucu bekleniyor" />
        </div>
      ) : iLocked ? (
        <div className="card waiting-pulse">
          <span className="dot">🔒</span>
          <div>
            Tahminini kilitledin! Diğerleri bekleniyor… <strong>{lockedCount}/{guessers.length}</strong>
          </div>
        </div>
      ) : (
        <div className="card">
          <div className="clue-display">
            <div className="label">İPUCU</div>
            <div className="clue">“{round.clueText}”</div>
          </div>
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
          <button className="btn green" onClick={() => game.actions.submitGuess(myGuess)}>
            TAHMİNİ KİLİTLE 🔒 ({myGuess})
          </button>
          <p className="muted" style={{ textAlign: 'center', marginTop: 8 }}>
            <strong>{lockedCount}/{guessers.length}</strong> oyuncu kilitledi
          </p>
        </div>
      )}

      <div className="card">
        <ChatPanel chat={game.chat} onSend={game.actions.sendChat} />
      </div>
      {me?.isHost && (
        <button className="btn ghost small" style={{ alignSelf: 'center' }} onClick={game.actions.skipRound}>
          ⏭️ Turu Atla (puan verilmez)
        </button>
      )}
    </>
  );
}

function PlayScreen({ game, room, round }: { game: GameClient; room: ClientRoomState; round: ClientRound }) {
  const me = useMe(game);
  const isMindReader = round.mindReaderPlayerId === game.playerId;
  const mindReader = room.players.find((p) => p.id === round.mindReaderPlayerId);
  const [clueInput, setClueInput] = useState('');
  const [chosenTarget, setChosenTarget] = useState(50);
  const locked = round.lockedNeedlePosition !== null;
  const mrTeamId = mindReader?.teamId ?? null;
  const iAmOpposing = me?.teamId != null && me.teamId !== mrTeamId;
  const cluesGiven = round.clueText ? round.clueText.split(' • ').length : 0;
  const canGiveAnotherClue = isMindReader && cluesGiven > 0 && cluesGiven < round.maxClues && !locked;
  // manual target mode: before the clue is in, the Mind Reader drags the dial to place the target
  const pickingTarget = isMindReader && room.settings.targetMode === 'manual' && !round.clueText;
  // only the Mind Reader's teammates guess; if the MR has no connected teammate, everyone does
  const mrTeammates = room.players.filter(
    (p) => p.teamId === mrTeamId && p.id !== round.mindReaderPlayerId && p.connected,
  );
  const canDrag = !isMindReader && (mrTeammates.length === 0 || me?.teamId === mrTeamId);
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
        <div className="mr-banner">
          {pickingTarget
            ? '🧠 AKIL OKUYUCU — kelimeyi VE gizli hedefi sen seçiyorsun'
            : '🧠 AKIL OKUYUCU — gizli hedefi sadece sen görüyorsun'}
        </div>
      )}
      {isAgent && (
        <div className="mr-banner" style={{ background: 'linear-gradient(160deg, #4a2385, #2d2350)' }}>
          🕵️ AJAN — gizli hedef {game.hiddenTarget ?? '…'}. Takımını oraya çek, ama belli etme!
        </div>
      )}

      {!round.clueText && !isMindReader ? (
        // the dial stays hidden until the word is in — no peeking at the Mind Reader's work
        <div className="card waiting-pulse">
          <span className="dot">🧠</span>
          <div>
            {room.settings.targetMode === 'manual'
              ? <><Avatar id={mindReader?.avatar} size={18} /> {mindReader?.displayName} kelimeyi ve gizli hedefi seçiyor…</>
              : <><Avatar id={mindReader?.avatar} size={18} /> {mindReader?.displayName} kelimesini seçiyor…</>}
          </div>
          <div className="muted" style={{ marginTop: 6 }}>
            Kavram kartı: <strong>{round.conceptLeftLabel}</strong> ⟷ <strong>{round.conceptRightLabel}</strong>
          </div>
          <ClueTimer deadlineAt={round.clueDeadlineAt} label="İpucu bekleniyor" />
        </div>
      ) : (
        <div className="card">
          {round.clueText ? (
            <div className="clue-display">
              <div className="label">İPUCU</div>
              <div className="clue">“{round.clueText}”</div>
            </div>
          ) : (
            <div className="clue-display">
              <div className="label">İPUCU</div>
              <div className="muted">
                {pickingTarget
                  ? 'Kadranı sürükleyerek gizli hedefi yerleştir, sonra ipucunu yaz.'
                  : 'İpucunu yaz ve süreyi başlat!'}
              </div>
            </div>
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
            <p className="muted" style={{ textAlign: 'center', marginTop: 8 }}>
              👀 İbreyi {mindReader?.displayName}'in takımı oynatıyor — kilitlenince sol/sağ bonus tahmini sende!
            </p>
          )}

          {round.clueText && !locked && (
            <RoundTimer round={round} totalSeconds={room.settings.roundTimeSeconds} />
          )}
        </div>
      )}

      {(isMindReader && (!round.clueText || canGiveAnotherClue)) && (
        <div className="card">
          {!round.clueText && <ClueTimer deadlineAt={round.clueDeadlineAt} label="Kelimeyi vermek için süren" />}
          <div className="field">
            <label>
              {canGiveAnotherClue
                ? '💬 Çift İpucu hakkın var — ikinci kelime'
                : pickingTarget
                  ? `Hedef: ${chosenTarget} — bu konuma uyan ipucun`
                  : 'Tek kelimelik ipucun'}
            </label>
            <input
              className="input"
              value={clueInput}
              maxLength={GAME_LIMITS.maxClueLength}
              placeholder="Örn: karpuz"
              onChange={(e) => setClueInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && submitClue()}
            />
          </div>
          <button className="btn" disabled={!clueInput.trim()} onClick={submitClue}>
            İPUCUNU VER 💬
          </button>
        </div>
      )}

      {room.settings.jokerCardsEnabled && !locked && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'center' }}>
          <JokerBadge room={room} myTeamId={me?.teamId ?? null} onUse={game.actions.useJoker} />
          <JokerInfoButton />
        </div>
      )}

      {locked ? (
        iAmOpposing && round.opposingGuessSide === null ? (
          <div className="card">
            <h2>Bonus Tahmin! 🎁</h2>
            <p className="muted" style={{ marginBottom: 10 }}>
              İbre <strong>{round.lockedNeedlePosition}</strong> üzerinde kilitlendi. Gerçek hedef hangi tarafta?
            </p>
            {canSabotageNow && (
              <div style={{ marginBottom: 14 }}>
                <p className="muted" style={{ marginBottom: 6 }}>
                  🌀 Sabotaj hakkın var — kilitli ibreyi kaydır (isteğe bağlı):
                </p>
                <div className="guess-buttons">
                  <button className="btn ghost" onClick={() => game.actions.useJoker('sabotage', 'left')}>
                    ⬅️ SOLA 10
                  </button>
                  <button className="btn ghost" onClick={() => game.actions.useJoker('sabotage', 'right')}>
                    SAĞA 10 ➡️
                  </button>
                </div>
              </div>
            )}
            <div className="guess-buttons">
              <button className="btn" onClick={() => game.actions.submitOpposingGuess('left')}>
                ⬅️ SOLDA
              </button>
              <button className="btn cool" onClick={() => game.actions.submitOpposingGuess('right')}>
                SAĞDA ➡️
              </button>
            </div>
          </div>
        ) : (
          <div className="card waiting-pulse">
            <span className="dot">🤔</span>
            <div>İbre kilitlendi! Rakip takımın bonus tahmini bekleniyor…</div>
          </div>
        )
      ) : (
        round.clueText &&
        canDrag && (
          <button className="btn green" onClick={game.actions.lockNeedle}>
            İBREYİ KİLİTLE 🔒
          </button>
        )
      )}

      <div className="card">
        <ChatPanel chat={game.chat} onSend={game.actions.sendChat} />
      </div>

      {me?.isHost && (
        <button className="btn ghost small" style={{ alignSelf: 'center' }} onClick={game.actions.skipRound}>
          ⏭️ Turu Atla (puan verilmez)
        </button>
      )}
    </>
  );
}

// ---- reveal ----

function SoloRevealScreen({ game, room, round }: { game: GameClient; room: ClientRoomState; round: ClientRound }) {
  const me = useMe(game);
  const result = game.lastResult;
  if (!result) return <div className="card muted">Sonuç bekleniyor…</div>;
  const clueGiver = room.players.find((p) => p.id === round.mindReaderPlayerId);
  const byPoints = [...(result.soloResults ?? [])].sort((a, b) => b.points - a.points);

  return (
    <>
      <Confetti count={CONFETTI_BY_RING[result.ringLabel]} />
      <PlayerScoreboard players={room.players} meId={game.playerId} />
      <div className="card">
        <div className="result-points">
          <div className="ring-name">{RING_NAMES[result.ringLabel]}</div>
          <div className="muted">
            Gizli hedef: <strong>{result.hiddenTarget}</strong>
          </div>
        </div>
        <Dial
          value={result.hiddenTarget}
          leftLabel={round.conceptLeftLabel}
          rightLabel={round.conceptRightLabel}
          target={result.hiddenTarget}
          disabled
          locked
          showValue={false}
        />
        <div className="solo-results">
          <div className="solo-result mr">
            <Avatar id={clueGiver?.avatar} size={20} />
            <span className="pname">{clueGiver?.displayName} · kelimeyi verdi</span>
            <span className="pts">+{result.soloMindReaderPoints ?? 0}</span>
          </div>
          {byPoints.map((r) => {
            const p = room.players.find((x) => x.id === r.playerId);
            return (
              <div key={r.playerId} className={`solo-result${r.isClosest ? ' closest' : ''}`}>
                <Avatar id={p?.avatar} size={20} />
                <span className="pname">
                  {p?.displayName}
                  {r.isClosest ? ' 🏅' : ''} ·{' '}
                  {r.guess === null ? 'tahmin yok' : `${r.guess} ${RING_NAMES[r.ring]}`}
                </span>
                <span className="pts">+{r.points}</span>
              </div>
            );
          })}
        </div>
      </div>
      {me?.isHost ? (
        <button className="btn" onClick={game.actions.nextRound}>
          {round.roundNumber >= room.totalRounds ? 'SONUÇLARI GÖSTER 🏁' : 'SIRADAKİ TUR ▶️'}
        </button>
      ) : (
        <div className="card waiting-pulse">
          <span className="dot">🎉</span>
          <div>Oda sahibi sıradaki turu başlatacak…</div>
        </div>
      )}
    </>
  );
}

function RevealScreen({ game, room, round }: { game: GameClient; room: ClientRoomState; round: ClientRound }) {
  const me = useMe(game);
  const [myVote, setMyVote] = useState<string | null>(null);
  const result = game.lastResult;
  if (!result) return <div className="card muted">Sonuç bekleniyor…</div>;

  const voteResult = game.agentVoteResult;
  const voting = room.status === 'agent_vote';
  const mindReader = room.players.find((p) => p.id === round.mindReaderPlayerId);
  const mrTeam = room.teams.find((t) => t.id === mindReader?.teamId);
  const mrAward = result.scoreAwarded.find((a) => a.teamId === mrTeam?.id);
  const oppTeam = room.teams.find((t) => t.id !== mrTeam?.id);
  const oppAward = result.scoreAwarded.find((a) => a.teamId === oppTeam?.id);
  // each team sees its own outcome: the guessing team its ring points, the watching team its bonus-guess points
  const iAmOppTeam = me?.teamId != null && oppTeam != null && me.teamId === oppTeam.id;
  // the agent hides on the Mind Reader's team; a single opposing-team member casts the vote
  const iAmVoter = game.playerId === round.agentVoterId;
  const voter = room.players.find((p) => p.id === round.agentVoterId);
  const agentSuspects = room.players.filter(
    (p) => p.teamId === mrTeam?.id && p.id !== round.mindReaderPlayerId,
  );
  const revealedAgent = voteResult ? room.players.find((p) => p.id === voteResult.agentPlayerId) : null;

  return (
    <>
      <Confetti count={CONFETTI_BY_RING[result.ringLabel]} />
      <Scoreboard teams={room.teams} />
      <div className="card">
        {iAmOppTeam ? (
          <div className="result-points">
            <div className="ring-name">
              {round.opposingGuessSide
                ? `${round.opposingGuessSide === 'left' ? '⬅️ SOL' : 'SAĞ ➡️'} dediniz`
                : 'Bonus tahmin yapılmadı'}
            </div>
            <div className={`pts ${oppAward?.points ? 'inner' : 'miss'}`}>+{oppAward?.points ?? 0}</div>
            <div className="muted">{oppTeam?.name} — bonus tahmin puanınız</div>
            {result.opposingGuessCorrect === true && (
              <div className="muted">✅ İbrenin hedefe göre yönünü doğru bildiniz!</div>
            )}
            {result.opposingGuessCorrect === false && (
              <div className="muted">❌ Yön yanlıştı — bu tur bonus puan yok</div>
            )}
            <div className="muted" style={{ marginTop: 8 }}>
              🧠 {mrTeam?.name} ipucu turunda <strong>+{mrAward?.points ?? 0}</strong> aldı.
            </div>
          </div>
        ) : (
          <div className="result-points">
            <div className="ring-name">{RING_NAMES[result.ringLabel]}</div>
            <div className={`pts ${result.ringLabel}`}>+{mrAward?.points ?? 0}</div>
            <div className="muted">🧠 {mrTeam?.name} — ipucu turu puanınız</div>
            {result.timeDecayApplied && <div className="timer-decay-note">⏱️ Geç kilitlendi — puan tavanı düştü</div>}
            {result.streakBonus.length > 0 && (
              <div className="muted">🔥 Seri bonusu dahil: +{result.streakBonus[0].points}</div>
            )}
            {oppAward && oppAward.points > 0 && (
              <div className="muted" style={{ marginTop: 8 }}>
                🎯 {oppTeam?.name} bonus tahminini tutturup <strong>+{oppAward.points}</strong> aldı.
              </div>
            )}
          </div>
        )}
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
        <p className="muted" style={{ textAlign: 'center', marginTop: 18 }}>
          Gizli hedef: <strong>{result.hiddenTarget}</strong> · Kilitlenen: <strong>{result.lockedNeedlePosition}</strong>
        </p>
        {result.wideRingsActive && (
          <p className="muted" style={{ textAlign: 'center' }}>🟢 Geniş Halka oynandı — halkalar genişledi.</p>
        )}
        {result.sabotageOffset !== 0 && (
          <p className="muted" style={{ textAlign: 'center' }}>
            🌀 Sabotaj! İbre {result.sabotageOffset > 0 ? 'sağa' : 'sola'} {Math.abs(result.sabotageOffset)} birim kaydırıldı.
          </p>
        )}
      </div>
      {voting && (
        <div className="card">
          <h2>🕵️ Ajanı Yakala!</h2>
          <p className="muted" style={{ marginBottom: 10 }}>
            Ajan, {mrTeam?.name} içinde ve gizli hedefi biliyordu. Rakip takım tartışsın; oyu{' '}
            <strong><Avatar id={voter?.avatar} size={18} /> {voter?.displayName}</strong> kullanacak.
          </p>
          {iAmVoter ? (
            myVote ? (
              <div className="waiting-pulse">
                <span className="dot">🗳️</span>
                <div>Suçlamanı yaptın — sonuç açıklanıyor…</div>
              </div>
            ) : (
              <div className="vote-grid">
                {agentSuspects.map((p) => (
                  <button
                    key={p.id}
                    className="vote-option"
                    onClick={() => {
                      setMyVote(p.id);
                      game.actions.submitAgentVote(p.id);
                    }}
                  >
                    <Avatar id={p.avatar} size={22} />
                    {p.displayName}
                  </button>
                ))}
              </div>
            )
          ) : (
            <div className="waiting-pulse">
              <span className="dot">🗳️</span>
              <div>{voter?.displayName} takımı adına oy kullanacak…</div>
            </div>
          )}
        </div>
      )}
      {!voting && room.settings.agentRoleEnabled && (
        <div className="agent-reveal">
          {voteResult ? (
            <div>
              <div>
                🕵️ Ajan: <strong><Avatar id={revealedAgent?.avatar} size={18} /> {revealedAgent?.displayName}</strong> idi!
              </div>
              <div className="agent-vote-outcome">
                {voteResult.correct
                  ? `✅ ${voter?.displayName} ajanı buldu! Rakip takıma +1, ${mrTeam?.name} takımına −1.`
                  : voteResult.suspectId
                    ? `❌ ${voter?.displayName} yanıldı — ajan sıyrıldı.`
                    : '❌ Oy kullanılmadı — ajan sıyrıldı.'}
              </div>
            </div>
          ) : (
            <>🚨 Bu turda ajan çıkmadı.</>
          )}
        </div>
      )}
      {!voting &&
        (me?.isHost ? (
          <button className="btn" onClick={game.actions.nextRound}>
            {round.roundNumber >= room.totalRounds ? 'SONUÇLARI GÖSTER 🏁' : 'SIRADAKİ TUR ▶️'}
          </button>
        ) : (
          <div className="card waiting-pulse">
            <span className="dot">🎉</span>
            <div>Oda sahibi sıradaki turu başlatacak…</div>
          </div>
        ))}
    </>
  );
}

// ---- game over ----

function SoloGameOverScreen({ game, room }: { game: GameClient; room: ClientRoomState }) {
  const me = useMe(game);
  const sorted = [...room.players].sort((a, b) => b.score - a.score);
  const isTie = sorted.length > 1 && sorted[0].score === sorted[1].score;

  return (
    <>
      <Confetti count={140} />
      <div className="card" style={{ textAlign: 'center' }}>
        <h2>🏆 Oyun Bitti!</h2>
        <p className="muted">
          {isTie ? 'Berabere! 🤝' : <><Avatar id={sorted[0]?.avatar} size={20} /> {sorted[0]?.displayName} kazandı!</>}
        </p>
      </div>
      <div className="final-standings">
        {sorted.map((p, i) => (
          <div key={p.id} className={`final-team${i === 0 && !isTie ? ' winner' : ''}`}>
            <span>
              {i === 0 && !isTie ? '👑 ' : `${i + 1}. `}
              <Avatar id={p.avatar} size={20} /> {p.displayName}
              {p.id === game.playerId ? ' (sen)' : ''}
            </span>
            <span className="pts">{p.score}</span>
          </div>
        ))}
      </div>
      {me?.isHost ? (
        <button className="btn green" onClick={game.actions.playAgain}>
          TEKRAR OYNA 🔄
        </button>
      ) : (
        <div className="card waiting-pulse">
          <span className="dot">🎈</span>
          <div>Oda sahibi yeni oyun başlatabilir…</div>
        </div>
      )}
      <button className="btn ghost small" style={{ alignSelf: 'center' }} onClick={game.actions.leaveRoom}>
        {me?.isHost ? '🚪 Odayı Kapat ve Çık' : '🚪 Odadan Çık'}
      </button>
    </>
  );
}

function GameOverScreen({ game, room }: { game: GameClient; room: ClientRoomState }) {
  const me = useMe(game);
  const sorted = [...room.teams].sort((a, b) => b.score - a.score);
  const isTie = sorted.length > 1 && sorted[0].score === sorted[1].score;

  return (
    <>
      <Confetti count={140} />
      <div className="card" style={{ textAlign: 'center' }}>
        <h2>🏆 Oyun Bitti!</h2>
        <p className="muted">{isTie ? 'Berabere! Dostluk kazandı 🤝' : `${sorted[0].name} kazandı!`}</p>
      </div>
      <div className="final-standings">
        {sorted.map((t, i) => (
          <div key={t.id} className={`final-team team-score ${t.id}${i === 0 && !isTie ? ' winner' : ''}`}>
            <span>
              {i === 0 && !isTie ? '👑 ' : ''}
              {t.name}
            </span>
            <span className="pts">{t.score}</span>
          </div>
        ))}
      </div>
      {me?.isHost ? (
        <button className="btn green" onClick={game.actions.playAgain}>
          TEKRAR OYNA 🔄
        </button>
      ) : (
        <div className="card waiting-pulse">
          <span className="dot">🎈</span>
          <div>Oda sahibi yeni oyun başlatabilir…</div>
        </div>
      )}
      <button className="btn ghost small" style={{ alignSelf: 'center' }} onClick={game.actions.leaveRoom}>
        {me?.isHost ? '🚪 Odayı Kapat ve Çık' : '🚪 Odadan Çık'}
      </button>
    </>
  );
}
