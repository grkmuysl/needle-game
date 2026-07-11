import type {
  ClientRoomState,
  JokerCardId,
  PlayerRole,
  RoomSettings,
  ScoreAward,
} from './types';

/** Socket.IO event name constants — single source of truth for all three apps. */
export const EVENTS = {
  // Client → Server
  CREATE_ROOM: 'create_room',
  JOIN_ROOM: 'join_room',
  REJOIN_ROOM: 'rejoin_room', // reclaim an existing player after a socket drop
  LEAVE_ROOM: 'leave_room', // explicit exit; if the host leaves, the room closes for everyone

  START_GAME: 'start_game',
  SUBMIT_CLUE: 'submit_clue',
  MOVE_NEEDLE: 'move_needle',
  LOCK_NEEDLE: 'lock_needle',
  SUBMIT_GUESS: 'submit_guess', // solo mode: each guesser locks their own personal guess
  SUBMIT_OPPOSING_GUESS: 'submit_opposing_guess',
  USE_JOKER_CARD: 'use_joker_card',
  SEND_CHAT_MESSAGE: 'send_chat_message',
  SUBMIT_SPY_VOTE: 'submit_spy_vote', // end-of-round vote on who the spy was
  NEXT_ROUND: 'next_round', // host advances from reveal to the next round
  PLAY_AGAIN: 'play_again', // host resets a finished game back to the lobby
  UPDATE_SETTINGS: 'update_settings', // host edits room settings while in the lobby
  SKIP_ROUND: 'skip_round', // host skips a stalled round (no score awarded)
  SWITCH_TEAM: 'switch_team', // player picks a team in the lobby (manual team mode only)

  // Server → Client
  ROOM_CREATED: 'room_created',
  ROOM_JOINED: 'room_joined',
  ROOM_CLOSED: 'room_closed', // the host left — everyone is returned to the start screen
  ROOM_STATE_UPDATE: 'room_state_update',
  ROUND_STARTED: 'round_started',
  YOUR_HIDDEN_TARGET: 'your_hidden_target', // private: Mind Reader only
  YOUR_ROLE: 'your_role', // private: each guessing player individually
  CLUE_REVEALED: 'clue_revealed',
  NEEDLE_MOVED: 'needle_moved',
  WHEEL_SPIN_RESULT: 'wheel_spin_result', // sent per-socket to members of one team
  ROUND_RESULT: 'round_result',
  SPY_VOTE_RESULT: 'spy_vote_result',
  CHAT_MESSAGE_RECEIVED: 'chat_message_received',
  ERROR: 'error_event',
} as const;

// ---- Client → Server payloads ----

export interface CreateRoomPayload {
  hostDisplayName: string;
  settings: RoomSettings;
  avatar?: string;
}

export interface JoinRoomPayload {
  roomCode: string;
  displayName: string;
  avatar?: string;
}

/**
 * The playerId acts as an unguessable bearer token (server-generated UUID,
 * only ever sent to its own client) — enough auth for MVP reconnects.
 */
export interface RejoinRoomPayload {
  roomCode: string;
  playerId: string;
}

export interface StartGamePayload {
  roomCode: string;
}

export interface LeaveRoomPayload {
  roomCode: string;
}

export interface SubmitCluePayload {
  roomCode: string;
  clueText: string;
  /** manual target mode only: where the Mind Reader placed the hidden target (0-100) */
  targetPosition?: number;
}

export interface MoveNeedlePayload {
  roomCode: string;
  newPosition: number;
}

export interface LockNeedlePayload {
  roomCode: string;
}

export interface SubmitGuessPayload {
  roomCode: string;
  position: number; // 0-100, this player's own guess (solo mode)
}

export interface SubmitOpposingGuessPayload {
  roomCode: string;
  side: 'left' | 'right';
}

export interface UseJokerCardPayload {
  roomCode: string;
  cardId: JokerCardId;
  /** "Sabotaj" joker only: which way to shift the final locked needle */
  direction?: 'left' | 'right';
}

export interface SendChatMessagePayload {
  roomCode: string;
  message: string;
}

export interface UpdateSettingsPayload {
  roomCode: string;
  settings: Partial<RoomSettings>;
}

export interface SkipRoundPayload {
  roomCode: string;
}

export interface SwitchTeamPayload {
  roomCode: string;
  teamId: string;
}

export interface SubmitSpyVotePayload {
  roomCode: string;
  suspectId: string;
}

// ---- Server → Client payloads ----

export interface RoomCreatedPayload {
  roomCode: string;
  playerId: string;
  roomState: ClientRoomState;
}

export interface RoomJoinedPayload {
  roomCode: string;
  playerId: string;
  roomState: ClientRoomState;
}

export interface RoomStateUpdatePayload {
  roomState: ClientRoomState;
}

export interface RoundStartedPayload {
  roundNumber: number;
  conceptLeftLabel: string;
  conceptRightLabel: string;
  mindReaderPlayerId: string;
}

export interface YourHiddenTargetPayload {
  hiddenTarget: number;
}

export interface YourRolePayload {
  role: PlayerRole;
}

export interface ClueRevealedPayload {
  clueText: string;
}

export interface NeedleMovedPayload {
  newPosition: number;
}

export interface WheelSpinResultPayload {
  teamId: string;
  cardId: JokerCardId;
  /** all clients on the team seed the same animation so the spin lands identically in sync */
  animationSeed: string;
}

/** Per-player breakdown shown on the reveal screen in solo mode. */
export interface SoloPlayerResult {
  playerId: string;
  guess: number | null; // null if the player never locked a guess
  ring: 'bullseye' | 'inner' | 'outer' | 'miss';
  points: number; // what this player earned this round (already doubled if closest)
  isClosest: boolean; // the closest guesser(s) get the 2× bonus
}

export interface RoundResultPayload {
  hiddenTarget: number;
  lockedNeedlePosition: number;
  scoreAwarded: ScoreAward[];
  /** true when the room moves to the spy_vote phase before the spies are revealed */
  spyVotePending: boolean;
  opposingGuessCorrect: boolean | null;
  /** true if the time-pressure decay capped the max score this round */
  timeDecayApplied: boolean;
  /** streak bonus points included in scoreAwarded, for the reveal UI */
  streakBonus: ScoreAward[];
  ringLabel: 'bullseye' | 'inner' | 'outer' | 'miss';
  /** "Sabotaj" joker: signed offset applied to the locked needle this round (0 if unused) */
  sabotageOffset: number;
  /** "Geniş Halka" joker: the scoring rings were widened this round */
  wideRingsActive: boolean;
  /** solo mode only: each guesser's result + the clue giver's earned points */
  soloResults?: SoloPlayerResult[];
  soloMindReaderPoints?: number;
}

/** one spy per team (each team votes only on its own members) */
export interface TeamSpy {
  teamId: string;
  spyPlayerId: string;
}

export interface SpyVoteResultPayload {
  /** each team's revealed spy */
  spies: TeamSpy[];
  votes: { voterId: string; suspectId: string }[];
  correctVoterIds: string[];
  /** +1 team point per correct voter, already applied to team scores */
  awards: ScoreAward[];
}

export interface ChatMessageReceivedPayload {
  playerId: string;
  displayName: string;
  message: string;
  timestamp: number;
}

export interface RoomClosedPayload {
  reason: string;
}

export interface ErrorPayload {
  code: string;
  message: string;
}
