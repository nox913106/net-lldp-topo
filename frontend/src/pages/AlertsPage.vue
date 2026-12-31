<script setup>
import { computed, onMounted, onUnmounted, reactive, ref, shallowRef } from 'vue'
import AlertDetail from '../components/AlertDetail.vue'
import AppModal from '../components/AppModal.vue'
import { API_BASE, apiJson, apiRequest, patient } from '../core/api.js'
import { toast } from '../core/dialogs.js'
import { alertIcon, alertType, dateTime, parseTime } from '../core/format.js'
import { t } from '../core/i18n.js'
import { useLive, WALL_POLL } from '../core/live.js'
import { notifyAlerts } from '../core/sound.js'

const FILTERS = [['active', 'activeAlerts'], ['all', 'all'], ['critical', 'critical'], ['warning', 'warning']]

const alerts = shallowRef([])
const filter = ref('active')

const refresh = useLive(['alerts'], async ctx => {
  // Two requests, because they answer different questions. "What is wrong
  // right now" has to be complete: an outage that began before a hundred
  // later events is still an outage. The recent list is for the history
  // column, where a cut-off is what "recent" means.
  const [active, recent] = await Promise.all([
    apiRequest(`${API_BASE}/alerts/active`, patient()),
    apiRequest(`${API_BASE}/alerts?limit=100`, patient()),
  ])
  if (!ctx.current()) return
  const byId = new Map([...active.alerts, ...recent.alerts].map(a => [a.id, a]))
  alerts.value = [...byId.values()].sort((a, b) => parseTime(b.triggered_at) - parseTime(a.triggered_at))
  notifyAlerts(active.alerts)
}, { every: 30, everyLive: WALL_POLL })

const now = ref(Date.now())
let clock = null
onMounted(() => { clock = setInterval(() => { now.value = Date.now() }, 60000) })
onUnmounted(() => clearInterval(clock))

const stats = computed(() => {
  const active = severity => alerts.value.filter(a => a.is_active && a.severity === severity).length
  const dayAgo = now.value - 86400000
  return [
    ['critical', '🔴', active('critical'), 'critical'],
    ['warning', '🟡', active('warning'), 'warning'],
    ['info', '🔵', active('info'), 'info'],
    ['success', '✅', alerts.value.filter(a => !a.is_active && parseTime(a.recovered_at) > dayAgo).length, 'resolvedToday'],
  ]
})

const filtered = computed(() => alerts.value.filter(a => filter.value === 'all' ||
  (a.is_active && (filter.value === 'active' || a.severity === filter.value))))

// An outage and what it took down with it are one entry: the devices behind
// it are listed under the root cause, not beside it
const entries = computed(() => {
  const list = filtered.value
  const suppressed = list.filter(a => a.details?.is_suppressed)
  const grouped = new Set()
  const roots = list.filter(a => a.details?.is_root_cause).map(alert => {
    const below = suppressed.filter(a => a.details?.root_cause_device === alert.hostname)
    below.forEach(a => grouped.add(a.id))
    const names = alert.details?.affected_hostnames || below.map(a => a.hostname)
    return { alert, root: true, names, count: alert.details?.impact_count || names.length }
  })
  // One whose root cause is not in this list (it has recovered, or the
  // filter leaves it out) is still an alert and stands on its own
  const others = list.filter(a => !a.details?.is_root_cause && !grouped.has(a.id))
    .map(alert => ({ alert, root: false, names: [], count: 0 }))
  return [...roots, ...others]
})

const opened = ref(new Set())
function toggle(id) {
  const next = new Set(opened.value)
  if (!next.delete(id)) next.add(id)
  opened.value = next
}

const recent = computed(() => alerts.value.slice(0, 10))

// -- acknowledging ---------------------------------------------------------------

const ack = ref(null)
const ackError = ref(false)
const ackBusy = ref(false)
const suppress = reactive({ type: 'none', value: 30, unit: 'minutes' })

function openAck(ids, title, prompt) {
  Object.assign(suppress, { type: 'none', value: 30, unit: 'minutes' })
  ackError.value = false
  ack.value = { ids, title, prompt, reason: '' }
}

const acknowledge = id => openAck([id], t('acknowledgeAlert'), t('enterReason'))

function acknowledgeAll() {
  const open = alerts.value.filter(a => a.is_active && !a.acknowledged_at).map(a => a.id)
  if (open.length) openAck(open, t('acknowledgeCount', { n: open.length }), t('enterReasonAll'))
}

async function submitAck() {
  const reason = ack.value.reason.trim()
  if (!reason) {
    ackError.value = true
    return
  }
  const body = {
    reason,
    suppress_value: suppress.type === 'duration' ? Number(suppress.value) || 30 : null,
    suppress_unit: suppress.type === 'duration' ? suppress.unit
      : suppress.type === 'until_resolved' ? 'until_resolved' : null,
  }
  ackBusy.value = true
  try {
    for (const id of ack.value.ids) {
      await apiRequest(`${API_BASE}/alerts/${id}/acknowledge`, apiJson('POST', body))
    }
    ack.value = null
  } catch (err) {
    toast(`${t('saveFailed')}: ${err.message}`, true)
  } finally {
    ackBusy.value = false
    refresh()
  }
}

// -- the detail ----------------------------------------------------------------------

const detailId = ref(null)
const detail = computed(() => alerts.value.find(a => a.id === detailId.value))

function fromDetail(kind) {
  const id = detailId.value
  detailId.value = null
  if (kind === 'note') openAck([id], t('addNote'), t('enterNotePrompt'))
  else acknowledge(id)
}
</script>

<template>
  <div class="alerts-container">
    <div class="stats-row">
      <div v-for="[css, icon, count, label] in stats" :key="css" class="stat-card" :data-stat="label">
        <div class="stat-icon" :class="css">{{ icon }}</div>
        <div class="stat-info"><h3>{{ count }}</h3><p>{{ t(label) }}</p></div>
      </div>
    </div>

    <div class="alerts-content">
      <div class="alerts-list-container">
        <div class="alerts-list-header">
          <div class="filter-tabs">
            <button v-for="[key, label] in FILTERS" :key="key" type="button" class="filter-tab"
              :class="{ active: filter === key }" :data-filter="key" @click="filter = key">{{ t(label) }}</button>
          </div>
          <button id="btn-ack-all" type="button" class="btn-ack" @click="acknowledgeAll">{{ t('acknowledgeAll') }}</button>
        </div>
        <div id="alerts-list" class="alerts-list">
          <div v-if="!entries.length" class="empty-state"><p>{{ t('noAlerts') }}</p></div>
          <div v-for="{ alert, root, names, count } in entries" :key="alert.id" :class="{ 'alert-group': root, 'root-cause-group': root }">
            <div class="alert-card clickable" :class="[alert.severity, { 'root-cause': root }]" :data-alert-id="alert.id"
              @click="detailId = alert.id">
              <div class="alert-header">
                <span class="alert-type">{{ alertIcon(alert.alert_type) }} {{ alertType(alert.alert_type) }}</span>
                <span class="alert-severity" :class="alert.severity">{{ t(alert.severity).toUpperCase() }}</span>
              </div>
              <div v-if="root" class="root-cause-tag">{{ t('rootCause') }}</div>
              <div class="alert-message">{{ alert.message || t('noDetails') }}</div>
              <div class="alert-meta">
                <span>⏰ {{ dateTime(alert.triggered_at) }}</span>
                <div class="alert-actions">
                  <span v-if="alert.acknowledged_at">✓ {{ t('acked') }}</span>
                  <button v-else-if="alert.is_active" type="button" class="btn-ack" @click.stop="acknowledge(alert.id)">{{ t('acknowledge') }}</button>
                </div>
              </div>
            </div>
            <template v-if="count">
              <div class="affected-devices-summary" :class="{ expanded: opened.has(alert.id) }" @click="toggle(alert.id)">
                <span class="expand-icon">▶</span>
                <span>📡 {{ count }} {{ t('devicesAffected') }}</span>
                <span class="affected-preview">{{ names.slice(0, 3).join(', ') }}{{ names.length > 3 ? '…' : '' }}</span>
              </div>
              <div v-if="opened.has(alert.id)" class="affected-devices-list">
                <div v-for="name in names" :key="name" class="affected-device-item"><span class="offline-dot">●</span><span>{{ name }}</span></div>
              </div>
            </template>
          </div>
        </div>
      </div>

      <div class="history-panel">
        <div class="history-header"><h3>{{ t('recentActivity') }}</h3></div>
        <div id="history-list" class="history-list">
          <p v-if="!recent.length" class="table-note">{{ t('noRecentActivity') }}</p>
          <div v-for="a in recent" :key="a.id" class="history-item">
            <div class="history-event">
              <span class="history-event-type" :class="a.is_active ? 'triggered' : 'recovered'">{{ t(a.is_active ? 'triggered' : 'recovered') }}</span>
              <span class="history-time">{{ dateTime(a.is_active ? a.triggered_at : a.recovered_at) }}</span>
            </div>
            <div class="history-message">{{ a.message || alertType(a.alert_type) }}</div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <AlertDetail v-if="detail" :key="detail.id" :alert="detail" @close="detailId = null" @acknowledge="fromDetail" />

  <AppModal v-if="ack" :title="ack.title" width="450px" @close="ack = null">
    <label class="ack-prompt" for="ack-reason">{{ ack.prompt }}</label>
    <textarea id="ack-reason" v-model="ack.reason" class="ack-reason" rows="3" @input="ackError = false"></textarea>
    <p v-if="ackError" class="ack-error">{{ t('reasonRequired') }}</p>
    <fieldset class="ack-suppress">
      <legend>⏸ {{ t('suppressNotifications') }}</legend>
      <div class="ack-option">
        <label><input v-model="suppress.type" type="radio" name="suppress-type" value="none"> {{ t('noSuppress') }}</label>
      </div>
      <div class="ack-option">
        <label><input v-model="suppress.type" type="radio" name="suppress-type" value="duration"> {{ t('customDuration') }}</label>
        <input id="suppress-value" v-model="suppress.value" type="number" min="1" :disabled="suppress.type !== 'duration'" :aria-label="t('customDuration')">
        <select id="suppress-unit" v-model="suppress.unit" :disabled="suppress.type !== 'duration'" :aria-label="t('customDuration')">
          <option value="minutes">{{ t('minutes') }}</option>
          <option value="hours">{{ t('hours') }}</option>
          <option value="days">{{ t('days') }}</option>
        </select>
      </div>
      <div class="ack-option">
        <label><input v-model="suppress.type" type="radio" name="suppress-type" value="until_resolved"> {{ t('untilResolved') }}</label>
      </div>
    </fieldset>
    <template #footer>
      <button type="button" class="btn-secondary" @click="ack = null">{{ t('cancel') }}</button>
      <button id="ack-submit" type="button" class="btn-primary" :disabled="ackBusy" @click="submitAck">{{ t('confirm') }}</button>
    </template>
  </AppModal>
</template>
