/**
 * viewer.js — Remote desktop viewer
 *
 * Connects to the server WebSocket, renders JPEG frames onto a <canvas>,
 * and forwards mouse + keyboard events back to the server.
 *
 * Features:
 *   • Hardware-accelerated JPEG decode via createImageBitmap()
 *   • Live FPS / latency counters
 *   • Automatic reconnect with exponential back-off
 *   • Optional pointer lock for full mouse capture
 *   • Proportional coordinate scaling (canvas CSS size → remote resolution)
 *   • Mouse: move, click, right-click, double-click, scroll
 *   • Keyboard: all keys forwarded; browser shortcuts suppressed while canvas focused
 */
'use strict';

(function () {
  // ── State ─────────────────────────────────────────────────────────────────
  const token     = sessionStorage.getItem('token');
  const serverUrl = sessionStorage.getItem('serverUrl');

  if (!token || !serverUrl) {
    window.location.href = 'index.html';
    return;
  }

  let ws             = null;
  let remoteW        = 1920;
  let remoteH        = 1080;
  let reconnectDelay = 1000;       // ms, doubles on each failure
  let pingInterval   = null;
  let lastPingSent   = 0;
  let latencyMs      = 0;
  let frameCount     = 0;
  let lastFpsTime    = performance.now();
  let currentFps     = 0;
  let pointerLocked  = false;
  let lockedX        = 0;          // tracked remote cursor X in pointer-lock mode
  let lockedY        = 0;

  // Throttle mouse-move events to the configured FPS
  let lastMouseMove  = 0;

  // ── DOM refs ──────────────────────────────────────────────────────────────
  const canvas         = document.getElementById('screen');
  const ctx            = canvas.getContext('2d');
  const overlay        = document.getElementById('overlay');
  const overlayMsg     = document.getElementById('overlayMsg');
  const retryBtn       = document.getElementById('retryBtn');
  const statusDot      = document.getElementById('statusDot');
  const statusText     = document.getElementById('statusText');
  const fpsDisplay     = document.getElementById('fpsDisplay');
  const latencyDisplay = document.getElementById('latencyDisplay');
  const resDisplay     = document.getElementById('resDisplay');
  const disconnectBtn  = document.getElementById('disconnectBtn');
  const fullscreenBtn  = document.getElementById('fullscreenBtn');
  const lockBtn        = document.getElementById('lockBtn');

  // ── WebSocket ─────────────────────────────────────────────────────────────

  function connect() {
    setStatus('connecting');
    showOverlay('Connecting…', false);

    const wsBase = serverUrl.replace(/^http/, 'ws');
    ws = new WebSocket(`${wsBase}/ws?token=${encodeURIComponent(token)}`);
    ws.binaryType = 'arraybuffer';

    ws.onopen = () => {
      reconnectDelay = 1000;
      setStatus('connected');
      hideOverlay();
      // Heartbeat ping every 5 s
      pingInterval = setInterval(sendPing, 5000);
    };

    ws.onmessage = (e) => {
      if (e.data instanceof ArrayBuffer) {
        renderFrame(e.data);
      } else {
        handleJsonMessage(e.data);
      }
    };

    ws.onclose = (e) => {
      clearInterval(pingInterval);
      if (e.code === 1008) {
        // Unauthorized — token expired; go back to login
        sessionStorage.clear();
        window.location.href = 'index.html';
        return;
      }
      setStatus('disconnected');
      scheduleReconnect();
    };

    ws.onerror = () => {
      setStatus('error');
    };
  }

  function scheduleReconnect() {
    showOverlay(`Reconnecting in ${reconnectDelay / 1000}s…`, false);
    setTimeout(() => {
      if (ws && ws.readyState !== WebSocket.CLOSED) return;
      connect();
    }, reconnectDelay);
    reconnectDelay = Math.min(reconnectDelay * 2, 16000);
  }

  function sendPing() {
    if (ws && ws.readyState === WebSocket.OPEN) {
      lastPingSent = Date.now();
      send({ type: 'ping', ts: lastPingSent });
    }
  }

  function handleJsonMessage(raw) {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    switch (msg.type) {
      case 'info':
        remoteW = msg.width  || remoteW;
        remoteH = msg.height || remoteH;
        canvas.width  = remoteW;
        canvas.height = remoteH;
        resDisplay.textContent = `${remoteW} × ${remoteH}`;
        break;
      case 'pong':
        latencyMs = Date.now() - (msg.ts || lastPingSent);
        latencyDisplay.textContent = `${latencyMs} ms`;
        break;
      case 'error':
        console.error('[ws] Server error:', msg.message);
        break;
    }
  }

  // ── Rendering ─────────────────────────────────────────────────────────────

  async function renderFrame(buffer) {
    try {
      const blob   = new Blob([buffer], { type: 'image/jpeg' });
      const bitmap = await createImageBitmap(blob);
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();

      // FPS counter
      frameCount++;
      const now = performance.now();
      if (now - lastFpsTime >= 1000) {
        currentFps = Math.round(frameCount * 1000 / (now - lastFpsTime));
        frameCount = 0;
        lastFpsTime = now;
        fpsDisplay.textContent = `${currentFps} fps`;
      }
    } catch (err) {
      console.warn('[viewer] Frame decode error:', err);
    }
  }

  // ── Input forwarding ──────────────────────────────────────────────────────

  function send(obj) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(obj));
    }
  }

  /** Convert a canvas-relative (CSS pixel) coordinate to remote pixel. */
  function scaleCoord(clientX, clientY) {
    const rect   = canvas.getBoundingClientRect();
    const scaleX = remoteW / rect.width;
    const scaleY = remoteH / rect.height;
    return {
      x: Math.round((clientX - rect.left) * scaleX),
      y: Math.round((clientY - rect.top)  * scaleY),
    };
  }

  // Mouse move (both normal and pointer-lock)
  document.addEventListener('mousemove', (e) => {
    if (!isCanvasFocused()) return;

    const now = Date.now();
    if (now - lastMouseMove < 16) return; // cap at ~60 Hz
    lastMouseMove = now;

    if (pointerLocked) {
      lockedX = Math.max(0, Math.min(remoteW, lockedX + e.movementX * (remoteW / canvas.getBoundingClientRect().width)));
      lockedY = Math.max(0, Math.min(remoteH, lockedY + e.movementY * (remoteH / canvas.getBoundingClientRect().height)));
      send({ type: 'mousemove', x: Math.round(lockedX), y: Math.round(lockedY) });
    } else {
      const pos = scaleCoord(e.clientX, e.clientY);
      if (pos.x >= 0 && pos.x <= remoteW && pos.y >= 0 && pos.y <= remoteH) {
        send({ type: 'mousemove', ...pos });
      }
    }
  });

  canvas.addEventListener('mousedown', (e) => {
    canvas.focus();
    e.preventDefault();
    const pos    = pointerLocked ? { x: Math.round(lockedX), y: Math.round(lockedY) } : scaleCoord(e.clientX, e.clientY);
    const button = ['left', 'middle', 'right'][e.button] || 'left';
    send({ type: 'mousedown', ...pos, button });
  });

  canvas.addEventListener('mouseup', (e) => {
    e.preventDefault();
    const pos    = pointerLocked ? { x: Math.round(lockedX), y: Math.round(lockedY) } : scaleCoord(e.clientX, e.clientY);
    const button = ['left', 'middle', 'right'][e.button] || 'left';
    send({ type: 'mouseup', ...pos, button });
  });

  canvas.addEventListener('dblclick', (e) => {
    e.preventDefault();
    const pos = scaleCoord(e.clientX, e.clientY);
    send({ type: 'dblclick', ...pos, button: 'left' });
  });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    send({ type: 'scroll', deltaX: e.deltaX, deltaY: e.deltaY });
  }, { passive: false });

  // Block browser context menu on canvas
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // Keyboard — captured only while canvas has focus
  document.addEventListener('keydown', (e) => {
    if (!isCanvasFocused()) return;

    // Allow Ctrl+Shift+I/J for DevTools (developer convenience)
    if (e.ctrlKey && e.shiftKey && (e.key === 'I' || e.key === 'J')) return;

    e.preventDefault();
    send({
      type:     'keydown',
      key:      e.key,
      ctrlKey:  e.ctrlKey,
      altKey:   e.altKey,
      shiftKey: e.shiftKey,
      metaKey:  e.metaKey,
    });
  });

  // ── Pointer lock ──────────────────────────────────────────────────────────

  lockBtn.addEventListener('click', () => {
    if (pointerLocked) {
      document.exitPointerLock();
    } else {
      // Sync lock start position to current canvas centre
      const rect = canvas.getBoundingClientRect();
      lockedX = remoteW / 2;
      lockedY = remoteH / 2;
      canvas.requestPointerLock();
    }
  });

  document.addEventListener('pointerlockchange', () => {
    pointerLocked = document.pointerLockElement === canvas;
    lockBtn.classList.toggle('active', pointerLocked);
    lockBtn.title = pointerLocked ? 'Release pointer lock (Esc)' : 'Toggle pointer lock';
  });

  // ── Fullscreen ────────────────────────────────────────────────────────────

  fullscreenBtn.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  });

  document.addEventListener('fullscreenchange', () => {
    const isFs = !!document.fullscreenElement;
    fullscreenBtn.title = isFs ? 'Exit fullscreen' : 'Toggle fullscreen';
  });

  // ── Controls ──────────────────────────────────────────────────────────────

  disconnectBtn.addEventListener('click', () => {
    if (ws) ws.close(1000, 'User disconnected');
    sessionStorage.clear();
    window.location.href = 'index.html';
  });

  retryBtn.addEventListener('click', () => {
    retryBtn.classList.add('hidden');
    connect();
  });

  // ── Status helpers ────────────────────────────────────────────────────────

  function setStatus(state) {
    statusDot.className  = `status-dot ${state}`;
    statusText.textContent = {
      connecting:   'Connecting…',
      connected:    'Connected',
      disconnected: 'Disconnected',
      error:        'Error',
    }[state] || state;
  }

  function showOverlay(msg, showRetry) {
    overlayMsg.textContent = msg;
    retryBtn.classList.toggle('hidden', !showRetry);
    overlay.classList.remove('hidden');
  }

  function hideOverlay() {
    overlay.classList.add('hidden');
  }

  function isCanvasFocused() {
    return document.activeElement === canvas || pointerLocked || document.fullscreenElement;
  }

  // ── Init ──────────────────────────────────────────────────────────────────

  canvas.setAttribute('tabindex', '0');
  canvas.focus();
  connect();

}());
