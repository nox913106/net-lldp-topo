import { t } from './i18n.js'

export const VENDORS = {
  cisco_ios: 'Cisco IOS',
  cisco_nxos: 'Cisco NX-OS',
  hp_aruba: 'HP/Aruba',
  fortinet: 'Fortinet',
  paloalto: 'Palo Alto',
  ruckus: 'Ruckus',
}

export const vendorName = vendor => VENDORS[vendor] || vendor || '-'

// Timestamps are UTC; older rows come without saying so
export function parseTime(value) {
  if (!value) return null
  const text = String(value)
  const date = new Date(/(?:Z|[+-]\d\d:?\d\d)$/.test(text) ? text : `${text}Z`)
  return Number.isNaN(date.getTime()) ? null : date
}

export const clockTime = value => parseTime(value)?.toLocaleTimeString() ?? ''
export const dateTime = value => parseTime(value)?.toLocaleString() ?? '-'

// "managed" is the database's word for a device that answers
export const statusLabel = status => (status === 'managed' ? t('online') : t(status || 'unknown'))

const ALERT_TYPES = {
  device_offline: ['📴', 'deviceOffline'],
  cpu_high: ['🔥', 'highCpu'],
  memory_high: ['💾', 'highMemory'],
  link_high_utilization: ['📈', 'linkHighUtilization'],
  link_down: ['🔌', 'linkDown'],
}
export const alertIcon = type => ALERT_TYPES[type]?.[0] || '⚠️'
export const alertType = type => (ALERT_TYPES[type] ? t(ALERT_TYPES[type][1]) : type)

export function bandwidth(mbps) {
  if (!mbps) return 'N/A'
  return mbps >= 1000 ? `${(mbps / 1000).toFixed(0)}G` : `${mbps}M`
}

// null means the collector has not got two counter samples for this link
// yet. Showing 0% would read as "idle", which is a different statement from
// "not measured".
export const utilization = value => (value == null ? '—' : `${value.toFixed(1)}%`)

export const percent = value => (value == null ? 'N/A' : `${value.toFixed(1)}%`)

export const level = value => (value >= 90 ? 'critical' : value >= 70 ? 'warning' : 'normal')
