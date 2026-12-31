<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { clockTime } from '../core/format.js'
import { t } from '../core/i18n.js'
import { live } from '../core/live.js'
import { mapStatus } from '../core/map-status.js'
import { ROLE_KEY, logout, me } from '../core/session.js'

const route = useRoute()

const PAGES = ['topology', 'devices', 'alerts', 'groups', 'settings']
const pages = computed(() => PAGES.map(name => ({ name, label: t(name) }))
  .concat(me.value?.role === 'admin' ? [{ name: 'admin', label: t('backOffice') }] : []))

const LIVE = {
  live: ['ok', 'liveOn', 'liveOnTitle'],
  polling: ['warn', 'livePolling', 'livePollingTitle'],
  connecting: ['quiet', 'liveConnecting', 'liveConnecting'],
}
const connection = computed(() => {
  const [level, label, title] = LIVE[live.state]
  return { level, label: t(label), title: t(title) }
})

const onMap = computed(() => route.name === 'topology')
const now = ref('')
const tick = () => { now.value = new Date().toLocaleTimeString([], { hour12: false }) }

const menuOpen = ref(false)
const closeMenu = () => { menuOpen.value = false }
let timer = null
onMounted(() => {
  tick()
  timer = setInterval(tick, 1000)
  document.addEventListener('click', closeMenu)
})
onUnmounted(() => {
  clearInterval(timer)
  document.removeEventListener('click', closeMenu)
})
</script>

<template>
  <header class="header">
    <div class="logo">
      <span class="logo-icon">🌐</span>
      <span class="logo-text">mf-topomon</span>
    </div>
    <nav class="nav">
      <RouterLink v-for="page in pages" :key="page.name" :to="{ name: page.name }"
        class="nav-item" active-class="active">{{ page.label }}</RouterLink>
    </nav>
    <div class="header-actions">
      <!-- What a wall screen is glanced at for: how many devices on this map
           answer, how many alerts are open, and the time -->
      <span class="ops-status">
        <template v-if="onMap">
          <span v-if="mapStatus.total != null" class="ops-pill" :class="mapStatus.online < mapStatus.total ? 'crit' : 'ok'">
            <i></i>{{ mapStatus.online }}/{{ mapStatus.total }} {{ t('online') }}</span>
          <span v-if="mapStatus.alerts != null" class="ops-pill" :class="mapStatus.alerts ? 'crit' : 'quiet'">
            <i></i>{{ mapStatus.alerts }} {{ t('activeAlerts') }}</span>
          <span class="ops-pill clock">{{ now }}</span>
        </template>
        <span class="ops-pill" :class="connection.level" :title="connection.title"
          :data-live="live.state" role="status"><i></i>{{ connection.label }}</span>
      </span>
      <span v-if="onMap" class="last-update">{{ t('lastUpdate') }}: {{ clockTime(mapStatus.updated) || '--' }}</span>
    </div>
    <div v-if="me" class="user-menu">
      <button type="button" class="user-menu-button" aria-haspopup="true" :aria-expanded="menuOpen"
        @click.stop="menuOpen = !menuOpen">
        <span class="user-menu-name">{{ me.display_name || me.username }}</span>
        <span class="user-menu-role">{{ t(ROLE_KEY[me.role] || me.role) }}</span>
      </button>
      <div v-show="menuOpen" class="user-menu-list">
        <div class="user-menu-who">{{ me.username }} · {{ t(me.source === 'ldap' ? 'sourceLdap' : 'sourceLocal') }}</div>
        <a v-if="me.source === 'local'" href="/login?change=1">{{ t('changePassword') }}</a>
        <RouterLink v-if="me.role === 'admin'" to="/admin">{{ t('backOffice') }}</RouterLink>
        <button type="button" class="user-menu-logout" @click="logout">{{ t('logout') }}</button>
      </div>
    </div>
  </header>
</template>
