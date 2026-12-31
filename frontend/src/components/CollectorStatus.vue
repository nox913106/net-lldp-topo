<script setup>
// Everything here was reported by the collector processes themselves
// (app/collector.py _status). The web process must not substitute its own
// settings: the ALERT_* variables are set on the collector only, so reading
// them here would show defaults nothing is running with.
import { computed, ref, shallowRef } from 'vue'
import StatCard from './StatCard.vue'
import { API_BASE, apiRequest, quiet } from '../core/api.js'
import { hasText, t } from '../core/i18n.js'
import { useLive } from '../core/live.js'

const data = shallowRef(null)
const error = ref('')

const refresh = useLive(['collector', 'devices', 'links'], async ctx => {
  try {
    const status = await apiRequest(`${API_BASE}/collector/status`, quiet(ctx))
    if (!ctx.current()) return
    data.value = status
    error.value = ''
  } catch (err) {
    if (ctx.current()) error.value = err.message
  }
  // Also on a timer while pushes arrive: a collector that has died is
  // exactly the one that announces nothing
}, { every: 30, everyLive: 30 })
defineExpose({ refresh })

const damping = computed(() => data.value?.damping || {})
const list = value => (Array.isArray(value) ? value.join(' / ') : value)
const onOff = value => (value === undefined ? '-' : value === true ? t('enabled') : value === false ? t('disabled') : list(value))
const seconds = value => (value ? `${value}s` : '-')

// The API is not translated, so it sends a code and the numbers. A code this
// page does not know falls back to the API's own English sentence.
function warningText(warning) {
  if (typeof warning === 'string') return warning
  const key = `warn_${warning.code}`
  return hasText(key) ? t(key, warning.params) : warning.message
}
</script>

<template>
  <p v-if="error && !data" class="collector-quiet">{{ error }}</p>
  <p v-else-if="!data" class="collector-quiet">{{ t('loading') }}</p>
  <template v-else>
    <div v-for="(warning, i) in data.warnings || []" :key="i" class="collector-warning">⚠️ {{ warningText(warning) }}</div>
    <p v-if="!data.reporting" class="collector-quiet">{{ t('collectorNotReporting') }}</p>
    <template v-else>
      <div class="info-grid">
        <StatCard :value="list(damping.offline_confirm_cycles) ?? '-'" :label="t('dampingConfirmCycles')" />
        <StatCard :value="damping.link_flap_transitions === 0 ? t('disabled') : list(damping.link_flap_transitions) ?? '-'" :label="t('dampingFlapTransitions')" />
        <StatCard :value="onOff(damping.trap_requires_poll)" :label="t('dampingTrapRequiresPoll')" />
        <StatCard :value="damping.pending_offline ?? 0" :label="t('dampingPendingOffline')" />
        <StatCard :value="damping.flapping_links ?? 0" :label="t('dampingFlappingLinks')" />
        <StatCard :value="data.shards_configured == null ? '-' : `${(data.shards_reporting || []).length}/${data.shards_configured}`" :label="t('collectorProcesses')" />
      </div>

      <!-- Which devices and cables, not just how many: the count alone
           cannot tell damping from a blind spot -->
      <div v-if="data.pending_offline_devices?.length" class="collector-sub">
        <h3>{{ t('dampingPendingOffline') }}</h3>
        <p class="collector-quiet">{{ t('dampingPendingHint') }}</p>
        <table class="collector-table"><tbody>
          <tr v-for="d in data.pending_offline_devices" :key="d.id">
            <td>{{ d.hostname || d.id }}</td>
            <td class="collector-quiet">{{ d.ip_address }}</td>
            <td>{{ d.failures == null ? '' : `${d.failures}/${list(damping.offline_confirm_cycles) ?? '?'}` }}</td>
          </tr>
        </tbody></table>
      </div>
      <div v-if="data.flapping_links?.length" class="collector-sub">
        <h3>{{ t('dampingFlappingLinks') }}</h3>
        <p class="collector-quiet">{{ t('dampingFlappingHint') }}</p>
        <table class="collector-table"><tbody>
          <tr v-for="(l, i) in data.flapping_links" :key="i">
            <td>{{ l.hostname || l.device_id }} {{ l.local_port }}</td>
            <td class="collector-quiet">{{ l.remote_hostname }} {{ l.remote_port }}</td>
            <td>{{ l.transitions == null ? '' : `${l.transitions} ${t('transitionsUnit')}` }}</td>
          </tr>
        </tbody></table>
      </div>

      <!-- One row per process: the only place that says the collector is
           alive at all -->
      <div class="collector-sub">
        <h3>{{ t('collectorProcesses') }}</h3>
        <table class="collector-table">
          <thead><tr>
            <th>{{ t('collectorShard') }}</th><th>{{ t('collectorOwner') }}</th><th>{{ t('collectorLastSeen') }}</th>
            <th :title="t('collectorIntervalsHint')">{{ t('collectorIntervals') }}</th><th>{{ t('dampingPendingOffline') }}</th>
          </tr></thead>
          <tbody>
            <tr v-for="p in data.processes || []" :key="p.owner">
              <td><span class="collector-dot" :class="p.live ? 'live' : 'dead'"></span>{{ p.shards > 1 ? `${p.shard} / ${p.shards}` : '—' }}</td>
              <td>{{ p.owner }}</td>
              <td>{{ p.age_seconds == null ? '' : `${Math.round(p.age_seconds)}${t('secondsAgo')}` }}</td>
              <td class="collector-quiet" :title="t('collectorIntervalsHint')">{{ p.intervals ? `${p.intervals.inventory}s / ${seconds(p.intervals.fast)} / ${seconds(p.intervals.addresses)}` : '' }}</td>
              <td>{{ p.damping?.pending_offline }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-if="data.fleet_wide" class="collector-sub">
        <h3>{{ t('collectorFleetWide') }}</h3>
        <p class="collector-quiet">{{ t('collectorFleetWideHint') }}</p>
        <table class="collector-table"><tbody><tr>
          <td><span class="collector-dot" :class="data.fleet_wide.live ? 'live' : 'dead'"></span>{{ data.fleet_wide.owner }}</td>
          <td class="collector-quiet">{{ data.fleet_wide.takeovers }} {{ t('collectorTakeovers') }}</td>
        </tr></tbody></table>
      </div>
      <div class="collector-sub">
        <h3>{{ t('trapsSection') }}</h3>
        <div v-if="data.traps" class="info-grid">
          <StatCard :value="data.traps.received ?? 0" :label="t('trapsReceived')" />
          <StatCard :value="data.traps.applied ?? 0" :label="t('trapsApplied')" />
          <StatCard :value="data.traps.ignored ?? 0" :label="t('trapsIgnored')" />
          <StatCard :value="data.traps.dropped ?? 0" :label="t('trapsDropped')" />
          <StatCard :value="data.traps.deferred ?? 0" :label="t('trapsDeferred')" />
          <StatCard v-if="data.traps.known_addresses !== undefined" :value="data.traps.known_addresses" :label="t('trapsKnownAddresses')" />
        </div>
        <p v-else class="collector-quiet">{{ t('trapsOff') }}</p>
      </div>
    </template>
  </template>
</template>
