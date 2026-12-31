// Who is logged in: the account menu, the Admin tab, and a role class on
// <body> so the pages can hide what this role cannot do. The server refuses
// it either way (app/core/security_middleware.py).
import { shallowRef } from 'vue'
import { API_BASE, apiRequest } from './api.js'

export const ROLE_KEY = { admin: 'roleAdmin', operator: 'roleOperator', viewer: 'roleViewer', guest: 'roleGuest' }

export const me = shallowRef(null)

let loading = null
export function loadMe() {
  loading ??= apiRequest(`${API_BASE}/auth/me`).then(data => {
    document.body.classList.add(`role-${data.role}`)
    me.value = data
    return data
  }).catch(() => {
    loading = null // offline: the page shows its own error, and this is asked again
    return null
  })
  return loading
}

export async function logout() {
  try {
    await apiRequest(`${API_BASE}/auth/logout`, { method: 'POST' })
  } finally {
    location.href = '/login'
  }
}
