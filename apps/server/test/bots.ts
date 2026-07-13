/** Self-playing guest bots for manual UI verification. Usage: tsx bots.ts <ROOMCODE> [serverUrl] [count=2] */
import { io, type Socket } from 'socket.io-client';

const ROOM = process.argv[2];
if (!ROOM) throw new Error('room code required');
const URL = process.argv[3] || 'http://localhost:3001';
const COUNT = Math.min(7, Math.max(1, Number(process.argv[4]) || 2));

function bot(name: string, lockDelayMs: number | null) {
  const s: Socket = io(URL, { transports: ['websocket'] });
  let myId = '';
  let lockTimer: ReturnType<typeof setTimeout> | null = null;
  let actedThisRound = false;
  let guessedThisLock = false;
  let votedThisRound = false;

  s.on('connect', () => s.emit('join_room', { roomCode: ROOM, displayName: name }));
  s.on('room_joined', ({ playerId }) => {
    myId = playerId;
    console.log(`${name} joined as ${playerId}`);
  });
  s.on('error_event', (e) => console.log(`${name} error:`, e));

  s.on('round_started', () => {
    actedThisRound = false;
    guessedThisLock = false;
    votedThisRound = false;
    if (lockTimer) clearTimeout(lockTimer);
  });

  s.on('your_hidden_target', () => {
    // I'm the Mind Reader this round — give a clue shortly after the intro
    setTimeout(() => {
      s.emit('submit_clue', { roomCode: ROOM, clueText: `bot-ipucu-${name}` });
      s.emit('send_chat_message', { roomCode: ROOM, message: 'İpucumu verdim, iyi şanslar! 🤖' });
    }, 6000);
  });

  s.on('room_state_update', ({ roomState }) => {
    const r = roomState.currentRound;
    if (!r) return;
    const me = roomState.players.find((p: any) => p.id === myId);
    const mr = roomState.players.find((p: any) => p.id === r.mindReaderPlayerId);
    const iAmMr = r.mindReaderPlayerId === myId;

    // only the MR's teammates may guess (solo-team fallback: everyone)
    const mrTeammates = roomState.players.filter(
      (p: any) => p.teamId === mr?.teamId && p.id !== mr?.id && p.connected,
    );
    const mayGuess = !iAmMr && (mrTeammates.length === 0 || me?.teamId === mr?.teamId);

    if (roomState.status === 'guessing_phase' && r.clueText && r.lockedNeedlePosition === null && mayGuess && !actedThisRound) {
      actedThisRound = true;
      setTimeout(() => {
        s.emit('send_chat_message', { roomCode: ROOM, message: 'Bence 60 civarı olmalı 🤔' });
        s.emit('move_needle', { roomCode: ROOM, newPosition: 55 + Math.floor(Math.random() * 10) });
      }, 1500);
      if (lockDelayMs !== null) {
        lockTimer = setTimeout(() => s.emit('lock_needle', { roomCode: ROOM }), lockDelayMs);
      }
    }

    if (
      roomState.status === 'guessing_phase' &&
      r.lockedNeedlePosition !== null &&
      r.opposingGuessSide === null &&
      me?.teamId && mr?.teamId && me.teamId !== mr.teamId &&
      !guessedThisLock
    ) {
      guessedThisLock = true;
      setTimeout(() => s.emit('submit_opposing_guess', { roomCode: ROOM, side: Math.random() > 0.5 ? 'left' : 'right' }), 2000);
    }

    // only the designated opposing-team voter casts the unmask vote; accuse a random MR-team member
    if (roomState.status === 'agent_vote' && !votedThisRound && r.agentVoterId === myId) {
      votedThisRound = true;
      const suspects = roomState.players.filter((p: any) => p.teamId === mr?.teamId && p.id !== r.mindReaderPlayerId);
      const pick = suspects[Math.floor(Math.random() * suspects.length)];
      if (pick) setTimeout(() => s.emit('submit_agent_vote', { roomCode: ROOM, suspectId: pick.id }), 1500);
    }
  });
}

const NAMES = ['AyşeBot', 'MehmetBot', 'ZeynepBot', 'CanBot', 'EceBot', 'DenizBot', 'MertBot'];
NAMES.slice(0, COUNT).forEach((name, i) => bot(name, i === 0 ? 12000 : null)); // first bot locks the needle 12s after the clue
console.log(`${COUNT} bot(s) connecting to room ${ROOM}…`);
