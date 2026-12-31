// Questions and short messages, drawn by the page (components/AppDialogs.vue)
// rather than by window.alert(): that one stops the page - and with it every
// update - until somebody clicks it, which on a wall display is never.
import { reactive, ref } from 'vue'
import { t } from './i18n.js'

export const dialog = ref(null)
export const toastState = reactive({ message: '', error: false, shown: false })

function open(options) {
  dialog.value?.resolve(dialog.value.kind === 'confirm' ? false : null)
  return new Promise(resolve => {
    dialog.value = { ...options, input: '', resolve }
  })
}

export function answer(value) {
  const current = dialog.value
  dialog.value = null
  current?.resolve(value)
}

export const askConfirm = (message, title = t('confirm'), { danger = false } = {}) =>
  open({ kind: 'confirm', message, title, danger })
export const askText = (message, title) => open({ kind: 'prompt', message, title })

let timer = null
export function toast(message, isError = false) {
  Object.assign(toastState, { message, error: isError, shown: true })
  clearTimeout(timer)
  timer = setTimeout(() => { toastState.shown = false }, isError ? 8000 : 3500)
}

// How many dialogs are open: the page does not replace itself with a newer
// version under somebody's hands (App.vue)
export const openDialogs = ref(0)
