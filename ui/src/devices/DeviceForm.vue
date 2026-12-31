<script setup>
/* Adding a device, or changing one. The form is a copy: the page behind it goes on following the network. */
import { reactive, ref, shallowRef } from 'vue';
import { get, say, send, t } from '../base.js';
import { typeName, types, vendorName, vendors } from '../kinds.js';
import { changed } from '../parts/form.js';
import Modal from '../parts/Modal.vue';

const props = defineProps({ device: Object });
const emit = defineEmits(['close', 'done']);
const d = props.device || {};
const start = {
  hostname: d.hostname || '', ip_address: d.ip_address || '', vendor: d.vendor || '', device_type: d.device_type || '',
  snmp_community: d.snmp_community || '', alert_profile_id: d.alert_profile_id || '',
  // On for a new device: following the neighbours of the first one is how the rest of the network gets in
  auto_discover: d.auto_discover ?? true,
};
const form = reactive({ ...start });
const wrong = ref(''), busy = ref(false);

const profiles = shallowRef([]);
get('/profiles').then(all => { profiles.value = all; }, e => { wrong.value = e.message; });

/** What discovery wrote may be something the list does not have; it is shown, so that saving does not take it away */
const withOwn = (list, own) => (own && !list.includes(own) ? [...list, own] : list);
const vendorList = withOwn(vendors.map(([key]) => key), d.vendor), typeList = withOwn(types, d.device_type);

async function submit() {
  if (busy.value) return;
  const now = { ...form };
  for (const k of ['hostname', 'ip_address', 'snmp_community']) now[k] = now[k].trim();
  // A device may be without a community (the default one is used then); it can stay so, but it cannot be taken away
  const missing = !now.hostname || !now.ip_address || (!now.snmp_community && !(props.device && !start.snmp_community));
  wrong.value = missing ? t('requiredDeviceFields') : '';
  if (missing) return;
  const body = props.device ? changed(start, now) : now;
  for (const k of ['vendor', 'device_type', 'alert_profile_id']) if (body[k] === '') body[k] = null;
  busy.value = true;
  try {
    if (!props.device) await send('POST', '/devices', body);
    else if (Object.keys(body).length) await send('PUT', `/devices/${d.id}`, body);
    say(t('saved'));
    emit('done');
  } catch (e) { wrong.value = `${t('saveFailed')}: ${e.message}`; } finally { busy.value = false; }
}
</script>

<template>
  <Modal id="device-modal" :label="t(device ? 'editDevice' : 'addDeviceTitle')" :width="560" stay @close="emit('close')">
    <form id="device-form" class="form-grid" novalidate @submit.prevent="submit" @input="wrong = ''">
      <label>{{ t('hostname') }}<input id="device-hostname" v-model="form.hostname" class="field" type="text" maxlength="255" autocomplete="off" autofocus></label>
      <label>{{ t('ipAddress') }}<input id="device-ip" v-model="form.ip_address" class="field" type="text" maxlength="45" placeholder="10.0.0.1" autocomplete="off"></label>
      <label>{{ t('vendor') }}<select id="device-vendor" v-model="form.vendor" class="field"><option value="">{{ t('autoDetect') }}</option><option v-for="v in vendorList" :key="v" :value="v">{{ vendorName(v) }}</option></select></label>
      <label>{{ t('deviceType') }}<select id="device-type" v-model="form.device_type" class="field"><option value="">{{ t('unknown') }}</option><option v-for="k in typeList" :key="k" :value="k">{{ typeName(k) }}</option></select></label>
      <label class="wide">{{ t('snmpCommunity') }}<input id="device-community" v-model="form.snmp_community" class="field" type="text" maxlength="255" autocomplete="off"></label>
      <label class="wide">{{ t('alertProfile') }}<select id="device-profile" v-model="form.alert_profile_id" class="field"><option value="">{{ t('default') }}</option><option v-for="p in profiles" :key="p.id" :value="p.id">{{ p.name }}</option></select></label>
      <label class="wide tick"><input id="device-autodiscover" v-model="form.auto_discover" type="checkbox">{{ t('autoDiscoverNeighbors') }}</label>
    </form>
    <p v-if="wrong" class="form-error" role="alert">{{ wrong }}</p>
    <template #foot>
      <button type="button" class="btn-secondary" @click="emit('close')">{{ t('cancel') }}</button>
      <button id="btn-modal-save" type="submit" form="device-form" class="btn-primary" :disabled="busy">{{ t('save') }}</button>
    </template>
  </Modal>
</template>
