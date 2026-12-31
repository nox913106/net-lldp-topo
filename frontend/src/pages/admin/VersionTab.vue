<script setup>
import { computed, ref, shallowRef } from 'vue'
import AppModal from '../../components/AppModal.vue'
import { API_BASE, apiJson, apiRequest, quiet } from '../../core/api.js'
import { t } from '../../core/i18n.js'
import AdminField from './AdminField.vue'
import AdminSection from './AdminSection.vue'
import CommitList from './CommitList.vue'
import JobsTable from './JobsTable.vue'
import RunnerBanner from './RunnerBanner.vue'
import TabLoading from './TabLoading.vue'
import { stamp, useAction, useTab, watchJob } from './admin.js'

const data = shallowRef(null)
const { busy, run } = useAction()
const { error, refresh } = useTab([], async ctx => {
  const answer = await apiRequest(`${API_BASE}/admin/version`, quiet(ctx))
  if (ctx.current()) data.value = answer
}, { every: 30, everyLive: 30 }) // files the runner writes

const current = computed(() => data.value.current)
const update = computed(() => (data.value.update?.checked_at ? data.value.update : null))
const available = computed(() => data.value.runner.available)

const check = () => run(async () => {
  const { job } = await apiRequest(`${API_BASE}/admin/upgrade/check`, { method: 'POST' })
  watchJob(job, 'check-update', () => refresh())
})

const confirming = ref(null)
async function upgrade() {
  const result = await run(() => apiRequest(`${API_BASE}/admin/upgrade`, apiJson('POST', { confirm: confirming.value })))
  if (!result) return
  confirming.value = null
  watchJob(result.job, 'upgrade', () => refresh())
}
</script>

<template>
  <TabLoading v-if="!data" :error="error" />
  <template v-else>
    <RunnerBanner :runner="data.runner" />
    <AdminSection :title="t('currentVersion')">
      <p v-if="!current" class="admin-hint">—</p>
      <template v-else>
        <dl class="admin-kv">
          <dt>{{ t('commit') }}</dt><dd>{{ current.commit }} · {{ stamp(current.date) }}</dd>
          <dt>{{ t('branch') }}</dt><dd>{{ current.branch }}</dd>
          <dt>{{ t('lastGood') }}</dt><dd>{{ current.last_good }}</dd>
          <dt>remote</dt><dd>{{ current.remote }}</dd>
        </dl>
        <h3 class="admin-sub">{{ t('recentChanges') }}</h3>
        <CommitList :commits="current.recent" />
      </template>
    </AdminSection>
    <AdminSection :title="t('upgradeNow')">
      <template #actions>
        <button id="update-check" type="button" class="btn-secondary" :disabled="!available || busy" @click="check">{{ t('checkUpdates') }}</button>
        <button id="upgrade-run" type="button" class="btn-save" :disabled="!available || busy" @click="confirming = ''">{{ t('upgradeNow') }}</button>
      </template>
      <p v-if="!update" class="admin-hint">{{ t('neverChecked') }}</p>
      <template v-else-if="update.behind?.length">
        <div class="admin-banner warn">{{ t('behindBy', { n: update.behind.length, at: stamp(update.checked_at) }) }}</div>
        <CommitList :commits="update.behind" />
      </template>
      <div v-else class="admin-banner ok">{{ t('upToDate', { at: stamp(update.checked_at) }) }}</div>
      <p class="admin-hint spaced">{{ t('upgradeHint') }}</p>
    </AdminSection>
    <AdminSection :title="t('jobs')"><JobsTable :jobs="data.jobs" /></AdminSection>
  </template>

  <AppModal v-if="confirming !== null" :title="t('upgradeNow')" modal-class="admin-modal" overlay-class="admin-modal-overlay" @close="confirming = null">
    <p class="admin-hint">{{ t('upgradeHint') }}</p>
    <AdminField :label="t('typeToConfirm', { word: 'UPGRADE' })"><input v-model="confirming" type="text" name="confirm" autocomplete="off" @keydown.enter="upgrade"></AdminField>
    <template #footer>
      <button type="button" class="btn-secondary" @click="confirming = null">{{ t('cancel') }}</button>
      <button type="button" class="btn-danger" :disabled="busy" @click="upgrade">{{ t('upgradeNow') }}</button>
    </template>
  </AppModal>
</template>
