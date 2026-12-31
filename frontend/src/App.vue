<script setup>
import { watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import AppDialogs from './components/AppDialogs.vue'
import AppHeader from './components/AppHeader.vue'
import { dialog, openDialogs } from './core/dialogs.js'
import { t } from './core/i18n.js'
import { live } from './core/live.js'

const route = useRoute()

watchEffect(() => {
  document.title = route.name && route.name !== 'topology'
    ? `${t(route.name === 'admin' ? 'backOffice' : route.name)} - mf-topomon`
    : 'mf-topomon'
})

// The server was upgraded. The map and the alert list hold nothing the
// operator has typed, and a wall display has nobody to press reload - so
// they do it themselves. The other pages do it when they are left (router.js).
watchEffect(() => {
  const idle = !dialog.value && !openDialogs.value
  if (live.updateReady && idle && ['topology', 'alerts'].includes(route.name)) location.reload()
})
</script>

<template>
  <div class="app-container">
    <AppHeader />
    <RouterView v-slot="{ Component }">
      <!-- The map keeps its zoom, its view and its place in the rotation
           while another page is open -->
      <KeepAlive include="TopologyPage">
        <component :is="Component" />
      </KeepAlive>
    </RouterView>
  </div>
  <AppDialogs />
</template>
