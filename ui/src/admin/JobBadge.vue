<script setup>
import { t } from '../base.js';

defineProps({ state: String });
const LOOK = { ok: ['ok', 'jobOk'], failed: ['fail', 'jobFailed'], running: ['warn', 'jobRunning'], queued: ['info', 'jobQueued'] };
</script>

<template><span class="badge" :class="LOOK[state]?.[0]">{{ LOOK[state] ? t(LOOK[state][1]) : state }}</span></template>
