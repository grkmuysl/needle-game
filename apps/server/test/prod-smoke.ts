/** Production smoke test: create a room + join a guest against the deployed server.
 *  Usage: npx tsx test/prod-smoke.ts https://needle-game-production.up.railway.app
 */
import { io as connect } from 'socket.io-client';
import { EVENTS, DEFAULT_SETTINGS } from '@needle/shared';

const URL = process.argv[2];
if (!URL) throw new Error('usage: tsx test/prod-smoke.ts <server-url>');

const fail = (msg: string) => {
  console.error(`❌ ${msg}`);
  process.exit(1);
};
setTimeout(() => fail('timeout — no response from server in 20s'), 20_000);

const host = connect(URL, { transports: ['websocket'] });
host.on('connect_error', (e) => fail(`connect_error: ${e.message}`));
host.on('connect', () => {
  console.log('✅ websocket connected');
  host.emit(EVENTS.CREATE_ROOM, { hostDisplayName: 'SmokeHost', settings: { ...DEFAULT_SETTINGS } });
});
host.on(EVENTS.ROOM_CREATED, ({ roomCode }: { roomCode: string }) => {
  console.log(`✅ room created: ${roomCode}`);
  const guest = connect(URL, { transports: ['websocket'] });
  guest.on('connect', () => guest.emit(EVENTS.JOIN_ROOM, { roomCode, displayName: 'SmokeGuest' }));
  guest.on(EVENTS.ROOM_JOINED, ({ roomState }: { roomState: { players: unknown[] } }) => {
    console.log(`✅ guest joined, players: ${roomState.players.length}`);
    console.log('🎉 PROD SMOKE PASSED');
    host.disconnect();
    guest.disconnect();
    process.exit(0);
  });
});
