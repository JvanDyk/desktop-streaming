'use strict';
/**
 * Remote Desktop Streaming Server
 *
 * Endpoints:
 *   POST /auth/login          — validate password, return JWT
 *   GET  /health              — liveness probe
 *   WS   /ws?token=<jwt>      — authenticated WebSocket:
 *          server → client: binary JPEG frames
 *          server → client: JSON { type:'info', width, height, fps }
 *          client → server: JSON input commands (mousemove, keydown, …)
 */

require('dotenv').config();
const http        = require('http');
const crypto      = require('crypto');
const express     = require('express');
const { WebSocketServer } = require('ws');
const helmet      = require('helmet');
const cors        = require('cors');
const rateLimit   = require('express-rate-limit');

const { login, validateToken } = require('./auth');
const capture     = require('./capture');
const { handleInput } = require('./input');
const config      = require('./config');

// ── Express app ───────────────────────────────────────────────────────────────

const app = express();

app.use(helmet({ crossOriginEmbedderPolicy: false }));
app.use(express.json({ limit: '4kb' }));
app.use(cors({
  origin:         config.corsOrigin,
  methods:        ['GET', 'POST'],
  allowedHeaders: ['Content-Type'],
}));

// Rate-limit login to 10 attempts per 15 minutes
const loginLimiter = rateLimit({
  windowMs:        15 * 60 * 1000,
  max:             10,
  message:         { error: 'Too many login attempts — try again later' },
  standardHeaders: true,
  legacyHeaders:   false,
});

// ── Routes ────────────────────────────────────────────────────────────────────

app.post('/auth/login', loginLimiter, (req, res) => {
  const { password } = req.body;

  if (!password || typeof password !== 'string' || password.length > 256) {
    return res.status(400).json({ error: 'Password required' });
  }

  try {
    const token = login(password);
    if (!token) {
      return res.status(401).json({ error: 'Invalid password' });
    }
    return res.json({ token });
  } catch (err) {
    console.error('[auth]', err.message);
    return res.status(500).json({ error: 'Authentication error' });
  }
});

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: Date.now() });
});

// ── WebSocket ─────────────────────────────────────────────────────────────────

const server = http.createServer(app);
const wss    = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws, req) => {
  // Parse token from query string (?token=xxx)
  const reqUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const token  = reqUrl.searchParams.get('token');

  if (!validateToken(token)) {
    ws.send(JSON.stringify({ type: 'error', message: 'Unauthorized' }));
    ws.close(1008, 'Unauthorized');
    return;
  }

  const clientId = crypto.randomBytes(8).toString('hex');
  console.log(`[ws] Client connected  — ${clientId}`);

  // Tell the client the remote screen dimensions so it can scale coordinates
  ws.send(JSON.stringify({
    type:   'info',
    width:  config.captureWidth,
    height: config.captureHeight,
    fps:    config.captureFps,
  }));

  // Register with the capture singleton (starts FFmpeg if first client)
  capture.addClient(clientId);

  // Forward each JPEG frame to this WebSocket client
  function onFrame(frame) {
    if (ws.readyState === ws.OPEN) {
      ws.send(frame, { binary: true }, (err) => {
        if (err) console.error(`[ws] Send error (${clientId}):`, err.message);
      });
    }
  }
  capture.on('frame', onFrame);

  // Handle input commands from the browser
  ws.on('message', (data) => {
    if (typeof data !== 'string' && !Buffer.isBuffer(data)) return;
    try {
      const cmd = JSON.parse(data.toString());
      if (cmd && typeof cmd.type === 'string') {
        handleInput(cmd);
      }
    } catch {
      // Ignore malformed messages
    }
  });

  function cleanup() {
    console.log(`[ws] Client disconnected — ${clientId}`);
    capture.removeListener('frame', onFrame);
    capture.removeClient(clientId);
  }

  ws.on('close', cleanup);
  ws.on('error', (err) => {
    console.error(`[ws] Client error (${clientId}):`, err.message);
    cleanup();
  });
});

// ── Start ─────────────────────────────────────────────────────────────────────

server.listen(config.port, () => {
  console.log(`[server] Listening on http://localhost:${config.port}`);
  console.log(`[server] WebSocket endpoint: ws://localhost:${config.port}/ws`);

  if (!process.env.PASSWORD_HASH) {
    console.warn('[server] ⚠  PASSWORD_HASH not set — run: npm run hash-password');
  }
});

// Graceful shutdown
function shutdown() {
  capture._stop?.();
  server.close(() => process.exit(0));
}
process.on('SIGTERM', shutdown);
process.on('SIGINT',  shutdown);
