<script setup>
/* The settings page: how this browser shows the system, what the collectors report, and what is asked of the devices. */
import { ref, shallowRef } from 'vue';
import { get, lang, may, pref, setLang, setPref, t } from '../base.js';
import { useLive } from '../live.js';
import Page from '../frame/Page.vue';
import Panel from '../parts/Panel.vue';
import Collector from './Collector.vue';
import Discover from './Discover.vue';
import Profiles from './Profiles.vue';
import Snmp from './Snmp.vue';
import SnmpTest from './SnmpTest.vue';

const counts = shallowRef({});
useLive(['devices', 'links', 'alerts'], async how => { counts.value = await get('/topology/counts', how); });
const runtime = shallowRef(null);         // start-up settings: they are what they are until the service restarts
get('/settings/runtime').then(r => { runtime.value = r; }, () => {});

const theme = ref(document.documentElement.dataset.theme || 'dark');
function setTheme(to) { theme.value = document.documentElement.dataset.theme = to; setPref('theme', to); }
const sound = ref(pref('notify_sound', 'false') === 'true');
const playTest = () => window.AlertSound.playTest();
function setSound(on) { sound.value = on; window.AlertSound.setEnabled(on); }
</script>

<template>
  <Page name="settings">
    <main class="settings-container">
      <Panel icon="🎨" :title="t('appearance')">
        <div class="form-grid">
          <label>{{ t('language') }}<select id="language-select" class="field" :value="lang" @change="setLang($event.target.value)"><option value="en">English</option><option value="zh-TW">繁體中文</option><option value="zh-CN">简体中文</option></select></label>
          <label>{{ t('theme') }}<select id="theme-select" class="field" :value="theme" @change="setTheme($event.target.value)"><option value="dark">{{ t('themeDark') }}</option><option value="light">{{ t('themeLight') }}</option></select></label>
        </div>
      </Panel>
      <Panel icon="📊" :title="t('systemOverview')">
        <div class="info-grid">
          <div v-for="[key, label] in [['devices', 'totalDevices'], ['alerts', 'activeAlerts'], ['links', 'totalLinks']]" :key="key" class="info-item"><div :id="'info-' + key" class="info-value">{{ counts[key] ?? '-' }}</div><div class="info-label">{{ t(label) }}</div></div>
        </div>
      </Panel>
      <Collector />
      <Snmp :runtime="runtime" />
      <Profiles />
      <Panel icon="📤" :title="t('logExport')">
        <p id="log-export-status">{{ !runtime ? '-' : runtime.log_export.enabled ? `${t('enabled')}: ${runtime.log_export.type} → ${runtime.log_export.target || '-'}` : t('disabled') }}</p>
        <p class="form-help">{{ t('logExportHint') }}</p>
      </Panel>
      <Panel icon="🔔" :title="t('notifications')">
        <div class="toggle-row">
          <label for="notify-sound" class="toggle-label"><span>{{ t('soundAlerts') }}</span><span class="form-help">{{ t('soundAlertsHelp') }}</span></label>
          <button id="btn-sound-test" type="button" class="btn-secondary" @click="playTest">🔊 {{ t('ldapTest') }}</button>
          <span class="toggle-switch"><input id="notify-sound" type="checkbox" role="switch" :checked="sound" @change="setSound($event.target.checked)"><span class="toggle-slider" aria-hidden="true"></span></span>
        </div>
      </Panel>
      <Panel v-if="may('operator')" icon="🔬" :title="t('snmpTestingTools')">
        <SnmpTest />
        <hr>
        <Discover />
      </Panel>
    </main>
  </Page>
</template>
