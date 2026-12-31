/* How the back office writes a value, and its jobs. */
import { reactive } from 'vue';
import { when } from '../base.js';

const two = n => String(n).padStart(2, '0');
export const day = d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
/** 2026-01-31 09:05:00: the times of a table line up */
export function stamp(at) {
  const d = when(at);
  return d ? `${day(d)} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}` : '';
}
export function bytes(n) {
  if (n === null || n === undefined) return '';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(i ? 1 : 0)} ${units[i]}`;
}
export function duration(seconds) {
  if (seconds === null || seconds === undefined) return '';
  const d = Math.floor(seconds / 86400), h = Math.floor(seconds % 86400 / 3600), m = Math.floor(seconds % 3600 / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
}

export const ROLES = [['admin', 'roleAdmin'], ['operator', 'roleOperator'], ['viewer', 'roleViewer'], ['guest', 'roleGuest']];
/** The job whose window is open (JobWindow.vue) */
export const watched = reactive({ id: '', kind: '' });
export const watchJob = (id, kind) => Object.assign(watched, { id, kind });
export const jobTime = j => stamp(j.finished_at || j.started_at || j.requested_at);

/** Hands a file to the browser */
export function saveFile(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
