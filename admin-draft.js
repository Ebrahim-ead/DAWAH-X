/* admin-draft.js — a draft that survives a closed tab.
 *
 * «নিজের লেখা»-য় লেখা শেষ করে «খসড়া সংরক্ষণ» চাপতে হয়। A browser closed by
 * accident, a laptop that slept, an update that reloaded the tab: the text was
 * gone. This module keeps the editor's text in this tab, a second after typing
 * stops, and offers it back the next time the editor opens.
 *
 * The text is kept in BOTH storages, and that is the point: sessionStorage is the
 * fast in-tab copy, localStorage is the one that survives the tab being closed or
 * the browser restarting. Only the text, the title and the article id — the secret
 * that unlocks the panel is not here at all: it lives in sessionStorage and dies
 * with the tab (admin-session.js makes that choice for the same reason).
 *
 * What it deliberately does NOT do:
 *   · no request — a draft is not saved to the Worker behind the owner's back;
 *   · no silent overwrite — a restored draft never replaces text the owner is
 *     typing; it is offered, and taking it is one click;
 *   · nothing is written to either storage until the editor is actually used, so
 *     opening the console and locking it leaves nothing on the machine.
 */
(() => {
  'use strict';
  if (window.DawahxDraft) return;

  // One key per place a draft can be typed. «own» is the article editor; «answer»
  // is the reply box on a question. They are separate slots so signing out of one
  // (or saving an article) can never erase the other's text.
  const KEY = 'dawahx-own-draft:v1';
  const keys = { own: KEY, answer: 'dawahx-answer-draft:v1' };
  // «answer:7» is question 7's own draft. A slot name that is not a key is looked
  // up in `keys`; anything else becomes part of a key of its own, so one question's
  // draft can never overwrite another's or the article's.
  const keyFor = (which) => {
    const name = String(which || 'own');
    return keys[name] || (name.startsWith('answer:') ? 'dawahx-answer-draft:' + name.slice(7) + ':v1' : keys.own);
  };
  const MAX_AGE = 12 * 60 * 60 * 1000; // half a day: older text is not a draft any more

  // Both stores answer the same three questions. sessionStorage is read first
  // because it is the copy this tab was typing into a moment ago; localStorage is
  // what a closed tab left behind. A browser in private mode can throw on either,
  // so every call is guarded and a missing store is simply an empty one.
  function store(name) {
    try {
      const found = window[name];
      if (!found || typeof found.getItem !== 'function') return null;
      return found;
    } catch (_) {
      return null;
    }
  }
  function get(key) {
    for (const name of ['sessionStorage', 'localStorage']) {
      const found = store(name);
      if (!found) continue;
      try {
        const raw = found.getItem(key);
        if (raw) return raw;
      } catch (_) { /* private mode, or a quota answer */ }
    }
    return null;
  }
  // Written to both: if either storage is refused the other still keeps the text.
  function put(key, value) {
    for (const name of ['sessionStorage', 'localStorage']) {
      const found = store(name);
      if (!found) continue;
      try { found.setItem(key, value); } catch (_) { /* one store failing is not a failure */ }
    }
  }
  function drop(key) {
    for (const name of ['sessionStorage', 'localStorage']) {
      const found = store(name);
      if (!found) continue;
      try { found.removeItem(key); } catch (_) { /* nothing to remove, or no store */ }
    }
  }

  function read(which) {
    const key = keyFor(which);
    try {
      const raw = get(key);
      if (!raw) return null;
      const value = JSON.parse(raw);
      if (!value || typeof value !== 'object') return null;
      if (!value.at || Date.now() - value.at > MAX_AGE) {
        drop(key);
        return null;
      }
      const text = String(value.body || '');
      const title = String(value.title || '');
      if (!text.trim() && !title.trim()) return null;
      return {
        title, body: text,
        subtitle: String(value.subtitle || ''),
        at: Number(value.at) || 0, id: Number(value.id) || 0,
      };
    } catch (_) {
      return null;
    }
  }

  function write(fields, which) {
    const key = keyFor(which);
    try {
      const value = {
        title: String((fields && fields.title) || ''),
        body: String((fields && fields.body) || ''),
        // উপশিরোনাম লেখার অংশ, তবে Worker-এ এর আলাদা কলাম নেই — তাই খসড়ায়
        // এটি রাখা হয়, নইলে ট্যাব বন্ধ হলে লেখক যা লিখেছিলেন তা হারিয়ে যেত।
        subtitle: String((fields && fields.subtitle) || ''),
        id: Number(fields && fields.id) || 0,
        at: Date.now(),
      };
      if (!value.title.trim() && !value.body.trim()) {
        drop(key);
        return;
      }
      put(key, JSON.stringify(value));
    } catch (_) {
      // no sessionStorage (private mode): the editor still works, it just cannot
      // promise to remember. Nothing is reported, because nothing is broken.
    }
  }

  function clear(which) {
    drop(keyFor(which));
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
  let pendingSlot = 'own';
  function keep(fields, which) {
    const next = String(which || 'own');
    pendingSlot = (keys[next] || next.startsWith('answer:')) ? next : 'own';
    pending = {
      title: String((fields && fields.title) || ''),
      body: String((fields && fields.body) || ''),
      id: Number(fields && fields.id) || 0,
    };
    write(fields, pendingSlot);
  }

  const api = {
    read,
    write: keep,
    clear,
    age,
    keys,
    KEYS: keys,
    MAX_AGE,
    get pending() { return pending; },
    get slot() { return pendingSlot; },
    /** Which key holds the draft for a slot — tests read it, the page never needs to. */
    keyFor,
  };


  // The tab is closing or being hidden: write once more, so the last few words
  // are not lost to whatever throttled the typing.
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('pagehide', () => { if (pending) write(pending, pendingSlot); });
  }

  window.DawahxDraft = api;
})();
