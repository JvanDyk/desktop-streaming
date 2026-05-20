# Remote Desktop — Client

Static web app hosted on Firebase Hosting. Displays the MJPEG stream from the server on a `<canvas>` and forwards mouse/keyboard events back.

---

## Setup

```bash
# Install Firebase CLI (once, globally)
npm install -g firebase-tools

# Login
firebase login
```

Update `.firebaserc` with your Firebase project ID:
```json
{ "projects": { "default": "YOUR-FIREBASE-PROJECT-ID" } }
```

---

## Deploy

```bash
cd client
firebase deploy --only hosting
# Output: https://YOUR-PROJECT-ID.web.app
```

Copy this URL into the server's `CORS_ORIGIN` env variable, then restart the server.

---

## Local development

```bash
firebase serve --only hosting
# Serves on http://localhost:5000
```

---

## Usage

1. Open the deployed URL (or `http://localhost:5000`)
2. Enter the **Server URL** — the ngrok/Cloudflare Tunnel HTTPS address of your home PC
3. Enter your **admin password**
4. Click **Connect** — you'll be taken to the viewer

### Viewer controls

| Action | Description |
|--------|-------------|
| Click canvas | Focus keyboard capture |
| Mouse | Forwarded to remote (proportionally scaled) |
| Scroll wheel | Forwarded to remote |
| All keyboard keys | Forwarded to remote (Ctrl+Shift+I/J still open DevTools) |
| 🔒 Lock button | Toggle pointer lock (Esc to release) |
| ⛶ Fullscreen | Toggle fullscreen |
| → Disconnect | Return to login |

---

## No Firebase? Serve locally instead

Serve `client/public/` with any static server:
```bash
npx serve client/public -p 5000
```
