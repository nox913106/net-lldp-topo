<script setup>
defineProps({ value: { type: [String, Number, Boolean], default: '-' }, label: { type: String, required: true } })
</script>

<template>
  <div class="info-item">
    <div class="info-value">{{ value }}</div>
    <div class="info-label">{{ label }}</div>
  </div>
</template>
