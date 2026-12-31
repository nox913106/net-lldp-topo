<script setup>
/* Adding a device by its address, and its neighbours with it */
import { reactive, ref, shallowRef } from 'vue';
import { send, t } from '../base.js';

const form = reactive({ ip: '', community: '', recursive: true });
const busy = ref(false), found = shallowRef(null), wrong = ref('');

async function discover() {
  if (busy.value) return;
  const ip = form.ip.trim();
  found.value = null;
  wrong.value = ip ? '' : t('enterStartIp');
  if (wrong.value) return;
  busy.value = true;
  try {
    const r = await send('POST', '/discovery/manual', { ip, community: form.community.trim() || 'public', recursive: form.recursive });
    if (r.success) found.value = r; else wrong.value = `${t('discoveryFailed')}: ${r.error}`;
  } catch (e) { wrong.value = `${t('discoveryFailed')}: ${e.message}`; } finally { busy.value = false; }
}
</script>

<template>
  <form id="discover" @submit.prevent="discover">
    <h3 class="sub-title">{{ t('manualDiscovery') }}</h3>
    <div class="form-grid">
      <label>{{ t('discoveryIp') }}<input id="discover-ip" v-model="form.ip" class="field" type="text" autocomplete="off" spellcheck="false" placeholder="192.168.1.1"></label>
      <label>{{ t('discoveryCommunity') }}<input id="discover-community" v-model="form.community" class="field" type="text" autocomplete="off" spellcheck="false" placeholder="public"></label>
      <div class="wide"><label class="tick"><input id="discover-recursive" v-model="form.recursive" type="checkbox"> {{ t('recursiveDiscovery') }}</label><p class="form-help">{{ t('recursiveDiscoveryHelp') }}</p></div>
    </div>
    <div class="btn-row"><button id="btn-discover" type="submit" class="btn-primary" :disabled="busy">{{ busy ? t('discovering') : '🔎 ' + t('startDiscovery') }}</button></div>
    <div v-if="wrong" class="result fail" role="alert">{{ wrong }}</div>
    <div v-if="found" id="discover-result" class="result ok" role="status">
      <strong>✅ {{ t('discoveryComplete') }}</strong>
      <p>{{ t('discoveredDevices', { count: found.discovered_count, added: found.added_count }) }}</p>
      <ul><li v-for="d in found.devices" :key="d.ip"><span>{{ d.hostname || d.ip }}</span><span :class="{ fresh: d.is_new }">{{ t(d.is_new ? 'newDevice' : 'alreadyExists') }}</span></li></ul>
    </div>
  </form>
</template>
