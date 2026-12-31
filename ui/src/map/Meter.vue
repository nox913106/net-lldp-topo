<script setup>
/* A 20-segment bar for one percentage, lit up to the value: green, amber from 70 %, red from 90 %. */
import { computed } from 'vue';

const props = defineProps({ label: String, value: Number });
const known = computed(() => props.value != null && !Number.isNaN(props.value));
const share = computed(() => (known.value ? Math.max(0, Math.min(100, props.value)) : 0));
const level = computed(() => (!known.value ? 'unknown' : share.value >= 90 ? 'critical' : share.value >= 70 ? 'warning' : 'normal'));
const text = computed(() => (known.value ? share.value.toFixed(1) + '%' : 'N/A'));
</script>

<template>
  <div class="seg-meter" :class="level">
    <div class="seg-head"><span>{{ label }}</span><b>{{ text }}</b></div>
    <div class="seg-cells" role="img" :aria-label="`${label} ${text}`"><i v-for="n in 20" :key="n" :class="{ on: n <= Math.round(share / 5) }"></i></div>
  </div>
</template>
