<script setup>
import { computed, nextTick, onActivated, onDeactivated, onMounted, onUnmounted, reactive, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DevicePanel from '../components/DevicePanel.vue'
import FocusBar from '../components/FocusBar.vue'
import HierarchyDialog from '../components/HierarchyDialog.vue'
import LinkPanel from '../components/LinkPanel.vue'
import { API_BASE, apiRequest, patient } from '../core/api.js'
import { openDialogs } from '../core/dialogs.js'
import { alertType, clockTime } from '../core/format.js'
import { t } from '../core/i18n.js'
import { useLive, WALL_POLL } from '../core/live.js'
import { mapStatus } from '../core/map-status.js'
import { getPref, setPref } from '../core/prefs.js'
import { notifyAlerts } from '../core/sound.js'
import { TopologyGraph } from '../topology/graph.js'

defineOptions({ name: 'TopologyPage' })

const route = useRoute()
const router = useRouter()

const svg = useTemplateRef('svg')
const bar = useTemplateRef('bar')
const panel = useTemplateRef('panel')
let graph = null
let active = false

const view = ref('overview')
const groupId = ref(null)
const layout = ref('tree')
const loading = ref(false)
const failed = ref(false)
const groups = shallowRef([])
const alerts = shallowRef([])
// What the side panel shows: { kind: 'node' | 'link', item }
const selected = shallowRef(null)
const hierarchyId = ref(null)

onMounted(() => {
  graph = new TopologyGraph(svg.value)
  layout.value = graph.layoutMode
  graph.onNodeClick = node => {
    selected.value = { kind: 'node', item: { ...node } }
    focusDevice(node.id)
  }
  graph.onLinkClick = link => { selected.value = linkSelection(link) }
  graph.onFocusChange = info => { focusInfo.value = info }
  // What lies over the map is not room to draw in
  graph.getInsets = () => {
    const box = svg.value.getBoundingClientRect()
    const inset = { top: 0, right: 0 }
    const over = bar.value?.$el
    if (over?.getBoundingClientRect) inset.top = over.getBoundingClientRect().bottom - box.top + 8
    if (panel.value) inset.right = Math.max(0, box.right - panel.value.getBoundingClientRect().left + 8)
    return inset
  }
})
onUnmounted(() => graph.destroy())

// -- the map ------------------------------------------------------------------

let shown = null // which map is on the screen: another one is framed anew

const refreshMap = useLive(['devices', 'links', 'alerts', 'groups', 'metrics'], async ctx => {
  if (view.value === 'group' && !groupId.value) return
  const key = `${view.value}:${groupId.value ?? ''}`
  const query = new URLSearchParams({ view: view.value })
  if (groupId.value) query.set('group_id', groupId.value)
  if (!ctx.background) loading.value = !ctx.silent
  try {
    const data = await apiRequest(`${API_BASE}/topology?${query}`, patient())
    if (!ctx.current()) return
    graph.setData(data, { fit: ctx.fit ?? key !== shown })
    shown = key
    failed.value = false
    mapStatus.updated = data.last_updated
    mapStatus.online = data.nodes.filter(n => n.status === 'managed').length
    mapStatus.total = data.nodes.length
    refreshSelection()
  } catch (error) {
    // What is on the screen stays there, and the next refresh tries again
    if (!ctx.current()) return
    console.error('Error loading topology:', error)
    if (key !== shown) failed.value = true
  } finally {
    if (ctx.current()) loading.value = false
  }
}, { every: 60, everyLive: WALL_POLL })

async function showView(nextView, nextGroup = null, options = {}) {
  view.value = nextView
  groupId.value = nextView === 'group' ? nextGroup : null
  if (nextView === 'group' && !nextGroup) return // nothing chosen yet
  await refreshMap(options)
}

// The operator picks a map: that ends whatever the map was focused on
function chooseView(nextView, nextGroup = null) {
  if (anomaly.active) anomaly.ackKey = anomaly.key
  Object.assign(anomaly, { active: false, key: '', back: null })
  manualFocus.value = false
  graph.clearFocus({ fit: false })
  rotation.left = rotation.interval
  showView(nextView, nextGroup)
}

function chooseLayout(mode) {
  graph.setLayout(mode)
  layout.value = graph.layoutMode
}

useLive(['groups'], async ctx => {
  const list = await apiRequest(`${API_BASE}/groups`, patient())
  if (ctx.current()) groups.value = list
}, { every: 60 })

useLive(['alerts'], async ctx => {
  const data = await apiRequest(`${API_BASE}/alerts/active`, patient())
  if (!ctx.current()) return
  alerts.value = data.alerts
  mapStatus.alerts = data.alerts.length
  notifyAlerts(data.alerts)
}, { every: 60, everyLive: WALL_POLL })

// -- the side panel -------------------------------------------------------------

const endId = end => String(typeof end === 'object' && end !== null ? end.id : end)

function linkSelection(link) {
  const name = end => graph.nodes.find(n => String(n.id) === endId(end))?.hostname
  return { kind: 'link', item: { ...link, from: name(link.source), to: name(link.target) } }
}

// The device in the panel has new values too. One that is not on this map
// (the rotation moved on) keeps the last ones.
function refreshSelection() {
  if (!selected.value) return
  const { kind, item } = selected.value
  const list = kind === 'node' ? graph.nodes : graph.links
  const found = list.find(entry => entry.id === item.id)
  if (found) selected.value = kind === 'node' ? { kind, item: { ...found } } : linkSelection(found)
}

// -- focus ------------------------------------------------------------------------

const focusInfo = shallowRef(null)
// Manual: a device the operator clicked. Anomaly: the devices that are
// offline, focused by themselves until they recover - or until the operator
// clears it, which holds until the set of offline devices changes.
const manualFocus = ref(false)
const anomaly = reactive({ active: false, key: '', ackKey: '', ids: [], back: null })
const autoFocus = ref(getPref('autoFocus', 'on') !== 'off')

function focusGraph(ids) {
  graph.focusOn(ids, { zoom: false })
  // once the focus bar and the panel are drawn, and it is known how much
  // room they leave
  nextTick(() => { if (graph.focus) graph.zoomToFocus() })
}

function focusDevice(id) {
  manualFocus.value = true
  focusGraph([String(id)])
}

function showHop(id) {
  const node = graph.nodes.find(n => String(n.id) === String(id))
  if (node) selected.value = { kind: 'node', item: { ...node } }
}

// Esc, the clear button, a click on the empty map
function clearFocus() {
  if (manualFocus.value) {
    manualFocus.value = false
    if (anomaly.active) focusGraph(anomaly.ids) // back to what is still offline
    else if (anomaly.back) leaveAnomaly() // which recovered in the meantime
    else {
      graph.clearFocus()
      checkAnomalies()
    }
  } else if (anomaly.active) {
    // Seen it: leave it until the set of offline devices changes
    anomaly.ackKey = anomaly.key
    leaveAnomaly()
  }
}

const checkAnomalies = useLive(['devices'], async ctx => {
  const data = await apiRequest(`${API_BASE}/devices?status=offline&limit=0`, patient())
  if (!ctx.current()) return
  const ids = data.devices.map(d => String(d.id)).sort()
  const key = ids.join(',')
  if (!ids.length) {
    // Everything is back: the normal view again, unfocused - but not under
    // the hands of somebody who is looking at one device
    anomaly.ackKey = ''
    if (anomaly.active && manualFocus.value) Object.assign(anomaly, { active: false, key: '' })
    else if (anomaly.active) await leaveAnomaly()
    return
  }
  if (!autoFocus.value || manualFocus.value || key === anomaly.ackKey) return
  if (!anomaly.active) {
    anomaly.back ??= { view: view.value, groupId: groupId.value }
    anomaly.active = true
  }
  anomaly.ids = ids
  // The whole map: a group view does not carry the way up to the core
  if (view.value !== 'full') await showView('full', null, { fit: false, silent: true })
  if (!anomaly.active || manualFocus.value) return // cleared while it loaded
  if (key !== anomaly.key || !graph.focus) {
    anomaly.key = key
    focusGraph(ids)
  }
}, { every: 15 })

async function leaveAnomaly() {
  const back = anomaly.back || { view: 'overview', groupId: null }
  Object.assign(anomaly, { active: false, key: '', back: null })
  graph.clearFocus({ fit: false })
  rotation.left = rotation.interval
  await showView(back.view, back.groupId, { fit: true, silent: true })
}

function toggleAutoFocus() {
  autoFocus.value = !autoFocus.value
  setPref('autoFocus', autoFocus.value ? 'on' : 'off')
  if (autoFocus.value) checkAnomalies()
  else if (anomaly.active && !manualFocus.value) leaveAnomaly()
}

// -- rotation: the overview and each group in turn, for a wall screen -----------

const rotation = reactive({
  on: getPref('rotate', 'off') === 'on',
  interval: parseInt(getPref('rotateInterval', '30'), 10) || 30,
  left: 0,
})
rotation.left = rotation.interval
const hidden = ref(document.hidden)
let rotationIndex = 0

const rotationItems = computed(() => [{ view: 'overview', groupId: null }].concat(
  groups.value.filter(g => g.device_count > 0).map(g => ({ view: 'group', groupId: g.id }))))
const rotationAt = computed(() => rotationItems.value
  .findIndex(i => i.view === view.value && i.groupId === groupId.value))
const rotationPaused = computed(() => manualFocus.value || anomaly.active || hidden.value)
const rotationStatus = computed(() => {
  if (!rotation.on) return ''
  const position = `${rotationAt.value >= 0 ? rotationAt.value + 1 : '-'}/${rotationItems.value.length}`
  return rotationPaused.value ? `${position} ⏸` : `${position} · ${rotation.left}s`
})

function toggleRotation() {
  rotation.on = !rotation.on
  rotation.left = rotation.interval
  setPref('rotate', rotation.on ? 'on' : 'off')
}

watch(() => rotation.interval, value => {
  rotation.left = value
  setPref('rotateInterval', String(value))
})

function rotationTick() {
  hidden.value = document.hidden
  if (!rotation.on || rotationPaused.value) return
  rotation.left -= 1
  if (rotation.left > 0) return
  rotation.left = rotation.interval
  const items = rotationItems.value
  if (items.length < 2) return
  // carry on from wherever the map is now
  rotationIndex = ((rotationAt.value >= 0 ? rotationAt.value : rotationIndex) + 1) % items.length
  const next = items[rotationIndex]
  showView(next.view, next.groupId, { silent: true })
}

// Looking around the map holds the rotation for a full interval
const holdRotation = () => { rotation.left = rotation.interval }

// -- coming and going ---------------------------------------------------------------

// /?focus=<device id>: a link from an alert notification
let opening = false
async function openFocus(id) {
  if (opening) return
  opening = true
  router.replace('/')
  manualFocus.value = true
  const find = () => graph.nodes.find(n => String(n.id) === String(id))
  // The whole map, so that the device's path is on it
  if (!find()) await showView('full')
  opening = false
  const node = find()
  if (!node) {
    manualFocus.value = false
    checkAnomalies()
    return
  }
  selected.value = { kind: 'node', item: { ...node } }
  focusDevice(node.id)
}

function onKey(event) {
  if (event.key !== 'Escape' || openDialogs.value) return
  clearFocus()
  selected.value = null
}

let clock = null
onActivated(() => {
  active = true
  clock = setInterval(rotationTick, 1000)
  document.addEventListener('keydown', onKey)
})
onDeactivated(() => {
  active = false
  clearInterval(clock)
  document.removeEventListener('keydown', onKey)
})
const wanted = computed(() => (route.name === 'topology' ? route.query.focus || route.query.highlight : null))
watch(wanted, id => { if (id) nextTick(() => { if (active) openFocus(id) }) })
onActivated(() => { if (wanted.value) openFocus(wanted.value) })
</script>

<template>
  <main class="main-content">
    <div class="topology-controls">
      <div class="view-selector">
        <button type="button" class="view-btn" data-view="overview" :class="{ active: view === 'overview' }"
          @click="chooseView('overview')">{{ t('overview') }}</button>
        <button type="button" class="view-btn" data-view="full" :class="{ active: view === 'full' }"
          @click="chooseView('full')">{{ t('fullMap') }}</button>
        <button type="button" class="view-btn" data-view="group" :class="{ active: view === 'group' }"
          @click="chooseView('group', groupId)">{{ t('groupView') }}</button>
      </div>
      <div class="controls-right">
        <select v-if="view === 'group'" id="group-select" class="control-select" :value="groupId ?? ''"
          :aria-label="t('groupView')" @change="$event.target.value && chooseView('group', Number($event.target.value))">
          <option value="">{{ t('selectGroup') }}</option>
          <option v-for="g in groups" :key="g.id" :value="g.id">{{ g.name }} ({{ g.device_count }})</option>
        </select>
        <div class="view-selector layout-selector" role="group" :aria-label="t('layoutTree')">
          <button type="button" class="view-btn layout-btn" data-layout="tree" :class="{ active: layout === 'tree' }"
            @click="chooseLayout('tree')">{{ t('layoutTree') }}</button>
          <button type="button" class="view-btn layout-btn" data-layout="force" :class="{ active: layout === 'force' }"
            @click="chooseLayout('force')">{{ t('layoutForce') }}</button>
        </div>
        <button id="autofocus-btn" type="button" class="control-btn toggle-btn" :title="t('autoFocusTitle')"
          :aria-pressed="autoFocus" @click="toggleAutoFocus">◎ {{ t('autoFocus') }}</button>
        <div class="rotate-control">
          <button id="rotate-btn" type="button" class="control-btn toggle-btn" :title="t('rotateTitle')"
            :aria-pressed="rotation.on" @click="toggleRotation">⟳ {{ t('rotate') }}</button>
          <select id="rotate-interval" v-model.number="rotation.interval" class="control-select" :aria-label="t('rotate')">
            <option :value="15">15s</option>
            <option :value="30">30s</option>
            <option :value="60">60s</option>
            <option :value="120">2m</option>
          </select>
          <span id="rotate-status" class="rotate-status">{{ rotationStatus }}</span>
        </div>
        <button id="refresh-btn" type="button" class="control-btn" @click="refreshMap(); checkAnomalies()">🔄 {{ t('refresh') }}</button>
        <button id="fit-btn" type="button" class="control-btn" @click="graph.fitView()">⊡ {{ t('fit') }}</button>
      </div>
    </div>

    <div class="topology-container">
      <svg id="topology-svg" ref="svg" @click.self="clearFocus" @wheel.passive="holdRotation"
        @pointerdown.passive="holdRotation"></svg>
      <FocusBar v-if="focusInfo" ref="bar" :info="focusInfo" :auto="anomaly.active && !manualFocus"
        @clear="clearFocus" @pick="showHop" />
      <div v-if="loading || failed" class="loading-overlay">
        <div v-if="loading" class="spinner"></div>
        <p>{{ t(loading ? 'loadingTopology' : 'failedToLoadTopology') }}</p>
      </div>
    </div>

    <div class="alerts-bar">
      <div class="alerts-bar-header">
        <span class="alerts-title">{{ t('activeAlerts') }}</span>
        <span id="alerts-count" class="alerts-count">{{ alerts.length }}</span>
      </div>
      <div id="alerts-list" class="alerts-list">
        <div v-for="a in alerts" :key="a.id" class="alert-item" :class="a.severity">
          <span class="alert-message">{{ a.message || alertType(a.alert_type) }}</span>
          <span class="alert-time">{{ clockTime(a.triggered_at) }}</span>
        </div>
        <p v-if="!alerts.length" class="alerts-none">{{ t('noActiveAlerts') }}</p>
      </div>
    </div>
  </main>

  <aside v-if="selected" ref="panel" class="detail-panel">
    <div class="panel-header">
      <h3>{{ selected.kind === 'node' ? selected.item.hostname : t('linkDetails') }}</h3>
      <button type="button" class="panel-close" :aria-label="t('close')" @click="selected = null">×</button>
    </div>
    <div class="panel-content">
      <DevicePanel v-if="selected.kind === 'node'" :key="selected.item.id" :node="selected.item"
        @details="hierarchyId = selected.item.id" />
      <LinkPanel v-else :link="selected.item" />
    </div>
  </aside>
  <HierarchyDialog v-if="hierarchyId" :key="hierarchyId" :device-id="hierarchyId" @close="hierarchyId = null" />
</template>
