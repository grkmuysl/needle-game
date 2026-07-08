import http from 'node:http';
import express from 'express';
import { Server } from 'socket.io';
import { GameServer } from './game';

export function createApp(): { httpServer: http.Server; io: Server } {
  const app = express();
  app.get('/', (_req, res) => {
    res.json({ ok: true, name: 'needle-game-server' });
  });

  const httpServer = http.createServer(app);
  const io = new Server(httpServer, {
    cors: { origin: '*' }, // MVP: tighten to the real web-guest origin before production
  });

  const game = new GameServer(io);
  io.on('connection', (socket) => game.attach(socket));

  return { httpServer, io };
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop()!);
if (isMain) {
  const port = Number(process.env.PORT) || 3001;
  const { httpServer } = createApp();
  httpServer.listen(port, () => {
    console.log(`🎯 The Needle server listening on :${port}`);
  });
}
