<script setup>
/* What was sent, and what could not be */
import { shallowRef } from 'vue';
import { get, send, t } from '../base.js';
import { useLive } from '../live.js';
import { vCards } from '../parts/cards.js';
import { useWork } from '../parts/form.js';
import Panel from '../parts/Panel.vue';
import Failed from './Failed.vue';
import { stamp } from './values.js';

const data = shallowRef(null), { busy, run } = useWork();
const state = useLive(['notify'], async how => { data.value = await get('/admin/notifications/deliveries?limit=50', how); });
const retry = d => run(async () => { await send('POST', `/admin/notifications/deliveries/${d.id}/retry`); await state.refresh(); }, t('saved'));
const LOOK = { sent: 'ok', pending: 'warn', failed: 'fail' };
</script>

<template>
  <Panel id="deliveries" :title="t('deliveries')">
    <Failed :state="state" />
    <p v-if="data?.pending_events" class="admin-hint">{{ t('pendingEvents', { n: data.pending_events }) }}</p>
    <div v-if="data?.items.length" class="admin-table-wrap">
      <table v-cards class="admin-table cards">
        <thead><tr><th>{{ t('time') }}</th><th>{{ t('channel') }}</th><th>{{ t('title') }}</th><th>{{ t('status') }}</th><th>{{ t('attempts') }}</th><th></th></tr></thead>
        <tbody>
          <tr v-for="d in data.items" :key="d.id">
            <td class="nw mono">{{ stamp(d.sent_at || d.created_at) }}</td><td>{{ d.channel }}</td><td>{{ d.title }}<div v-if="d.error" class="admin-hint wrong">{{ d.error }}</div></td>
            <td><span class="badge" :class="LOOK[d.status]">{{ t('st_' + d.status) }}</span></td><td class="num">{{ d.attempts }}</td>
            <td><button v-if="d.status !== 'sent'" type="button" class="btn-link" :disabled="busy" @click="retry(d)">{{ t('retry') }}</button></td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="admin-empty">{{ t(state.loading ? 'loading' : 'none') }}</p>
  </Panel>
</template>
