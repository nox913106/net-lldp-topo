/* What every page needs: the texts, the requests, the account, and a few ways to write a value. */
import { reactive, ref, shallowRef } from 'vue';

// ---------------------------------------------------------------- texts
// The tables are static/js/i18n.js and i18n-admin.js, which the page loads before this.
const texts = window.i18n;
texts.init();
export const lang = ref(texts.currentLang);
document.documentElement.lang = lang.value;

/** The text of a key, in the language chosen; {n} in it is replaced by values.n */
export function t(key, values) {
  const text = texts.translations[lang.value]?.[key] || texts.translations.en[key] || key;
  return values ? text.replace(/\{(\w+)\}/g, (all, name) => values[name] ?? all) : text;
}
export function setLang(to) {
  texts.setLanguage(to);
  lang.value = texts.currentLang;
  document.documentElement.lang = lang.value;
}

// ------------------------------------------------------- what is remembered
/** Per browser; a blocked storage just means the defaults */
export function pref(key, fallback) { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } }
export function setPref(key, value) { try { localStorage.setItem(key, value); } catch { /* blocked */ } }

// ------------------------------------------------------------- requests
const API = '/api/v1';

/** The server answered, and it was a no: `message` is its own explanation */
export class Refused extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code; }
}
/** No answer at all */
export class Unreachable extends Error {}

let leaving = false;
function toLogin(next) {
  if (leaving) return;
  leaving = true;
  location.href = '/login' + (next ? '?next=' + encodeURIComponent(location.pathname + location.search + location.hash) : '');
}

/** The answer itself, for a file; everything else uses get() and send().
    stay: this is the login page, which does not go to itself.
    background: the page brings itself up to date - that does not count as somebody being at work (app/core/auth.py). */
export async function ask(path, { method = 'GET', body, signal, background = false, stay = false, headers = {} } = {}) {
  const init = { method, signal, headers: { ...headers } };
  // The server refuses a change without this; another site cannot send it (app/core/security_middleware.py)
  if (method !== 'GET') init.headers['X-Requested-With'] = 'mf-topomon';
  if (background) init.headers['X-Background'] = '1';
  if (body !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(body); }
  let answer;
  try { answer = await fetch(API + path, init); } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new Unreachable(t('serverUnreachable'));
  }
  if (answer.ok) return answer;
  const said = await answer.json().catch(() => ({}));
  // The session is over (timed out, ended elsewhere, taken back by an administrator): log in, and come back here
  if (answer.status === 401 && !stay) toLogin(true);
  if (answer.status === 403 && !stay && ['password_change_required', 'not_granted'].includes(said.code)) toLogin(false);
  // nginx without the application behind it: that is no answer either
  if ([502, 503, 504].includes(answer.status) && !said.detail) throw new Unreachable(t('serverUnreachable'));
  const why = typeof said.detail === 'string' ? said.detail
    : Array.isArray(said.detail) ? said.detail.map(d => d.msg || JSON.stringify(d)).join('; ') : `HTTP ${answer.status}`;
  throw new Refused(answer.status, why, said.code);
}
const read = async (answer, signal) => {
  const data = answer.status === 204 ? null : await answer.json();
  signal?.throwIfAborted();
  return data;
};
export const get = async (path, how = {}) => read(await ask(path, how), how.signal);
export const send = async (method, path, body, how = {}) => read(await ask(path, { ...how, method, body }), how.signal);
/** ?a=1&b=2, without what is empty */
export function query(values) {
  const q = new URLSearchParams(Object.entries(values).filter(([, v]) => v !== '' && v !== null && v !== undefined)).toString();
  return q && '?' + q;
}

// -------------------------------------------------------------- account
export const me = shallowRef(null);
const ROLES = ['guest', 'viewer', 'operator', 'admin'];
/** Whether this account may do what needs that role. Only for what is shown: the server decides. */
export const may = role => !!me.value && ROLES.indexOf(me.value.role) >= ROLES.indexOf(role);
export async function whoAmI() {
  try { me.value = await get('/auth/me'); } catch { return; }
  document.body.classList.add('role-' + me.value.role);
}

// ---------------------------------------------------------------- values
/** The server's times are UTC, some of them without saying so */
export function when(stamp) {
  if (!stamp) return null;
  const d = new Date(/(Z|[+-]\d\d:?\d\d)$/.test(stamp) ? stamp : stamp + 'Z');
  return Number.isNaN(d.getTime()) ? null : d;
}
export const clock = stamp => when(stamp)?.toLocaleTimeString() ?? '';
export const dateTime = stamp => when(stamp)?.toLocaleString() ?? '';
/** "5 minutes ago". The page asks again with a newer `now` (Date.now()) for as long as it is open. */
export function ago(stamp, now) {
  const d = when(stamp), s = d && (now - d) / 1000;
  if (!d) return t('never');
  if (s < 60) return t('justNow');
  if (s < 3600) return t('minutesAgo', { n: Math.floor(s / 60) });
  return s < 86400 ? t('hoursAgo', { n: Math.floor(s / 3600) }) : d.toLocaleDateString();
}
/** null is "not measured", which is something else than 0 % */
export const percent = value => (value === null || value === undefined ? '—' : `${value.toFixed(1)}%`);
export function bandwidth(mbps) {
  if (!mbps) return 'N/A';
  return mbps >= 1000 ? `${(mbps / 1000).toFixed(0)}G` : `${mbps}M`;
}
const ALERTS = { device_offline: 'deviceOffline', cpu_high: 'highCpu', memory_high: 'highMemory', link_high_utilization: 'linkHighUtilization', link_down: 'linkDown' };
export const alertType = type => (ALERTS[type] ? t(ALERTS[type]) : type);
/** What an alert says, with the device it is about: most messages do not name it */
export const alertText = a => [a.hostname && !a.message?.includes(a.hostname) && a.hostname, a.message || t('noDetails')].filter(Boolean).join(' · ');

// ----------------------------------------------------- a word at the bottom
export const notice = reactive({ text: '', kind: 'info', turn: 0 });
export function say(text, kind = 'info') { Object.assign(notice, { text, kind, turn: notice.turn + 1 }); }
