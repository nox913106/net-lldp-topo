<script setup>
// The back office. One tab at a time, chosen by the URL's hash. Admin only -
// the server enforces that for every call (app/core/security_middleware.py);
// this only draws.
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { t } from '../core/i18n.js'
import AuditTab from './admin/AuditTab.vue'
import BackupTab from './admin/BackupTab.vue'
import JobDialog from './admin/JobDialog.vue'
import LdapTab from './admin/LdapTab.vue'
import NotifyTab from './admin/NotifyTab.vue'
import StatusTab from './admin/StatusTab.vue'
import SysinfoTab from './admin/SysinfoTab.vue'
import TlsTab from './admin/TlsTab.vue'
import UsersTab from './admin/UsersTab.vue'
import VersionTab from './admin/VersionTab.vue'
import { watched } from './admin/admin.js'

const TABS = {
  status: ['tabStatus', StatusTab],
  users: ['tabUsers', UsersTab],
  ldap: ['tabLdap', LdapTab],
  audit: ['tabAudit', AuditTab],
  notify: ['tabNotify', NotifyTab],
  backup: ['tabBackup', BackupTab],
  tls: ['tabTls', TlsTab],
  sysinfo: ['tabSysinfo', SysinfoTab],
  version: ['tabVersion', VersionTab],
}

const route = useRoute()
const tab = computed(() => (Object.hasOwn(TABS, route.hash.slice(1)) ? route.hash.slice(1) : 'status'))
</script>

<template>
  <div class="admin-layout">
    <nav id="admin-tabs" class="admin-tabs" :aria-label="t('backOffice')">
      <RouterLink v-for="([label], name) in TABS" :key="name" :to="{ name: 'admin', hash: `#${name}` }" :data-tab="name"
        active-class="" exact-active-class="" :class="{ active: tab === name }">{{ t(label) }}</RouterLink>
    </nav>
    <main id="admin-main" class="admin-main"><component :is="TABS[tab][1]" :key="tab" /></main>
  </div>
  <JobDialog v-if="watched" :key="watched.id" />
</template>
