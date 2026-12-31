<script setup>
import { t } from '../base.js';
import { vCards } from '../parts/cards.js';
import JobBadge from './JobBadge.vue';
import { jobTime, watchJob } from './values.js';

defineProps({ items: Array });
</script>

<template>
  <div v-if="items.length" class="admin-table-wrap">
    <table v-cards class="admin-table cards">
      <thead><tr><th>{{ t('time') }}</th><th>{{ t('jobKind') }}</th><th>{{ t('jobBy') }}</th><th>{{ t('status') }}</th><th>{{ t('detail') }}</th></tr></thead>
      <tbody>
        <tr v-for="j in items" :key="j.id">
          <td class="nw mono">{{ jobTime(j) }}</td><td class="nw">{{ t('kind_' + j.kind) }}</td><td class="mono">{{ j.by }}</td><td><JobBadge :state="j.state" /></td>
          <td>{{ j.summary }} <button type="button" class="btn-link" @click="watchJob(j.id, j.kind)">{{ t('jobLog') }}</button></td>
        </tr>
      </tbody>
    </table>
  </div>
  <p v-else class="admin-empty">{{ t('none') }}</p>
</template>
