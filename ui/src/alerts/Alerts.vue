<script setup>
/* The alerts page: what is wrong now, what happened lately, and dealing with it. */
import { computed, reactive, ref, shallowRef } from 'vue';
import { alertText, dateTime, get, may, t } from '../base.js';
import { useLive } from '../live.js';
import Page from '../frame/Page.vue';
import AckForm from './AckForm.vue';
import Card from './Card.vue';
import Detail from './Detail.vue';

const active = shallowRef([]), recent = shallowRef([]), ended = ref(0);
/* Two lists, because they answer different questions. "What is wrong right now" has to be complete: taken from the newest hundred, an outage that
   began before a hundred later events left the page while still being open. The recent one is for looking back, where a cut-off is what "recent" means. */
const state = useLive(['alerts'], async how => {
  const [now, lately, over] = await Promise.all([get('/alerts/active', how), get('/alerts?limit=100', how), get('/alerts?is_active=false&recovered_hours=24&limit=1', how)]);
  active.value = now.alerts;
  recent.value = lately.alerts;
  ended.value = over.total;
  window.AlertSound?.notify(now.alerts);
}, { wall: true });

const all = computed(() => [...new Map([...active.value, ...recent.value].map(a => [a.id, a])).values()].sort((a, b) => new Date(b.triggered_at) - new Date(a.triggered_at) || b.id - a.id));
const FILTERS = [['active', 'activeAlerts'], ['all', 'all'], ['critical', 'critical'], ['warning', 'warning']];
const filter = ref('active');
const shown = computed(() => (filter.value === 'all' ? all.value : all.value.filter(a => a.is_active && (filter.value === 'active' || a.severity === filter.value))));
const count = severity => active.value.filter(a => a.severity === severity).length;
const waiting = computed(() => active.value.filter(a => !a.acknowledged_at));

// ------------------------------------------------------------- windows
const detail = shallowRef(null);                 // the alert, as it was when the window was opened; `current` is it as it is now
const current = computed(() => all.value.find(a => a.id === detail.value?.id) || detail.value);
const form = reactive({ ids: null, note: false });
const acknowledge = (ids, note = false) => Object.assign(form, { ids, note });
</script>

<template>
  <Page name="alerts">
    <main class="alerts-container">
      <div class="stats-row">
        <div v-for="s in ['critical', 'warning', 'info']" :key="s" class="stat-card"><div class="stat-icon" :class="s"></div><div class="stat-info"><h3 :id="'stat-' + s">{{ count(s) }}</h3><p>{{ t(s) }}</p></div></div>
        <div class="stat-card"><div class="stat-icon success"></div><div class="stat-info"><h3 id="stat-resolved">{{ ended }}</h3><p>{{ t('resolvedToday') }}</p></div></div>
      </div>
      <div class="alerts-content">
        <section class="alerts-list-container">
          <div class="alerts-list-header">
            <div class="filter-tabs">
              <button v-for="[key, label] in FILTERS" :key="key" type="button" class="filter-tab" :class="{ active: filter === key }" :aria-pressed="filter === key" @click="filter = key">{{ t(label) }}</button>
            </div>
            <button v-if="may('operator')" id="btn-ack-all" type="button" class="btn-ack" :disabled="!waiting.length" @click="acknowledge(waiting.map(a => a.id))">{{ t('acknowledgeAll') }}</button>
          </div>
          <p v-if="state.error" class="load-error" role="alert">{{ state.error.message }} <button type="button" class="control-btn" @click="state.refresh()">{{ t('refresh') }}</button></p>
          <div id="alerts-list" class="alerts-list">
            <Card v-for="a in shown" :key="a.id" :a="a" @open="detail = a" @acknowledge="acknowledge([a.id])" />
            <div v-if="!shown.length && !state.error" class="empty-state"><template v-if="state.loading">{{ t('loadingAlerts') }}</template><p v-else>{{ t('noAlerts') }}</p></div>
          </div>
        </section>
        <section class="history-panel">
          <div class="history-header"><h3>{{ t('recentActivity') }}</h3></div>
          <div id="history-list" class="history-list">
            <div v-for="a in all.slice(0, 10)" :key="a.id" class="history-item">
              <div class="history-event">
                <span class="history-event-type" :class="a.is_active ? 'triggered' : 'recovered'">{{ t(a.is_active ? 'triggered' : 'recovered') }}</span>
                <span class="history-time">{{ dateTime(a.is_active ? a.triggered_at : a.recovered_at) }}</span>
              </div>
              <div class="history-message">{{ alertText(a) }}</div>
            </div>
            <p v-if="!all.length && !state.loading && !state.error" class="history-none">{{ t('noRecentActivity') }}</p>
          </div>
        </section>
      </div>
    </main>
    <Detail v-if="detail" :a="current" @close="detail = null" @acknowledge="acknowledge([detail.id])" @note="acknowledge([detail.id], true)" />
    <AckForm v-if="form.ids" :ids="form.ids" :note="form.note" @close="form.ids = null" @done="form.ids = null; state.refresh()" />
  </Page>
</template>
