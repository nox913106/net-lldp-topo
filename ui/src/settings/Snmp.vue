<script setup>
/* Where SNMP may go, and the sweep for new devices. Saved on the server, because the server is what acts on it: it refuses a test or a discovery
   outside these networks, and the collector asks no neighbour outside them. */
import { computed, reactive, ref, shallowRef } from 'vue';
import { dateTime, get, may, say, send, t } from '../base.js';
import { useLive } from '../live.js';
import { changed, follow } from '../parts/form.js';
import Panel from '../parts/Panel.vue';

defineProps({ runtime: Object });
const toForm = s => ({ ...s, allowed_subnets: s.allowed_subnets.join('\n') });
const form = reactive({ default_community: '', allowed_subnets: '', enable_subnet_restriction: false, discovery_enabled: false, discovery_interval: 3600 });
let before = { ...form };
const loaded = ref(false), busy = ref(false), sweep = shallowRef(null);
const state = useLive(['settings'], async how => {
  const [settings, status] = await Promise.all([get('/settings', how), get('/settings/discovery/status', how)]);
  follow(form, before, toForm(settings));
  sweep.value = status;
  loaded.value = true;
});
const said = computed(() => {
  const s = sweep.value;
  if (!s) return '';
  if (!s.running) return t('discoveryNotRunning');
  return s.last_run ? t('discoveryLastRun', { time: dateTime(s.last_run.finished_at), answered: s.last_run.answered, added: s.last_run.added }) : t('discoveryRunning');
});

async function save() {
  if (busy.value) return;
  const now = { ...form, default_community: form.default_community.trim() || 'public' };
  const body = changed(before, now);
  if ('allowed_subnets' in body) body.allowed_subnets = now.allowed_subnets.split('\n').map(x => x.trim()).filter(Boolean);
  busy.value = true;
  try {
    // What the server kept: it writes 10.1.2.3/8 as 10.0.0.0/8, and drops what is there twice
    const kept = toForm((await send('POST', '/settings', body)).settings);
    before = { ...kept };
    Object.assign(form, kept);
    say(t('settingsSaved'));
    state.refresh();
  } catch (e) { say(`${t('saveFailed')}: ${e.message}`, 'error'); } finally { busy.value = false; }
}
</script>

<template>
  <Panel id="snmp-settings" icon="🔧" :title="t('snmpConfiguration')">
    <p v-if="state.error" class="load-error" role="alert">{{ state.error.message }} <button type="button" class="control-btn" @click="state.refresh()">{{ t('refresh') }}</button></p>
    <form @submit.prevent="save">
      <fieldset :disabled="!loaded || !may('operator')">
        <div class="form-grid">
          <label v-if="may('operator')">{{ t('defaultCommunity') }}<input id="snmp-community" v-model="form.default_community" class="field" type="password" autocomplete="off" placeholder="public"><span class="form-help">{{ t('defaultCommunityHelp') }}</span></label>
          <label>{{ t('snmpRuntime') }}<input id="snmp-runtime" class="field" type="text" :value="runtime ? `${runtime.snmp.timeout}s / ${runtime.snmp.retries}` : '-'" disabled><span class="form-help">{{ t('envOnlyHint') }}</span></label>
        </div>
        <h3 class="sub-title"><span aria-hidden="true">🔒</span> {{ t('allowedSubnets') }}</h3>
        <div class="form-grid">
          <label class="wide">{{ t('allowedSubnetsLabel') }}<textarea id="allowed-subnets" v-model="form.allowed_subnets" class="field mono" rows="4" spellcheck="false" placeholder="192.168.0.0/16&#10;10.0.0.0/8&#10;172.16.0.0/12"></textarea><span class="form-help">{{ t('cidrHelpText') }}</span></label>
          <div class="wide"><label class="tick"><input id="enforce-subnet" v-model="form.enable_subnet_restriction" type="checkbox"> {{ t('enforceSubnetRestriction') }}</label><p class="form-help">{{ t('subnetRestrictionHelp') }}</p></div>
          <div><label class="tick"><input id="discovery-enabled" v-model="form.discovery_enabled" type="checkbox"> {{ t('discoveryEnabled') }}</label><p class="form-help">{{ t('discoveryHint') }}</p></div>
          <label>{{ t('discoveryInterval') }}<input id="discovery-interval" v-model.number="form.discovery_interval" class="field" type="number" min="300" max="86400" required><span id="discovery-status" class="form-help">{{ said }}</span></label>
        </div>
        <div v-if="may('operator')" class="btn-row"><button id="btn-snmp-save" type="submit" class="btn-primary" :disabled="busy">{{ t('saveSnmpSettings') }}</button></div>
      </fieldset>
    </form>
  </Panel>
</template>
