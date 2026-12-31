<script setup>
defineProps({ title: { type: String, required: true } })
</script>

<template>
  <section class="settings-section">
    <div class="section-header">
      <h2>{{ title }}</h2>
      <div class="admin-actions"><slot name="actions" /></div>
    </div>
    <div class="section-content"><slot /></div>
  </section>
</template>
