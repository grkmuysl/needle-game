import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  EVENTS,
  DEFAULT_SETTINGS,
  type ChatMessageReceivedPayload,
  type ClientRoomState,
  type PlayerRole,
  type RoomSettings,
  type RoundResultPayload,
  type AgentVoteResultPayload,
  type WheelSpinResultPayload,
} from '@needle/shared';
import { SERVER_URL } from './config';

export interface GameClient {
  connected: boolean;
  playerId: string | null;
  room: ClientRoomState | null;
  hiddenTarget: number | null;
  myRole: PlayerRole | null;
  needle: number;
  chat: ChatMessageReceivedPayload[];
  lastResult: RoundResultPayload | null;
  agentVoteResult: AgentVoteResultPayload | null;
  wheel: WheelSpinResultPayload | null;
  error: string | null;
  actions: {
    createRoom: (name: string, settings?: Partial<RoomSettings>, avatar?: string) => void;
    joinRoom: (roomCode: string, name: string, avatar?: string) => void;
    leaveRoom: () => void;
    updateSettings: (settings: Partial<RoomSettings>) => void;
    skipRound: () => void;
    switchTeam: (teamId: string) => void;
    startGame: () => void;
    submitClue: (clueText: string, targetPosition?: number) => void;
    moveNeedle: (pos: number) => void;
    lockNeedle: () => void;
    submitGuess: (position: number) => void;
    submitOpposingGuess: (side: 'left' | 'right') => void;
    submitAgentVote: (suspectId: string) => void;
    useJoker: (cardId: string, direction?: 'left' | 'right') => void;
    sendChat: (message: string) => void;
    nextRound: () => void;
    playAgain: () => void;
  };
}

export function useGame(): GameClient {
  const socketRef = useRef<Socket | null>(null);
  // in-memory session: reclaims the seat after transient socket drops (screen lock, network blip)
  const sessionRef = useRef<{ roomCode: string; playerId: string } | null>(null);
  const [connected, setConnected] = useState(false);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [room, setRoom] = useState<ClientRoomState | null>(null);
  const [hiddenTarget, setHiddenTarget] = useState<number | null>(null);
  const [myRole, setMyRole] = useState<PlayerRole | null>(null);
  const [needle, setNeedle] = useState(50);
  const [chat, setChat] = useState<ChatMessageReceivedPayload[]>([]);
  const [lastResult, setLastResult] = useState<RoundResultPayload | null>(null);
  const [agentVoteResult, setAgentVoteResult] = useState<AgentVoteResultPayload | null>(null);
  const [wheel, setWheel] = useState<WheelSpinResultPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const socket = io(SERVER_URL, { transports: ['websocket'] });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      if (sessionRef.current) {
        socket.emit(EVENTS.REJOIN_ROOM, sessionRef.current);
      }
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on(EVENTS.ROOM_CREATED, ({ roomCode, playerId: id, roomState }) => {
      sessionRef.current = { roomCode, playerId: id };
      setPlayerId(id);
      setRoom(roomState);
    });
    socket.on(EVENTS.ROOM_JOINED, ({ roomCode, playerId: id, roomState }) => {
      sessionRef.current = { roomCode, playerId: id };
      setPlayerId(id);
      setRoom(roomState);
    });
    socket.on(EVENTS.ROOM_STATE_UPDATE, ({ roomState }: { roomState: ClientRoomState }) => {
      setRoom(roomState);
      if (roomState.currentRound?.needlePosition != null) {
        setNeedle(roomState.currentRound.needlePosition);
      }
    });
    socket.on(EVENTS.ROOM_CLOSED, ({ reason }: { reason: string }) => {
      sessionRef.current = null;
      setRoom(null);
      setPlayerId(null);
      setError(reason);
      setTimeout(() => setError(null), 4000);
    });
    socket.on(EVENTS.ROUND_STARTED, () => {
      setHiddenTarget(null);
      setMyRole(null);
      setLastResult(null);
      setAgentVoteResult(null);
      setWheel(null);
      setNeedle(50);
    });
    socket.on(EVENTS.YOUR_HIDDEN_TARGET, ({ hiddenTarget: t }) => setHiddenTarget(t));
    socket.on(EVENTS.YOUR_ROLE, ({ role }) => setMyRole(role));
    socket.on(EVENTS.NEEDLE_MOVED, ({ newPosition }) => setNeedle(newPosition));
    socket.on(EVENTS.ROUND_RESULT, (result: RoundResultPayload) => setLastResult(result));
    socket.on(EVENTS.AGENT_VOTE_RESULT, (result: AgentVoteResultPayload) => setAgentVoteResult(result));
    socket.on(EVENTS.WHEEL_SPIN_RESULT, (payload: WheelSpinResultPayload) => setWheel(payload));
    socket.on(EVENTS.CHAT_MESSAGE_RECEIVED, (msg: ChatMessageReceivedPayload) =>
      setChat(prev => [...prev.slice(-99), msg]),
    );
    socket.on(EVENTS.ERROR, ({ code, message }: { code: string; message: string }) => {
      if (code === 'room_not_found' || code === 'player_not_found') {
        sessionRef.current = null; // stale rejoin session
      }
      setError(message);
      setTimeout(() => setError(null), 4000);
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, []);

  const roomCode = room?.roomCode ?? '';

  const baseActions = useMemo(
    () => ({
      createRoom: (name: string, settings?: Partial<RoomSettings>, avatar?: string) =>
        socketRef.current?.emit(EVENTS.CREATE_ROOM, {
          hostDisplayName: name,
          settings: { ...DEFAULT_SETTINGS, ...settings },
          avatar,
        }),
      joinRoom: (code: string, name: string, avatar?: string) =>
        socketRef.current?.emit(EVENTS.JOIN_ROOM, { roomCode: code, displayName: name, avatar }),
      leaveRoom: () => {
        socketRef.current?.emit(EVENTS.LEAVE_ROOM, { roomCode });
        sessionRef.current = null;
        setRoom(null);
        setPlayerId(null);
      },
      updateSettings: (settings: Partial<RoomSettings>) =>
        socketRef.current?.emit(EVENTS.UPDATE_SETTINGS, { roomCode, settings }),
      skipRound: () => socketRef.current?.emit(EVENTS.SKIP_ROUND, { roomCode }),
      switchTeam: (teamId: string) => socketRef.current?.emit(EVENTS.SWITCH_TEAM, { roomCode, teamId }),
      startGame: () => socketRef.current?.emit(EVENTS.START_GAME, { roomCode }),
      submitClue: (clueText: string, targetPosition?: number) =>
        socketRef.current?.emit(EVENTS.SUBMIT_CLUE, { roomCode, clueText, targetPosition }),
      moveNeedle: (pos: number) => {
        setNeedle(pos);
        socketRef.current?.emit(EVENTS.MOVE_NEEDLE, { roomCode, newPosition: pos });
      },
      lockNeedle: () => socketRef.current?.emit(EVENTS.LOCK_NEEDLE, { roomCode }),
      submitGuess: (position: number) => socketRef.current?.emit(EVENTS.SUBMIT_GUESS, { roomCode, position }),
      submitOpposingGuess: (side: 'left' | 'right') =>
        socketRef.current?.emit(EVENTS.SUBMIT_OPPOSING_GUESS, { roomCode, side }),
      submitAgentVote: (suspectId: string) =>
        socketRef.current?.emit(EVENTS.SUBMIT_AGENT_VOTE, { roomCode, suspectId }),
      useJoker: (cardId: string, direction?: 'left' | 'right') =>
        socketRef.current?.emit(EVENTS.USE_JOKER_CARD, { roomCode, cardId, direction }),
      sendChat: (message: string) => socketRef.current?.emit(EVENTS.SEND_CHAT_MESSAGE, { roomCode, message }),
      nextRound: () => socketRef.current?.emit(EVENTS.NEXT_ROUND, { roomCode }),
      playAgain: () => socketRef.current?.emit(EVENTS.PLAY_AGAIN, { roomCode }),
    }),
    [roomCode],
  );

  const moveNeedleThrottled = useThrottled(baseActions.moveNeedle, 50);

  return {
    connected,
    playerId,
    room,
    hiddenTarget,
    myRole,
    agentVoteResult,
    needle,
    chat,
    lastResult,
    wheel,
    error,
    actions: { ...baseActions, moveNeedle: moveNeedleThrottled },
  };
}

function useThrottled(fn: (pos: number) => void, ms: number): (pos: number) => void {
  const lastSent = useRef(0);
  const pending = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  return useCallback(
    (pos: number) => {
      const now = Date.now();
      if (now - lastSent.current >= ms) {
        lastSent.current = now;
        fn(pos);
      } else {
        pending.current = pos;
        if (!timer.current) {
          timer.current = setTimeout(() => {
            timer.current = null;
            lastSent.current = Date.now();
            if (pending.current != null) fn(pending.current);
            pending.current = null;
          }, ms);
        }
      }
    },
    [fn, ms],
  );
}
