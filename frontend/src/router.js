import { createRouter, createWebHistory } from 'vue-router'
import AdminPage from './pages/AdminPage.vue'
import AlertsPage from './pages/AlertsPage.vue'
import DevicesPage from './pages/DevicesPage.vue'
import GroupsPage from './pages/GroupsPage.vue'
import SettingsPage from './pages/SettingsPage.vue'
import TopologyPage from './pages/TopologyPage.vue'
import { live } from './core/live.js'
import { loadMe } from './core/session.js'

// The server answers each of these paths with the same page (app/main.py)
const router = createRouter({
  history: createWebHistory('/'),
  routes: [
    { path: '/', name: 'topology', component: TopologyPage },
    { path: '/devices', name: 'devices', component: DevicesPage },
    { path: '/alerts', name: 'alerts', component: AlertsPage },
    { path: '/groups', name: 'groups', component: GroupsPage },
    { path: '/settings', name: 'settings', component: SettingsPage },
    { path: '/admin', name: 'admin', component: AdminPage },
    { path: '/:rest(.*)*', redirect: '/' },
  ],
})

router.beforeEach(async (to, from) => {
  // The server was upgraded: a change of page is the moment to load the new
  // interface, when nothing half-typed is lost
  if (live.updateReady && to.path !== from.path) {
    location.href = to.fullPath
    return false
  }
  // Only the way in. What is behind it, the server refuses to anyone else.
  if (to.name === 'admin' && (await loadMe())?.role !== 'admin') return '/'
})

router.afterEach(to => {
  const body = document.body.classList
  for (const name of [...body]) if (name.startsWith('page-')) body.remove(name)
  body.add(`page-${String(to.name)}`)
  body.toggle('admin-page', to.name === 'admin')
})

export default router
