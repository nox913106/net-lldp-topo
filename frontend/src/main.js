import { createApp } from 'vue'

// style.css and theme-tactical.css are the login page's too. Order matters:
// base, theme, back office, then what applies to one page only.
import '../../static/css/style.css'
import '../../static/css/theme-tactical.css'
import './styles/admin.css'
import './styles/app.css'
import './styles/devices.css'
import './styles/alerts.css'
import './styles/groups.css'
import './styles/settings.css'

import './core/i18n.js'
import App from './App.vue'
import router from './router.js'
import { connect } from './core/live.js'
import { loadMe } from './core/session.js'

connect()
loadMe()
createApp(App).use(router).mount('#app')
