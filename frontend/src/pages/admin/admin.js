// What the back office's tabs share
import { ref, shallowRef } from 'vue'
import { toast } from '../../core/dialogs.js'
import { parseTime } from '../../core/format.js'
import { t } from '../../core/i18n.js'
import { useLive } from '../../core/live.js'

const two = n => String(n).padStart(2, '0')
export const isoDay = d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`

// The operator's own time zone, sortable
export function stamp(value) {
  if (!value) return ''
  const d = parseTime(value)
  return d ? `${isoDay(d)} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}` : String(value)
}

export function bytes(n) {
  if (n == null) return ''
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let i = 0
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++ }
  return `${n.toFixed(i ? 1 : 0)} ${units[i]}`
}

export function duration(seconds) {
  if (seconds == null) return ''
  const d = Math.floor(seconds / 86400)
  const h = Math.floor(seconds % 86400 / 3600)
  const m = Math.floor(seconds % 3600 / 60)
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`
}

export const ROLES = ['admin', 'operator', 'viewer', 'guest']

// One request at a time per form: the button is off while it runs, and a
// refusal is shown with the server's own words. Resolves to undefined when
// it failed, so the caller can stop there.
export function useAction() {
  const busy = ref(false)
  async function run(action, okMessage) {
    busy.value = true
    try {
      const result = await action()
      if (okMessage) toast(okMessage)
      return result ?? true
    } catch (error) {
      toast(error.message || String(error), true)
      return undefined
    } finally {
      busy.value = false
    }
  }
  return { busy, run }
}

// useLive, and what to say while there is nothing to show yet
// (TabLoading.vue). Once there is, a refresh that failed leaves it alone.
export function useTab(topics, load, options) {
  const error = ref('')
  let loaded = false
  const refresh = useLive(topics, async ctx => {
    try {
      await load(ctx)
      if (!ctx.current()) return
      loaded = true
      error.value = ''
    } catch (err) {
      if (ctx.current() && !loaded) error.value = err.message || String(err)
      throw err
    }
  }, options)
  return { error, refresh }
}

// The runner job whose output is on the screen (JobDialog.vue)
export const watched = shallowRef(null)
export function watchJob(id, kind, done) {
  watched.value = { id, kind, done }
}

const JOB_STATE = { ok: ['ok', 'jobOk'], failed: ['fail', 'jobFailed'], running: ['warn', 'jobRunning'], queued: ['info', 'jobQueued'] }
export const jobState = state => ({
  level: JOB_STATE[state]?.[0] || 'info',
  text: JOB_STATE[state] ? t(JOB_STATE[state][1]) : state || '',
})
