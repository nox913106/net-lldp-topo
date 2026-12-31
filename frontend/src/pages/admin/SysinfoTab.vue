<script setup>
// A snapshot: asked for on opening and with the button, not refreshed by
// itself - collecting it runs a good dozen commands on the server
import { computed, onMounted, ref, shallowRef } from 'vue'
import { API_BASE, apiRequest } from '../../core/api.js'
import { t } from '../../core/i18n.js'
import AdminSection from './AdminSection.vue'
import KeyValues from './KeyValues.vue'
import TabLoading from './TabLoading.vue'
import { bytes, duration, useAction } from './admin.js'

const data = shallowRef(null)
const error = ref('')
const { busy, run } = useAction()

const load = async () => { data.value = await apiRequest(`${API_BASE}/admin/sysinfo`) }
onMounted(() => load().catch(err => { error.value = err.message }))

const hardware = computed(() => {
  const h = data.value.hardware
  return {
    hostname: h.hostname, cpu: `${h.cpu} × ${h.cpu_count}`, load: h.load.join(' / '),
    memory: `${bytes(h.memory_available)} free / ${bytes(h.memory_total)}`,
    swap: h.swap_total ? `${bytes(h.swap_free)} free / ${bytes(h.swap_total)}` : '—',
  }
})
const system = computed(() => ({ ...data.value.os, uptime_seconds: duration(data.value.os.uptime_seconds) }))
const runtime = computed(() => {
  const { runner, ...rest } = data.value.runtime
  return { ...rest, runner: runner.available ? 'available' : runner.reason || 'unavailable' }
})
const database = computed(() => {
  const { version, size, rows } = data.value.database
  return { version, size: bytes(size), ...Object.fromEntries(Object.entries(rows || {}).map(([k, v]) => [`rows.${k}`, v])) }
})

function downloadJson() {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(data.value, null, 2)], { type: 'application/json' }))
  link.download = `mf-topomon-sysinfo-${data.value.hardware.hostname}.json`
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10000)
}
</script>

<template>
  <TabLoading v-if="!data" :error="error" />
  <template v-else>
    <p class="admin-hint">{{ t('generatedIn', { at: data.generated_at, s: data.elapsed }) }}</p>
    <AdminSection :title="t('hardware')">
      <template #actions>
        <button id="sys-refresh" type="button" class="btn-secondary" :disabled="busy" @click="run(load)">{{ t('refresh') }}</button>
        <button id="sys-json" type="button" class="btn-secondary" @click="downloadJson">{{ t('downloadJson') }}</button>
      </template>
      <KeyValues :values="hardware" />
    </AdminSection>
    <AdminSection :title="t('osSection')"><KeyValues :values="system" /></AdminSection>
    <AdminSection :title="t('runtime')"><KeyValues :values="runtime" /></AdminSection>
    <AdminSection :title="t('database')"><KeyValues :values="database" /></AdminSection>
    <AdminSection :title="t('disks')">
      <p v-if="!data.disks.length" class="admin-hint">—</p>
      <table v-else class="admin-table">
        <thead><tr><th></th><th>path</th><th>{{ t('size') }}</th><th>free</th><th>%</th></tr></thead>
        <tbody><tr v-for="d in data.disks" :key="d.path">
          <td>{{ d.label }}</td><td class="mono">{{ d.path }}</td><td class="num">{{ bytes(d.total) }}</td><td class="num">{{ bytes(d.free) }}</td>
          <td class="num"><span class="badge" :class="d.percent >= 90 ? 'fail' : d.percent >= 80 ? 'warn' : 'ok'">{{ d.percent }}%</span></td>
        </tr></tbody>
      </table>
    </AdminSection>
    <AdminSection :title="t('services')">
      <p v-if="!data.services.length" class="admin-hint">—</p>
      <div v-else class="admin-table-wrap"><table class="admin-table">
        <thead><tr><th>unit</th><th>{{ t('status') }}</th><th>enabled</th><th>PID</th><th>since</th><th>memory</th><th>restarts</th></tr></thead>
        <tbody><tr v-for="s in data.services" :key="s.unit">
          <td class="mono">{{ s.unit }}</td><td><span class="badge" :class="s.ok ? 'ok' : 'fail'">{{ s.state }}</span></td><td>{{ s.enabled }}</td>
          <td class="num">{{ s.pid }}</td><td class="mono">{{ s.since }}</td><td class="num">{{ bytes(s.memory) }}</td><td class="num">{{ s.restarts }}</td>
        </tr></tbody>
      </table></div>
    </AdminSection>
    <AdminSection :title="t('configSection')"><KeyValues :values="data.config" /></AdminSection>
    <AdminSection :title="`${t('packages')}（${data.packages.length}）`">
      <p class="admin-hint spaced-below">{{ data.package_mismatches ? t('mismatch', { v: data.package_mismatches }) : t('packagesOk') }}</p>
      <div class="admin-table-wrap"><table class="admin-table">
        <thead><tr><th></th><th>version</th><th></th><th>license</th><th></th></tr></thead>
        <tbody><tr v-for="p in data.packages" :key="p.name">
          <td class="mono">{{ p.name }}</td>
          <td class="mono">{{ p.version }} <span v-if="p.mismatch" class="badge fail">{{ t('mismatch', { v: p.required }) }}</span></td>
          <td>{{ t(p.direct ? 'direct' : 'indirect') }}</td><td>{{ p.license }}</td><td class="admin-hint">{{ p.summary }}</td>
        </tr></tbody>
      </table></div>
    </AdminSection>
  </template>
</template>
