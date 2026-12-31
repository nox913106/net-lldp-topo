// Alert tones. The switch is on the Settings page, off by default.
import { getPref, setPref } from './prefs.js'

let audio = null
let seen = null

export const soundEnabled = () => getPref('notify_sound', 'false') === 'true'
export const setSoundEnabled = on => setPref('notify_sound', on ? 'true' : 'false')

function beep(frequency, duration) {
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)()
    const oscillator = audio.createOscillator()
    const gain = audio.createGain()
    oscillator.connect(gain)
    gain.connect(audio.destination)
    oscillator.frequency.value = frequency
    gain.gain.setValueAtTime(0.3, audio.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.01, audio.currentTime + duration / 1000)
    oscillator.start(audio.currentTime)
    oscillator.stop(audio.currentTime + duration / 1000)
  } catch (error) {
    // Browsers refuse audio until the page has been clicked on; that is not
    // worth an error in the console at every alert
    console.warn('Unable to play sound:', error)
  }
}

const play = notes => notes.forEach(([frequency, duration, at]) =>
  setTimeout(() => beep(frequency, duration), at))
const warning = () => play([[600, 150, 0], [600, 150, 200]])
const critical = () => play([[800, 100, 0], [1000, 100, 150], [800, 100, 300], [1000, 100, 450]])

export const playTest = critical

/**
 * Tell the sound module what is active now. It plays once when the list
 * contains an alert that was not in the previous one - critical if any of
 * the new ones is, a warning tone otherwise. The first list only records:
 * whatever is already open when the page loads is not news.
 */
export function notifyAlerts(alerts) {
  const fresh = seen === null ? [] : alerts.filter(a => !seen.has(a.id))
  seen = new Set(alerts.map(a => a.id))
  if (!fresh.length || !soundEnabled()) return
  if (fresh.some(a => a.severity === 'critical')) critical()
  else warning()
}
