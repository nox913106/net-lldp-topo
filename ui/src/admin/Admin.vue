<script setup>
/* The back office: one tab at a time, named in the address (/admin#backup). Administrators only - the server sees to that for every call
   (app/core/security_middleware.py). */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { t } from '../base.js';
import Page from '../frame/Page.vue';
import { sure } from '../parts/dialogs.js';
import { unsaved } from '../parts/form.js';
import Audit from './Audit.vue';
import Backup from './Backup.vue';
import JobWindow from './JobWindow.vue';
import Ldap from './Ldap.vue';
import Notify from './Notify.vue';
import Status from './Status.vue';
import Sysinfo from './Sysinfo.vue';
import Tls from './Tls.vue';
import Users from './Users.vue';
import Version from './Version.vue';
import { watched } from './values.js';

const TABS = [
  ['status', 'tabStatus', Status], ['users', 'tabUsers', Users], ['ldap', 'tabLdap', Ldap], ['audit', 'tabAudit', Audit], ['notify', 'tabNotify', Notify],
  ['backup', 'tabBackup', Backup], ['tls', 'tabTls', Tls], ['sysinfo', 'tabSysinfo', Sysinfo], ['version', 'tabVersion', Version],
];
const named = () => TABS.find(([name]) => '#' + name === location.hash)?.[0] || 'status';
const tab = ref(named()), shown = computed(() => TABS.find(([name]) => name === tab.value)[2]);
let asking = false;
async function go() {
  if (asking || named() === tab.value) return;
  if (unsaved()) {
    asking = true;
    const to = location.hash;
    history.replaceState(null, '', '#' + tab.value);        // it is still the one that is shown
    const leave = await sure(t('leaveUnsaved'), { ok: t('leaveAnyway'), danger: true });
    asking = false;
    if (!leave) return;
    history.replaceState(null, '', to);
  }
  tab.value = named();
}
onMounted(() => addEventListener('hashchange', go));
onBeforeUnmount(() => removeEventListener('hashchange', go));
</script>

<template>
  <Page name="backOffice">
    <div class="admin-layout">
      <nav id="admin-tabs" class="admin-tabs" :aria-label="t('backOffice')">
        <a v-for="[name, title] in TABS" :key="name" :href="'#' + name" :class="{ active: name === tab }" :aria-current="name === tab ? 'page' : null">{{ t(title) }}</a>
      </nav>
      <main id="admin-main" class="admin-main"><component :is="shown" :key="tab" /></main>
    </div>
    <JobWindow v-if="watched.id" :id="watched.id" :key="watched.id" :kind="watched.kind" @close="watched.id = ''" />
  </Page>
</template>
