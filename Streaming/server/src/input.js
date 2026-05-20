'use strict';
/**
 * Mouse and keyboard input forwarding via robotjs.
 *
 * robotjs requires native compilation (node-gyp).
 * Windows:  needs Python + Visual C++ Build Tools
 *           npm install --global windows-build-tools (run as admin)
 * macOS:    needs Xcode CLT — xcode-select --install
 *           Also grant Accessibility permission to Terminal/Node in
 *           System Preferences → Security & Privacy → Accessibility
 * Linux:    apt install libxtst-dev libpng++-dev
 *
 * If robotjs is not available the server still streams video; input is ignored
 * and a warning is logged.
 */

let robot = null;
try {
  robot = require('robotjs');
  robot.setMouseDelay(0);   // disable robotjs built-in delay
  robot.setKeyboardDelay(0);
  console.log('[input] robotjs loaded — input forwarding enabled');
} catch (err) {
  console.warn('[input] robotjs not available — input forwarding disabled:', err.message);
}

// Map browser KeyboardEvent.key values → robotjs key names
const KEY_MAP = {
  Enter:       'enter',
  Escape:      'escape',
  Backspace:   'backspace',
  Delete:      'delete',
  Tab:         'tab',
  ' ':         'space',
  Space:       'space',
  ArrowUp:     'up',
  ArrowDown:   'down',
  ArrowLeft:   'left',
  ArrowRight:  'right',
  Home:        'home',
  End:         'end',
  PageUp:      'pageup',
  PageDown:    'pagedown',
  Insert:      'insert',
  PrintScreen: 'printscreen',
  CapsLock:    'capslock',
  NumLock:     'numlock',
  ScrollLock:  'scrolllock',
  Pause:       'pause',
  Control:     'control',
  Alt:         'alt',
  Shift:       'shift',
  Meta:        os_platform() === 'darwin' ? 'command' : 'super',
  F1:  'f1',  F2:  'f2',  F3:  'f3',  F4:  'f4',
  F5:  'f5',  F6:  'f6',  F7:  'f7',  F8:  'f8',
  F9:  'f9',  F10: 'f10', F11: 'f11', F12: 'f12',
};

function os_platform() {
  return require('os').platform();
}

// Modifier key names used in robotjs
const MODIFIER_MAP = {
  ctrlKey:  'control',
  altKey:   'alt',
  shiftKey: 'shift',
  metaKey:  os_platform() === 'darwin' ? 'command' : 'super',
};

/**
 * Process a single input command sent from the browser client.
 *
 * Command shape (JSON sent over WebSocket):
 *   { type: 'mousemove', x, y }
 *   { type: 'mousedown', x, y, button }   button: 'left'|'right'|'middle'
 *   { type: 'mouseup',   x, y, button }
 *   { type: 'click',     x, y, button }
 *   { type: 'dblclick',  x, y, button }
 *   { type: 'scroll',    x, y, deltaX, deltaY }
 *   { type: 'keydown',   key, ctrlKey, altKey, shiftKey, metaKey }
 *   { type: 'type',      text }           — paste/type a string
 */
function handleInput(cmd) {
  if (!robot) return;

  try {
    switch (cmd.type) {
      case 'mousemove':
        robot.moveMouse(clamp(cmd.x), clamp(cmd.y));
        break;

      case 'mousedown':
        robot.moveMouse(clamp(cmd.x), clamp(cmd.y));
        robot.mouseToggle('down', toButton(cmd.button));
        break;

      case 'mouseup':
        robot.moveMouse(clamp(cmd.x), clamp(cmd.y));
        robot.mouseToggle('up', toButton(cmd.button));
        break;

      case 'click':
        robot.moveMouse(clamp(cmd.x), clamp(cmd.y));
        robot.mouseClick(toButton(cmd.button), false);
        break;

      case 'dblclick':
        robot.moveMouse(clamp(cmd.x), clamp(cmd.y));
        robot.mouseClick(toButton(cmd.button), true);
        break;

      case 'scroll': {
        // robotjs scrollMouse(x, y) — positive y scrolls down
        const dx = Math.round((cmd.deltaX || 0) / 30);
        const dy = Math.round((cmd.deltaY || 0) / 30);
        if (dx !== 0 || dy !== 0) robot.scrollMouse(dx, dy);
        break;
      }

      case 'keydown': {
        const robotKey = resolveKey(cmd.key);
        if (!robotKey) break;

        const mods = buildModifiers(cmd);
        if (mods.length > 0) {
          robot.keyTap(robotKey, mods);
        } else {
          robot.keyTap(robotKey);
        }
        break;
      }

      case 'type':
        if (cmd.text && typeof cmd.text === 'string') {
          robot.typeString(cmd.text);
        }
        break;

      default:
        break;
    }
  } catch (err) {
    console.error('[input] Error handling command:', err.message);
  }
}

// ── Helpers ────────────────────────────────────────────────────────────────

function clamp(v) {
  return Math.max(0, Math.round(v));
}

function toButton(b) {
  if (b === 'right')  return 'right';
  if (b === 'middle') return 'middle';
  return 'left';
}

function resolveKey(key) {
  if (!key) return null;
  if (KEY_MAP[key]) return KEY_MAP[key];
  // Single printable characters — use as-is (lowercase)
  if (key.length === 1) return key.toLowerCase();
  return null;
}

function buildModifiers(cmd) {
  return Object.entries(MODIFIER_MAP)
    .filter(([prop]) => cmd[prop])
    .map(([, robotName]) => robotName);
}

module.exports = { handleInput };
