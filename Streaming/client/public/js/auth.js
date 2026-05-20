/**
 * auth.js — Login page logic
 *
 * Reads the server URL + password from the form, POSTs to /auth/login,
 * stores the JWT + server URL in sessionStorage, and redirects to viewer.html.
 *
 * sessionStorage is used (not localStorage) so credentials are cleared when
 * the browser tab is closed.
 */
'use strict';

(function () {
  const form       = document.getElementById('loginForm');
  const serverInput = document.getElementById('serverUrl');
  const pwInput    = document.getElementById('password');
  const togglePw   = document.getElementById('togglePw');
  const errorMsg   = document.getElementById('errorMsg');
  const loginBtn   = document.getElementById('loginBtn');
  const btnText    = document.getElementById('btnText');
  const btnSpinner = document.getElementById('btnSpinner');

  // ── Restore last-used server URL ────────────────────────────────────────
  const savedUrl = localStorage.getItem('serverUrl');
  if (savedUrl) serverInput.value = savedUrl;

  // ── Toggle password visibility ───────────────────────────────────────────
  togglePw.addEventListener('click', () => {
    const isText = pwInput.type === 'text';
    pwInput.type = isText ? 'password' : 'text';
  });

  // ── Form submit ──────────────────────────────────────────────────────────
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideError();

    const rawUrl  = serverInput.value.trim().replace(/\/$/, '');
    const password = pwInput.value;

    if (!rawUrl) {
      return showError('Server URL is required.');
    }
    if (!isValidUrl(rawUrl)) {
      return showError('Enter a valid URL (e.g. https://xxxx.ngrok.io).');
    }
    if (!password) {
      return showError('Password is required.');
    }

    setLoading(true);

    try {
      const res = await fetch(`${rawUrl}/auth/login`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ password }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || `Server returned ${res.status}`);
      }

      // Persist server URL for convenience (not the token — session only)
      localStorage.setItem('serverUrl', rawUrl);

      sessionStorage.setItem('token',     data.token);
      sessionStorage.setItem('serverUrl', rawUrl);

      window.location.href = 'viewer.html';
    } catch (err) {
      showError(err.message || 'Connection failed. Check the server URL and try again.');
    } finally {
      setLoading(false);
    }
  });

  // ── Helpers ──────────────────────────────────────────────────────────────

  function showError(msg) {
    errorMsg.textContent = msg;
    errorMsg.classList.remove('hidden');
  }

  function hideError() {
    errorMsg.textContent = '';
    errorMsg.classList.add('hidden');
  }

  function setLoading(on) {
    loginBtn.disabled = on;
    btnText.textContent = on ? 'Connecting…' : 'Connect';
    btnSpinner.classList.toggle('hidden', !on);
  }

  function isValidUrl(str) {
    try {
      const u = new URL(str);
      return u.protocol === 'http:' || u.protocol === 'https:';
    } catch {
      return false;
    }
  }
}());
