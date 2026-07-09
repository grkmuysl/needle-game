import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import { GameServer } from './game';

export function createApp(): { httpServer: http.Server; io: Server } {
  const app = express();

  app.get('/health', (_req, res) => {
    res.json({ ok: true, name: 'needle-game-server' });
  });

  // Single-service deploy: if the web guest app has been built, serve it from
  // this process too — same origin for HTTP and Socket.IO, no CORS headaches.
  const webDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web-guest/dist');
  if (fs.existsSync(webDist)) {
    app.use(express.static(webDist));
    app.get('*', (_req, res) => res.sendFile(path.join(webDist, 'index.html')));
  } else {
    app.get('/', (_req, res) => res.json({ ok: true, name: 'needle-game-server' }));
  }

  const httpServer = http.createServer(app);
  const io = new Server(httpServer, {
    // same-origin in production; CORS_ORIGIN (comma-separated) covers separate-host setups and dev
    cors: { origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : '*' },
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
