<script setup>
/* What the collectors report about themselves (app/collector.py _status). The web application runs in another process, possibly with other settings,
   so nothing here is filled in from its own: what was not reported is a dash. */
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue';
import { get, t } from '../base.js';
import { useLive } from '../live.js';
import Panel from '../parts/Panel.vue';

const data = shallowRef(null), now = ref(0);
let fetched = 0;
const state = useLive(['collector'], async how => {
  data.value = await get('/collector/status', how);
  fetched = performance.now();
  now.value = 0;
}, { every: 30000 });
const tick = setInterval(() => { now.value = Math.round((performance.now() - fetched) / 1000); }, 1000);
onBeforeUnmount(() => clearInterval(tick));

const list = v => (Array.isArray(v) ? v.join(' / ') : v);
const onOff = v => (v === true ? t('enabled') : v === false ? t('disabled') : list(v) ?? '-');
const damping = computed(() => data.value.damping || {});
const cards = computed(() => {
  const d = damping.value, of = data.value.shards_configured;
  return [
    [list(d.offline_confirm_cycles) ?? '-', 'dampingConfirmCycles'],
    [d.link_flap_transitions === 0 ? t('disabled') : list(d.link_flap_transitions) ?? '-', 'dampingFlapTransitions'],
    [onOff(d.trap_requires_poll), 'dampingTrapRequiresPoll'],
    [d.pending_offline ?? 0, 'dampingPendingOffline'],
    [d.flapping_links ?? 0, 'dampingFlappingLinks'],
    [of === null || of === undefined ? '-' : `${(data.value.shards_reporting || []).length}/${of}`, 'collectorProcesses'],
  ];
});
const TRAPS = [['received', 'trapsReceived'], ['applied', 'trapsApplied'], ['ignored', 'trapsIgnored'], ['dropped', 'trapsDropped'], ['deferred', 'trapsDeferred'], ['known_addresses', 'trapsKnownAddresses']];
const traps = computed(() => TRAPS.filter(([key]) => key !== 'known_addresses' || data.value.traps[key] !== undefined).map(([key, label]) => [data.value.traps[key] ?? 0, label]));
const intervals = i => (i ? `${i.inventory}s / ${i.fast || '-'}s / ${i.addresses ? i.addresses + 's' : '-'}` : '');
/** The API sends a code and the numbers. One this page does not know yet is shown in the API's own words. */
function warning(w) {
  if (typeof w === 'string') return w;
  const key = 'warn_' + w.code, text = t(key, w.params || {});
  return text === key ? w.message : text;
}
</script>

<template>
  <Panel id="collector-status" icon="🛰️" :title="t('collectorStatus')">
    <template #actions><button type="button" class="btn-secondary" @click="state.refresh()">{{ t('refresh') }}</button></template>
    <p v-if="state.error" class="load-error" role="alert">{{ state.error.message }}</p>
    <p v-if="!data" class="collector-quiet">{{ state.error ? '' : t('loading') }}</p>
    <template v-else>
      <div v-for="w in data.warnings" :key="w.code || w" class="collector-warning">⚠️ {{ warning(w) }}</div>
      <p v-if="!data.reporting" class="collector-quiet">{{ t('collectorNotReporting') }}</p>
      <template v-else>
        <div class="info-grid"><div v-for="[value, label] in cards" :key="label" class="info-item"><div class="info-value">{{ value }}</div><div class="info-label">{{ t(label) }}</div></div></div>
        <!-- Which devices and cables, not just how many: the count alone cannot tell damping from a blind spot -->
        <div v-if="data.pending_offline_devices.length" class="collector-sub">
          <h3>{{ t('dampingPendingOffline') }}</h3>
          <p class="collector-quiet">{{ t('dampingPendingHint') }}</p>
          <table class="collector-table"><tbody>
            <tr v-for="d in data.pending_offline_devices" :key="d.id"><td>{{ d.hostname || d.id }}</td><td class="collector-quiet">{{ d.ip_address }}</td><td>{{ d.failures === null ? '' : `${d.failures}/${list(damping.offline_confirm_cycles) ?? '?'}` }}</td></tr>
          </tbody></table>
        </div>
        <div v-if="data.flapping_links.length" class="collector-sub">
          <h3>{{ t('dampingFlappingLinks') }}</h3>
          <p class="collector-quiet">{{ t('dampingFlappingHint') }}</p>
          <table class="collector-table"><tbody>
            <tr v-for="l in data.flapping_links" :key="l.id"><td>{{ l.hostname || l.device_id }} {{ l.local_port }}</td><td class="collector-quiet">{{ l.remote_hostname }} {{ l.remote_port }}</td><td>{{ l.transitions === null ? '' : `${l.transitions} ${t('transitionsUnit')}` }}</td></tr>
          </tbody></table>
        </div>
        <div class="collector-sub">
          <h3>{{ t('collectorProcesses') }}</h3>
          <div class="table-scroll"><table id="collector-processes" class="collector-table">
            <thead><tr><th>{{ t('collectorShard') }}</th><th>{{ t('collectorOwner') }}</th><th>{{ t('collectorLastSeen') }}</th><th :title="t('collectorIntervalsHint')">{{ t('collectorIntervals') }}</th><th>{{ t('dampingPendingOffline') }}</th></tr></thead>
            <tbody>
              <tr v-for="p in data.processes" :key="p.owner + p.shard">
                <td><span class="collector-dot" :class="p.live ? 'live' : 'dead'"></span>{{ p.shards > 1 ? `${p.shard} / ${p.shards}` : '—' }}</td>
                <td>{{ p.owner }}</td>
                <td>{{ p.age_seconds === null ? '' : `${Math.round(p.age_seconds) + now}${t('secondsAgo')}` }}</td>
                <td class="collector-quiet" :title="t('collectorIntervalsHint')">{{ intervals(p.intervals) }}</td>
                <td>{{ p.damping?.pending_offline }}</td>
              </tr>
            </tbody>
          </table></div>
        </div>
        <div v-if="data.fleet_wide" class="collector-sub">
          <h3>{{ t('collectorFleetWide') }}</h3>
          <p class="collector-quiet">{{ t('collectorFleetWideHint') }}</p>
          <table class="collector-table"><tbody><tr><td><span class="collector-dot" :class="data.fleet_wide.live ? 'live' : 'dead'"></span>{{ data.fleet_wide.owner }}</td><td class="collector-quiet">{{ data.fleet_wide.takeovers }} {{ t('collectorTakeovers') }}</td></tr></tbody></table>
        </div>
        <div class="collector-sub">
          <h3>{{ t('trapsSection') }}</h3>
          <div v-if="data.traps" class="info-grid"><div v-for="[value, label] in traps" :key="label" class="info-item"><div class="info-value">{{ value }}</div><div class="info-label">{{ t(label) }}</div></div></div>
          <p v-else class="collector-quiet">{{ t('trapsOff') }}</p>
        </div>
      </template>
    </template>
  </Panel>
</template>
