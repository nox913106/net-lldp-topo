<script setup>
// The header clock of the map page: 00:00:00.000 in striped phosphor digits,
// with the date, the ISO week and the weekday beside it. The look is in
// static/css/theme-tactical.css, "header clock".
//
// Every character sits in a cell of its own width, so nothing shifts as the
// digits change. The cells are written directly rather than through Vue:
// sixty times a second, and only those that changed.
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { lang, t } from '../core/i18n.js'

const pad = (n, width = 2) => String(n).padStart(width, '0')

const time = ref(null)
const milliseconds = ref(null)
const today = ref(new Date())

// Weeks start on Monday; week 1 is the one with the year's first Thursday
function isoWeek(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7))
  const year = d.getUTCFullYear()
  return { year, week: Math.ceil(((d - Date.UTC(year, 0, 1)) / 86400000 + 1) / 7) }
}

const shown = computed(() => {
  const d = today.value
  const { year, week } = isoWeek(d)
  const day = `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`
  const weekday = t('clockDays').split(',')[d.getDay()]
  return {
    day,
    week: t('clockWeek', { w: week, d: weekday }),
    title: t('clockTitle', { day, d: weekday, y: year, w: week }),
  }
})

const kind = ch => ({ sep: ch === ':' || ch === '.', dot: ch === '.' })

let cells = []
function drawTime() {
  const d = new Date()
  const text = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`
  cells.forEach((el, i) => {
    if (el.textContent === text[i]) return
    el.textContent = text[i]
    el.classList.toggle('zero', text[i] === '0')
  })
  if (d.getDate() !== today.value.getDate()) today.value = d
}

// The milliseconds are drawn every frame - unless the stylesheet has put them
// away (a narrow window, reduced motion), when once a second is enough and
// nothing runs in between.
let frame = 0
let timer = null
function loop() {
  drawTime()
  frame = requestAnimationFrame(loop)
}
function sync() {
  const wanted = getComputedStyle(milliseconds.value).display !== 'none'
  if (wanted && !frame) loop()
  if (!wanted && frame) {
    cancelAnimationFrame(frame)
    frame = 0
  }
}

// Just after each second begins, re-aimed every time so it never drifts
function tick() {
  drawTime()
  sync()
  timer = setTimeout(tick, 1002 - new Date().getMilliseconds())
}

onMounted(() => {
  cells = [...time.value.querySelectorAll('.hud-c')]
  tick()
  window.addEventListener('resize', sync)
})
onUnmounted(() => {
  clearTimeout(timer)
  cancelAnimationFrame(frame)
  window.removeEventListener('resize', sync)
})
</script>

<template>
  <span id="hud-clock" class="hud-clock" :data-lang="lang" :title="shown.title">
    <!-- Sixty changes a second are not for a screen reader -->
    <span ref="time" class="hud-time" aria-hidden="true" v-once>
      <span class="hud-main"><span v-for="(ch, i) in '--:--:--'" :key="i" class="hud-c" :class="kind(ch)">{{ ch }}</span></span>
      <span ref="milliseconds" class="hud-ms"><span v-for="(ch, i) in '.---'" :key="i" class="hud-c" :class="kind(ch)">{{ ch }}</span></span>
    </span>
    <span class="hud-date">
      <span class="hud-ymd">{{ shown.day }}</span>
      <span class="hud-week">{{ shown.week }}</span>
    </span>
  </span>
</template>
