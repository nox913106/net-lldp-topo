/**
 * Keeping what is on the screen the same as what is in the database.
 *
 * The server says *what* changed ("alerts", "devices"), over one stream of
 * Server-Sent Events per browser tab (app/core/live.py). Whatever is on the
 * screen registers the topics it shows and a function that asks for them
 * again; the answers come from the ordinary REST endpoints.
 *
 *     useLive(['devices', 'metrics'], async ctx => {
 *       const data = await apiRequest(url, quiet(ctx))
 *       if (ctx.current()) devices.value = data.devices
 *     })
 *
 * A push that is missed must never leave a page wrong for good, so:
 *   - every (re)connection asks for everything once more
 *   - while the stream is down, each source goes back to a timer
 *   - while it is up, there is still a slow one underneath
 */
import { onActivated, onDeactivated, onMounted, onUnmounted, reactive } from 'vue'
import { API_BASE } from './api.js'

// The server says something at least every 15 s (a ping). A connection that
// has been silent for this long is dead, whatever the browser thinks: a
// laptop that slept, a firewall that forgot it.
const SILENCE = 45000
const RETRY_MAX = 30000
const SLOW_POLL = 300
// The map and the alert list are what a wall display shows, and looking at
// them counts as being there (patient() in api.js). On a night when nothing
// changes this timer is all the server hears from them, so it has to be well
// under the shortest idle limit an administrator can set: 5 minutes
// (AuthSettings in app/core/sysconf.py).
export const WALL_POLL = 120

export const live = reactive({
  // connecting: not yet · live: changes are pushed · polling: on a timer
  state: 'connecting',
  // A newer interface is on the server than the one running here
  updateReady: false,
})

const sources = new Set()
let stream = null
let heard = 0
let retry = 1000
let retryTimer = null
let build = null

// -- sources ----------------------------------------------------------------

async function run(source, ctx) {
  if (ctx.background && source.busy) {
    // It may have read the table just before this change: once more after
    source.again = true
    return
  }
  const seq = ++source.seq
  source.busy += 1
  source.startedAt = performance.now()
  try {
    // current(): false once a newer request was made - another page of the
    // list, another map - so a slow old answer cannot overwrite a new one
    await source.load({ background: false, ...ctx, current: () => seq === source.seq })
  } catch (error) {
    console.error('Refresh failed:', error)
  } finally {
    source.busy -= 1
    if (!source.busy && source.again) {
      source.again = false
      if (sources.has(source)) run(source, { background: true })
    }
  }
}

/**
 * Load now, and again whenever one of the topics changes, for as long as the
 * component is on the screen. Returns the function to call when the operator
 * asks for something else (a filter, another page).
 *
 * every:     seconds between requests while there is no stream
 * everyLive: the same while there is one - for what changes by itself, like
 *            "last heard from 90 s ago", which no write announces
 */
export function useLive(topics, load, { every = 30, everyLive = SLOW_POLL } = {}) {
  const source = {
    topics: new Set(topics), load, every, everyLive,
    seq: 0, busy: 0, again: false, startedAt: 0,
  }
  const start = ctx => {
    if (sources.has(source)) return
    sources.add(source)
    run(source, ctx)
  }
  const stop = () => {
    sources.delete(source)
    source.seq += 1 // an answer still on its way is no longer wanted
  }
  onMounted(() => start({}))
  onActivated(() => start({ background: true }))
  onDeactivated(stop)
  onUnmounted(stop)
  return (ctx = {}) => run(source, ctx)
}

function changed(topics) {
  for (const source of sources) {
    if (topics.some(topic => source.topics.has(topic))) run(source, { background: true })
  }
}

setInterval(() => {
  const now = performance.now()
  for (const source of sources) {
    const every = live.state === 'live' ? source.everyLive : source.every
    if (now - source.startedAt > every * 1000) run(source, { background: true })
  }
  if (stream && now - heard > SILENCE) reconnect()
}, 1000)

// -- the stream ---------------------------------------------------------------

function on(name, handler) {
  stream.addEventListener(name, event => {
    heard = performance.now()
    handler(JSON.parse(event.data || '{}'))
  })
}

export function connect() {
  clearTimeout(retryTimer)
  if (stream) return
  heard = performance.now()
  stream = new EventSource(`${API_BASE}/events`)
  on('hello', data => {
    retry = 1000
    live.state = data.live ? 'live' : 'polling'
    if (build === null) build = data.build
    else if (data.build !== build) live.updateReady = true
    // Nobody announced to us what happened while we were not listening
    for (const source of sources) run(source, { background: true })
  })
  on('state', data => { live.state = data.live ? 'live' : 'polling' })
  on('change', data => changed(data.topics))
  on('ping', () => {})
  // Logged out, disabled, or no longer allowed to see this: where that leads
  // is for the server to say, and it does when it is asked for the page
  on('logout', () => {
    disconnect()
    location.reload()
  })
  stream.onerror = () => {
    live.state = 'polling'
    // The browser retries by itself, except after an answer that was not a
    // stream: a 401, or the proxy's 502 while the server restarts
    if (stream?.readyState === EventSource.CLOSED) reconnect()
  }
}

function disconnect() {
  stream?.close()
  stream = null
}

function reconnect() {
  disconnect()
  live.state = 'polling'
  checkLogin()
  clearTimeout(retryTimer)
  retryTimer = setTimeout(connect, retry)
  retry = Math.min(retry * 2, RETRY_MAX)
}

// Is it the network, or are we no longer let in? A 401 here sends the browser
// to the login page (static/js/util.js). An account that was turned into a
// guest, or has to change its password, still gets an answer - but to nothing
// else, so the page is asked for again. Anything else is worth retrying.
async function checkLogin() {
  try {
    const response = await fetch(`${API_BASE}/auth/me`, { headers: { 'X-Background-Refresh': '1' } })
    const me = response.ok ? await response.json() : null
    if (me && (me.role === 'guest' || me.must_change_password)) location.reload()
  } catch { /* the network: connect() tries again */ }
}

// Over HTTP/2, which is how it is deployed (deploy/nginx.conf), a stream
// costs nothing. Over HTTP/1.1 a browser opens six connections to a server
// at most, for all its tabs together, and six forgotten tabs would take them
// all - so there, a tab nobody is looking at lets go of its stream and is
// back on the timer.
const shared = /^h[23]/.test(performance.getEntriesByType('navigation')[0]?.nextHopProtocol || '')
let hiddenTimer = null
document.addEventListener('visibilitychange', () => {
  clearTimeout(hiddenTimer)
  if (!document.hidden) {
    if (!stream) { retry = 1000; connect() }
  } else if (!shared) {
    hiddenTimer = setTimeout(() => {
      disconnect()
      clearTimeout(retryTimer)
      live.state = 'polling'
    }, 10000)
  }
})
window.addEventListener('online', () => { if (!stream) { retry = 1000; connect() } })
