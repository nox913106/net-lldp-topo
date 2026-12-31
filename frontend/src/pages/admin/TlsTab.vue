<script setup>
import { computed, shallowRef } from 'vue'
import { API_BASE, apiJson, apiRequest, quiet } from '../../core/api.js'
import { parseTime } from '../../core/format.js'
import { t } from '../../core/i18n.js'
import AdminField from './AdminField.vue'
import AdminSection from './AdminSection.vue'
import JobsTable from './JobsTable.vue'
import RunnerBanner from './RunnerBanner.vue'
import TabLoading from './TabLoading.vue'
import { stamp, useAction, useTab, watchJob } from './admin.js'

const data = shallowRef(null)
const { busy, run } = useAction()
const { error, refresh } = useTab([], async ctx => {
  const answer = await apiRequest(`${API_BASE}/admin/tls`, quiet(ctx))
  if (ctx.current()) data.value = answer
}, { every: 30, everyLive: 30 }) // a file the runner writes

const cert = computed(() => data.value.current)
const daysLeft = computed(() => {
  const end = parseTime(cert.value?.not_after)
  return end ? Math.floor((end - Date.now()) / 86400000) : null
})

function install(event) {
  const read = name => event.target.elements[name].files[0]?.text() ?? ''
  run(async () => {
    const [certificate, key, chain] = await Promise.all([read('cert'), read('key'), read('chain')])
    const { job } = await apiRequest(`${API_BASE}/admin/tls`, apiJson('POST', { cert: certificate, key, chain }))
    watchJob(job, 'tls', () => refresh())
  })
}
</script>

<template>
  <TabLoading v-if="!data" :error="error" />
  <template v-else>
    <RunnerBanner :runner="data.runner" />
    <AdminSection :title="t('currentCert')">
      <p v-if="!cert" class="admin-hint">{{ t('noCertInfo') }}</p>
      <dl v-else class="admin-kv">
        <dt>{{ t('subject') }}</dt><dd>{{ cert.subject }} <span v-if="cert.self_signed" class="badge warn">{{ t('selfSigned') }}</span></dd>
        <dt>{{ t('issuer') }}</dt><dd>{{ cert.issuer }}</dd>
        <dt>{{ t('san') }}</dt><dd>{{ cert.san }}</dd>
        <dt>{{ t('validFrom') }}</dt><dd>{{ stamp(cert.not_before) }}</dd>
        <dt>{{ t('validTo') }}</dt><dd>{{ stamp(cert.not_after) }}
          <span v-if="daysLeft !== null" class="badge" :class="daysLeft < 0 ? 'fail' : daysLeft < 30 ? 'warn' : 'ok'">{{ t('daysLeft', { n: daysLeft }) }}</span></dd>
        <dt>{{ t('fingerprint') }}</dt><dd>{{ cert.fingerprint }}</dd>
      </dl>
    </AdminSection>
    <AdminSection :title="t('uploadCert')">
      <form id="tls-form" class="admin-form" @submit.prevent="install">
        <AdminField :label="t('certFile')"><input type="file" name="cert" accept=".pem,.crt,.cer" required></AdminField>
        <AdminField :label="t('keyFile')"><input type="file" name="key" accept=".pem,.key" required></AdminField>
        <AdminField :label="t('chainFile')"><input type="file" name="chain" accept=".pem,.crt,.cer"></AdminField>
        <p class="admin-hint wide">{{ t('tlsHint') }}</p>
        <div class="admin-form-actions wide"><button type="submit" class="btn-save" :disabled="!data.runner.available || busy">{{ t('install') }}</button></div>
      </form>
    </AdminSection>
    <AdminSection :title="t('jobs')"><JobsTable :jobs="data.jobs" /></AdminSection>
  </template>
</template>
