// util.js is shared with the login page. Loading it wraps fetch(): the
// header the server wants on every change, and the way to the login page when
// the session has ended.
import '../../../static/js/util.js'

export const API_BASE = '/api/v1'
export const { apiRequest, apiJson } = window

// Options for a request nobody clicked for - a push or a timer. The server
// does not count it as activity (app/core/security_middleware.py), so a
// forgotten tab still logs itself out. The map and the alert list leave this
// away on purpose: they are what a wall display shows all day.
export function quiet(ctx) {
  if (!ctx?.background) return patient()
  return { headers: { 'X-Background-Refresh': '1' }, ...patient() }
}

// A server that is restarting can leave a request hanging. A refresh that
// never ends would also be the last one, so it gives up.
export function patient() {
  return { signal: AbortSignal.timeout(30000) }
}
