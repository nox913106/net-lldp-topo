<script setup>
/* The certificate of this address, and putting in another */
import { computed, reactive, ref, shallowRef } from 'vue';
import { get, send, t, when } from '../base.js';
import { useLive } from '../live.js';
import { useWork } from '../parts/form.js';
import Panel from '../parts/Panel.vue';
import Failed from './Failed.vue';
import Jobs from './Jobs.vue';
import Runner from './Runner.vue';
import { stamp, watchJob } from './values.js';

const data = shallowRef(null), now = computed(() => data.value?.current);
const state = useLive(['jobs'], async how => { data.value = await get('/admin/tls', how); });
const left = computed(() => (now.value?.not_after ? Math.floor((when(now.value.not_after) - Date.now()) / 86400000) : null));

const files = reactive({ cert: null, key: null, chain: null }), form = ref(null), { busy, run } = useWork();
const FILES = [['cert', 'certFile', '.pem,.crt,.cer'], ['key', 'keyFile', '.pem,.key'], ['chain', 'chainFile', '.pem,.crt,.cer']];
const install = () => run(async () => {
  const [cert, key, chain] = await Promise.all(FILES.map(([name]) => files[name]?.text() ?? ''));
  watchJob((await send('POST', '/admin/tls', { cert, key, chain })).job, 'tls');
  Object.assign(files, { cert: null, key: null, chain: null });
  form.value?.reset();
});
</script>

<template>
  <Failed :state="state" />
  <Runner :runner="data?.runner" />
  <Panel id="certificate" :title="t('currentCert')">
    <dl v-if="now" class="admin-kv">
      <dt>{{ t('subject') }}</dt><dd>{{ now.subject }} <span v-if="now.self_signed" class="badge warn">{{ t('selfSigned') }}</span></dd>
      <dt>{{ t('issuer') }}</dt><dd>{{ now.issuer }}</dd>
      <dt>{{ t('san') }}</dt><dd>{{ now.san }}</dd>
      <dt>{{ t('validFrom') }}</dt><dd>{{ stamp(now.not_before) }}</dd>
      <dt>{{ t('validTo') }}</dt><dd>{{ stamp(now.not_after) }} <span v-if="left !== null" class="badge" :class="left < 0 ? 'fail' : left < 30 ? 'warn' : 'ok'">{{ t('daysLeft', { n: left }) }}</span></dd>
      <dt>{{ t('fingerprint') }}</dt><dd>{{ now.fingerprint }}</dd>
    </dl>
    <p v-else class="admin-hint">{{ t(data ? 'noCertInfo' : 'loading') }}</p>
  </Panel>
  <Panel id="new-certificate" :title="t('uploadCert')">
    <form id="tls-form" ref="form" @submit.prevent="install">
      <div class="form-grid">
        <label v-for="[name, title, accept] in FILES" :key="name">{{ t(title) }}<input :name="name" class="field" type="file" :accept="accept" :required="name !== 'chain'" @change="files[name] = $event.target.files[0] || null"></label>
        <p class="form-help wide">{{ t('tlsHint') }}</p>
      </div>
      <div class="btn-row"><button type="submit" class="btn-primary" :disabled="busy || !data?.runner.available">{{ t('install') }}</button></div>
    </form>
  </Panel>
  <Panel id="tls-jobs" :title="t('jobs')"><Jobs :items="data?.jobs || []" /></Panel>
</template>
