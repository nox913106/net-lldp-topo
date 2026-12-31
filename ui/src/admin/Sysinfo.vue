<script setup>
/* What this runs on, read from the host when the tab is opened. Not live: reading it is work. */
import { computed, onMounted, ref, shallowRef } from 'vue';
import { get, t } from '../base.js';
import { vCards } from '../parts/cards.js';
import Panel from '../parts/Panel.vue';
import { bytes, duration, saveFile } from './values.js';

const data = shallowRef(null), busy = ref(false), wrong = ref('');
async function load() {
  if (busy.value) return;
  busy.value = true;
  wrong.value = '';
  try { data.value = await get('/admin/sysinfo'); } catch (e) { wrong.value = e.message; } finally { busy.value = false; }
}
onMounted(load);
const free = (n, all) => (all ? t('diskFree', { free: bytes(n), total: bytes(all) }) : '—');
const rows = (names, from) => names.map(([key, name]) => [t(name), from[key]]);
/** Each part: its id, its title, and what is in it, as pairs */
const parts = computed(() => {
  if (!data.value) return [];
  const { hardware: h, os, runtime: r, database: db, config } = data.value;
  return [
    ['hardware', 'hardware', [[t('siHost'), h.hostname], [t('siCpu'), `${h.cpu} × ${h.cpu_count}`], [t('siLoad'), h.load.join(' / ')], [t('siMemory'), free(h.memory_available, h.memory_total)], [t('siSwap'), free(h.swap_free, h.swap_total)]]],
    ['os', 'osSection', rows([['name', 'siSystem'], ['kernel', 'siKernel'], ['arch', 'siArch'], ['uptime', 'siUptime'], ['timezone', 'siTimezone']], { ...os, uptime: duration(os.uptime_seconds) })],
    ['runtime', 'runtime', [...rows([['python', 'siPython'], ['executable', 'siExecutable'], ['app_dir', 'siAppDir'], ['data_dir', 'siDataDir'], ['backup_dir', 'siBackupDir'], ['pid', 'siPid'], ['user', 'siUser']], r), [t('siRunner'), t(r.runner.available ? 'siRunnerReady' : 'siRunnerAbsent')]]],
    ['database', 'database', [[t('siVersion'), db.version || db.error], ...(db.size ? [[t('size'), bytes(db.size)]] : []), ...rows([['devices', 'siDevices'], ['raw_links', 'siRawLinks'], ['merged_links', 'siMergedLinks'], ['alerts', 'siAlerts'], ['users', 'siUsers'], ['audit_log', 'siAuditLog']], db.rows)]],
    ['config', 'configSection', Object.entries(config).map(([name, value]) => [name.toUpperCase(), String(value)])],
  ];
});
const save = () => saveFile(new Blob([JSON.stringify(data.value, null, 2)], { type: 'application/json' }), `mf-topomon-sysinfo-${data.value.hardware.hostname}.json`);
const DISK = { app: 'diskApp', data: 'diskData', backup: 'diskBackup' };
</script>

<template>
  <p v-if="wrong" class="load-error" role="alert">{{ wrong }}</p>
  <div class="sysinfo-head">
    <p class="admin-hint">{{ data ? t('generatedIn', { at: data.generated_at, s: data.elapsed }) : wrong ? '' : t('loading') }}</p>
    <span class="row-actions"><button id="sys-refresh" type="button" class="btn-secondary" :disabled="busy" @click="load">{{ t('refresh') }}</button><button id="sys-json" type="button" class="btn-secondary" :disabled="!data" @click="save">{{ t('downloadJson') }}</button></span>
  </div>
  <template v-if="data">
    <Panel v-for="[id, title, pairs] in parts" :id="'si-' + id" :key="id" :title="t(title)"><dl class="admin-kv"><template v-for="[name, value] in pairs" :key="name"><dt>{{ name }}</dt><dd>{{ value ?? '—' }}</dd></template></dl></Panel>
    <Panel id="si-disks" :title="t('disks')">
      <div class="admin-table-wrap"><table v-cards class="admin-table cards">
        <thead><tr><th></th><th>{{ t('siPath') }}</th><th>{{ t('size') }}</th><th>{{ t('siFree') }}</th><th>{{ t('siUsed') }}</th></tr></thead>
        <tbody><tr v-for="d in data.disks" :key="d.key"><td class="nw">{{ t(DISK[d.key]) }}</td><td class="mono">{{ d.path }}</td><td class="num nw">{{ bytes(d.total) }}</td><td class="num nw">{{ bytes(d.free) }}</td><td class="num"><span class="badge" :class="d.percent >= 90 ? 'fail' : d.percent >= 80 ? 'warn' : 'ok'">{{ d.percent }}%</span></td></tr></tbody>
      </table></div>
    </Panel>
    <Panel id="si-services" :title="t('services')">
      <div v-if="data.services.length" class="admin-table-wrap"><table v-cards class="admin-table cards">
        <thead><tr><th>{{ t('siUnit') }}</th><th>{{ t('status') }}</th><th>{{ t('siAtBoot') }}</th><th>{{ t('siPid') }}</th><th>{{ t('siSince') }}</th><th>{{ t('siMemory') }}</th><th>{{ t('siRestarts') }}</th></tr></thead>
        <tbody><tr v-for="s in data.services" :key="s.unit"><td class="mono">{{ s.unit }}</td><td><span class="badge" :class="s.ok ? 'ok' : 'fail'">{{ s.state }}</span></td><td>{{ s.enabled }}</td><td class="num">{{ s.pid }}</td><td class="mono">{{ s.since }}</td><td class="num nw">{{ bytes(s.memory) }}</td><td class="num">{{ s.restarts }}</td></tr></tbody>
      </table></div>
      <p v-else class="admin-hint">—</p>
    </Panel>
    <Panel id="si-packages" :title="`${t('packages')}（${data.packages.length}）`">
      <p class="admin-hint">{{ data.package_mismatches ? t('mismatch', { v: data.package_mismatches }) : t('packagesOk') }}</p>
      <div class="admin-table-wrap"><table v-cards class="admin-table cards">
        <thead><tr><th>{{ t('siPackage') }}</th><th>{{ t('siVersion') }}</th><th></th><th>{{ t('siLicence') }}</th><th>{{ t('detail') }}</th></tr></thead>
        <tbody><tr v-for="p in data.packages" :key="p.name"><td class="mono">{{ p.name }}</td><td class="mono nw">{{ p.version }} <span v-if="p.mismatch" class="badge fail">{{ t('mismatch', { v: p.required }) }}</span></td><td class="nw">{{ t(p.direct ? 'direct' : 'indirect') }}</td><td>{{ p.license }}</td><td class="admin-hint">{{ p.summary }}</td></tr></tbody>
      </table></div>
    </Panel>
  </template>
</template>
