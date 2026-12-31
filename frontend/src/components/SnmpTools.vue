<script setup>
// The allowed-subnet check is done by the server on every test and every
// discovery (app/core/app_settings.py)
import { reactive, ref, shallowRef } from 'vue'
import { API_BASE, apiJson, apiRequest } from '../core/api.js'
import { toast } from '../core/dialogs.js'
import { t } from '../core/i18n.js'

const OIDS = [
  ['1.3.6.1.2.1.1.1.0', 'sysDescr'],
  ['1.3.6.1.2.1.1.5.0', 'sysName'],
  ['1.3.6.1.2.1.1.3.0', 'sysUpTime'],
  ['1.0.8802.1.1.2.1.4.1.1', 'lldpNeighbors'],
  ['custom', 'customOidOption'],
]

const test = reactive({ ip: '', community: '', oid: OIDS[0][0], custom: '' })
const testing = ref('')
const result = shallowRef(null)

async function runTest(method) {
  const ip = test.ip.trim()
  if (!ip) return toast(t('enterTargetIp'), true)
  const oid = test.oid === 'custom' ? test.custom.trim() : test.oid
  testing.value = method
  try {
    const data = await apiRequest(`${API_BASE}/snmp/test`,
      apiJson('POST', { ip, community: test.community.trim() || 'public', oid, method }))
    if (!data.success) throw new Error(data.error)
    const text = Array.isArray(data.result) ? data.result.map(r => `${r.oid}: ${r.value}`).join('\n') : data.result
    const count = method === 'walk' ? ` (${data.count || 0})` : ''
    result.value = { ok: true, text: `✅ ${t('testSuccess')}${count}\n\n${text}` }
  } catch (error) {
    result.value = { ok: false, text: `❌ ${t('testFailed')}\n\n${error.message}` }
  } finally {
    testing.value = ''
  }
}

const discover = reactive({ ip: '', community: '', recursive: true })
const discovering = ref(false)
const found = shallowRef(null)

async function runDiscovery() {
  const ip = discover.ip.trim()
  if (!ip) return toast(t('enterStartIp'), true)
  discovering.value = true
  try {
    const data = await apiRequest(`${API_BASE}/discovery/manual`,
      apiJson('POST', { ip, community: discover.community.trim() || 'public', recursive: discover.recursive }))
    if (!data.success) throw new Error(data.error)
    found.value = data
  } catch (error) {
    found.value = { error: error.message }
  } finally {
    discovering.value = false
  }
}
</script>

<template>
  <div class="settings-section">
    <div class="section-header"><h2>🔬 {{ t('snmpTestingTools') }}</h2></div>
    <div class="section-content">
      <h4 class="section-sub">{{ t('snmpConnectionTest') }}</h4>
      <div class="form-row">
        <div class="form-group">
          <label for="test-ip">{{ t('targetIp') }}</label>
          <input id="test-ip" v-model="test.ip" type="text" placeholder="192.168.1.1">
        </div>
        <div class="form-group">
          <label for="test-community">{{ t('communityString') }}</label>
          <input id="test-community" v-model="test.community" type="text" placeholder="public" autocomplete="off">
        </div>
      </div>
      <div class="form-group">
        <label for="test-oid">{{ t('oidOptional') }}</label>
        <select id="test-oid" v-model="test.oid">
          <option v-for="[value, label] in OIDS" :key="value" :value="value">{{ t(label) }}</option>
        </select>
      </div>
      <div v-if="test.oid === 'custom'" class="form-group">
        <label for="custom-oid">{{ t('customOid') }}</label>
        <input id="custom-oid" v-model="test.custom" type="text" placeholder="1.3.6.1.2.1.1.1.0">
      </div>
      <div class="btn-row plain">
        <button id="btn-snmpwalk" type="button" class="btn-secondary" :disabled="!!testing" @click="runTest('walk')">{{ testing === 'walk' ? t('testing') : '🔍 SNMP Walk' }}</button>
        <button id="btn-snmpget" type="button" class="btn-save" :disabled="!!testing" @click="runTest('get')">{{ testing === 'get' ? t('testing') : '📡 SNMP Get' }}</button>
      </div>
      <div v-if="result" id="snmp-result" class="tool-result">
        <div class="form-help">{{ t('testResult') }}</div>
        <pre :class="result.ok ? 'good' : 'bad'">{{ result.text }}</pre>
      </div>

      <hr class="section-rule">

      <h4 class="section-sub">{{ t('manualDiscovery') }}</h4>
      <div class="form-row">
        <div class="form-group">
          <label for="discover-ip">{{ t('discoveryIp') }}</label>
          <input id="discover-ip" v-model="discover.ip" type="text" placeholder="192.168.1.1">
        </div>
        <div class="form-group">
          <label for="discover-community">{{ t('discoveryCommunity') }}</label>
          <input id="discover-community" v-model="discover.community" type="text" placeholder="public" autocomplete="off">
        </div>
      </div>
      <div class="form-group">
        <label class="check"><input id="discover-recursive" v-model="discover.recursive" type="checkbox"> {{ t('recursiveDiscovery') }}</label>
        <div class="form-help">{{ t('recursiveDiscoveryHelp') }}</div>
      </div>
      <div class="btn-row plain">
        <button id="btn-discover" type="button" class="btn-save" :disabled="discovering" @click="runDiscovery">{{ discovering ? t('discovering') : `🔎 ${t('startDiscovery')}` }}</button>
      </div>
      <div v-if="found" id="discover-result" class="tool-result">
        <div class="form-help">{{ t('discoveryResult') }}</div>
        <div v-if="found.error" class="tool-box bad">❌ {{ t('discoveryFailed') }}: {{ found.error }}</div>
        <div v-else class="tool-box">
          <div class="good">✅ {{ t('discoveryComplete') }}</div>
          <div class="form-help">{{ t('discoveredDevices', { count: found.discovered_count || 0, added: found.added_count || 0 }) }}</div>
          <div v-for="d in found.devices || []" :key="d.ip || d.hostname" class="tool-device">
            <span>{{ d.hostname || d.ip }}</span>
            <span :class="{ good: d.is_new }">{{ t(d.is_new ? 'newDevice' : 'alreadyExists') }}</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
