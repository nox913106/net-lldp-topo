/* A page that follows the data.

   One stream from the server (app/api/live.py) says which topics changed; useLive(topics, load) runs `load` when one of its topics did.
   What makes it dependable is the rest:
     - what changed while the stream was away is known when it is back: every topic has a counter, and the first message has all of them
     - a stream can be dead without anybody saying so (a laptop that slept, a firewall that forgot): silence for too long opens a new one
     - with no stream at all the page still refreshes on a timer, as it did before there was one */
import { onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { get } from './base.js';

/** connecting | live | lost: what the light in the header shows */
export const link = ref('connecting');
/** The server has other pages than this one (it was upgraded) */
export const outdated = ref(false);

const born = performance.now();
const listeners = new Set();
let stream = null, known = null, build = null, heard = 0, tries = 0, retry = 0, dim = 0, wantHidden = false;

const SILENCE = 50000;       // the server says something at least every 20 s

function tell(topics) {
  if (topics.length) for (const l of [...listeners]) if (topics.some(x => l.topics.includes(x))) l.changed();
}

function close() {
  stream?.close();
  stream = null;
}

function lost() {
  close();
  // A moment's break is not worth a red light
  if (!dim && link.value !== 'lost') dim = setTimeout(() => { dim = 0; link.value = 'lost'; }, 1500);
  clearTimeout(retry);
  retry = setTimeout(connect, Math.min(15000, 500 * 2 ** tries++) * (0.7 + 0.6 * Math.random()));
  // Refused rather than away? Then this answers 401, and the page goes to the login
  if (tries > 1) get('/auth/me', { background: true }).catch(() => {});
}

function connect() {
  close();
  clearTimeout(retry);
  if (document.hidden && !wantHidden) return;       // again when somebody looks
  heard = performance.now();
  const s = stream = new EventSource('/api/v1/live');
  const on = (name, work) => s.addEventListener(name, e => {
    if (s !== stream) return;
    heard = performance.now();
    work(JSON.parse(e.data));
  });
  on('hello', ({ topics, build: b }) => {
    clearTimeout(dim);
    dim = tries = 0;
    link.value = 'live';
    if (build === null) build = b; else if (b !== build) outdated.value = true;
    // The first time there is nothing to compare with; what matters is what changed after the page began to load
    const since = (performance.now() - born) / 1000 + 2;
    const moved = Object.keys(topics).filter(x => (known ? known[x] !== topics[x][0] : topics[x][1] < since));
    known = Object.fromEntries(Object.entries(topics).map(([x, [seq]]) => [x, seq]));
    tell(moved);
  });
  on('message', changes => {
    Object.assign(known ??= {}, changes);
    tell(Object.keys(changes));
  });
  on('ping', () => {});
  on('bye', () => { lost(); get('/auth/me').catch(() => {}); });
  s.onerror = () => { if (s === stream) lost(); };
}

export function startLive() {
  connect();
  setInterval(() => { if (stream && performance.now() - heard > SILENCE) lost(); }, 5000);
  addEventListener('online', connect);
  addEventListener('pagehide', close);
  addEventListener('pageshow', e => { if (e.persisted) connect(); });       // the Back button showed the page as it was
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { if (!stream) connect(); } else if (!wantHidden) close();
  });
}

/** Keeps something up to date for as long as the component is there.
    load({ signal, background }) fetches and shows it; when a newer run starts, `signal` ends the one before it, so an answer that comes late cannot replace a newer one.
      every   how often without being told, in ms
      wall    for a screen that is watched, not worked at: it goes on while hidden (a sound), and keeps the login alive
      now     false: the first run is the page's own business
    → { loading: the first run is not over, error: why the last one failed, refresh(): because somebody asked } */
export function useLive(topics, load, { every = 60000, wall = false, now = true } = {}) {
  const state = reactive({ loading: true, error: null, refresh: () => run(false) });
  let current = null, waiting = 0, stale = false, last = -Infinity, cost = 0, gone = false;

  async function run(background) {
    clearTimeout(waiting);
    waiting = 0;
    stale = false;
    current?.abort();
    const mine = current = new AbortController(), began = performance.now();
    try {
      await load({ signal: mine.signal, background: background && !wall });
      if (mine === current) state.error = null;
    } catch (e) {
      if (mine === current && e.name !== 'AbortError') state.error = e;
    } finally {
      if (mine === current) {
        current = null;
        last = performance.now();
        cost = last - began;
        state.loading = false;
        if (stale) changed();
      }
    }
  }

  /** Soon, but not more often than the answers come: a poll of 500 devices announces changes for a minute */
  function changed() {
    stale = true;
    if (gone || waiting || current || (document.hidden && !wall)) return;
    waiting = setTimeout(() => run(true), Math.max(0, last + Math.min(10000, Math.max(800, cost * 5)) - performance.now()));
  }

  const listener = { topics, changed };
  const shown = () => { if (!document.hidden && stale) changed(); };
  let timer;
  onMounted(() => {
    listeners.add(listener);
    if (wall && !wantHidden) { wantHidden = true; if (!stream) connect(); }
    document.addEventListener('visibilitychange', shown);
    timer = setInterval(() => { if (performance.now() - last >= every * 0.9) changed(); }, every);
    if (now) run(false);
  });
  onBeforeUnmount(() => {
    gone = true;
    listeners.delete(listener);
    document.removeEventListener('visibilitychange', shown);
    clearInterval(timer);
    clearTimeout(waiting);
    current?.abort();
    current = null;
  });
  return state;
}
