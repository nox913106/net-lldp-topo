<script setup>
/* CPU or memory of one device in the table */
defineProps({ value: Number });
const level = v => (v >= 90 ? 'critical' : v >= 70 ? 'warning' : 'normal');
</script>

<template>
  <span v-if="value == null" class="quiet">N/A</span>
  <div v-else class="metric-bar">
    <div class="metric-bar-bg"><div class="metric-bar-fill" :class="level(value)" :style="{ width: Math.min(100, Math.max(0, value)) + '%' }"></div></div>
    <span>{{ value.toFixed(0) }}%</span>
  </div>
</template>
