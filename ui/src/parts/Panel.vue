<script setup>
/* A framed part of a page: a title, buttons beside it, and what is in it */
defineProps({ title: String, icon: String });
</script>

<template>
  <section class="settings-section">
    <div class="section-header"><h2><span v-if="icon" aria-hidden="true">{{ icon }}</span><span>{{ title }}</span></h2><div class="section-actions"><slot name="actions" /></div></div>
    <div class="section-content"><slot /></div>
  </section>
</template>
