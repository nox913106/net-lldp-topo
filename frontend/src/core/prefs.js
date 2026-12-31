// Preferences live in the browser. A blocked storage just means defaults.
export function getPref(key, fallback) {
  try { return localStorage.getItem(key) ?? fallback } catch { return fallback }
}

export function setPref(key, value) {
  try { localStorage.setItem(key, value) } catch { /* blocked */ }
}
