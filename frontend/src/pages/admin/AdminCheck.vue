<script setup>
defineProps({ label: { type: String, required: true } })
const model = defineModel({ type: Boolean })
</script>

<template>
  <label class="admin-check"><input v-model="model" type="checkbox"> {{ label }}</label>
</template>
