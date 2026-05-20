'use strict';
/**
 * Screen capture via FFmpeg.
 *
 * Spawns FFmpeg with the appropriate input device for the host platform and
 * emits individual JPEG frames on the 'frame' event.
 *
 * Capture only runs while at least one WebSocket client is connected;
 * it starts automatically on the first addClient() call and stops
 * 5 seconds after the last removeClient() call.
 *
 * Platform input devices:
 *   Windows  — gdigrab   (no extra install needed)
 *   macOS    — avfoundation (grant Screen Recording permission in System Prefs)
 *   Linux    — x11grab   (needs a running X server; DISPLAY env var must be set)
 */

const { spawn }       = require('child_process');
const { EventEmitter } = require('events');
const os              = require('os');
const { execSync }    = require('child_process');
const config          = require('./config');

// ── Helpers ──────────────────────────────────────────────────────────────────

function checkFfmpeg() {
  try {
    execSync('ffmpeg -version', { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/**
 * Build the FFmpeg argument list for the current platform.
 * Outputs MJPEG frames to stdout via image2pipe.
 */
function buildArgs() {
  const { captureWidth, captureHeight, captureFps, jpegQuality } = config;
  const platform = os.platform();
  const args = [];

  if (platform === 'win32') {
    args.push(
      '-f', 'gdigrab',
      '-framerate', String(captureFps),
      '-offset_x', String(config.displayOffsetX),
      '-offset_y', String(config.displayOffsetY),
      '-video_size', `${captureWidth}x${captureHeight}`,
      '-draw_mouse', '1',
      '-i', 'desktop',
    );
  } else if (platform === 'darwin') {
    // avfoundation — device index from env (default 1 = primary screen)
    args.push(
      '-f', 'avfoundation',
      '-framerate', String(captureFps),
      '-capture_cursor', '1',
      '-i', `${config.avfoundationIndex}:none`,
    );
  } else {
    // Linux / X11
    args.push(
      '-f', 'x11grab',
      '-framerate', String(captureFps),
      '-video_size', `${captureWidth}x${captureHeight}`,
      '-i', `${config.xDisplay}+${config.displayOffsetX},${config.displayOffsetY}`,
      '-draw_mouse', '1',
    );
  }

  // MJPEG output → stdout
  args.push(
    '-vf', `scale=${captureWidth}:${captureHeight}`,
    '-c:v', 'mjpeg',
    '-q:v', String(jpegQuality),
    '-f', 'image2pipe',
    '-vcodec', 'mjpeg',
    'pipe:1',
  );

  return args;
}

// ── ScreenCapture ─────────────────────────────────────────────────────────────

class ScreenCapture extends EventEmitter {
  constructor() {
    super();
    this.setMaxListeners(100); // allow many concurrent WebSocket clients
    this._process = null;
    this._buffer  = Buffer.alloc(0);
    this._clients = new Set();     // set of client IDs currently connected
    this._stopTimer = null;
  }

  /** Register a new client; starts FFmpeg if this is the first one. */
  addClient(id) {
    this._clients.add(id);
    if (this._stopTimer) {
      clearTimeout(this._stopTimer);
      this._stopTimer = null;
    }
    if (this._clients.size === 1) {
      this._start();
    }
  }

  /** Unregister a client; stops FFmpeg 5 s after the last client leaves. */
  removeClient(id) {
    this._clients.delete(id);
    if (this._clients.size === 0) {
      this._stopTimer = setTimeout(() => {
        if (this._clients.size === 0) this._stop();
      }, 5000);
    }
  }

  // ── private ─────────────────────────────────────────────────────────────

  _start() {
    if (this._process) return;

    if (!checkFfmpeg()) {
      console.error('[capture] ffmpeg not found — install FFmpeg and ensure it is on PATH');
      return;
    }

    console.log('[capture] Starting FFmpeg capture');
    this._process = spawn('ffmpeg', buildArgs(), { stdio: ['ignore', 'pipe', 'pipe'] });

    this._process.stdout.on('data', (chunk) => {
      this._buffer = Buffer.concat([this._buffer, chunk]);
      this._extractFrames();
    });

    this._process.stderr.on('data', (data) => {
      const msg = data.toString();
      // FFmpeg writes its startup banner to stderr; only show actual errors
      if (/error|failed|invalid/i.test(msg)) {
        console.error('[ffmpeg]', msg.trim());
      }
    });

    this._process.on('exit', (code) => {
      console.log(`[capture] FFmpeg exited (code ${code})`);
      this._process = null;
      this._buffer  = Buffer.alloc(0);
    });

    this._process.on('error', (err) => {
      console.error('[capture] Spawn error:', err.message);
      this._process = null;
    });
  }

  _stop() {
    if (this._process) {
      this._process.kill('SIGTERM');
      this._process = null;
    }
    this._buffer = Buffer.alloc(0);
  }

  /**
   * Parse concatenated JPEG frames from the FFmpeg stdout buffer.
   *
   * JPEG frames begin with SOI (0xFF 0xD8) and end with EOI (0xFF 0xD9).
   * In JPEG entropy-coded data 0xFF bytes are byte-stuffed as 0xFF 0x00,
   * so a raw 0xFF 0xD9 sequence in the stream is always a genuine EOI marker.
   */
  _extractFrames() {
    const SOI = Buffer.from([0xFF, 0xD8]);
    const EOI = Buffer.from([0xFF, 0xD9]);
    let pos = 0;

    while (true) {
      const soiIdx = this._buffer.indexOf(SOI, pos);
      if (soiIdx === -1) break;

      const eoiIdx = this._buffer.indexOf(EOI, soiIdx + 2);
      if (eoiIdx === -1) break; // frame not yet complete

      const frame = this._buffer.slice(soiIdx, eoiIdx + 2);
      this.emit('frame', frame);
      pos = eoiIdx + 2;
    }

    // Keep only the unprocessed tail
    if (pos > 0) {
      this._buffer = this._buffer.slice(pos);
    }

    // Safety valve — should never exceed a few hundred KB per frame
    if (this._buffer.length > 8 * 1024 * 1024) {
      console.warn('[capture] Buffer overflow — resetting');
      this._buffer = Buffer.alloc(0);
    }
  }
}

module.exports = new ScreenCapture();
