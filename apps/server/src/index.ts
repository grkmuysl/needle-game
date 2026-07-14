import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import { AVATARS, AUTH_LIMITS, USERNAME_PATTERN } from '@needle/shared';
import { GameServer } from './game';
import {
  addConcept,
  authenticateUser,
  createUser,
  deleteConcept,
  getEnabledConcepts,
  getRecentMatches,
  getUserById,
  initDb,
  listCategories,
  listConcepts,
  updateConcept,
} from './db';
import { bearerToken, signToken, verifyToken } from './auth';

const here = path.dirname(fileURLToPath(import.meta.url));

export function createApp(): { httpServer: http.Server; io: Server } {
  initDb();
  const app = express();
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ ok: true, name: 'needle-game-server' });
  });

  // Public: just the pack names + how many active questions each holds. Safe to
  // expose (no question text) — the host's room-setup screen needs this to offer packs.
  app.get('/api/public/categories', (_req, res) => {
    // read-only, no secrets — allow any origin so a separate-host web client can read it too
    res.set('Access-Control-Allow-Origin', '*');
    res.json(listCategories().filter((c) => c.enabled > 0).map((c) => ({ name: c.name, enabled: c.enabled })));
  });

  // Public: the enabled question pairs, so the host's pack picker can preview a pack's
  // contents before choosing it. Question text isn't secret — players see it in-game.
  app.get('/api/public/concepts', (_req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    res.json(getEnabledConcepts().map((c) => ({ left: c.left, right: c.right, category: c.category ?? '' })));
  });

  // ---- account system (optional accounts: guests still quick-join) ----
  // CORS for the auth API — dev serves web on :5173 hitting the server on :3001;
  // in production the web app is same-origin so this is a harmless no-op.
  app.use('/api/auth', (req, res, next) => {
    res.set('Access-Control-Allow-Origin', req.headers.origin || '*');
    res.set('Vary', 'Origin');
    res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  app.post('/api/auth/register', (req, res) => {
    const username = String(req.body?.username ?? '').trim();
    const password = String(req.body?.password ?? '');
    const avatar = AVATARS.includes(req.body?.avatar) ? (req.body.avatar as string) : AVATARS[0];
    if (!USERNAME_PATTERN.test(username))
      return res.status(400).json({ error: 'Kullanıcı adı 3-16 karakter olmalı (harf, rakam veya _).' });
    if (password.length < AUTH_LIMITS.passwordMin || password.length > AUTH_LIMITS.passwordMax)
      return res.status(400).json({ error: `Şifre en az ${AUTH_LIMITS.passwordMin} karakter olmalı.` });
    const user = createUser(username, password, avatar);
    if (user === 'taken') return res.status(409).json({ error: 'Bu kullanıcı adı zaten alınmış.' });
    res.status(201).json({ token: signToken(user.id), user });
  });

  app.post('/api/auth/login', (req, res) => {
    const username = String(req.body?.username ?? '').trim();
    const password = String(req.body?.password ?? '');
    const user = authenticateUser(username, password);
    if (!user) return res.status(401).json({ error: 'Kullanıcı adı veya şifre hatalı.' });
    res.json({ token: signToken(user.id), user });
  });

  app.get('/api/auth/me', (req, res) => {
    const uid = verifyToken(bearerToken(req.header('authorization')));
    if (uid === null) return res.status(401).json({ error: 'unauthorized' });
    const user = getUserById(uid);
    if (!user) return res.status(401).json({ error: 'unauthorized' });
    res.json({ user, recentMatches: getRecentMatches(uid) });
  });

  // ---- question management API (admin) ----
  const adminKey = process.env.ADMIN_KEY || 'dev-admin-key';
  const requireAdmin: express.RequestHandler = (req, res, next) => {
    if (req.header('x-admin-key') === adminKey) return next();
    res.status(401).json({ error: 'unauthorized' });
  };

  app.get('/api/concepts', requireAdmin, (_req, res) => {
    res.json(listConcepts());
  });

  app.get('/api/categories', requireAdmin, (_req, res) => {
    res.json(listCategories());
  });

  app.post('/api/concepts', requireAdmin, (req, res) => {
    const row = addConcept(req.body?.left, req.body?.right, req.body?.category);
    if (!row) return res.status(400).json({ error: 'left/right zorunlu (1-60 karakter), kategori en fazla 40 karakter' });
    res.status(201).json(row);
  });

  app.put('/api/concepts/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'geçersiz id' });
    const row = updateConcept(id, req.body ?? {});
    if (!row) return res.status(req.body && Object.keys(req.body).length ? 400 : 404).json({ error: 'bulunamadı veya geçersiz alanlar' });
    res.json(row);
  });

  app.delete('/api/concepts/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || !deleteConcept(id)) return res.status(404).json({ error: 'bulunamadı' });
    res.json({ ok: true });
  });

  // admin UI (the page itself is public; every API call it makes needs the key)
  app.get('/admin', (_req, res) => {
    res.sendFile(path.resolve(here, '../admin/index.html'));
  });

  // Single-service deploy: if the web guest app has been built, serve it from
  // this process too — same origin for HTTP and Socket.IO, no CORS headaches.
  const webDist = path.resolve(here, '../../web-guest/dist');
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
  io.on('connection', (socket) => {
    // optional auth: a signed token in the handshake ties this socket to an account
    const uid = verifyToken(socket.handshake.auth?.token);
    if (uid !== null) {
      const user = getUserById(uid);
      if (user) {
        socket.data.userId = user.id;
        socket.data.accountName = user.username;
        socket.data.accountAvatar = user.avatar;
      }
    }
    game.attach(socket);
  });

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
