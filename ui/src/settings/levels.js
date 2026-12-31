/* What an alert profile sets, and what counts without one: DEFAULT_THRESHOLDS in app/core/alert_engine.py */
export const LEVELS = [
  // key in the profile, short name, warning, critical, title
  ['cpu', 'cpu', 80, 95, 'cpuLevels'],
  ['memory', 'memory', 85, 95, 'memoryLevels'],
  ['link_utilization', 'linkShort', 70, 90, 'linkLevels'],
];
