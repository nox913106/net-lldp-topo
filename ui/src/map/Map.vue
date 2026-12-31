<script setup>
/* The topology page. graph.js draws the map; this is everything around it, and what decides which map is shown:
     - the operator: a view, a group, a device to focus
     - devices that are offline: the map shows them and the way to the core by itself (auto focus), until they are back or somebody clears it
     - the rotation, for a wall screen: the overview and each group in turn */
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
import { clock, get, pref, query, setPref, t } from '../base.js';
import { outdated, useLive } from '../live.js';
import Header from '../frame/Header.vue';
import Notice from '../frame/Notice.vue';
import Clock from './Clock.vue';
import DevicePanel from './DevicePanel.vue';
import FocusBar from './FocusBar.vue';
import Hierarchy from './Hierarchy.vue';
import LinkPanel from './LinkPanel.vue';
import TopologyGraph from './graph.js';

const VIEWS = [['overview', 'overview'], ['full', 'fullMap'], ['group', 'groupView']];
const EVERY = ['15', '30', '60', '120'];

const svg = ref(null), picker = ref(null);
let graph = null;

// ------------------------------------------------------------- which map
const view = ref('overview'), groupId = ref(null);
const map = shallowRef(null);                    // the answer for it, as it came
const groups = shallowRef([]), alerts = shallowRef([]);
const loading = ref(true);                       // another map is on its way (not: this one is being brought up to date)
let drawn = '';                                  // the map that is on the page
let fitNext;                                     // showView() may say whether to frame it

const waitsForGroup = computed(() => view.value === 'group' && !groupId.value);
const topology = useLive(['devices', 'links', 'alerts', 'groups'], async how => {
  if (waitsForGroup.value) return;
  const key = `${view.value}:${groupId.value || ''}`, other = key !== drawn;
  loading.value = other;
  try {
    const data = await get('/topology' + query({ view: view.value, group_id: groupId.value }), how);
    // The graph moves things about in what it is given; the page keeps its own
    graph.setData({ nodes: data.nodes.map(n => ({ ...n })), links: data.links.map(l => ({ ...l })) }, { fit: fitNext ?? other });
    drawn = key;
    map.value = data;
  } finally {
    if (!how.signal.aborted) { fitNext = undefined; loading.value = false; }
  }
}, { wall: true, now: false });
const open = useLive(['alerts'], async how => {
  alerts.value = (await get('/alerts/active', how)).alerts;
  window.AlertSound?.notify(alerts.value);
}, { wall: true });
useLive(['groups'], async how => { groups.value = await get('/groups', how); }, { wall: true });

/** Another view (and group). fit: frame it; as a rule, when it is another map than before */
async function showView(which, group = null, fit) {
  view.value = which;
  groupId.value = which === 'group' ? group : null;
  if (waitsForGroup.value) return;
  fitNext = fit;
  await topology.refresh();
}
function chooseView(which) {
  showView(which, which === 'group' ? Number(picker.value?.value) || null : null);
}
function chooseGroup(id) { if (id) showView('group', Number(id)); }
function refresh() { topology.refresh(); open.refresh(); offline.refresh(); }

const answering = computed(() => map.value?.nodes.filter(n => n.status === 'managed').length ?? 0);
const updated = computed(() => clock(map.value?.last_updated) || '--');

// ----------------------------------------------------------------- focus
const manual = ref(false), info = shallowRef(null), autoFocus = ref(pref('autoFocus', 'on') !== 'off');
const trouble = reactive({ active: false, key: '', seen: '', ids: [], back: null });
let down = [];

function focusDevice(id) {
  manual.value = true;
  graph.focusOn([String(id)]);
}
/** Esc, the button in the bar, a click on the empty map */
function clearFocus() {
  if (manual.value) {
    manual.value = false;
    if (trouble.active) graph.focusOn(trouble.ids);          // back to the devices that are still offline
    else { graph.clearFocus(); lookAtTrouble(); }
  } else if (trouble.active) {
    trouble.seen = trouble.key;                              // leave it until other devices are offline
    leaveTrouble();
  }
}
const offline = useLive(['devices'], async how => {
  down = (await get('/devices?status=offline&limit=0', how)).devices.map(d => String(d.id)).sort();
  await lookAtTrouble();
}, { wall: true, every: 15000, now: false });

async function lookAtTrouble() {
  const key = down.join(',');
  if (!down.length) {
    trouble.seen = '';
    if (trouble.active) await leaveTrouble();
    return;
  }
  if (!autoFocus.value || manual.value || key === trouble.seen) return;
  if (!trouble.active) Object.assign(trouble, { active: true, back: [view.value, groupId.value] });
  trouble.ids = [...down];
  // The whole map: a group does not have the way up to the core on it
  if (view.value !== 'full') await showView('full', null, false);
  if (trouble.active && !manual.value && (key !== trouble.key || !graph.focus)) {
    trouble.key = key;
    graph.focusOn(trouble.ids);
  }
}
async function leaveTrouble() {
  const back = trouble.back || ['overview', null];
  Object.assign(trouble, { active: false, key: '', back: null });
  graph.clearFocus({ fit: false });
  await showView(back[0], back[1], true);
  left.value = every.value;
}
function toggleAutoFocus() {
  autoFocus.value = !autoFocus.value;
  setPref('autoFocus', autoFocus.value ? 'on' : 'off');
  if (autoFocus.value) offline.refresh();
  else if (trouble.active && !manual.value) leaveTrouble();
}

// -------------------------------------------------------------- rotation
const rotating = ref(pref('rotate', 'off') === 'on');
const every = ref(Number(pref('rotateInterval', '30')) || 30), left = ref(every.value);
const hidden = ref(document.hidden);
const stops = computed(() => [['overview', null], ...groups.value.filter(g => g.device_count > 0).map(g => ['group', g.id])]);
const at = computed(() => stops.value.findIndex(([v, g]) => v === view.value && g === groupId.value));
const paused = computed(() => manual.value || trouble.active || hidden.value);
const rotation = computed(() => (rotating.value ? `${at.value >= 0 ? at.value + 1 : '-'}/${stops.value.length}${paused.value ? ' ⏸' : ` · ${left.value}s`}` : ''));
let lastStop = 0;

function rotateNext() {
  left.value = every.value;
  if (stops.value.length < 2) return;
  lastStop = ((at.value >= 0 ? at.value : lastStop) + 1) % stops.value.length;       // on from wherever the map is now
  showView(...stops.value[lastStop]);
}
function toggleRotation() {
  rotating.value = !rotating.value;
  left.value = every.value;
  setPref('rotate', rotating.value ? 'on' : 'off');
}
function chooseEvery(seconds) {
  left.value = every.value = Number(seconds);
  setPref('rotateInterval', seconds);
}
/** Looking around the map holds the rotation for a full interval */
const hold = () => { left.value = every.value; };

// ------------------------------------------------- the panel at the side
const picked = shallowRef(null), details = ref(null);      // { device } or { link }, as they were last seen
const nodeOf = id => map.value?.nodes.find(n => String(n.id) === String(id));
function showDevice(id) {
  const device = nodeOf(id);
  if (device) picked.value = { device };
}
function showLink(l) {
  const link = map.value.links.find(x => x.id === l.id);
  if (link) picked.value = { link, ends: [nodeOf(link.source)?.hostname, nodeOf(link.target)?.hostname] };
}
watch(map, () => {                               // the newest there is of what is open
  if (picked.value?.device) showDevice(picked.value.device.id);
  else if (picked.value?.link) showLink(picked.value.link);
});

const layout = ref('');
function chooseLayout(which) { graph.setLayout(which); layout.value = graph.layoutMode; }

// -------------------------------------------------------------- the page
let ticking, idle = 0;
const key = e => { if (e.key === 'Escape' && !document.querySelector('[data-modal]')) { clearFocus(); picked.value = null; } };
const seen = () => { hidden.value = document.hidden; };
const busy = () => { idle = 0; };
function tick() {
  // A screen on the wall has nobody to press the button when the server was upgraded
  if (outdated.value && ++idle > 120) location.reload();
  if (!rotating.value || paused.value) return;
  if (--left.value <= 0) rotateNext();
}

onMounted(async () => {
  graph = new TopologyGraph(svg.value);
  layout.value = graph.layoutMode;
  graph.onNodeClick = node => { showDevice(node.id); focusDevice(node.id); };
  graph.onLinkClick = showLink;
  graph.onFocusChange = now => { info.value = now; };
  graph.pageDrawn = nextTick;
  // What lies over the map is not room to draw in
  graph.getInsets = () => {
    const box = svg.value.getBoundingClientRect(), bar = document.getElementById('focus-bar'), side = document.getElementById('detail-panel');
    return { top: bar ? bar.getBoundingClientRect().bottom - box.top + 8 : 0, right: side ? Math.max(0, box.right - side.getBoundingClientRect().left + 8) : 0 };
  };
  document.addEventListener('keydown', key);
  document.addEventListener('visibilitychange', seen);
  for (const type of ['pointerdown', 'pointermove', 'keydown']) addEventListener(type, busy, { passive: true });
  ticking = setInterval(tick, 1000);

  // /?focus=7 (a link from another page or a message): the whole map, so that its way up is on it
  const asked = new URLSearchParams(location.search), id = asked.get('focus') || asked.get('highlight');
  if (id) history.replaceState({}, '', '/');
  await topology.refresh();
  if (id) {
    if (!nodeOf(id)) await showView('full');
    if (nodeOf(id)) { showDevice(id); focusDevice(id); }
  }
  offline.refresh();
});
onBeforeUnmount(() => {
  clearInterval(ticking);
  document.removeEventListener('keydown', key);
  document.removeEventListener('visibilitychange', seen);
  for (const type of ['pointerdown', 'pointermove', 'keydown']) removeEventListener(type, busy);
});
</script>

<template>
  <div class="app-container">
    <Header page="topology">
      <span id="ops-status" class="ops-status">
        <span v-if="map" class="ops-pill" :class="answering < map.nodes.length ? 'crit' : 'ok'"><i></i>{{ answering }}/{{ map.nodes.length }} {{ t('online') }}</span>
        <span v-if="!open.loading" class="ops-pill" :class="alerts.length ? 'crit' : 'quiet'"><i></i>{{ alerts.length }} {{ t('activeAlerts') }}</span>
      </span>
      <Clock />
      <span id="last-update"><span>{{ t('lastUpdate') }}</span>: <span id="last-update-time">{{ updated }}</span></span>
    </Header>

    <main class="main-content">
      <div class="topology-controls">
        <div class="view-selector">
          <button v-for="[name, text] in VIEWS" :key="name" type="button" class="view-btn" :class="{ active: view === name }" :data-view="name" @click="chooseView(name)">{{ t(text) }}</button>
        </div>
        <div class="controls-right">
          <select v-show="view === 'group'" id="group-select" ref="picker" class="control-select" :aria-label="t('selectGroup')" :value="groupId ?? ''" @change="chooseGroup($event.target.value)">
            <option value="">{{ t('selectGroup') }}</option>
            <option v-for="g in groups" :key="g.id" :value="g.id">{{ g.name }} ({{ g.device_count }})</option>
          </select>
          <div class="view-selector layout-selector" role="group" :aria-label="t('layoutLabel')">
            <button v-for="[name, text] in [['tree', 'layoutTree'], ['force', 'layoutForce']]" :key="name" type="button" class="view-btn layout-btn" :class="{ active: layout === name }" :data-layout="name" @click="chooseLayout(name)">{{ t(text) }}</button>
          </div>
          <button id="autofocus-btn" type="button" class="control-btn toggle-btn" :title="t('autoFocusTitle')" :aria-pressed="autoFocus" @click="toggleAutoFocus">◎ <span>{{ t('autoFocus') }}</span></button>
          <div class="rotate-control">
            <button id="rotate-btn" type="button" class="control-btn toggle-btn" :title="t('rotateTitle')" :aria-pressed="rotating" @click="toggleRotation">⟳ <span>{{ t('rotate') }}</span></button>
            <select id="rotate-interval" class="control-select" :aria-label="t('rotateEvery')" :value="String(every)" @change="chooseEvery($event.target.value)">
              <option v-for="s in EVERY" :key="s" :value="s">{{ s === '120' ? '2m' : s + 's' }}</option>
            </select>
            <span id="rotate-status" class="rotate-status">{{ rotation }}</span>
          </div>
          <button id="refresh-btn" type="button" class="control-btn" @click="refresh">🔄 <span>{{ t('refresh') }}</span></button>
          <button id="fit-btn" type="button" class="control-btn" @click="graph.fitView()">⊡ <span>{{ t('fit') }}</span></button>
        </div>
      </div>

      <div class="topology-container">
        <svg id="topology-svg" ref="svg" @click.self="clearFocus" @wheel.passive="hold" @pointerdown.passive="hold"></svg>
        <FocusBar :info="info" :auto="trouble.active && !manual" @clear="clearFocus" @device="showDevice" />
        <div v-if="loading" id="loading-overlay" class="loading-overlay"><div class="spinner"></div><p>{{ t('loadingTopology') }}</p></div>
        <div v-else-if="topology.error" class="map-error" role="alert"><p>{{ t('failedToLoadTopology') }}</p><p>{{ topology.error.message }}</p><button type="button" class="control-btn" @click="refresh">{{ t('refresh') }}</button></div>
      </div>

      <div id="alerts-bar" class="alerts-bar">
        <div class="alerts-bar-header"><span class="alerts-icon">⚠️</span><span class="alerts-title">{{ t('activeAlerts') }}</span><span id="alerts-count" class="alerts-count">{{ alerts.length }}</span></div>
        <div id="alerts-list" class="alerts-list">
          <div v-for="a in alerts" :key="a.id" class="alert-item" :class="a.severity"><span class="alert-message">{{ a.message || a.alert_type }}</span><span class="alert-time">{{ clock(a.triggered_at) }}</span></div>
          <p v-if="!alerts.length && !open.loading" class="quiet">{{ t('noActiveAlerts') }}</p>
        </div>
      </div>
    </main>

    <aside v-if="picked" id="detail-panel" class="detail-panel">
      <div class="panel-header"><h3 id="panel-title">{{ picked.device ? picked.device.hostname : t('linkDetails') }}</h3><button id="panel-close" type="button" class="panel-close" :aria-label="t('close')" @click="picked = null">×</button></div>
      <div id="panel-content" class="panel-content">
        <DevicePanel v-if="picked.device" :device="picked.device" @details="details = $event" />
        <LinkPanel v-else :link="picked.link" :ends="picked.ends" />
      </div>
    </aside>

    <Hierarchy v-if="details" :id="Number(details)" @close="details = null" />
    <Notice />
  </div>
</template>
