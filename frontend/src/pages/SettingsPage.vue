<script setup>
import { computed, reactive, ref, shallowRef } from 'vue'
import CollectorStatus from '../components/CollectorStatus.vue'
import ProfileDialog from '../components/ProfileDialog.vue'
import SnmpTools from '../components/SnmpTools.vue'
import StatCard from '../components/StatCard.vue'
import { API_BASE, apiJson, apiRequest, quiet } from '../core/api.js'
import { askConfirm, toast } from '../core/dialogs.js'
import { useDraft } from '../core/draft.js'
import { dateTime } from '../core/format.js'
import { lang, setLanguage, t } from '../core/i18n.js'
import { useLive } from '../core/live.js'
import { setPref } from '../core/prefs.js'
import { playTest, setSoundEnabled, soundEnabled } from '../core/sound.js'

// -- appearance: this browser only ---------------------------------------------

// theme.js has already applied it, and folded unknown values to dark
const theme = ref(document.documentElement.getAttribute('data-theme') || 'dark')
function changeTheme(value) {
  theme.value = value
  document.documentElement.setAttribute('data-theme', value)
  setPref('theme', value)
}

const sound = ref(soundEnabled())
function changeSound(on) {
  sound.value = on
  setSoundEnabled(on)
}

// -- overview --------------------------------------------------------------------

const totals = reactive({ devices: '-', alerts: '-', links: '-' })
useLive(['devices'], async ctx => {
  const data = await apiRequest(`${API_BASE}/devices?limit=1`, quiet(ctx))
  if (ctx.current()) totals.devices = data.total || 0
})
useLive(['alerts'], async ctx => {
  const data = await apiRequest(`${API_BASE}/alerts/active`, quiet(ctx))
  if (ctx.current()) totals.alerts = data.total || 0
})
useLive(['devices', 'links'], async ctx => {
  const data = await apiRequest(`${API_BASE}/topology?view=full`, quiet(ctx))
  if (ctx.current()) totals.links = (data.links || []).length
})

const collector = ref(null)

// -- SNMP -------------------------------------------------------------------------
//
// Saved on the server, because the server is what acts on it: the API
// refuses a test or a discovery outside the allowed subnets, and the
// collector does not probe a neighbour outside them.

const snmp = useDraft({
  default_community: '', subnets: '', enable_subnet_restriction: false,
  discovery_enabled: false, discovery_interval: 3600,
})
const saving = ref(false)

const snmpForm = data => ({
  default_community: data.default_community || '',
  subnets: (data.allowed_subnets || []).join('\n'),
  enable_subnet_restriction: !!data.enable_subnet_restriction,
  discovery_enabled: !!data.discovery_enabled,
  discovery_interval: data.discovery_interval || 3600,
})

useLive(['settings'], async ctx => {
  const data = await apiRequest(`${API_BASE}/settings`, quiet(ctx))
  if (ctx.current()) snmp.sync(snmpForm(data))
})

async function saveSnmp() {
  const { subnets, ...form } = snmp.form
  const data = {
    ...form,
    default_community: form.default_community.trim() || 'public',
    allowed_subnets: subnets.split('\n').map(line => line.trim()).filter(Boolean),
    discovery_interval: parseInt(form.discovery_interval, 10) || 3600,
  }
  saving.value = true
  try {
    const saved = await apiRequest(`${API_BASE}/settings`, apiJson('POST', data))
    // Show what the server kept: it normalises the subnets (10.1.2.3/8
    // becomes 10.0.0.0/8) and drops duplicates
    snmp.set(snmpForm(saved.settings))
    refreshDiscovery()
    toast(t('settingsSaved'))
  } catch (error) {
    toast(`${t('saveFailed')}: ${error.message}`, true)
  } finally {
    saving.value = false
  }
}

const discovery = shallowRef(null)
const refreshDiscovery = useLive(['settings', 'collector'], async ctx => {
  const data = await apiRequest(`${API_BASE}/settings/discovery/status`, quiet(ctx))
  if (ctx.current()) discovery.value = data
})
const discoveryText = computed(() => {
  const status = discovery.value
  if (!status) return ''
  if (!status.running) return t('discoveryNotRunning')
  if (!status.last_run) return t('discoveryRunning')
  return t('discoveryLastRun', {
    time: dateTime(status.last_run.finished_at),
    answered: status.last_run.answered,
    added: status.last_run.added,
  })
})

// The start-up settings, for display: they change with a restart, which is
// also a new connection, and that asks for everything again
const runtime = shallowRef(null)
useLive([], async ctx => {
  const data = await apiRequest(`${API_BASE}/settings/runtime`, quiet(ctx))
  if (ctx.current()) runtime.value = data
})
const logExport = computed(() => {
  const log = runtime.value?.log_export
  if (!log) return '-'
  return log.enabled ? `${t('enabled')}: ${log.type} → ${log.target || '-'}` : t('disabled')
})

// -- alert profiles ------------------------------------------------------------------

const profiles = shallowRef(null)
const refreshProfiles = useLive(['profiles'], async ctx => {
  const list = await apiRequest(`${API_BASE}/profiles`, quiet(ctx))
  if (ctx.current()) profiles.value = list
})
const editing = shallowRef(null) // { profile } while the dialog is open

const levels = (profile, key, warning, critical) =>
  `${profile.thresholds?.[key]?.warning || warning}/${profile.thresholds?.[key]?.critical || critical}%`

async function removeProfile(profile) {
  if (!await askConfirm(t('confirmDeleteProfile', { name: profile.name }), t('delete'), { danger: true })) return
  try {
    await apiRequest(`${API_BASE}/profiles/${profile.id}`, { method: 'DELETE' })
    refreshProfiles()
  } catch (error) {
    toast(`${t('deleteFailed')}: ${error.message}`, true)
  }
}
</script>

<template>
  <div class="settings-container">
    <div class="settings-section">
      <div class="section-header"><h2>🎨 {{ t('appearance') }}</h2></div>
      <div class="section-content">
        <div class="form-row">
          <div class="form-group">
            <label for="language-select">{{ t('language') }}</label>
            <select id="language-select" :value="lang" @change="setLanguage($event.target.value)">
              <option value="en">English</option>
              <option value="zh-TW">繁體中文</option>
              <option value="zh-CN">简体中文</option>
            </select>
          </div>
          <div class="form-group">
            <label for="theme-select">{{ t('theme') }}</label>
            <select id="theme-select" :value="theme" @change="changeTheme($event.target.value)">
              <option value="dark">🌙 Dark · Obsidian</option>
              <option value="light">☀️ Light · Chalk</option>
            </select>
          </div>
        </div>
      </div>
    </div>

    <div class="settings-section">
      <div class="section-header"><h2>📊 {{ t('systemOverview') }}</h2></div>
      <div class="section-content">
        <div class="info-grid">
          <StatCard id="info-devices" :value="totals.devices" :label="t('totalDevices')" />
          <StatCard id="info-alerts" :value="totals.alerts" :label="t('activeAlerts')" />
          <StatCard id="info-links" :value="totals.links" :label="t('totalLinks')" />
        </div>
      </div>
    </div>

    <div class="settings-section">
      <div class="section-header">
        <h2>🛰️ {{ t('collectorStatus') }}</h2>
        <button type="button" class="btn btn-secondary" @click="collector.refresh()">{{ t('refresh') }}</button>
      </div>
      <div id="collector-status" class="section-content"><CollectorStatus ref="collector" /></div>
    </div>

    <div class="settings-section">
      <div class="section-header"><h2>🔧 {{ t('snmpConfiguration') }}</h2></div>
      <div class="section-content">
        <div class="form-row">
          <div class="form-group">
            <label for="snmp-community">{{ t('defaultCommunity') }}</label>
            <input id="snmp-community" v-model="snmp.form.default_community" type="password" autocomplete="off" placeholder="public">
            <div class="form-help">{{ t('defaultCommunityHelp') }}</div>
          </div>
          <div class="form-group">
            <label for="snmp-runtime">{{ t('snmpRuntime') }}</label>
            <input id="snmp-runtime" type="text" disabled :value="runtime ? `${runtime.snmp.timeout}s / ${runtime.snmp.retries}` : '-'">
            <div class="form-help">{{ t('envOnlyHint') }}</div>
          </div>
        </div>
        <hr class="section-rule">
        <h4 class="section-sub">🔒 {{ t('allowedSubnets') }}</h4>
        <div class="form-group">
          <label for="allowed-subnets">{{ t('allowedSubnetsLabel') }}</label>
          <textarea id="allowed-subnets" v-model="snmp.form.subnets" rows="4" class="mono" spellcheck="false"
            :placeholder="'192.168.0.0/16\n10.0.0.0/8\n172.16.0.0/12'"></textarea>
          <div class="form-help">{{ t('cidrHelpText') }}</div>
        </div>
        <div class="form-group">
          <label class="check"><input id="enforce-subnet" v-model="snmp.form.enable_subnet_restriction" type="checkbox"> {{ t('enforceSubnetRestriction') }}</label>
          <div class="form-help">{{ t('subnetRestrictionHelp') }}</div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="check"><input id="discovery-enabled" v-model="snmp.form.discovery_enabled" type="checkbox"> {{ t('discoveryEnabled') }}</label>
            <div class="form-help">{{ t('discoveryHint') }}</div>
          </div>
          <div class="form-group">
            <label for="discovery-interval">{{ t('discoveryInterval') }}</label>
            <input id="discovery-interval" v-model="snmp.form.discovery_interval" type="number" min="300" max="86400">
            <div id="discovery-status" class="form-help">{{ discoveryText }}</div>
          </div>
        </div>
        <div class="btn-row">
          <button id="snmp-save" type="button" class="btn-save" :disabled="saving" @click="saveSnmp">{{ t('saveSnmpSettings') }}</button>
        </div>
      </div>
    </div>

    <div class="settings-section">
      <div class="section-header">
        <h2>🚨 {{ t('alertProfiles') }}</h2>
        <button id="profile-add" type="button" class="btn-secondary" @click="editing = { profile: null }">{{ t('newProfile') }}</button>
      </div>
      <div class="section-content">
        <div id="profiles-list" class="profiles-list">
          <p v-if="!profiles" class="collector-quiet">{{ t('loading') }}</p>
          <p v-else-if="!profiles.length" class="collector-quiet">{{ t('noProfiles') }}</p>
          <div v-for="p in profiles || []" :key="p.id" class="profile-card" :data-id="p.id">
            <div class="profile-info">
              <span class="profile-name">{{ p.name }}</span>
              <span v-if="p.is_default" class="profile-default">{{ t('default') }}</span>
              <span class="profile-thresholds">CPU: {{ levels(p, 'cpu', 80, 95) }} | MEM: {{ levels(p, 'memory', 85, 95) }}</span>
            </div>
            <div class="profile-actions">
              <button type="button" class="btn-icon" :title="t('edit')" @click="editing = { profile: p }">✏️</button>
              <button type="button" class="btn-icon" :title="t('delete')" @click="removeProfile(p)">🗑️</button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="settings-section">
      <div class="section-header"><h2>📤 {{ t('logExport') }}</h2></div>
      <div class="section-content">
        <p id="log-export-status">{{ logExport }}</p>
        <div class="form-help">{{ t('logExportHint') }}</div>
      </div>
    </div>

    <div class="settings-section">
      <div class="section-header"><h2>🔔 {{ t('notifications') }}</h2></div>
      <div class="section-content">
        <div class="toggle-row">
          <div class="toggle-label"><span>{{ t('soundAlerts') }}</span><span>{{ t('soundAlertsHelp') }}</span></div>
          <div class="toggle-side">
            <button type="button" class="btn-secondary btn-small" @click="playTest()">🔊 {{ t('playTestSound') }}</button>
            <label class="toggle-switch">
              <input id="notify-sound" type="checkbox" :checked="sound" :aria-label="t('soundAlerts')" @change="changeSound($event.target.checked)">
              <span class="toggle-slider"></span>
            </label>
          </div>
        </div>
      </div>
    </div>

    <SnmpTools />
  </div>

  <ProfileDialog v-if="editing" :profile="editing.profile" @close="editing = null" @saved="refreshProfiles()" />
</template>
