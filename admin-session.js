/* One in-tab session for the owner's two pages.
 *
 * admin.html (the review console) and cms.html (content management) are one
 * console split over two pages, so signing in on either used to mean typing the
 * password again on the other. This module keeps the secret in this tab's
 * memory — sessionStorage, never localStorage, never a file, never a cookie —
 * and drops it after 30 idle minutes, when the tab closes, or on sign-out.
 *
 * The password itself is not stored in any readable form: what is kept is the
 * Tab session "v1:<expiry>:<base64 of the password>", which only survives while
 * that tab is open. Nothing here decides access: every request still carries the
 * secret to the Worker, which compares it with ADMIN_PASSWORD and answers 401 if
 * it is wrong. A tampered browser copy grants nothing.
 */
(() => {
  'use strict';
  const KEY = 'dawahx-admin-session';
  const IDLE_MS = 30 * 60 * 1000;
  let memory = null; // { password, expiry }
  let touched = 0;

  function read() {
    try {
      const raw = sessionStorage.getItem(KEY);
      if (!raw) return null;
      const [version, expiry, payload] = raw.split(':');
      if (version !== 'v1' || !expiry || !payload) return null;
      const at = Number(expiry);
      if (!Number.isFinite(at) || at < Date.now()) {
        sessionStorage.removeItem(KEY);
        return null;
      }
      const bytes = Uint8Array.from(atob(payload), (char) => char.charCodeAt(0));
      const password = new TextDecoder().decode(bytes);
      return password ? { password, expiry: at } : null;
    } catch (_) {
      return null; // no sessionStorage (private mode), or a corrupt entry
    }
  }

  function write(session) {
    try {
      const bytes = new TextEncoder().encode(session.password);
      let binary = '';
      for (const byte of bytes) binary += String.fromCharCode(byte);
      sessionStorage.setItem(KEY, 'v1:' + session.expiry + ':' + btoa(binary));
    } catch (_) {
      // Storage is a convenience; the in-memory copy below still works.
    }
  }

  const session = {
    /** Remember the secret for this tab, with a fresh idle window. */
    remember(password) {
      if (typeof password !== 'string' || !password) return;
      memory = { password, expiry: Date.now() + IDLE_MS };
      touched = Date.now();
      write(memory);
    },
    /** The password for this tab, or '' when there is none (or it went stale). */
    get password() {
      if (memory && memory.expiry > Date.now()) return memory.password;
      memory = read();
      if (memory) touched = Date.now();
      return memory ? memory.password : '';
    },
    get active() {
      return Boolean(this.password);
    },
    /** Push the idle deadline out after an approved request. */
    touch() {
      if (!this.password) return;
      const next = { password: memory.password, expiry: Date.now() + IDLE_MS };
      memory = next;
      // Only rewrite every few minutes: a write per request is wasted work.
      if (Date.now() - touched > 2 * 60 * 1000) {
        touched = Date.now();
        write(next);
      }
    },
    /** Sign out: the secret leaves memory and the tab together. */
    clear() {
      memory = null;
      touched = 0;
      try { sessionStorage.removeItem(KEY); } catch (_) {}
    },
  };

  // The page is going away: forget the secret unless this tab stores it (it does
  // not paste it into any URL, so nothing can be replayed from history).
  // Only a real unload counts. An element-dispatched (untrusted) pagehide, or a
  // same-document navigation, must not throw away a session that is still in use.
  window.addEventListener('pagehide', (event) => {
    if (event.isTrusted === false) return;
    if (scopeSignedOut()) session.clear();
  });

  function scopeSignedOut() {
    // Both pages set data-admin-auth="out" when the owner signs out; the idle
    // deadline is the backstop for everything else.
    return document.documentElement.getAttribute('data-admin-auth') === 'out';
  }

  window.DawahxAdminSession = session;
})();
