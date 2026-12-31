/* What a device can be, in the words of the database, and what it is called on the page. */
import { t } from './base.js';

const VENDORS = { cisco_ios: 'Cisco IOS', cisco_nxos: 'Cisco NX-OS', hp_aruba: 'HP/Aruba', fortinet: 'Fortinet', paloalto: 'Palo Alto', ruckus: 'Ruckus' };
export const vendors = Object.entries(VENDORS);
export const vendorName = vendor => VENDORS[vendor] || (vendor === 'unknown' ? t('unknown') : vendor) || '-';

/** Their texts have the same names */
export const types = ['core', 'distribution', 'access', 'tor', 'router', 'firewall', 'ap', 'camera', 'nvr', 'wlc', 'loadbalancer', 'server', 'vm'];
export const typeName = type => (types.includes(type) || type === 'unknown' ? t(type) : type || '-');

/** "managed" is the database's word for a device that answers */
export const statusName = status => (status === 'managed' ? t('online') : ['offline', 'unknown'].includes(status || 'unknown') ? t(status || 'unknown') : status);
