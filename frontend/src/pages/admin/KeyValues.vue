<script setup>
defineProps({ values: { type: Object, required: true } })
const text = v => (typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v ?? ''))
</script>

<template>
  <dl class="admin-kv">
    <template v-for="(value, key) in values" :key="key"><dt>{{ key }}</dt><dd>{{ text(value) }}</dd></template>
  </dl>
</template>
