import { randomUUID, randomInt, randomBytes } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import {
  AVATARS,
  DEFAULT_SETTINGS,
  EVENTS,
  FREEZE_SECONDS,
  SABOTAGE_SHIFT,
  GAME_LIMITS,
  JOKER_CARDS,
  JOKER_CARD_IDS,
  computeRoundScore,
  ringForDistance,
  pointsForRing,
  type ChatMessageReceivedPayload,
  type ClientRound,
  type ClientRoomState,
  type ConceptCard,
  type CreateRoomPayload,
  type JoinRoomPayload,
  type JokerCardId,
  type LeaveRoomPayload,
  type Player,
  type RejoinRoomPayload,
  type RoomSettings,
  type RoomState,
  type Round,
  type RoundResultPayload,
  type ScoreAward,
  type SendChatMessagePayload,
  type SkipRoundPayload,
  type SoloPlayerResult,
  type AgentVoteResultPayload,
  type SubmitCluePayload,
  type SubmitGuessPayload,
  type SubmitAgentVotePayload,
  type SwitchTeamPayload,
  type UpdateSettingsPayload,
  type SubmitOpposingGuessPayload,
  type UseJokerCardPayload,
  type MoveNeedlePayload,
} from '@needle/shared';
import { getEnabledConcepts, recordMatch } from './db';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L
const INTRO_MS = Number(process.env.NEEDLE_INTRO_MS) || 5000; // role reveal + wheel animation window
const OPPOSING_GUESS_TIMEOUT_MS = Number(process.env.NEEDLE_OPPOSING_GUESS_MS) || 25_000;
// a Mind Reader who never submits a clue must not stall the game forever
const CLUE_TIMEOUT_MS = Number(process.env.NEEDLE_CLUE_TIMEOUT_MS) || 90_000;
const AGENT_VOTE_TIMEOUT_MS = Number(process.env.NEEDLE_AGENT_VOTE_MS) || 30_000;
const EMPTY_ROOM_TTL_MS = 5 * 60_000;
// lobby drops keep the seat briefly so a page refresh can reclaim it
const LOBBY_GRACE_MS = Number(process.env.NEEDLE_LOBBY_GRACE_MS) || 30_000;

interface ServerRoom {
  state: RoomState;
  deck: ConceptCard[];
  mindReaderOrder: string[];
  /** playerId -> live socket id */
  sockets: Map<string, string>;
  phaseTimer: ReturnType<typeof setTimeout> | null;
  cleanupTimer: ReturnType<typeof setTimeout> | null;
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 0 = auto (one round per player); otherwise clamp to 1..maxRoundCount */
function clampRoundCount(value: unknown, fallback: number): number {
  const n = Number(value ?? fallback);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(GAME_LIMITS.maxRoundCount, Math.max(1, Math.round(n)));
}

/**
 * Security boundary (§6): strip hiddenTarget and agentPlayerId from everything
 * that goes over the wire. They only ever travel via the private
 * your_hidden_target / your_role events and the post-lock round_result reveal.
 */
function sanitizeRound(round: Round | null): ClientRound | null {
  if (!round) return null;
  const { hiddenTarget: _t, agentPlayerId: _a, guesses, ...safe } = round;
  // expose only WHO has locked a solo guess, never the positions (pre-reveal privacy)
  return { ...safe, lockedGuesserIds: guesses.map((g) => g.playerId) };
}

function sanitizeState(state: RoomState): ClientRoomState {
  return {
    ...state,
    currentRound: sanitizeRound(state.currentRound),
    roundHistory: state.roundHistory.map((r) => sanitizeRound(r)!),
  };
}

export class GameServer {
  private rooms = new Map<string, ServerRoom>();

  constructor(private io: Server) {}

  attach(socket: Socket): void {
    socket.on(EVENTS.CREATE_ROOM, (p: CreateRoomPayload) => this.guard(socket, () => this.createRoom(socket, p)));
    socket.on(EVENTS.JOIN_ROOM, (p: JoinRoomPayload) => this.guard(socket, () => this.joinRoom(socket, p)));
    socket.on(EVENTS.REJOIN_ROOM, (p: RejoinRoomPayload) => this.guard(socket, () => this.rejoinRoom(socket, p)));
    socket.on(EVENTS.LEAVE_ROOM, (_p: LeaveRoomPayload) => this.guard(socket, () => this.leaveRoom(socket)));
    socket.on(EVENTS.START_GAME, () => this.guard(socket, () => this.startGame(socket)));
    socket.on(EVENTS.SUBMIT_CLUE, (p: SubmitCluePayload) => this.guard(socket, () => this.submitClue(socket, p)));
    socket.on(EVENTS.MOVE_NEEDLE, (p: MoveNeedlePayload) => this.guard(socket, () => this.moveNeedle(socket, p)));
    socket.on(EVENTS.LOCK_NEEDLE, () => this.guard(socket, () => this.lockNeedle(socket)));
    socket.on(EVENTS.SUBMIT_GUESS, (p: SubmitGuessPayload) => this.guard(socket, () => this.submitGuess(socket, p)));
    socket.on(EVENTS.SUBMIT_OPPOSING_GUESS, (p: SubmitOpposingGuessPayload) => this.guard(socket, () => this.submitOpposingGuess(socket, p)));
    socket.on(EVENTS.USE_JOKER_CARD, (p: UseJokerCardPayload) => this.guard(socket, () => this.useJokerCard(socket, p)));
    socket.on(EVENTS.SEND_CHAT_MESSAGE, (p: SendChatMessagePayload) => this.guard(socket, () => this.sendChat(socket, p)));
    socket.on(EVENTS.SUBMIT_AGENT_VOTE, (p: SubmitAgentVotePayload) => this.guard(socket, () => this.submitAgentVote(socket, p)));
    socket.on(EVENTS.NEXT_ROUND, () => this.guard(socket, () => this.nextRound(socket)));
    socket.on(EVENTS.PLAY_AGAIN, () => this.guard(socket, () => this.playAgain(socket)));
    socket.on(EVENTS.UPDATE_SETTINGS, (p: UpdateSettingsPayload) => this.guard(socket, () => this.updateSettings(socket, p)));
    socket.on(EVENTS.SKIP_ROUND, (_p: SkipRoundPayload) => this.guard(socket, () => this.skipRound(socket)));
    socket.on(EVENTS.SWITCH_TEAM, (p: SwitchTeamPayload) => this.guard(socket, () => this.switchTeam(socket, p)));
    socket.on('disconnect', () => this.onDisconnect(socket));
  }

  private guard(socket: Socket, fn: () => void): void {
    try {
      fn();
    } catch (err) {
      console.error('handler error', err);
      this.error(socket, 'internal', 'Beklenmeyen bir hata oluştu.');
    }
  }

  private error(socket: Socket, code: string, message: string): void {
    socket.emit(EVENTS.ERROR, { code, message });
  }

  private broadcastState(room: ServerRoom): void {
    this.io.to(room.state.roomCode).emit(EVENTS.ROOM_STATE_UPDATE, { roomState: sanitizeState(room.state) });
  }

  private systemChat(room: ServerRoom, message: string): void {
    const payload: ChatMessageReceivedPayload = {
      playerId: 'system',
      displayName: '⚡ Oyun',
      message,
      timestamp: Date.now(),
    };
    this.io.to(room.state.roomCode).emit(EVENTS.CHAT_MESSAGE_RECEIVED, payload);
  }

  // ---- lookup helpers ----

  private roomOf(socket: Socket): ServerRoom | null {
    const code: string | undefined = socket.data.roomCode;
    return (code && this.rooms.get(code)) || null;
  }

  private playerOf(socket: Socket, room: ServerRoom): Player | null {
    return room.state.players.find((p) => p.id === socket.data.playerId) ?? null;
  }

  private socketOf(room: ServerRoom, playerId: string): Socket | null {
    const sid = room.sockets.get(playerId);
    return sid ? (this.io.sockets.sockets.get(sid) ?? null) : null;
  }

  private teamOf(room: ServerRoom, player: Player) {
    return room.state.teams.find((t) => t.id === player.teamId) ?? null;
  }

  private clearPhaseTimer(room: ServerRoom): void {
    if (room.phaseTimer) {
      clearTimeout(room.phaseTimer);
      room.phaseTimer = null;
    }
  }

  // ---- room lifecycle ----

  private sanitizeSettings(s: Partial<RoomSettings> | undefined, base: RoomSettings): RoomSettings {
    return {
      agentRoleEnabled: typeof s?.agentRoleEnabled === 'boolean' ? s.agentRoleEnabled : base.agentRoleEnabled,
      jokerCardsEnabled: typeof s?.jokerCardsEnabled === 'boolean' ? s.jokerCardsEnabled : base.jokerCardsEnabled,
      roundTimeSeconds: Math.min(300, Math.max(20, Number(s?.roundTimeSeconds ?? base.roundTimeSeconds) || base.roundTimeSeconds)),
      targetRangeMin: Math.min(45, Math.max(0, Number(s?.targetRangeMin ?? base.targetRangeMin))),
      targetRangeMax: Math.max(55, Math.min(100, Number(s?.targetRangeMax ?? base.targetRangeMax))),
      teamAssignment: s?.teamAssignment === 'manual' || s?.teamAssignment === 'random' ? s.teamAssignment : base.teamAssignment,
      targetMode: s?.targetMode === 'manual' || s?.targetMode === 'auto' ? s.targetMode : base.targetMode,
      gameMode: s?.gameMode === 'solo' || s?.gameMode === 'teams' ? s.gameMode : base.gameMode,
      roundCount: clampRoundCount(s?.roundCount, base.roundCount),
      categories: Array.isArray(s?.categories)
        ? Array.from(new Set(s.categories.filter((c): c is string => typeof c === 'string' && c.trim().length > 0))).slice(0, 50)
        : [...base.categories],
    };
  }

  private sanitizeAvatar(avatar: string | undefined): string | null {
    return avatar && AVATARS.includes(avatar) ? avatar : null;
  }

  private createRoom(socket: Socket, payload: CreateRoomPayload): void {
    // logged-in users always play under their account identity; guests type a name
    const userId: number | null = socket.data.userId ?? null;
    const name = userId
      ? (socket.data.accountName as string)
      : (payload?.hostDisplayName ?? '').trim().slice(0, GAME_LIMITS.maxDisplayNameLength);
    if (!name) return this.error(socket, 'invalid_name', 'Bir isim girmelisin.');

    let roomCode = '';
    do {
      roomCode = Array.from({ length: GAME_LIMITS.roomCodeLength }, () =>
        ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)],
      ).join('');
    } while (this.rooms.has(roomCode));

    const settings = this.sanitizeSettings(payload?.settings, { ...DEFAULT_SETTINGS });

    const host: Player = {
      id: randomUUID(),
      displayName: name,
      isHost: true,
      teamId: 'team_red',
      connected: true,
      avatar: userId ? (socket.data.accountAvatar as string) : this.sanitizeAvatar(payload?.avatar) ?? AVATARS[0],
      score: 0,
      userId,
    };

    const room: ServerRoom = {
      state: {
        roomCode,
        status: 'lobby',
        settings,
        players: [host],
        teams: [
          { id: 'team_red', name: 'Kırmızı Takım', score: 0, streak: 0 },
          { id: 'team_blue', name: 'Mavi Takım', score: 0, streak: 0 },
        ],
        currentRound: null,
        roundHistory: [],
        totalRounds: 0,
      },
      deck: shuffle(getEnabledConcepts(settings.categories)),
      mindReaderOrder: [],
      sockets: new Map([[host.id, socket.id]]),
      phaseTimer: null,
      cleanupTimer: null,
    };
    this.rooms.set(roomCode, room);

    socket.data.roomCode = roomCode;
    socket.data.playerId = host.id;
    socket.join(roomCode);

    socket.emit(EVENTS.ROOM_CREATED, { roomCode, playerId: host.id, roomState: sanitizeState(room.state) });
  }

  private joinRoom(socket: Socket, payload: JoinRoomPayload): void {
    const roomCode = (payload?.roomCode ?? '').trim().toUpperCase();
    const userId: number | null = socket.data.userId ?? null;
    const name = userId
      ? (socket.data.accountName as string)
      : (payload?.displayName ?? '').trim().slice(0, GAME_LIMITS.maxDisplayNameLength);
    const room = this.rooms.get(roomCode);

    if (!room) return this.error(socket, 'room_not_found', 'Bu kodla bir oda bulunamadı.');
    if (!name) return this.error(socket, 'invalid_name', 'Bir isim girmelisin.');
    if (room.state.status !== 'lobby') return this.error(socket, 'game_in_progress', 'Oyun çoktan başladı.');
    if (room.state.players.length >= GAME_LIMITS.maxPlayers) return this.error(socket, 'room_full', 'Oda dolu.');
    if (room.state.players.some((p) => p.displayName.toLowerCase() === name.toLowerCase()))
      return this.error(socket, 'name_taken', 'Bu isim odada zaten var.');

    // random-but-balanced: pick randomly among the teams with the fewest players
    const counts = room.state.teams.map((t) => ({
      id: t.id,
      n: room.state.players.filter((p) => p.teamId === t.id).length,
    }));
    const fewest = Math.min(...counts.map((c) => c.n));
    const candidates = counts.filter((c) => c.n === fewest);
    const assignedTeamId = candidates[randomInt(candidates.length)].id;

    const usedAvatars = new Set(room.state.players.map((p) => p.avatar));
    const avatar = userId
      ? (socket.data.accountAvatar as string)
      : this.sanitizeAvatar(payload?.avatar) ??
        AVATARS.find((a) => !usedAvatars.has(a)) ??
        AVATARS[randomInt(AVATARS.length)];

    const player: Player = {
      id: randomUUID(),
      displayName: name,
      isHost: false,
      teamId: assignedTeamId,
      connected: true,
      avatar,
      score: 0,
      userId,
    };
    room.state.players.push(player);
    room.sockets.set(player.id, socket.id);

    if (room.cleanupTimer) {
      clearTimeout(room.cleanupTimer);
      room.cleanupTimer = null;
    }

    socket.data.roomCode = roomCode;
    socket.data.playerId = player.id;
    socket.join(roomCode);

    socket.emit(EVENTS.ROOM_JOINED, { roomCode, playerId: player.id, roomState: sanitizeState(room.state) });
    this.broadcastState(room);
  }

  /** Reattach a dropped player's new socket to their existing seat mid-game. */
  private rejoinRoom(socket: Socket, payload: RejoinRoomPayload): void {
    const roomCode = (payload?.roomCode ?? '').trim().toUpperCase();
    const room = this.rooms.get(roomCode);
    if (!room) return this.error(socket, 'room_not_found', 'Oda artık mevcut değil.');

    const player = room.state.players.find((p) => p.id === payload?.playerId);
    if (!player) return this.error(socket, 'player_not_found', 'Bu odada böyle bir oyuncu yok.');

    // replace any stale socket still mapped to this player (e.g. zombie connection)
    const oldSid = room.sockets.get(player.id);
    if (oldSid && oldSid !== socket.id) {
      this.io.sockets.sockets.get(oldSid)?.disconnect(true);
    }
    room.sockets.set(player.id, socket.id);
    player.connected = true;
    if (room.cleanupTimer) {
      clearTimeout(room.cleanupTimer);
      room.cleanupTimer = null;
    }

    socket.data.roomCode = roomCode;
    socket.data.playerId = player.id;
    socket.join(roomCode);

    socket.emit(EVENTS.ROOM_JOINED, { roomCode, playerId: player.id, roomState: sanitizeState(room.state) });

    // re-deliver the private per-round payloads the fresh socket missed (§6-safe: targeted only)
    const round = room.state.currentRound;
    if (round && room.state.status !== 'reveal_phase' && room.state.status !== 'game_over') {
      // manual/solo: the clue giver hasn't chosen a target until they've submitted, so
      // don't leak the rolled placeholder before it is actually placed
      const manual = room.state.settings.targetMode === 'manual' || room.state.settings.gameMode === 'solo';
      const targetKnown = !manual || round.clueText !== null;
      if (player.id === round.mindReaderPlayerId) {
        if (targetKnown) socket.emit(EVENTS.YOUR_HIDDEN_TARGET, { hiddenTarget: round.hiddenTarget });
      } else {
        const isAgent = player.id === round.agentPlayerId;
        socket.emit(EVENTS.YOUR_ROLE, { role: isAgent ? 'agent' : 'player' });
        // the agent secretly knows the exact target, just like the Mind Reader
        if (isAgent && targetKnown) socket.emit(EVENTS.YOUR_HIDDEN_TARGET, { hiddenTarget: round.hiddenTarget });
      }
    }
    this.broadcastState(room);
  }

  private startGame(socket: Socket): void {
    const room = this.roomOf(socket);
    if (!room) return this.error(socket, 'no_room', 'Bir odada değilsin.');
    const player = this.playerOf(socket, room);
    if (!player?.isHost) return this.error(socket, 'not_host', 'Oyunu sadece oda sahibi başlatabilir.');
    if (room.state.status !== 'lobby') return this.error(socket, 'bad_phase', 'Oyun zaten başladı.');
    if (room.state.players.length < GAME_LIMITS.minPlayers)
      return this.error(socket, 'not_enough_players', `En az ${GAME_LIMITS.minPlayers} oyuncu gerekli.`);
    // the agent must hide among ≥2 teammates and needs an opposing team to hunt them
    if (
      room.state.settings.gameMode === 'teams' &&
      room.state.settings.agentRoleEnabled &&
      room.state.players.length < GAME_LIMITS.agentMinPlayers
    )
      return this.error(
        socket,
        'agent_needs_players',
        `Ajan rolü için en az ${GAME_LIMITS.agentMinPlayers} oyuncu gerekli (ya da ajanı kapat).`,
      );
    // team mode needs both sides populated; solo mode has no teams so this check is skipped
    if (room.state.settings.gameMode === 'teams') {
      const emptyTeam = room.state.teams.find((t) => !room.state.players.some((p) => p.teamId === t.id));
      if (emptyTeam) return this.error(socket, 'empty_team', `Her takımda en az bir oyuncu olmalı (${emptyTeam.name} boş).`);
    }

    room.mindReaderOrder = shuffle(room.state.players.map((p) => p.id));
    // custom round count if the host set one; otherwise one round per player (everyone is MR once)
    room.state.totalRounds =
      room.state.settings.roundCount > 0 ? room.state.settings.roundCount : room.state.players.length;
    this.startRound(room, 1);
  }

  private startRound(room: ServerRoom, roundNumber: number): void {
    this.clearPhaseTimer(room);
    if (room.state.currentRound) room.state.roundHistory.push(room.state.currentRound);

    if (room.deck.length === 0) room.deck = shuffle(getEnabledConcepts(room.state.settings.categories));
    const concept = room.deck.pop()!;

    const { targetRangeMin: min, targetRangeMax: max } = room.state.settings;
    const hiddenTarget = min + randomInt(max - min + 1);

    const solo = room.state.settings.gameMode === 'solo';
    const mindReaderPlayerId = room.mindReaderOrder[(roundNumber - 1) % room.mindReaderOrder.length];
    const mrTeamId = room.state.players.find((p) => p.id === mindReaderPlayerId)?.teamId ?? null;
    const guessers = room.state.players.filter((p) => p.id !== mindReaderPlayerId);
    // solo mode has no teams, so no agent and no joker cards (both are team mechanics).
    // The agent is a hidden helper on the Mind Reader's OWN team; the opposing team later
    // gets a single random voter to unmask them.
    let agentPlayerId: string | null = null;
    let agentVoterId: string | null = null;
    if (room.state.settings.agentRoleEnabled && !solo) {
      const agentCandidates = guessers.filter((p) => p.teamId === mrTeamId);
      if (agentCandidates.length > 0) {
        agentPlayerId = agentCandidates[randomInt(agentCandidates.length)].id;
        const opposingVoters = room.state.players.filter((p) => p.teamId && p.teamId !== mrTeamId && p.connected);
        agentVoterId = opposingVoters.length > 0 ? opposingVoters[randomInt(opposingVoters.length)].id : null;
      }
    }

    const round: Round = {
      roundNumber,
      conceptLeftLabel: concept.left,
      conceptRightLabel: concept.right,
      hiddenTarget,
      mindReaderPlayerId,
      agentPlayerId,
      agentVoterId,
      clueText: null,
      introDeadlineAt: Date.now() + INTRO_MS,
      clueDeadlineAt: null,
      maxClues: 1,
      sabotageOffset: 0,
      needlePosition: 50,
      lockedNeedlePosition: null,
      opposingGuessSide: null,
      activeJokerCards: [],
      scoreAwarded: [],
      guesses: [],
      startedAt: 0,
      deadlineAt: null,
    };

    // Joker wheel: server picks the result now, clients replay the same seeded spin (§2.6).
    // Each team only draws cards it can actually use: the Mind Reader's (guessing) team
    // gets 'mind_reader' cards, the watching team gets 'opposing' cards — no dead cards.
    const wheelSpins: { memberId: string; teamId: string; cardId: JokerCardId; animationSeed: string }[] = [];
    if (room.state.settings.jokerCardsEnabled && !solo) {
      for (const team of room.state.teams) {
        const members = room.state.players.filter((p) => p.teamId === team.id);
        if (members.length === 0) continue;
        const side = team.id === mrTeamId ? 'mind_reader' : 'opposing';
        const pool = JOKER_CARD_IDS.filter((c) => JOKER_CARDS[c].side === side);
        const cardId: JokerCardId = pool[randomInt(pool.length)];
        round.activeJokerCards.push({ teamId: team.id, cardId, used: false });
        const animationSeed = randomBytes(8).toString('hex');
        for (const member of members) wheelSpins.push({ memberId: member.id, teamId: team.id, cardId, animationSeed });
      }
    }

    room.state.currentRound = round;
    room.state.status = 'round_intro';

    this.io.to(room.state.roomCode).emit(EVENTS.ROUND_STARTED, {
      roundNumber,
      conceptLeftLabel: concept.left,
      conceptRightLabel: concept.right,
      mindReaderPlayerId,
    });

    // wheel results must go out AFTER ROUND_STARTED: clients wipe per-round state
    // (including the wheel) when the round starts, so the reverse order eats the spin
    for (const spin of wheelSpins) {
      this.socketOf(room, spin.memberId)?.emit(EVENTS.WHEEL_SPIN_RESULT, {
        teamId: spin.teamId,
        cardId: spin.cardId,
        animationSeed: spin.animationSeed,
      });
    }

    // Private payloads — targeted sockets only, never the room broadcast (§6).
    // In manual target mode the Mind Reader will place the target with their clue,
    // so the rolled placeholder is never revealed to anyone.
    // solo mode always has the clue giver place the target, so treat it like manual
    if (room.state.settings.targetMode === 'auto' && !solo) {
      this.socketOf(room, mindReaderPlayerId)?.emit(EVENTS.YOUR_HIDDEN_TARGET, { hiddenTarget });
      // the agent secretly learns the exact target too (their whole advantage)
      if (agentPlayerId) this.socketOf(room, agentPlayerId)?.emit(EVENTS.YOUR_HIDDEN_TARGET, { hiddenTarget });
    }
    for (const guesser of guessers) {
      this.socketOf(room, guesser.id)?.emit(EVENTS.YOUR_ROLE, {
        role: guesser.id === agentPlayerId ? 'agent' : 'player',
      });
    }

    this.broadcastState(room);

    room.phaseTimer = setTimeout(() => {
      if (room.state.currentRound !== round || room.state.status !== 'round_intro') return;
      room.state.status = 'clue_phase';
      round.clueDeadlineAt = Date.now() + CLUE_TIMEOUT_MS; // drives the clue-phase countdown
      this.broadcastState(room);
      // if the Mind Reader never delivers a clue, skip the round instead of stalling
      room.phaseTimer = setTimeout(() => {
        if (room.state.currentRound === round && room.state.status === 'clue_phase' && round.clueText === null) {
          this.doSkipRound(room, 'İpucu gelmedi, tur atlandı.');
        }
      }, CLUE_TIMEOUT_MS);
    }, INTRO_MS);
  }

  // ---- round flow ----

  private submitClue(socket: Socket, payload: SubmitCluePayload): void {
    const room = this.roomOf(socket);
    const round = room?.state.currentRound;
    if (!room || !round) return this.error(socket, 'no_round', 'Aktif bir tur yok.');
    if (socket.data.playerId !== round.mindReaderPlayerId)
      return this.error(socket, 'not_mind_reader', 'İpucunu sadece Akıl Okuyucu verebilir.');

    const clue = (payload?.clueText ?? '').trim().slice(0, GAME_LIMITS.maxClueLength);
    if (!clue) return this.error(socket, 'invalid_clue', 'İpucu boş olamaz.');

    if (room.state.status === 'clue_phase' || (room.state.status === 'round_intro' && round.clueText === null)) {
      // manual target mode (and solo, which always is): the Mind Reader places the hidden target with the clue
      if (room.state.settings.targetMode === 'manual' || room.state.settings.gameMode === 'solo') {
        const t = Math.round(Number(payload?.targetPosition));
        if (!Number.isFinite(t))
          return this.error(socket, 'target_required', 'Hedef konumunu da kadranda seçmelisin.');
        // the clue giver may place the target anywhere on the dial, edges included (0–100);
        // targetRangeMin/Max only constrains the auto (random) target in startRound
        round.hiddenTarget = Math.min(100, Math.max(0, t));
        // let the Mind Reader's screen show the (possibly clamped) final target
        this.socketOf(room, round.mindReaderPlayerId)?.emit(EVENTS.YOUR_HIDDEN_TARGET, {
          hiddenTarget: round.hiddenTarget,
        });
        // the agent learns the hand-placed target now too
        if (round.agentPlayerId)
          this.socketOf(room, round.agentPlayerId)?.emit(EVENTS.YOUR_HIDDEN_TARGET, {
            hiddenTarget: round.hiddenTarget,
          });
      }
      // first clue starts the guessing phase and its timer
      round.clueText = clue;
      round.clueDeadlineAt = null; // clue is in; the clue-phase countdown is over
      round.startedAt = Date.now();
      round.deadlineAt = round.startedAt + room.state.settings.roundTimeSeconds * 1000;
      room.state.status = 'guessing_phase';
      this.clearPhaseTimer(room);
      this.armAutoLock(room, round);
    } else if (
      room.state.status === 'guessing_phase' &&
      round.lockedNeedlePosition === null &&
      round.maxClues > 1 &&
      round.clueText !== null &&
      round.clueText.split(' • ').length < round.maxClues
    ) {
      round.clueText = `${round.clueText} • ${clue}`; // Double Clue second word
    } else {
      return this.error(socket, 'bad_phase', 'Şu anda ipucu veremezsin.');
    }

    this.io.to(room.state.roomCode).emit(EVENTS.CLUE_REVEALED, { clueText: round.clueText });
    this.broadcastState(room);
  }

  private armAutoLock(room: ServerRoom, round: Round): void {
    this.clearPhaseTimer(room);
    if (!round.deadlineAt) return;
    const solo = room.state.settings.gameMode === 'solo';
    room.phaseTimer = setTimeout(() => {
      if (room.state.currentRound !== round || room.state.status !== 'guessing_phase') return;
      if (solo) {
        this.finalizeSoloRound(room, round); // deadline hit — score whatever guesses came in
      } else if (round.lockedNeedlePosition === null) {
        this.doLock(room, round);
      }
    }, Math.max(0, round.deadlineAt - Date.now()));
  }

  /**
   * Only the Mind Reader's teammates guess (classic Wavelength) — the opposing
   * team watches and makes the left/right bonus call. If the Mind Reader has no
   * connected teammate (e.g. a 2v1 split), everyone else guesses as a fallback.
   */
  private mayHandleNeedle(room: ServerRoom, round: Round, playerId: string): boolean {
    if (playerId === round.mindReaderPlayerId) return false; // Mind Reader never touches the needle
    const mindReader = room.state.players.find((p) => p.id === round.mindReaderPlayerId);
    const teammates = room.state.players.filter(
      (p) => p.teamId === mindReader?.teamId && p.id !== mindReader?.id && p.connected,
    );
    if (teammates.length === 0) return true;
    const player = room.state.players.find((p) => p.id === playerId);
    return player?.teamId === mindReader?.teamId;
  }

  private moveNeedle(socket: Socket, payload: MoveNeedlePayload): void {
    const room = this.roomOf(socket);
    const round = room?.state.currentRound;
    if (!room || !round || room.state.status !== 'guessing_phase' || round.lockedNeedlePosition !== null) return;
    if (room.state.settings.gameMode === 'solo') return; // solo dials are private and client-side only
    if (!this.mayHandleNeedle(room, round, socket.data.playerId))
      return this.error(socket, 'wrong_team', 'İbreyi sadece Akıl Okuyucu’nun takımı oynatabilir.');

    const pos = Math.round(Number(payload?.newPosition));
    if (!Number.isFinite(pos)) return;
    round.needlePosition = Math.min(100, Math.max(0, pos));
    // high-frequency: broadcast the light event only, not the full state
    socket.to(room.state.roomCode).emit(EVENTS.NEEDLE_MOVED, { newPosition: round.needlePosition });
  }

  private lockNeedle(socket: Socket): void {
    const room = this.roomOf(socket);
    const round = room?.state.currentRound;
    if (!room || !round || room.state.status !== 'guessing_phase' || round.lockedNeedlePosition !== null)
      return this.error(socket, 'bad_phase', 'Şu anda kilitleyemezsin.');
    if (room.state.settings.gameMode === 'solo')
      return this.error(socket, 'bad_mode', 'Bu modda herkes kendi tahminini kilitler.');
    if (!this.mayHandleNeedle(room, round, socket.data.playerId))
      return this.error(socket, 'wrong_team', 'İbreyi sadece Akıl Okuyucu’nun takımı kilitleyebilir.');
    this.doLock(room, round);
  }

  /** Solo mode: a guesser locks their own personal guess. Finalizes once everyone has. */
  private submitGuess(socket: Socket, payload: SubmitGuessPayload): void {
    const room = this.roomOf(socket);
    const round = room?.state.currentRound;
    if (!room || !round || room.state.status !== 'guessing_phase')
      return this.error(socket, 'bad_phase', 'Şu anda tahmin yapamazsın.');
    if (room.state.settings.gameMode !== 'solo')
      return this.error(socket, 'bad_mode', 'Bu oda takım modunda.');
    if (round.clueText === null) return this.error(socket, 'no_clue', 'Önce ipucu bekleniyor.');
    const player = this.playerOf(socket, room);
    if (!player) return this.error(socket, 'no_room', 'Bir odada değilsin.');
    if (player.id === round.mindReaderPlayerId)
      return this.error(socket, 'is_clue_giver', 'Kelimeyi veren tahmin yapmaz.');
    if (round.guesses.some((g) => g.playerId === player.id))
      return this.error(socket, 'already_guessed', 'Tahminini zaten kilitledin.');

    const pos = Math.round(Number(payload?.position));
    if (!Number.isFinite(pos)) return this.error(socket, 'invalid_guess', 'Geçersiz tahmin.');
    round.guesses.push({ playerId: player.id, position: Math.min(100, Math.max(0, pos)) });

    // finalize as soon as every connected guesser has locked in
    const pending = room.state.players.filter(
      (p) => p.connected && p.id !== round.mindReaderPlayerId && !round.guesses.some((g) => g.playerId === p.id),
    );
    if (pending.length === 0) {
      this.finalizeSoloRound(room, round);
    } else {
      this.broadcastState(room);
    }
  }

  private doLock(room: ServerRoom, round: Round): void {
    this.clearPhaseTimer(room);
    // "Sabotaj" joker: the opposing team's hidden ±10 shift lands on the final locked needle
    const raw = (round.needlePosition ?? 50) + round.sabotageOffset;
    round.lockedNeedlePosition = Math.min(100, Math.max(0, raw));

    const mindReader = room.state.players.find((p) => p.id === round.mindReaderPlayerId)!;
    const opposing = room.state.teams.find(
      (t) => t.id !== mindReader.teamId && room.state.players.some((p) => p.teamId === t.id && p.connected),
    );

    if (!opposing) {
      this.finalizeRound(room, round);
      return;
    }

    this.systemChat(room, `İbre ${round.lockedNeedlePosition} üzerinde kilitlendi! ${opposing.name}: gerçek hedef solda mı sağda mı?`);
    this.broadcastState(room);

    room.phaseTimer = setTimeout(() => {
      if (room.state.currentRound === round && room.state.status === 'guessing_phase') {
        this.finalizeRound(room, round); // opposing team stalled — resolve without the bonus guess
      }
    }, OPPOSING_GUESS_TIMEOUT_MS);
  }

  private submitOpposingGuess(socket: Socket, payload: SubmitOpposingGuessPayload): void {
    const room = this.roomOf(socket);
    const round = room?.state.currentRound;
    if (!room || !round || room.state.status !== 'guessing_phase' || round.lockedNeedlePosition === null)
      return this.error(socket, 'bad_phase', 'Bonus tahmin için doğru an değil.');
    if (room.state.settings.gameMode === 'solo')
      return this.error(socket, 'bad_mode', 'Bu modda bonus tahmin yok.');
    if (round.opposingGuessSide !== null) return this.error(socket, 'already_guessed', 'Bonus tahmin zaten yapıldı.');

    const player = this.playerOf(socket, room);
    const mindReader = room.state.players.find((p) => p.id === round.mindReaderPlayerId)!;
    if (!player || player.teamId === mindReader.teamId)
      return this.error(socket, 'wrong_team', 'Bonus tahmini sadece rakip takım yapabilir.');

    const side = payload?.side;
    if (side !== 'left' && side !== 'right') return this.error(socket, 'invalid_guess', 'Geçersiz tahmin.');

    round.opposingGuessSide = side;
    this.finalizeRound(room, round);
  }

  private finalizeRound(room: ServerRoom, round: Round): void {
    this.clearPhaseTimer(room);
    const locked = round.lockedNeedlePosition ?? 50;
    const mindReader = room.state.players.find((p) => p.id === round.mindReaderPlayerId)!;
    const mrTeam = room.state.teams.find((t) => t.id === mindReader.teamId)!;

    const doubleOrNothingActive = round.activeJokerCards.some(
      (j) => j.teamId === mrTeam.id && j.cardId === 'double_or_nothing' && j.used,
    );
    const wideRingsActive = round.activeJokerCards.some(
      (j) => j.teamId === mrTeam.id && j.cardId === 'wide_rings' && j.used,
    );

    const elapsedMs = Math.min(
      Math.max(0, Date.now() - round.startedAt),
      room.state.settings.roundTimeSeconds * 1000,
    );

    const score = computeRoundScore({
      hiddenTarget: round.hiddenTarget,
      lockedPosition: locked,
      elapsedMs,
      totalMs: room.state.settings.roundTimeSeconds * 1000,
      doubleOrNothingActive,
      wideRings: wideRingsActive,
      streakBefore: mrTeam.streak,
    });

    const awards: ScoreAward[] = [{ teamId: mrTeam.id, points: score.totalPoints }];
    const streakBonus: ScoreAward[] = score.streakBonus > 0 ? [{ teamId: mrTeam.id, points: score.streakBonus }] : [];

    let opposingGuessCorrect: boolean | null = null;
    if (round.opposingGuessSide !== null) {
      opposingGuessCorrect =
        (round.opposingGuessSide === 'left' && round.hiddenTarget < locked) ||
        (round.opposingGuessSide === 'right' && round.hiddenTarget > locked);
      if (opposingGuessCorrect) {
        const oppTeam = room.state.teams.find((t) => t.id !== mrTeam.id)!;
        // "Çifte Bahis" joker doubles the opposing team's bonus (2 instead of 1)
        const doubleBet = round.activeJokerCards.some(
          (j) => j.teamId === oppTeam.id && j.cardId === 'double_bet' && j.used,
        );
        awards.push({ teamId: oppTeam.id, points: doubleBet ? 2 : 1 });
      }
    }

    round.scoreAwarded = awards;
    mrTeam.streak = score.streakAfter;
    for (const award of awards) {
      const team = room.state.teams.find((t) => t.id === award.teamId)!;
      team.score += award.points;
    }

    // agent rounds: show the score but hold the identity back for the vote
    const votePending = round.agentPlayerId !== null && round.agentVoterId !== null;
    room.state.status = votePending ? 'agent_vote' : 'reveal_phase';

    const result: RoundResultPayload = {
      hiddenTarget: round.hiddenTarget,
      lockedNeedlePosition: locked,
      scoreAwarded: awards,
      agentVotePending: votePending,
      opposingGuessCorrect,
      timeDecayApplied: score.timeDecayApplied,
      streakBonus,
      ringLabel: score.ring,
      sabotageOffset: round.sabotageOffset,
      wideRingsActive,
    };
    this.io.to(room.state.roomCode).emit(EVENTS.ROUND_RESULT, result);
    this.broadcastState(room);

    if (votePending) {
      room.phaseTimer = setTimeout(() => {
        if (room.state.currentRound === round && room.state.status === 'agent_vote') {
          this.resolveAgentVote(room, round, null); // vote window closed with no accusation
        }
      }, AGENT_VOTE_TIMEOUT_MS);
    }
  }

  /**
   * Solo mode scoring: each guesser earns ring points by distance to the target;
   * the closest guesser(s) get 2×, and the clue giver earns the closest guesser's
   * (pre-double) ring value. No agent vote — straight to the reveal.
   */
  private finalizeSoloRound(room: ServerRoom, round: Round): void {
    this.clearPhaseTimer(room);
    const target = round.hiddenTarget;
    const guesserPlayers = room.state.players.filter((p) => p.id !== round.mindReaderPlayerId);
    const submitted = round.guesses;
    const minDist = submitted.length ? Math.min(...submitted.map((g) => Math.abs(g.position - target))) : Infinity;

    const soloResults: SoloPlayerResult[] = [];
    const awards: ScoreAward[] = [];

    for (const p of guesserPlayers) {
      const g = submitted.find((x) => x.playerId === p.id);
      if (!g) {
        soloResults.push({ playerId: p.id, guess: null, ring: 'miss', points: 0, isClosest: false });
        continue;
      }
      const ring = ringForDistance(g.position - target);
      const base = pointsForRing(ring);
      const isClosest = Math.abs(g.position - target) === minDist;
      const points = isClosest ? base * 2 : base; // closest guesser(s) win the 2× bonus
      soloResults.push({ playerId: p.id, guess: g.position, ring, points, isClosest });
      if (points > 0) awards.push({ playerId: p.id, points });
    }

    // the clue giver is rewarded for a readable clue: the best (closest) ring value
    const bestBase = submitted.length
      ? Math.max(...submitted.map((g) => pointsForRing(ringForDistance(g.position - target))))
      : 0;
    if (bestBase > 0) awards.push({ playerId: round.mindReaderPlayerId, points: bestBase });

    for (const a of awards) {
      const pl = room.state.players.find((p) => p.id === a.playerId);
      if (pl && a.playerId) pl.score += a.points;
    }
    round.scoreAwarded = awards;

    const closest = submitted.find((g) => Math.abs(g.position - target) === minDist);
    const headlineRing = closest ? ringForDistance(closest.position - target) : 'miss';

    room.state.status = 'reveal_phase';
    const result: RoundResultPayload = {
      hiddenTarget: target,
      lockedNeedlePosition: closest ? closest.position : target,
      scoreAwarded: awards,
      agentVotePending: false,
      opposingGuessCorrect: null,
      timeDecayApplied: false,
      streakBonus: [],
      ringLabel: headlineRing,
      sabotageOffset: 0,
      wideRingsActive: false,
      soloResults,
      soloMindReaderPoints: bestBase,
    };
    this.io.to(room.state.roomCode).emit(EVENTS.ROUND_RESULT, result);
    this.broadcastState(room);
  }

  private submitAgentVote(socket: Socket, payload: SubmitAgentVotePayload): void {
    const room = this.roomOf(socket);
    const round = room?.state.currentRound;
    if (!room || !round || room.state.status !== 'agent_vote')
      return this.error(socket, 'bad_phase', 'Şu anda ajan oylaması yok.');
    const voter = this.playerOf(socket, room);
    if (!voter) return this.error(socket, 'no_room', 'Bir odada değilsin.');
    // only the single randomly-chosen opposing-team voter may cast the accusation
    if (voter.id !== round.agentVoterId)
      return this.error(socket, 'not_voter', 'Ajan oyunu sadece yetkili oyuncu kullanabilir.');

    const suspect = room.state.players.find((p) => p.id === payload?.suspectId);
    if (!suspect) return this.error(socket, 'no_such_player', 'Böyle bir oyuncu yok.');
    // the agent hides on the Mind Reader's team — you can only accuse one of them (never the MR)
    const mrTeamId = room.state.players.find((p) => p.id === round.mindReaderPlayerId)?.teamId ?? null;
    if (suspect.teamId !== mrTeamId || suspect.id === round.mindReaderPlayerId)
      return this.error(socket, 'not_a_suspect', 'Ajan, Akıl Okuyucu’nun takımındaki bir oyuncudur.');

    this.resolveAgentVote(room, round, suspect.id);
  }

  /** Resolve the single accusation: correct → +1 opposing team, −1 the agent's (MR's) team. */
  private resolveAgentVote(room: ServerRoom, round: Round, suspectId: string | null): void {
    this.clearPhaseTimer(room);

    const correct = suspectId !== null && suspectId === round.agentPlayerId;
    const mrTeamId = room.state.players.find((p) => p.id === round.mindReaderPlayerId)?.teamId ?? null;
    const voterTeamId = room.state.players.find((p) => p.id === round.agentVoterId)?.teamId ?? null;

    const awards: ScoreAward[] = [];
    if (correct && voterTeamId && mrTeamId) {
      awards.push({ teamId: voterTeamId, points: 1 }); // opposing team catches the agent
      awards.push({ teamId: mrTeamId, points: -1 }); // the agent's team is penalised
    }
    for (const award of awards) {
      const team = room.state.teams.find((t) => t.id === award.teamId);
      if (team) team.score += award.points;
    }
    round.scoreAwarded = [...round.scoreAwarded, ...awards];

    room.state.status = 'reveal_phase';
    const result: AgentVoteResultPayload = {
      agentPlayerId: round.agentPlayerId!,
      voterId: round.agentVoterId!,
      suspectId,
      correct,
      awards,
    };
    this.io.to(room.state.roomCode).emit(EVENTS.AGENT_VOTE_RESULT, result);
    this.broadcastState(room);
  }

  private nextRound(socket: Socket): void {
    const room = this.roomOf(socket);
    if (!room) return this.error(socket, 'no_room', 'Bir odada değilsin.');
    const player = this.playerOf(socket, room);
    if (!player?.isHost) return this.error(socket, 'not_host', 'Sadece oda sahibi ilerletebilir.');
    if (room.state.status !== 'reveal_phase') return this.error(socket, 'bad_phase', 'Tur henüz bitmedi.');

    const current = room.state.currentRound!;
    if (current.roundNumber >= room.state.totalRounds) {
      room.state.roundHistory.push(current);
      room.state.currentRound = null;
      room.state.status = 'game_over';
      this.recordGameResults(room);
      this.broadcastState(room);
      return;
    }
    this.startRound(room, current.roundNumber + 1);
  }

  private playAgain(socket: Socket): void {
    const room = this.roomOf(socket);
    if (!room) return this.error(socket, 'no_room', 'Bir odada değilsin.');
    const player = this.playerOf(socket, room);
    if (!player?.isHost) return this.error(socket, 'not_host', 'Sadece oda sahibi yeniden başlatabilir.');
    if (room.state.status !== 'game_over') return this.error(socket, 'bad_phase', 'Oyun henüz bitmedi.');

    this.clearPhaseTimer(room);
    room.state.status = 'lobby';
    room.state.currentRound = null;
    room.state.roundHistory = [];
    room.state.totalRounds = 0;
    room.state.players = room.state.players.filter((p) => p.connected);
    for (const p of room.state.players) p.score = 0;
    for (const team of room.state.teams) {
      team.score = 0;
      team.streak = 0;
    }
    room.deck = shuffle(getEnabledConcepts(room.state.settings.categories));
    this.broadcastState(room);
  }

  private updateSettings(socket: Socket, payload: UpdateSettingsPayload): void {
    const room = this.roomOf(socket);
    if (!room) return this.error(socket, 'no_room', 'Bir odada değilsin.');
    const player = this.playerOf(socket, room);
    if (!player?.isHost) return this.error(socket, 'not_host', 'Ayarları sadece oda sahibi değiştirebilir.');
    if (room.state.status !== 'lobby') return this.error(socket, 'bad_phase', 'Ayarlar sadece lobide değiştirilebilir.');

    const before = room.state.settings.teamAssignment;
    room.state.settings = this.sanitizeSettings(payload?.settings, room.state.settings);
    if (before === 'manual' && room.state.settings.teamAssignment === 'random') {
      this.reshuffleTeams(room); // hand-picked teams are discarded when randomness takes over
    }
    this.broadcastState(room);
  }

  /** Deal players onto teams randomly and evenly (red/blue alternating over a shuffled order). */
  private reshuffleTeams(room: ServerRoom): void {
    const shuffled = shuffle(room.state.players);
    shuffled.forEach((p, i) => {
      p.teamId = room.state.teams[i % room.state.teams.length].id;
    });
  }

  private switchTeam(socket: Socket, payload: SwitchTeamPayload): void {
    const room = this.roomOf(socket);
    if (!room) return this.error(socket, 'no_room', 'Bir odada değilsin.');
    const player = this.playerOf(socket, room);
    if (!player) return this.error(socket, 'no_room', 'Bir odada değilsin.');
    if (room.state.status !== 'lobby') return this.error(socket, 'bad_phase', 'Takım sadece lobide değiştirilebilir.');
    if (room.state.settings.teamAssignment !== 'manual')
      return this.error(socket, 'teams_locked', 'Bu odada takımlar rastgele dağıtılıyor.');

    const team = room.state.teams.find((t) => t.id === payload?.teamId);
    if (!team) return this.error(socket, 'no_such_team', 'Böyle bir takım yok.');

    player.teamId = team.id; // no-op switches still broadcast so callers can rely on a state sync
    this.broadcastState(room);
  }

  private skipRound(socket: Socket): void {
    const room = this.roomOf(socket);
    if (!room) return this.error(socket, 'no_room', 'Bir odada değilsin.');
    const player = this.playerOf(socket, room);
    if (!player?.isHost) return this.error(socket, 'not_host', 'Turu sadece oda sahibi atlayabilir.');
    const status = room.state.status;
    if (!room.state.currentRound || (status !== 'round_intro' && status !== 'clue_phase' && status !== 'guessing_phase'))
      return this.error(socket, 'bad_phase', 'Şu anda atlanacak bir tur yok.');

    this.doSkipRound(room, `${player.displayName} turu atladı.`);
  }

  /** Abandon the current round without scoring and move on (or end the game). */
  private doSkipRound(room: ServerRoom, reason: string): void {
    const round = room.state.currentRound;
    if (!round) return;
    this.clearPhaseTimer(room);
    this.systemChat(room, `⏭️ ${reason} Puan verilmedi.`);

    if (round.roundNumber >= room.state.totalRounds) {
      room.state.roundHistory.push(round);
      room.state.currentRound = null;
      room.state.status = 'game_over';
      this.recordGameResults(room);
      this.broadcastState(room);
      return;
    }
    this.startRound(room, round.roundNumber + 1);
  }

  /** On game over, roll each registered player's result into their account stats + history. */
  private recordGameResults(room: ServerRoom): void {
    const { players, teams, settings } = room.state;
    const registered = players.filter((p) => p.userId != null);
    if (registered.length === 0) return;
    const headcount = players.length;

    if (settings.gameMode === 'solo') {
      const maxScore = Math.max(0, ...players.map((p) => p.score));
      for (const p of registered) {
        recordMatch(p.userId!, {
          gameMode: 'solo',
          won: maxScore > 0 && p.score === maxScore,
          score: p.score,
          players: headcount,
        });
      }
    } else {
      const maxTeam = Math.max(...teams.map((t) => t.score));
      for (const p of registered) {
        const team = teams.find((t) => t.id === p.teamId);
        recordMatch(p.userId!, {
          gameMode: 'teams',
          won: team != null && team.score === maxTeam,
          score: team?.score ?? 0,
          players: headcount,
        });
      }
    }
  }

  // ---- jokers & chat ----

  private useJokerCard(socket: Socket, payload: UseJokerCardPayload): void {
    const room = this.roomOf(socket);
    const round = room?.state.currentRound;
    if (!room || !round || !room.state.settings.jokerCardsEnabled)
      return this.error(socket, 'jokers_disabled', 'Joker kartları bu oyunda kapalı.');

    const player = this.playerOf(socket, room);
    if (!player?.teamId) return this.error(socket, 'no_team', 'Bir takımda değilsin.');

    const assignment = round.activeJokerCards.find((j) => j.teamId === player.teamId);
    if (!assignment || assignment.cardId !== payload?.cardId)
      return this.error(socket, 'no_such_card', 'Takımının elinde bu kart yok.');
    if (assignment.used) return this.error(socket, 'card_used', 'Bu kart zaten kullanıldı.');

    // Sabotage may be played AFTER the needle locks (the opposing team shifts the
    // locked position during the bonus-guess window); every other card must land
    // before the lock.
    const isSabotage = assignment.cardId === 'sabotage';
    if (room.state.status !== 'clue_phase' && room.state.status !== 'guessing_phase' && room.state.status !== 'round_intro')
      return this.error(socket, 'bad_phase', 'Joker şu anda kullanılamaz.');
    if (round.lockedNeedlePosition !== null && !isSabotage)
      return this.error(socket, 'bad_phase', 'Joker şu anda kullanılamaz.');

    const mindReader = room.state.players.find((p) => p.id === round.mindReaderPlayerId)!;
    const isMindReaderTeam = player.teamId === mindReader.teamId;
    const card = JOKER_CARDS[assignment.cardId];

    // every card belongs to exactly one side of the table
    const onCorrectSide = card.side === 'mind_reader' ? isMindReaderTeam : !isMindReaderTeam;
    if (!onCorrectSide)
      return this.error(
        socket,
        'wrong_team',
        card.side === 'mind_reader'
          ? `${card.name} sadece Akıl Okuyucu’nun takımı için.`
          : `${card.name} sadece rakip takım için.`,
      );

    switch (assignment.cardId) {
      case 'double_clue':
        round.maxClues = 2;
        break;
      case 'double_or_nothing':
      case 'wide_rings':
      case 'double_bet':
        // pure scoring modifiers — finalizeRound reads the `used` flag at reveal time
        break;
      case 'freeze': {
        if (room.state.status !== 'guessing_phase' || !round.deadlineAt)
          return this.error(socket, 'bad_phase', 'Dondur sadece tahmin aşamasında kullanılabilir.');
        round.deadlineAt = Math.max(Date.now() + 3000, round.deadlineAt - FREEZE_SECONDS * 1000);
        this.armAutoLock(room, round);
        break;
      }
      case 'sabotage': {
        if (room.state.status !== 'guessing_phase')
          return this.error(socket, 'bad_phase', 'Sabotaj sadece tahmin aşamasında kullanılabilir.');
        const dir = payload?.direction;
        if (dir !== 'left' && dir !== 'right')
          return this.error(socket, 'invalid_direction', 'Sabotaj için bir yön seçmelisin.');
        const delta = dir === 'left' ? -SABOTAGE_SHIFT : SABOTAGE_SHIFT;
        round.sabotageOffset = delta;
        // played after the lock: shift the already-locked needle now (before the
        // lock the offset is applied in doLock instead)
        if (round.lockedNeedlePosition !== null) {
          round.lockedNeedlePosition = Math.min(100, Math.max(0, round.lockedNeedlePosition + delta));
        }
        break;
      }
    }

    assignment.used = true;
    this.systemChat(room, `${player.displayName}, takımının jokerini oynadı: ${card.name}!`);
    this.broadcastState(room);
  }

  private sendChat(socket: Socket, payload: SendChatMessagePayload): void {
    const room = this.roomOf(socket);
    const player = room && this.playerOf(socket, room);
    if (!room || !player) return;
    const message = (payload?.message ?? '').trim().slice(0, GAME_LIMITS.maxChatLength);
    if (!message) return;
    const out: ChatMessageReceivedPayload = {
      playerId: player.id,
      displayName: player.displayName,
      message,
      timestamp: Date.now(),
    };
    this.io.to(room.state.roomCode).emit(EVENTS.CHAT_MESSAGE_RECEIVED, out);
  }

  // ---- disconnect handling ----

  /** Explicit exit. The host leaving closes the room for everyone; a guest just frees their seat. */
  private leaveRoom(socket: Socket): void {
    const room = this.roomOf(socket);
    if (!room) return;
    const player = this.playerOf(socket, room);
    if (!player) return;

    if (player.isHost) {
      this.clearPhaseTimer(room);
      if (room.cleanupTimer) {
        clearTimeout(room.cleanupTimer);
        room.cleanupTimer = null;
      }
      this.io.to(room.state.roomCode).emit(EVENTS.ROOM_CLOSED, { reason: 'Oda sahibi odayı kapattı.' });
      for (const sid of room.sockets.values()) {
        const s = this.io.sockets.sockets.get(sid);
        if (!s) continue;
        s.leave(room.state.roomCode);
        s.data.roomCode = undefined;
        s.data.playerId = undefined;
      }
      this.rooms.delete(room.state.roomCode);
    } else {
      room.sockets.delete(player.id);
      room.state.players = room.state.players.filter((p) => p.id !== player.id);
      socket.leave(room.state.roomCode);
      socket.data.roomCode = undefined;
      socket.data.playerId = undefined;
      this.broadcastState(room);
    }
  }

  private onDisconnect(socket: Socket): void {
    const room = this.roomOf(socket);
    if (!room) return;
    const player = this.playerOf(socket, room);
    if (!player || room.sockets.get(player.id) !== socket.id) return;

    room.sockets.delete(player.id);
    player.connected = false;
    if (room.state.status === 'lobby') {
      // free the lobby seat only if the player doesn't come back within the grace window
      setTimeout(() => {
        if (
          this.rooms.get(room.state.roomCode) === room &&
          room.state.status === 'lobby' &&
          !player.connected &&
          room.state.players.includes(player)
        ) {
          room.state.players = room.state.players.filter((p) => p.id !== player.id);
          this.broadcastState(room);
        }
      }, LOBBY_GRACE_MS);
    }

    if (room.sockets.size === 0) {
      // nobody left — free the room after a grace period
      room.cleanupTimer = setTimeout(() => {
        this.clearPhaseTimer(room);
        this.rooms.delete(room.state.roomCode);
      }, EMPTY_ROOM_TTL_MS);
    } else {
      this.broadcastState(room);
    }
  }
}
