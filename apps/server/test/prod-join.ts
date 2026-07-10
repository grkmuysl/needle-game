/** Join an existing room on the deployed server (proves cross-client prod play).
 *  Usage: npx tsx test/prod-join.ts <server-url> <roomCode> <name>
 */
import { io as connect } from 'socket.io-client';
import { EVENTS } from '@needle/shared';

const [url, roomCode, name] = process.argv.slice(2);
if (!url || !roomCode) throw new Error('usage: tsx test/prod-join.ts <url> <roomCode> [name]');

setTimeout(() => {
  console.error('❌ timeout');
  process.exit(1);
}, 15_000);

const s = connect(url, { transports: ['websocket'] });
s.on(EVENTS.ERROR, (e: { message: string }) => {
  console.error(`❌ ${e.message}`);
  process.exit(1);
});
s.on('connect', () => s.emit(EVENTS.JOIN_ROOM, { roomCode, displayName: name || 'Deniz' }));
s.on(EVENTS.ROOM_JOINED, ({ roomState }: { roomState: { players: { displayName: string }[] } }) => {
  console.log(`✅ joined ${roomCode} — players: ${roomState.players.map((p) => p.displayName).join(', ')}`);
  // stay connected briefly so the host screen can show the guest
  setTimeout(() => {
    s.disconnect();
    process.exit(0);
  }, 8000);
});
