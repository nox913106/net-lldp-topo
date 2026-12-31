<script setup>
// A 20-segment bar for one percentage, lit up to the value: green, amber
// from 70 %, red from 90 % - the same levels the metric bars use
import { computed } from 'vue'
import { level, percent } from '../core/format.js'

const props = defineProps({ label: { type: String, required: true }, value: { type: Number, default: null } })
const known = computed(() => props.value != null)
const lit = computed(() => (known.value ? Math.round(Math.min(100, Math.max(0, props.value)) / 5) : 0))
</script>

<template>
  <div class="seg-meter" :class="known ? level(value) : 'unknown'">
    <div class="seg-head"><span>{{ label }}</span><b>{{ percent(value) }}</b></div>
    <div class="seg-cells" role="img" :aria-label="`${label} ${percent(value)}`">
      <i v-for="i in 20" :key="i" :class="{ on: i <= lit }"></i>
    </div>
  </div>
</template>
