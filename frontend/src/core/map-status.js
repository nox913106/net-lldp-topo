import { reactive } from 'vue'

// What the header shows about the map (components/AppHeader.vue), filled in
// by the map page
export const mapStatus = reactive({ online: null, total: null, alerts: null, updated: null })
