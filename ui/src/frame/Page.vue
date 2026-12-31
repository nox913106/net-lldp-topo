<script setup>
/* A page: the header, what is in it, and what can appear over it. */
import Dialogs from '../parts/Dialogs.vue';
import Header from './Header.vue';
import Notice from './Notice.vue';

defineProps({ name: String });
</script>

<template>
  <div class="app-container"><Header :page="name" /><slot /></div>
  <Dialogs />
  <Notice />
</template>
