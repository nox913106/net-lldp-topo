<script setup>
/* Which version runs, and going to the next */
import { computed, ref, shallowRef } from 'vue';
import { get, send, t } from '../base.js';
import { useLive } from '../live.js';
import { useWork } from '../parts/form.js';
import Panel from '../parts/Panel.vue';
import Commits from './Commits.vue';
import Confirm from './Confirm.vue';
import Failed from './Failed.vue';
import Jobs from './Jobs.vue';
import Runner from './Runner.vue';
import { stamp, watchJob } from './values.js';

const data = shallowRef(null), upgrading = ref(false), { busy, run } = useWork();
const state = useLive(['jobs'], async how => { data.value = await get('/admin/version', how); });
const now = computed(() => data.value?.current), update = computed(() => data.value?.update), behind = computed(() => update.value?.behind || []);
const check = () => run(async () => watchJob((await send('POST', '/admin/upgrade/check')).job, 'check-update'));
const upgrade = async ({ confirm }) => watchJob((await send('POST', '/admin/upgrade', { confirm })).job, 'upgrade');
</script>

<template>
  <Failed :state="state" />
  <Runner :runner="data?.runner" />
  <Panel id="version" :title="t('currentVersion')">
    <template v-if="now">
      <dl class="admin-kv">
        <dt>{{ t('commit') }}</dt><dd>{{ now.commit }} · {{ stamp(now.date) }}</dd>
        <dt>{{ t('branch') }}</dt><dd>{{ now.branch }}</dd>
        <dt>{{ t('lastGood') }}</dt><dd>{{ now.last_good }}</dd>
        <dt>{{ t('gitRemote') }}</dt><dd>{{ now.remote }}</dd>
      </dl>
      <h3 class="sub-title">{{ t('recentChanges') }}</h3>
      <Commits :items="now.recent || []" />
    </template>
    <p v-else class="admin-hint">{{ data ? '—' : t('loading') }}</p>
  </Panel>
  <Panel id="upgrade" :title="t('upgradeNow')">
    <template #actions>
      <button id="update-check" type="button" class="btn-secondary" :disabled="busy || !data?.runner.available" @click="check">{{ t('checkUpdates') }}</button>
      <button id="upgrade-run" type="button" class="btn-primary" :disabled="!data?.runner.available" @click="upgrading = true">{{ t('upgradeNow') }}</button>
    </template>
    <p v-if="!update?.checked_at" class="admin-hint">{{ t('neverChecked') }}</p>
    <template v-else-if="behind.length"><p class="admin-banner warn">{{ t('behindBy', { n: behind.length, at: stamp(update.checked_at) }) }}</p><Commits :items="behind" /></template>
    <p v-else class="admin-banner ok">{{ t('upToDate', { at: stamp(update.checked_at) }) }}</p>
    <p class="admin-hint">{{ t('upgradeHint') }}</p>
  </Panel>
  <Panel id="version-jobs" :title="t('jobs')"><Jobs :items="data?.jobs || []" /></Panel>
  <Confirm v-if="upgrading" :title="t('upgradeNow')" :ok="t('upgradeNow')" word="UPGRADE" danger :work="upgrade" @close="upgrading = false"><p class="admin-hint">{{ t('upgradeHint') }}</p></Confirm>
</template>
