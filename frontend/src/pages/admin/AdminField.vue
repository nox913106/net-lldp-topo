<script setup>
defineProps({ label: { type: String, required: true }, wide: Boolean })
</script>

<template>
  <label class="admin-field" :class="{ wide }"><span>{{ label }}</span><slot /></label>
</template>
