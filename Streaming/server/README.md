# Remote Desktop — Server

Node.js server that captures your screen via FFmpeg, streams MJPEG frames over an authenticated WebSocket, and forwards mouse/keyboard input using robotjs.

---

## Prerequisites

| Requirement | Notes |
|-------------|-------|
| **Node.js ≥ 18** | [nodejs.org](https://nodejs.org) |
| **FFmpeg** | Must be on `PATH`. Download from [ffmpeg.org](https://ffmpeg.org/download.html) or `winget install ffmpeg` / `brew install ffmpeg` |
| **Python + C++ build tools** | Required by robotjs (native module) |

### Windows build tools (run once as Administrator)
```powershell
npm install --global windows-build-tools
# or install Visual Studio Build Tools manually
```

### macOS build tools
```bash
xcode-select --install
```
Then grant **Accessibility** permission to Terminal (System Preferences → Privacy & Security → Accessibility).  
For screen capture, grant **Screen Recording** permission to Terminal as well.

### Linux
```bash
sudo apt install libxtst-dev libpng++-dev build-essential
```

---

## Setup

```bash
# 1. Install dependencies
npm install

# 2. Copy and fill in environment file
cp .env.example .env

# 3. Generate a bcrypt hash for your admin password
npm run hash-password
# Copy the output PASSWORD_HASH=... line into .env

# 4. Generate a JWT secret
node -e "console.log('JWT_SECRET=' + require('crypto').randomBytes(48).toString('hex'))"
# Copy into .env
```

---

## Running

```bash
# Production
npm start

# Development (auto-restart on file change)
npm run dev
```

The server listens on `http://localhost:3000` by default.

---

## Exposing over HTTPS

Your work browser needs to reach this server. The easiest options:

### ngrok (recommended for quick setup)
```bash
# Install: https://ngrok.com/download
ngrok http 3000
# Output: https://xxxx.ngrok-free.app  ← use this as Server URL in the browser
```

### Cloudflare Tunnel (free, persistent URL)
```bash
# Install cloudflared, then:
cloudflared tunnel --url http://localhost:3000
```

Set `CORS_ORIGIN` in `.env` to your Firebase Hosting URL before starting the server.

---

## Configuration reference

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3000` | HTTP listen port |
| `JWT_SECRET` | *(random)* | **Set this** — long random string |
| `PASSWORD_HASH` | — | **Required** — bcrypt hash of admin password |
| `CORS_ORIGIN` | `http://localhost:5000` | Allowed client origin |
| `CAPTURE_WIDTH` | `1920` | Capture width in pixels |
| `CAPTURE_HEIGHT` | `1080` | Capture height in pixels |
| `CAPTURE_FPS` | `30` | Target frame rate |
| `JPEG_QUALITY` | `5` | FFmpeg JPEG quality (1=best, 31=worst) |
| `AVFOUNDATION_INDEX` | `1` | macOS screen device index |
| `DISPLAY` | `:0.0` | Linux X11 display |
| `DISPLAY_OFFSET_X/Y` | `0` | Windows: capture offset for secondary monitors |

---

## Architecture

```
Browser (HTTPS)
    │  POST /auth/login → JWT
    │  WS   /ws?token=JWT
    ▼
Express + ws server
    │  auth middleware
    │
    ├── ScreenCapture (capture.js)
    │     FFmpeg → MJPEG stdout → parsed JPEG frames → WebSocket binary
    │
    └── handleInput (input.js)
          WebSocket JSON → robotjs mouse/keyboard
```
