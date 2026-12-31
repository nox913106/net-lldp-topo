// The dictionaries are the two files the login page also loads as plain
// scripts, so there is one copy of every string. They put themselves on
// window.i18n; this makes the language something Vue re-renders on.
import '../../../static/js/i18n.js'
import '../../../static/js/i18n-admin.js'
import { ref } from 'vue'
import { getPref, setPref } from './prefs.js'

const dictionary = window.i18n

const saved = getPref('language', 'en')
if (dictionary.translations[saved]) dictionary.currentLang = saved

export const lang = ref(dictionary.currentLang)

// t('minutesAgo', { n: 3 })
export function t(key, vars) {
  void lang.value // whoever renders this is redrawn when the language changes
  let text = dictionary.t(key)
  if (vars) for (const [k, v] of Object.entries(vars)) text = text.split(`{${k}}`).join(v)
  return text
}

export function hasText(key) {
  return dictionary.t(key) !== key
}

export function setLanguage(value) {
  if (!dictionary.translations[value]) return
  dictionary.currentLang = value
  lang.value = value
  setPref('language', value)
}
