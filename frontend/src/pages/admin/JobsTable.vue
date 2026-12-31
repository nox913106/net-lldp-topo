<script setup>
import { t } from '../../core/i18n.js'
import { jobState, stamp, watchJob } from './admin.js'

defineProps({ jobs: { type: Array, default: () => [] } })
</script>

<template>
  <div v-if="!jobs.length" class="admin-empty">{{ t('none') }}</div>
  <div v-else class="admin-table-wrap">
    <table class="admin-table">
      <thead><tr><th>{{ t('time') }}</th><th>{{ t('jobKind') }}</th><th>{{ t('jobBy') }}</th><th>{{ t('status') }}</th><th>{{ t('detail') }}</th></tr></thead>
      <tbody>
        <tr v-for="j in jobs" :key="j.id">
          <td class="nw mono">{{ stamp(j.finished_at || j.started_at || j.requested_at) }}</td>
          <td class="nw">{{ t(`kind_${j.kind}`) }}</td>
          <td class="mono">{{ j.by }}</td>
          <td><span class="badge" :class="jobState(j.state).level">{{ jobState(j.state).text }}</span></td>
          <td>{{ j.summary }} <button type="button" class="btn-link" :data-job="j.id" @click="watchJob(j.id, j.kind)">{{ t('jobLog') }}</button></td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
