/* admin-draft.js — a draft that survives a closed tab.
 *
 * «নিজের লেখা»-য় লেখা শেষ করে «খসড়া সংরক্ষণ» চাপতে হয়। A browser closed by
 * accident, a laptop that slept, an update that reloaded the tab: the text was
 * gone. This module keeps the editor's text in this tab, a second after typing
 * stops, and offers it back the next time the editor opens.
 *
 * What it deliberately does NOT do:
 *   · no request — a draft is not saved to the Worker behind the owner's back;
 *   · no localStorage — the text stays in the tab and disappears with it, like the
 *     password does (admin-session.js makes the same choice, for the same reason);
 *   · no silent overwrite — a restored draft never replaces text the owner is
 *     typing; it is offered, and taking it is one click.
 */
(() => {
  'use strict';
  if (window.DawahxDraft) return;

  const KEY = 'dawahx-own-draft:v1';
  const MAX_AGE = 12 * 60 * 60 * 1000; // half a day: older text is not a draft any more

  function read() {
    try {
      const raw = sessionStorage.getItem(KEY);
      if (!raw) return null;
      const value = JSON.parse(raw);
      if (!value || typeof value !== 'object') return null;
      if (!value.at || Date.now() - value.at > MAX_AGE) {
        sessionStorage.removeItem(KEY);
        return null;
      }
      const text = String(value.body || '');
      const title = String(value.title || '');
      if (!text.trim() && !title.trim()) return null;
      return { title, body: text, at: Number(value.at) || 0, id: Number(value.id) || 0 };
    } catch (_) {
      return null;
    }
  }

  function write(fields) {
    try {
      const value = {
        title: String((fields && fields.title) || ''),
        body: String((fields && fields.body) || ''),
        id: Number(fields && fields.id) || 0,
        at: Date.now(),
      };
      if (!value.title.trim() && !value.body.trim()) {
        sessionStorage.removeItem(KEY);
        return;
      }
      sessionStorage.setItem(KEY, JSON.stringify(value));
    } catch (_) {
      // no sessionStorage (private mode): the editor still works, it just cannot
      // promise to remember. Nothing is reported, because nothing is broken.
    }
  }

  function clear() {
    try { sessionStorage.removeItem(KEY); } catch (_) {}
  }

  /** How long ago it was typed, in whole minutes, for the offer line. */
  // Bengali digits, because everything else on the page counts in them.
  const bn = (value) => new Intl.NumberFormat('bn-BD').format(Number(value) || 0);

  function age(at) {
    const minutes = Math.max(0, Math.round((Date.now() - (Number(at) || 0)) / 60000));
    if (minutes < 1) return 'এইমাত্র';
    if (minutes < 60) return bn(minutes) + ' মিনিট আগে';
    return bn(Math.floor(minutes / 60)) + ' ঘণ্টা আগে';
  }

  // `pending` is what the last `write()` stored, so the pagehide flush below can
  // write again without the caller having to hand it back.
  let pending = null;
  function keep(fields) {
    pending = { title: String((fields && fields.title) || ''), body: String((fields && fields.body) || ''), id: Number(fields && fields.id) || 0 };
    write(fields);
  }

  const api = { read, write: keep, clear, age, KEY, MAX_AGE, get pending() { return pending; } };

  // The tab is closing or being hidden: write once more, so the last few words
  // are not lost to whatever throttled the typing.
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('pagehide', () => { if (pending) write(pending); });
  }

  window.DawahxDraft = api;
})();
