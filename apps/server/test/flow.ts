/**
 * End-to-end flow test: boots the real server, connects 1 host + 3 guests,
 * plays a full round and asserts the §6 security boundary — hiddenTarget and
 * agentPlayerId must never reach a non-privileged socket before the reveal.
 *
 * Run: npm run test:flow -w @needle/server
 */
import './env'; // must stay first — see env.ts
import { io as connect, type Socket } from 'socket.io-client';
import {
  EVENTS,
  DEFAULT_SETTINGS,
  CONCEPT_CARDS,
  JOKER_CARDS,
  computeRoundScore,
  ringForDistance,
  type ClientRoomState,
  type RoundResultPayload,
  type AgentVoteResultPayload,
  type AuthResponse,
  type ProfileResponse,
} from '@needle/shared';
import { createApp } from '../src/index';

let failures = 0;
function assert(cond: unknown, label: string): void {
  if (cond) {
    console.log(`  ✅ ${label}`);
  } else {
    failures++;
    console.error(`  ❌ ${label}`);
  }
}

interface TestClient {
  name: string;
  socket: Socket;
  playerId: string;
  hiddenTarget: number | null;
  role: string | null;
  revealSeen: boolean;
  leaks: string[];
}

function watchForLeaks(client: TestClient): void {
  client.socket.onAny((event: string, payload: unknown) => {
    if (event === EVENTS.YOUR_HIDDEN_TARGET) return; // private target delivery (only the MR and the agent get this)
    if (event === EVENTS.ROUND_RESULT) {
      client.revealSeen = true;
      return; // reveal is public by design
    }
    if (client.revealSeen) return; // post-reveal states may echo history? (they must not either, still check)
    const json = JSON.stringify(payload ?? {});
    if (json.includes('"hiddenTarget"')) client.leaks.push(`${event}: hiddenTarget`);
    if (json.includes('agentPlayerId')) client.leaks.push(`${event}: agentPlayerId`);
  });
}

function once<T>(socket: Socket, event: string, timeoutMs = 8000): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout waiting for ${event}`)), timeoutMs);
    socket.once(event, (payload: T) => {
      clearTimeout(t);
      resolve(payload);
    });
  });
}

function waitForState(
  socket: Socket,
  pred: (rs: ClientRoomState) => boolean,
  timeoutMs = 8000,
): Promise<ClientRoomState> {
  return new Promise((resolve, reject) => {
    const handler = ({ roomState }: { roomState: ClientRoomState }) => {
      if (pred(roomState)) {
        clearTimeout(t);
        socket.off(EVENTS.ROOM_STATE_UPDATE, handler);
        resolve(roomState);
      }
    };
    const t = setTimeout(() => {
      socket.off(EVENTS.ROOM_STATE_UPDATE, handler);
      reject(new Error('timeout waiting for a matching room state'));
    }, timeoutMs);
    socket.on(EVENTS.ROOM_STATE_UPDATE, handler);
  });
}

function waitForStatus(socket: Socket, status: string, timeoutMs = 8000): Promise<ClientRoomState> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout waiting for status=${status}`)), timeoutMs);
    const handler = ({ roomState }: { roomState: ClientRoomState }) => {
      if (roomState.status === status) {
        clearTimeout(t);
        socket.off(EVENTS.ROOM_STATE_UPDATE, handler);
        resolve(roomState);
      }
    };
    socket.on(EVENTS.ROOM_STATE_UPDATE, handler);
  });
}

async function main(): Promise<void> {
  const { httpServer, io } = createApp();
  await new Promise<void>((r) => httpServer.listen(0, r));
  const port = (httpServer.address() as { port: number }).port;
  const url = `http://localhost:${port}`;
  console.log(`server up on ${url}\n`);

  const mk = (name: string): TestClient => ({
    name,
    socket: connect(url, { transports: ['websocket'] }),
    playerId: '',
    hiddenTarget: null,
    role: null,
    revealSeen: false,
    leaks: [],
  });

  const host = mk('Host');
  const guests = [mk('Ayşe'), mk('Mehmet'), mk('Zeynep')];
  const all = [host, ...guests];
  all.forEach(watchForLeaks);
  all.forEach((c) => {
    c.socket.on(EVENTS.YOUR_HIDDEN_TARGET, ({ hiddenTarget }: { hiddenTarget: number }) => (c.hiddenTarget = hiddenTarget));
    c.socket.on(EVENTS.YOUR_ROLE, ({ role }: { role: string }) => (c.role = role));
  });

  console.log('— Question API —');
  const adminHeaders = { 'x-admin-key': 'test-key', 'content-type': 'application/json' };
  assert((await fetch(`${url}/api/concepts`)).status === 401, 'admin API rejects a missing key');
  const seeded = (await (await fetch(`${url}/api/concepts`, { headers: adminHeaders })).json()) as { id: number }[];
  assert(Array.isArray(seeded) && seeded.length >= 30, `question pool seeded from bundled deck (${seeded.length})`);

  const createdQ = (await (
    await fetch(`${url}/api/concepts`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ left: 'Test Sol', right: 'Test Sağ' }),
    })
  ).json()) as { id: number; left: string; enabled: boolean };
  assert(createdQ.id > 0 && createdQ.left === 'Test Sol' && createdQ.enabled, 'question created via API');

  const disabledQ = (await (
    await fetch(`${url}/api/concepts/${createdQ.id}`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({ enabled: false }),
    })
  ).json()) as { enabled: boolean };
  assert(disabledQ.enabled === false, 'question can be disabled');

  assert(
    (await fetch(`${url}/api/concepts/${createdQ.id}`, { method: 'DELETE', headers: adminHeaders })).status === 200,
    'question deleted',
  );
  assert(
    (
      await fetch(`${url}/api/concepts`, {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ left: '', right: 'x' }),
      })
    ).status === 400,
    'blank labels rejected',
  );

  console.log('\n— Question packs (categories) —');
  const seededRows = (await (await fetch(`${url}/api/concepts`, { headers: adminHeaders })).json()) as {
    category: string;
  }[];
  assert(seededRows.every((r) => typeof r.category === 'string' && r.category.length > 0), 'seeded questions carry a category');

  const cats = (await (await fetch(`${url}/api/categories`, { headers: adminHeaders })).json()) as {
    name: string;
    total: number;
    enabled: number;
  }[];
  assert(
    Array.isArray(cats) && cats.some((c) => c.name === 'Genel' && c.total > 0),
    `admin categories listed with counts (${cats.map((c) => c.name).join(', ')})`,
  );

  const pub = (await (await fetch(`${url}/api/public/categories`)).json()) as { name: string; enabled: number }[];
  assert(
    Array.isArray(pub) && pub.some((c) => c.name === 'Pop Kültür') && pub.every((c) => !('total' in c)),
    'public categories exposed without a key (names + active counts only)',
  );

  const catQ = (await (
    await fetch(`${url}/api/concepts`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ left: 'A', right: 'B', category: 'ÖzelPaket' }),
    })
  ).json()) as { id: number; category: string };
  assert(catQ.category === 'ÖzelPaket', 'question stores a custom category');
  await fetch(`${url}/api/concepts/${catQ.id}`, { method: 'DELETE', headers: adminHeaders });

  // end-to-end: a room restricted to one pack only ever draws concepts from it
  const POP = CONCEPT_CARDS.filter((c) => c.category === 'Pop Kültür').map((c) => c.left);
  const ph = connect(url, { transports: ['websocket'] });
  const pg1 = connect(url, { transports: ['websocket'] });
  const pg2 = connect(url, { transports: ['websocket'] });
  const pCreatedP = once<{ roomCode: string }>(ph, EVENTS.ROOM_CREATED);
  ph.emit(EVENTS.CREATE_ROOM, {
    hostDisplayName: 'PakHost',
    // roundCount: 2 is fewer than the 3 players here, so it must override the auto (one-per-player) default
    settings: { ...DEFAULT_SETTINGS, categories: ['Pop Kültür'], agentRoleEnabled: false, roundCount: 2 },
    avatar: '🦄',
  });
  const pCreated = await pCreatedP;
  for (const [g, nm] of [[pg1, 'PakA'], [pg2, 'PakB']] as const) {
    const jp = once(g, EVENTS.ROOM_JOINED);
    g.emit(EVENTS.JOIN_ROOM, { roomCode: pCreated.roomCode, displayName: nm, avatar: '🎲' });
    await jp;
  }
  const pRoundP = once(ph, EVENTS.ROUND_STARTED);
  ph.emit(EVENTS.START_GAME, {});
  await pRoundP;
  const pClue = await waitForStatus(ph, 'clue_phase');
  assert(
    !!pClue.currentRound && POP.includes(pClue.currentRound.conceptLeftLabel),
    `pack-restricted room draws only from its pack (${pClue.currentRound?.conceptLeftLabel})`,
  );
  assert(pClue.totalRounds === 2, `custom round count honored (totalRounds=${pClue.totalRounds}, expected 2)`);
  [ph, pg1, pg2].forEach((sk) => sk.disconnect());

  console.log('\n— Solo (free-for-all) mode —');
  {
    const sHost = connect(url, { transports: ['websocket'] });
    const sg1 = connect(url, { transports: ['websocket'] });
    const sg2 = connect(url, { transports: ['websocket'] });
    const sAll = [sHost, sg1, sg2];
    const pid = new Map<Socket, string>();

    const sCreatedP = once<{ roomCode: string; playerId: string }>(sHost, EVENTS.ROOM_CREATED);
    sHost.emit(EVENTS.CREATE_ROOM, {
      hostDisplayName: 'SoloHost',
      settings: { ...DEFAULT_SETTINGS, gameMode: 'solo' },
      avatar: '🦄',
    });
    const sCreated = await sCreatedP;
    pid.set(sHost, sCreated.playerId);
    for (const [g, nm] of [[sg1, 'SoloA'], [sg2, 'SoloB']] as const) {
      const jp = once<{ playerId: string }>(g, EVENTS.ROOM_JOINED);
      g.emit(EVENTS.JOIN_ROOM, { roomCode: sCreated.roomCode, displayName: nm, avatar: '🎲' });
      pid.set(g, (await jp).playerId);
    }

    const sRoundP = once<{ mindReaderPlayerId: string }>(sHost, EVENTS.ROUND_STARTED);
    sHost.emit(EVENTS.START_GAME, {});
    const sRound = await sRoundP;
    const clueGiver = sAll.find((sk) => pid.get(sk) === sRound.mindReaderPlayerId)!;
    const guessers = sAll.filter((sk) => sk !== clueGiver);

    await waitForStatus(sHost, 'clue_phase');
    const soloResultP = once<RoundResultPayload>(sHost, EVENTS.ROUND_RESULT);
    const revealStateP = waitForStatus(sHost, 'reveal_phase');
    clueGiver.emit(EVENTS.SUBMIT_CLUE, { roomCode: sCreated.roomCode, clueText: 'test', targetPosition: 50 });
    await waitForStatus(sHost, 'guessing_phase');

    // first guesser locks a bullseye — verify positions stay private, only the id is exposed
    const midP = waitForState(
      sHost,
      (rs) => rs.status === 'guessing_phase' && (rs.currentRound?.lockedGuesserIds.length ?? 0) === 1,
    );
    guessers[0].emit(EVENTS.SUBMIT_GUESS, { roomCode: sCreated.roomCode, position: 50 });
    const mid = await midP;
    assert(
      mid.currentRound!.lockedGuesserIds[0] === pid.get(guessers[0]) && !('guesses' in (mid.currentRound as object)),
      'solo: locked guesser id exposed, guess positions stripped',
    );

    guessers[1].emit(EVENTS.SUBMIT_GUESS, { roomCode: sCreated.roomCode, position: 60 });
    const soloResult = await soloResultP;
    const rA = soloResult.soloResults!.find((r) => r.playerId === pid.get(guessers[0]))!;
    const rB = soloResult.soloResults!.find((r) => r.playerId === pid.get(guessers[1]))!;
    assert(soloResult.hiddenTarget === 50, 'solo: clue giver placed the target (50)');
    assert(soloResult.soloResults!.length === 2, 'solo: a result row per guesser');
    assert(rA.ring === 'bullseye' && rA.isClosest && rA.points === 8, `solo: closest guesser doubled (bullseye 4→${rA.points})`);
    assert(rB.ring === 'outer' && !rB.isClosest && rB.points === 1, `solo: farther guesser gets base ring (${rB.points})`);
    assert(soloResult.soloMindReaderPoints === 4, `solo: clue giver earns the best ring value (${soloResult.soloMindReaderPoints})`);

    const reveal = await revealStateP;
    const scoreOf = (sk: Socket) => reveal.players.find((pl) => pl.id === pid.get(sk))!.score;
    assert(scoreOf(guessers[0]) === 8 && scoreOf(clueGiver) === 4, 'solo: individual scores updated on players');

    sAll.forEach((sk) => sk.disconnect());
  }

  console.log('\n— Room creation & joining —');
  const createdP = once<{ roomCode: string; playerId: string; roomState: ClientRoomState }>(host.socket, EVENTS.ROOM_CREATED);
  // agent needs 6+ players (its own section below); keep the main 4-player flow agent-free
  host.socket.emit(EVENTS.CREATE_ROOM, {
    hostDisplayName: 'Host',
    settings: { ...DEFAULT_SETTINGS, agentRoleEnabled: false },
    avatar: 'p05',
  });
  const created = await createdP;
  host.playerId = created.playerId;
  assert(/^[A-Z0-9]{4}$/.test(created.roomCode), `room code generated: ${created.roomCode}`);
  assert(created.roomState.status === 'lobby', 'room starts in lobby');
  assert(created.roomState.players[0].avatar === 'p05', 'chosen avatar honored');

  for (const g of guests) {
    const joinedP = once<{ playerId: string; roomState: ClientRoomState }>(g.socket, EVENTS.ROOM_JOINED);
    g.socket.emit(EVENTS.JOIN_ROOM, { roomCode: created.roomCode, displayName: g.name });
    const joined = await joinedP;
    g.playerId = joined.playerId;
  }
  console.log('  all guests joined');

  // invalid room code should error
  const errP = once<{ code: string }>(guests[0].socket, EVENTS.ERROR);
  guests[0].socket.emit(EVENTS.JOIN_ROOM, { roomCode: 'XXXX', displayName: 'Hacker' });
  assert((await errP).code === 'room_not_found', 'joining a bad code errors');

  console.log('\n— Random team assignment —');
  const lobbyStateP = once<{ roomState: ClientRoomState }>(host.socket, EVENTS.ROOM_STATE_UPDATE);
  host.socket.emit(EVENTS.UPDATE_SETTINGS, { roomCode: created.roomCode, settings: {} }); // no-op, forces a state sync
  const lobbyState = (await lobbyStateP).roomState;
  const redCount = lobbyState.players.filter((p) => p.teamId === 'team_red').length;
  const blueCount = lobbyState.players.filter((p) => p.teamId === 'team_blue').length;
  assert(lobbyState.players.every((p) => p.teamId !== null), 'every player got a team at join');
  assert(redCount === 2 && blueCount === 2, `random mode keeps teams balanced (${redCount}v${blueCount})`);

  const lockedErrP = once<{ code: string }>(guests[0].socket, EVENTS.ERROR);
  guests[0].socket.emit(EVENTS.SWITCH_TEAM, { roomCode: created.roomCode, teamId: 'team_red' });
  assert((await lockedErrP).code === 'teams_locked', 'switching teams is blocked in random mode');

  console.log('\n— Lobby settings update —');
  const settingsP = once<{ roomState: ClientRoomState }>(guests[0].socket, EVENTS.ROOM_STATE_UPDATE);
  host.socket.emit(EVENTS.UPDATE_SETTINGS, { roomCode: created.roomCode, settings: { roundTimeSeconds: 45 } });
  assert((await settingsP).roomState.settings.roundTimeSeconds === 45, 'host can edit settings in the lobby');

  const settingsErrP = once<{ code: string }>(guests[0].socket, EVENTS.ERROR);
  guests[0].socket.emit(EVENTS.UPDATE_SETTINGS, { roomCode: created.roomCode, settings: { agentRoleEnabled: false } });
  assert((await settingsErrP).code === 'not_host', 'non-host cannot edit settings');

  const settingsBackP = once<{ roomState: ClientRoomState }>(guests[0].socket, EVENTS.ROOM_STATE_UPDATE);
  host.socket.emit(EVENTS.UPDATE_SETTINGS, {
    roomCode: created.roomCode,
    settings: { roundTimeSeconds: DEFAULT_SETTINGS.roundTimeSeconds },
  });
  await settingsBackP;

  console.log('\n— Lobby disconnect grace —');
  const deniz = mk('Deniz');
  const denizJoinP = once<{ playerId: string }>(deniz.socket, EVENTS.ROOM_JOINED);
  deniz.socket.emit(EVENTS.JOIN_ROOM, { roomCode: created.roomCode, displayName: 'Deniz' });
  deniz.playerId = (await denizJoinP).playerId;
  const ghostP = waitForState(host.socket, (rs) =>
    rs.players.some((p) => p.id === deniz.playerId && !p.connected),
  );
  deniz.socket.disconnect();
  await ghostP;
  assert(true, 'lobby drop keeps the seat during the grace period');
  await waitForState(host.socket, (rs) => !rs.players.some((p) => p.id === deniz.playerId), 5000);
  assert(true, 'unclaimed lobby seat is freed after the grace period');

  console.log('\n— Game start & round intro —');
  const roundStartedP = once<{ mindReaderPlayerId: string; roundNumber: number }>(host.socket, EVENTS.ROUND_STARTED);
  host.socket.emit(EVENTS.START_GAME, {});
  const roundStarted = await roundStartedP;
  assert(roundStarted.roundNumber === 1, 'round 1 started');

  const mr = all.find((c) => c.playerId === roundStarted.mindReaderPlayerId)!;
  const guessers = all.filter((c) => c !== mr);
  console.log(`  mind reader: ${mr.name}`);

  const cluePhase = await waitForStatus(host.socket, 'clue_phase');
  assert(cluePhase.currentRound !== null, 'clue phase reached');
  assert(typeof mr.hiddenTarget === 'number', `mind reader received hidden target (${mr.hiddenTarget})`);
  assert(guessers.every((g) => g.hiddenTarget === null), 'no guesser received the hidden target');
  const agents = guessers.filter((g) => g.role === 'agent');
  assert(agents.length === 0, 'no agent assigned when agent role is disabled');
  assert(mr.role === null, 'mind reader got no guesser role');
  const jokers = cluePhase.currentRound!.activeJokerCards;
  assert(jokers.length === 2, 'both teams received a joker card');
  // team-aware wheel: each team only draws a card its side can actually use
  const mrTeamIdForWheel = cluePhase.players.find((p) => p.id === mr.playerId)!.teamId;
  assert(
    jokers.every((jk) => {
      const expectedSide = jk.teamId === mrTeamIdForWheel ? 'mind_reader' : 'opposing';
      return JOKER_CARDS[jk.cardId].side === expectedSide;
    }),
    'joker wheel deals each team a card matching its side (no dead cards)',
  );

  // "Geniş Halka" joker widens the scoring rings (pure scoring check, deterministic)
  assert(ringForDistance(14) === 'miss', 'normal rings: 14 off is a miss');
  assert(ringForDistance(14, true) === 'outer', 'wide rings: 14 off still scores (outer)');
  const wideScore = computeRoundScore({
    hiddenTarget: 50,
    lockedPosition: 58, // 8 off: outer ring normally, inner ring when widened
    elapsedMs: 0,
    totalMs: DEFAULT_SETTINGS.roundTimeSeconds * 1000,
    doubleOrNothingActive: false,
    wideRings: true,
    streakBefore: 0,
  });
  assert(wideScore.ring === 'inner' && wideScore.basePoints === 2, 'wide rings promote an 8-off guess to the inner ring (2p)');

  console.log('\n— Clue, needle, lock —');
  const clueP = once<{ clueText: string }>(guessers[0].socket, EVENTS.CLUE_REVEALED);
  mr.socket.emit(EVENTS.SUBMIT_CLUE, { roomCode: created.roomCode, clueText: 'çılgın' });
  assert((await clueP).clueText === 'çılgın', 'clue broadcast to guessers');

  // a non-MR player may not submit a clue
  const clueErrP = once<{ code: string }>(guessers[0].socket, EVENTS.ERROR);
  guessers[0].socket.emit(EVENTS.SUBMIT_CLUE, { roomCode: created.roomCode, clueText: 'hile' });
  assert((await clueErrP).code === 'not_mind_reader', 'non-mind-reader cannot submit a clue');

  // needle rights: only the Mind Reader's teammates may drag/lock (2v2 → exactly one teammate)
  const teamOf = (c: TestClient) => cluePhase.players.find((p) => p.id === c.playerId)?.teamId;
  const mover = guessers.find((g) => teamOf(g) === teamOf(mr))!;
  const opponentGuesser = guessers.find((g) => teamOf(g) !== teamOf(mr))!;

  const target = mr.hiddenTarget!;
  const lockPos = Math.min(100, target + 4); // aim for the inner ring deterministically
  const movedP = once<{ newPosition: number }>(opponentGuesser.socket, EVENTS.NEEDLE_MOVED);
  mover.socket.emit(EVENTS.MOVE_NEEDLE, { roomCode: created.roomCode, newPosition: lockPos });
  assert((await movedP).newPosition === lockPos, "mind reader's teammate can move the needle");

  const wrongTeamP = once<{ code: string }>(opponentGuesser.socket, EVENTS.ERROR);
  opponentGuesser.socket.emit(EVENTS.MOVE_NEEDLE, { roomCode: created.roomCode, newPosition: 10 });
  assert((await wrongTeamP).code === 'wrong_team', 'opposing team cannot move the needle');

  const state = await new Promise<ClientRoomState>((resolve) => {
    mover.socket.emit(EVENTS.LOCK_NEEDLE, {});
    mover.socket.once(EVENTS.ROOM_STATE_UPDATE, ({ roomState }: { roomState: ClientRoomState }) => resolve(roomState));
  });
  assert(state.currentRound?.lockedNeedlePosition === lockPos, 'needle locked at chosen position');

  console.log('\n— Opposing bonus guess & reveal —');
  const mrTeamId = state.players.find((p) => p.id === mr.playerId)!.teamId;
  const opposer = all.find((c) => state.players.find((p) => p.id === c.playerId)!.teamId !== mrTeamId)!;
  const resultP = once<RoundResultPayload>(host.socket, EVENTS.ROUND_RESULT);
  opposer.socket.emit(EVENTS.SUBMIT_OPPOSING_GUESS, { roomCode: created.roomCode, side: 'left' });
  const result = await resultP;

  assert(result.hiddenTarget === target, 'reveal shows the true hidden target');
  const expected = computeRoundScore({
    hiddenTarget: target,
    lockedPosition: lockPos,
    elapsedMs: 0,
    totalMs: DEFAULT_SETTINGS.roundTimeSeconds * 1000,
    doubleOrNothingActive: false,
    streakBefore: 0,
  });
  const mrAward = result.scoreAwarded.find((a) => a.teamId === mrTeamId);
  assert(mrAward?.points === expected.totalPoints, `ring scoring correct (${result.ringLabel} → ${mrAward?.points} pts)`);
  const expectCorrect = target < lockPos;
  assert(result.opposingGuessCorrect === expectCorrect, `opposing 'left' guess evaluated (${result.opposingGuessCorrect})`);
  assert(result.agentVotePending === false, 'no agent vote when agent role is disabled');

  console.log('\n— Round rotation to game over —');
  let round = 1;
  const totalRounds = state.totalRounds;
  while (round < totalRounds) {
    const nextP = once<{ mindReaderPlayerId: string; roundNumber: number }>(host.socket, EVENTS.ROUND_STARTED);
    host.socket.emit(EVENTS.NEXT_ROUND, {});
    const next = await nextP;
    round = next.roundNumber;
    const nextMr = all.find((c) => c.playerId === next.mindReaderPlayerId)!;
    const loopState = await waitForStatus(host.socket, 'clue_phase');
    nextMr.socket.emit(EVENTS.SUBMIT_CLUE, { roomCode: created.roomCode, clueText: `tur${round}` });
    const mrTeamId = loopState.players.find((p) => p.id === next.mindReaderPlayerId)?.teamId;
    const teammate = all.find(
      (c) => c !== nextMr && loopState.players.find((p) => p.id === c.playerId)?.teamId === mrTeamId,
    )!;
    await new Promise((r) => setTimeout(r, 100));
    teammate.socket.emit(EVENTS.MOVE_NEEDLE, { roomCode: created.roomCode, newPosition: 50 });
    await new Promise((r) => setTimeout(r, 100));
    const revealP = waitForStatus(host.socket, 'reveal_phase'); // opposing guess auto-resolves (600ms in tests)
    teammate.socket.emit(EVENTS.LOCK_NEEDLE, {});
    await once(host.socket, EVENTS.ROUND_RESULT, 30_000);
    await revealP;
  }
  const overP = waitForStatus(host.socket, 'game_over');
  host.socket.emit(EVENTS.NEXT_ROUND, {});
  const over = await overP;
  assert(over.status === 'game_over', `game over after ${totalRounds} rounds (everyone was mind reader once)`);
  assert(over.roundHistory.length === totalRounds, 'round history complete');

  console.log('\n— Skip round & clue timeout —');
  const h2 = mk('Kaptan');
  const s1 = mk('Can');
  const s2 = mk('Elif');
  const created2P = once<{ roomCode: string; playerId: string }>(h2.socket, EVENTS.ROOM_CREATED);
  h2.socket.emit(EVENTS.CREATE_ROOM, {
    hostDisplayName: 'Kaptan',
    settings: { ...DEFAULT_SETTINGS, teamAssignment: 'manual', agentRoleEnabled: false },
  });
  const room2 = await created2P;
  h2.playerId = room2.playerId;
  for (const g of [s1, s2]) {
    const jp = once<{ playerId: string }>(g.socket, EVENTS.ROOM_JOINED);
    g.socket.emit(EVENTS.JOIN_ROOM, { roomCode: room2.roomCode, displayName: g.name });
    g.playerId = (await jp).playerId;
  }

  console.log('\n— Manual team selection —');
  const switchTo = (c: TestClient, teamId: string): Promise<ClientRoomState> => {
    const p = waitForState(c.socket, (rs) => rs.players.find((pl) => pl.id === c.playerId)?.teamId === teamId);
    c.socket.emit(EVENTS.SWITCH_TEAM, { roomCode: room2.roomCode, teamId });
    return p;
  };
  // pile everyone onto red — the game must refuse to start with an empty team
  await switchTo(s1, 'team_red');
  assert(true, 'player can pick a team in manual mode');
  await switchTo(s2, 'team_red');
  const emptyErrP = once<{ code: string }>(h2.socket, EVENTS.ERROR);
  h2.socket.emit(EVENTS.START_GAME, {});
  assert((await emptyErrP).code === 'empty_team', 'game refuses to start with an empty team');
  await switchTo(s2, 'team_blue');

  const skipRound1P = once<{ roundNumber: number }>(h2.socket, EVENTS.ROUND_STARTED);
  h2.socket.emit(EVENTS.START_GAME, {});
  assert((await skipRound1P).roundNumber === 1, 'skip-test game started');

  const skipErrP = once<{ code: string }>(s1.socket, EVENTS.ERROR);
  s1.socket.emit(EVENTS.SKIP_ROUND, { roomCode: room2.roomCode });
  assert((await skipErrP).code === 'not_host', 'non-host cannot skip a round');

  const skipRound2P = once<{ roundNumber: number }>(h2.socket, EVENTS.ROUND_STARTED);
  h2.socket.emit(EVENTS.SKIP_ROUND, { roomCode: room2.roomCode });
  assert((await skipRound2P).roundNumber === 2, 'host skip advances to the next round without scoring');

  // nobody submits a clue in round 2 → the clue timeout must auto-skip to round 3
  const skipRound3P = once<{ roundNumber: number; mindReaderPlayerId: string }>(h2.socket, EVENTS.ROUND_STARTED, 5000);
  const round3 = await skipRound3P;
  assert(round3.roundNumber === 3, 'stalled clue phase auto-skips after the timeout');

  console.log('\n— Mid-game reconnect —');
  // round 3 is running in room2; its MR submits a clue right away (beats the 800ms clue timeout)
  const mrClient = [h2, s1, s2].find((c) => c.playerId === round3.mindReaderPlayerId)!;
  mrClient.socket.emit(EVENTS.SUBMIT_CLUE, { roomCode: room2.roomCode, clueText: 'reconnect-turu' });
  await waitForStatus(h2.socket, 'guessing_phase');

  // a guesser drops and rejoins mid-round: seat, state and private role must come back
  const dropped = [h2, s1, s2].find((c) => c.playerId !== round3.mindReaderPlayerId)!;
  dropped.socket.disconnect();
  const fresh = connect(url, { transports: ['websocket'] });
  const rejoinedP = once<{ playerId: string; roomState: ClientRoomState }>(fresh, EVENTS.ROOM_JOINED);
  const roleAgainP = once<{ role: string }>(fresh, EVENTS.YOUR_ROLE);
  fresh.on('connect', () => fresh.emit(EVENTS.REJOIN_ROOM, { roomCode: room2.roomCode, playerId: dropped.playerId }));
  const rejoined = await rejoinedP;
  assert(rejoined.playerId === dropped.playerId, 'dropped guesser reclaims their seat');
  assert(
    rejoined.roomState.players.find((p) => p.id === dropped.playerId)?.connected === true,
    'rejoined player is marked connected again',
  );
  assert(['agent', 'player'].includes((await roleAgainP).role), 'private role re-delivered after rejoin');
  assert(!JSON.stringify(rejoined.roomState).includes('"hiddenTarget"'), 'rejoin state payload stays sanitized');

  const badRejoinP = once<{ code: string }>(fresh, EVENTS.ERROR);
  fresh.emit(EVENTS.REJOIN_ROOM, { roomCode: room2.roomCode, playerId: 'kotu-niyetli-uuid' });
  assert((await badRejoinP).code === 'player_not_found', 'unknown playerId cannot hijack a seat');

  fresh.disconnect();
  [h2, s1, s2].forEach((c) => c.socket.disconnect());

  console.log('\n— Manual target mode —');
  const h3 = mk('Şef');
  const g3 = mk('Ali');
  const g4 = mk('Veli');
  const trio = [h3, g3, g4];
  trio.forEach((c) =>
    c.socket.on(EVENTS.YOUR_HIDDEN_TARGET, ({ hiddenTarget }: { hiddenTarget: number }) => (c.hiddenTarget = hiddenTarget)),
  );
  const created3P = once<{ roomCode: string; playerId: string }>(h3.socket, EVENTS.ROOM_CREATED);
  h3.socket.emit(EVENTS.CREATE_ROOM, {
    hostDisplayName: 'Şef',
    settings: { ...DEFAULT_SETTINGS, targetMode: 'manual', agentRoleEnabled: false },
  });
  const room3 = await created3P;
  h3.playerId = room3.playerId;
  for (const g of [g3, g4]) {
    const jp = once<{ playerId: string }>(g.socket, EVENTS.ROOM_JOINED);
    g.socket.emit(EVENTS.JOIN_ROOM, { roomCode: room3.roomCode, displayName: g.name });
    g.playerId = (await jp).playerId;
  }
  const round3StartP = once<{ mindReaderPlayerId: string }>(h3.socket, EVENTS.ROUND_STARTED);
  h3.socket.emit(EVENTS.START_GAME, {});
  const manualRound = await round3StartP;
  const mr3 = trio.find((c) => c.playerId === manualRound.mindReaderPlayerId)!;

  await new Promise((r) => setTimeout(r, 150));
  assert(mr3.hiddenTarget === null, 'manual mode: no server-rolled target is sent at round start');

  const noTargetErrP = once<{ code: string }>(mr3.socket, EVENTS.ERROR);
  mr3.socket.emit(EVENTS.SUBMIT_CLUE, { roomCode: room3.roomCode, clueText: 'oyuncak araba' });
  assert((await noTargetErrP).code === 'target_required', 'manual mode: clue without a target is rejected');

  // edge target (0) must be honored — the clue giver can place the target on the dial's edges
  mr3.socket.emit(EVENTS.SUBMIT_CLUE, { roomCode: room3.roomCode, clueText: 'oyuncak araba', targetPosition: 0 });
  const manualState = await waitForStatus(h3.socket, 'guessing_phase');
  assert(mr3.hiddenTarget === 0, `mind reader's edge target (0) confirmed back, not clamped (${mr3.hiddenTarget})`);

  // needle rights: MR's teammate if there is one, otherwise anyone (solo-team fallback)
  const mr3TeamId = manualState.players.find((p) => p.id === mr3.playerId)?.teamId;
  const guesser3 =
    trio.find((c) => c !== mr3 && manualState.players.find((p) => p.id === c.playerId)?.teamId === mr3TeamId) ??
    trio.find((c) => c !== mr3)!;
  guesser3.socket.emit(EVENTS.MOVE_NEEDLE, { roomCode: room3.roomCode, newPosition: 4 });
  await new Promise((r) => setTimeout(r, 100));
  const manualResultP = once<RoundResultPayload>(h3.socket, EVENTS.ROUND_RESULT, 30_000);
  guesser3.socket.emit(EVENTS.LOCK_NEEDLE, {});
  const manualResult = await manualResultP;
  assert(manualResult.hiddenTarget === 0, 'scoring runs against the hand-placed edge target');
  assert(manualResult.ringLabel === 'inner', `4 vs 0 lands in the inner ring (${manualResult.ringLabel})`);
  trio.forEach((c) => c.socket.disconnect());

  console.log('\n— Agent: minimum players —');
  {
    const h = mk('AgentHost');
    const g1 = mk('agA');
    const g2 = mk('agB');
    const cp = once<{ roomCode: string; playerId: string }>(h.socket, EVENTS.ROOM_CREATED);
    h.socket.emit(EVENTS.CREATE_ROOM, { hostDisplayName: 'AgentHost', settings: { ...DEFAULT_SETTINGS }, avatar: '🦄' });
    const c = await cp;
    for (const [g, nm] of [[g1, 'agA'], [g2, 'agB']] as const) {
      const jp = once(g.socket, EVENTS.ROOM_JOINED);
      g.socket.emit(EVENTS.JOIN_ROOM, { roomCode: c.roomCode, displayName: nm, avatar: '🎲' });
      await jp;
    }
    const errP = once<{ code: string }>(h.socket, EVENTS.ERROR);
    h.socket.emit(EVENTS.START_GAME, {});
    assert((await errP).code === 'agent_needs_players', 'agent role blocked below 6 players');
    [h, g1, g2].forEach((x) => x.socket.disconnect());
  }

  console.log('\n— Agent role + unmask vote (6 players) —');
  {
    const names = ['SixHost', 'p1', 'p2', 'p3', 'p4', 'p5'];
    const cls = names.map(mk);
    cls.forEach(watchForLeaks);
    cls.forEach((cl) => cl.socket.on(EVENTS.YOUR_ROLE, ({ role }: { role: string }) => (cl.role = role)));
    cls.forEach((cl) =>
      cl.socket.on(EVENTS.YOUR_HIDDEN_TARGET, ({ hiddenTarget }: { hiddenTarget: number }) => (cl.hiddenTarget = hiddenTarget)),
    );
    const cp = once<{ roomCode: string; playerId: string }>(cls[0].socket, EVENTS.ROOM_CREATED);
    cls[0].socket.emit(EVENTS.CREATE_ROOM, { hostDisplayName: names[0], settings: { ...DEFAULT_SETTINGS }, avatar: '🦄' });
    const c6 = await cp;
    cls[0].playerId = c6.playerId;
    for (let i = 1; i < cls.length; i++) {
      const jp = once<{ playerId: string }>(cls[i].socket, EVENTS.ROOM_JOINED);
      cls[i].socket.emit(EVENTS.JOIN_ROOM, { roomCode: c6.roomCode, displayName: names[i], avatar: '🎲' });
      cls[i].playerId = (await jp).playerId;
    }
    const rsP = once<{ mindReaderPlayerId: string }>(cls[0].socket, EVENTS.ROUND_STARTED);
    cls[0].socket.emit(EVENTS.START_GAME, {});
    const rs6 = await rsP;
    const clue6 = await waitForStatus(cls[0].socket, 'clue_phase');
    const teamOf6 = (pid: string) => clue6.players.find((p) => p.id === pid)!.teamId;
    const mr6 = cls.find((c) => c.playerId === rs6.mindReaderPlayerId)!;
    const mrTeam6 = teamOf6(mr6.playerId);

    // exactly one agent, sitting on the Mind Reader's own team, who also knows the target
    const agentClients = cls.filter((c) => c.role === 'agent');
    assert(agentClients.length === 1, `exactly one agent assigned (${agentClients.length})`);
    const agent6 = agentClients[0];
    assert(teamOf6(agent6.playerId) === mrTeam6, "the agent sits on the Mind Reader's team");
    assert(agent6.hiddenTarget === mr6.hiddenTarget && typeof agent6.hiddenTarget === 'number', 'the agent secretly learns the exact target');
    const otherGuessers6 = cls.filter((c) => c !== mr6 && c !== agent6);
    assert(otherGuessers6.every((c) => c.hiddenTarget === null), 'non-agent guessers never receive the target');

    // the single unmask vote belongs to a random opposing-team member (public in ClientRound)
    const agentVoterId = clue6.currentRound!.agentVoterId!;
    assert(teamOf6(agentVoterId) !== mrTeam6, 'the unmask vote is held by an opposing-team member');

    // drive the round to the agent vote
    const teammate6 = cls.find((c) => c !== mr6 && teamOf6(c.playerId) === mrTeam6)!;
    const rrP = once<RoundResultPayload>(cls[0].socket, EVENTS.ROUND_RESULT);
    const agentVoteP = waitForStatus(cls[0].socket, 'agent_vote');
    mr6.socket.emit(EVENTS.SUBMIT_CLUE, { roomCode: c6.roomCode, clueText: 'test' });
    await waitForStatus(cls[0].socket, 'guessing_phase');
    teammate6.socket.emit(EVENTS.MOVE_NEEDLE, { roomCode: c6.roomCode, newPosition: 50 });
    teammate6.socket.emit(EVENTS.LOCK_NEEDLE, {});
    const rr6 = await rrP;
    assert(rr6.agentVotePending === true, 'agent round holds the identity back for the vote');
    const voteState = await agentVoteP; // round already scored here, penalty not yet applied
    const mrScoreBeforePenalty = voteState.teams.find((t) => t.id === mrTeam6)!.score;

    const voter6 = cls.find((c) => c.playerId === agentVoterId)!;

    // only the designated voter may accuse
    const nonVoter = cls.find((c) => teamOf6(c.playerId) !== mrTeam6 && c.playerId !== agentVoterId)!;
    const nvErrP = once<{ code: string }>(nonVoter.socket, EVENTS.ERROR);
    nonVoter.socket.emit(EVENTS.SUBMIT_AGENT_VOTE, { roomCode: c6.roomCode, suspectId: agent6.playerId });
    assert((await nvErrP).code === 'not_voter', 'a non-designated player cannot cast the unmask vote');

    // the accusation must land on someone from the Mind Reader's team (not the MR, not an opponent)
    const badErrP = once<{ code: string }>(voter6.socket, EVENTS.ERROR);
    voter6.socket.emit(EVENTS.SUBMIT_AGENT_VOTE, { roomCode: c6.roomCode, suspectId: nonVoter.playerId });
    assert((await badErrP).code === 'not_a_suspect', 'accusing an opposing-team member is rejected');

    // the voter correctly fingers the agent → +1 to their team, −1 to the agent's team
    const voteResP = once<AgentVoteResultPayload>(cls[0].socket, EVENTS.AGENT_VOTE_RESULT);
    const finalStateP = waitForStatus(cls[0].socket, 'reveal_phase');
    voter6.socket.emit(EVENTS.SUBMIT_AGENT_VOTE, { roomCode: c6.roomCode, suspectId: agent6.playerId });
    const voteRes = await voteResP;
    assert(voteRes.correct === true && voteRes.agentPlayerId === agent6.playerId, 'the agent is caught and revealed');
    assert(voteRes.awards.some((a) => a.teamId === teamOf6(agentVoterId) && a.points === 1), 'opposing team earns +1 for the catch');
    assert(voteRes.awards.some((a) => a.teamId === mrTeam6 && a.points === -1), "the agent's team takes a −1 penalty");

    const finalState = await finalStateP;
    assert(finalState.teams.find((t) => t.id === mrTeam6)!.score === mrScoreBeforePenalty - 1, "the −1 penalty is applied to the agent's team score");
    for (const c of cls) assert(c.leaks.length === 0, `${c.name}: no agent/target leak before reveal`);
    cls.forEach((c) => c.socket.disconnect());
  }

  console.log('\n— Account system —');
  {
    const jsonHeaders = { 'content-type': 'application/json' };
    const reg = (username: string, password: string) =>
      fetch(`${url}/api/auth/register`, { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ username, password }) });

    const rA = await reg('AliceAcct', 'secret123');
    assert(rA.status === 201, 'register returns 201');
    const aAuth = (await rA.json()) as AuthResponse;
    assert(!!aAuth.token && aAuth.user.username === 'AliceAcct' && aAuth.user.gamesPlayed === 0, 'register returns token + fresh profile');

    assert((await reg('aliceacct', 'other123')).status === 409, 'duplicate username (case-insensitive) rejected');
    assert((await reg('ab', 'secret123')).status === 400, 'too-short username rejected');
    assert((await reg('Charlie', '123')).status === 400, 'too-short password rejected');

    const bAuth = (await (await reg('BobAcct', 'secret123')).json()) as AuthResponse;

    const badLogin = await fetch(`${url}/api/auth/login`, { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ username: 'AliceAcct', password: 'wrong' }) });
    assert(badLogin.status === 401, 'wrong password rejected on login');
    const goodLogin = await fetch(`${url}/api/auth/login`, { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ username: 'aliceacct', password: 'secret123' }) });
    assert(goodLogin.status === 200, 'login succeeds (case-insensitive username)');

    assert((await fetch(`${url}/api/auth/me`)).status === 401, '/me without a token → 401');
    assert((await fetch(`${url}/api/auth/me`, { headers: { authorization: 'Bearer not.a.token' } })).status === 401, '/me with a bad token → 401');
    const meA0 = (await (await fetch(`${url}/api/auth/me`, { headers: { authorization: `Bearer ${aAuth.token}` } })).json()) as ProfileResponse;
    assert(meA0.user.username === 'AliceAcct' && meA0.recentMatches.length === 0, '/me returns the profile + empty history');

    // logged-in play → the game is recorded against the account on game over
    const aSock = connect(url, { transports: ['websocket'], auth: { token: aAuth.token } });
    const bSock = connect(url, { transports: ['websocket'], auth: { token: bAuth.token } });
    const gSock = connect(url, { transports: ['websocket'] }); // a guest, no account
    const created = await new Promise<{ roomCode: string; roomState: ClientRoomState }>((resolve) => {
      aSock.once(EVENTS.ROOM_CREATED, resolve);
      aSock.emit(EVENTS.CREATE_ROOM, { hostDisplayName: 'ignored', settings: { ...DEFAULT_SETTINGS, agentRoleEnabled: false }, avatar: '🦄' });
    });
    assert(
      created.roomState.players[0].displayName === 'AliceAcct' && created.roomState.players[0].userId != null,
      'logged-in host plays under the account name + id (ignoring the sent name)',
    );
    const rc = created.roomCode;
    for (const [sock, nm] of [[bSock, 'ignored2'], [gSock, 'Guesty']] as const) {
      await new Promise<void>((resolve) => {
        sock.once(EVENTS.ROOM_JOINED, () => resolve());
        sock.emit(EVENTS.JOIN_ROOM, { roomCode: rc, displayName: nm, avatar: '🎲' });
      });
    }

    await new Promise<void>((resolve) => {
      aSock.once(EVENTS.ROUND_STARTED, () => resolve());
      aSock.emit(EVENTS.START_GAME, { roomCode: rc });
    });
    for (let i = 0; i < 12; i++) {
      const st = await new Promise<ClientRoomState>((resolve) => {
        aSock.once(EVENTS.ROOM_STATE_UPDATE, ({ roomState }: { roomState: ClientRoomState }) => resolve(roomState));
        aSock.emit(EVENTS.SKIP_ROUND, { roomCode: rc });
      });
      if (st.status === 'game_over') break;
    }
    const meA1 = (await (await fetch(`${url}/api/auth/me`, { headers: { authorization: `Bearer ${aAuth.token}` } })).json()) as ProfileResponse;
    assert(meA1.user.gamesPlayed === 1, `game recorded to the host account (gamesPlayed=${meA1.user.gamesPlayed})`);
    assert(meA1.recentMatches.length === 1 && meA1.recentMatches[0].players === 3, 'a match-history row is written with the right headcount');
    const meB1 = (await (await fetch(`${url}/api/auth/me`, { headers: { authorization: `Bearer ${bAuth.token}` } })).json()) as ProfileResponse;
    assert(meB1.user.gamesPlayed === 1, "the teammate's account also recorded the game");
    [aSock, bSock, gSock].forEach((s) => s.disconnect());
  }

  console.log('\n— Security audit (§6) —');
  for (const c of all) {
    assert(c.leaks.length === 0, `${c.name}: no hiddenTarget/agentPlayerId leaked in broadcasts${c.leaks.length ? ` → ${c.leaks.join(', ')}` : ''}`);
  }

  all.forEach((c) => c.socket.disconnect());
  io.close();
  httpServer.close();

  console.log(failures === 0 ? '\n🎉 ALL CHECKS PASSED' : `\n💥 ${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('\n💥 flow test crashed:', err);
  process.exit(1);
});
