<script setup>
/* Asking one device one thing over SNMP, to see whether it answers */
import { reactive, ref, shallowRef } from 'vue';
import { send, t } from '../base.js';

const OIDS = [['1.3.6.1.2.1.1.1.0', 'sysDescr'], ['1.3.6.1.2.1.1.5.0', 'sysName'], ['1.3.6.1.2.1.1.3.0', 'sysUpTime'], ['1.0.8802.1.1.2.1.4.1.1', 'lldpNeighbors'], ['custom', 'customOidOption']];
const form = reactive({ ip: '', community: '', oid: OIDS[0][0], own: '' });
const busy = ref(''), said = shallowRef(null);

async function test(method) {
  if (busy.value) return;
  const ip = form.ip.trim();
  if (!ip) { said.value = { ok: false, text: t('enterTargetIp') }; return; }
  busy.value = method;
  said.value = null;
  try {
    const r = await send('POST', '/snmp/test', { ip, community: form.community.trim() || 'public', oid: form.oid === 'custom' ? form.own.trim() : form.oid, method });
    const text = Array.isArray(r.result) ? r.result.map(x => `${x.oid}: ${x.value}`).join('\n') : r.result;
    said.value = r.success ? { ok: true, head: t('testSuccess') + (method === 'walk' ? ` (${r.count || 0})` : ''), text } : { ok: false, head: t('testFailed'), text: r.error };
  } catch (e) { said.value = { ok: false, head: t('testFailed'), text: e.message }; } finally { busy.value = ''; }
}
</script>

<template>
  <form id="snmp-test" @submit.prevent="test('get')">
    <h3 class="sub-title">{{ t('snmpConnectionTest') }}</h3>
    <div class="form-grid">
      <label>{{ t('targetIp') }}<input id="test-ip" v-model="form.ip" class="field" type="text" autocomplete="off" spellcheck="false" placeholder="192.168.1.1"></label>
      <label>{{ t('communityString') }}<input id="test-community" v-model="form.community" class="field" type="text" autocomplete="off" spellcheck="false" placeholder="public"></label>
      <label class="wide">{{ t('oidOptional') }}<select id="test-oid" v-model="form.oid" class="field"><option v-for="[oid, name] in OIDS" :key="oid" :value="oid">{{ t(name) }}</option></select></label>
      <label v-if="form.oid === 'custom'" class="wide">{{ t('customOid') }}<input id="custom-oid" v-model="form.own" class="field" type="text" autocomplete="off" spellcheck="false" placeholder="1.3.6.1.2.1.1.1.0"></label>
    </div>
    <div class="btn-row">
      <button id="btn-snmpwalk" type="button" class="btn-secondary" :disabled="!!busy" @click="test('walk')">{{ busy === 'walk' ? t('testing') : '🔍 ' + t('snmpWalk') }}</button>
      <button id="btn-snmpget" type="submit" class="btn-primary" :disabled="!!busy">{{ busy === 'get' ? t('testing') : '📡 ' + t('snmpGet') }}</button>
    </div>
    <div v-if="said" id="snmp-result" class="result" :class="said.ok ? 'ok' : 'fail'" role="status"><strong v-if="said.head">{{ said.ok ? '✅' : '❌' }} {{ said.head }}</strong><pre>{{ said.text }}</pre></div>
  </form>
</template>
