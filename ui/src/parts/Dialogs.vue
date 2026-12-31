<script setup>
import { questions } from './dialogs.js';
import Question from './Question.vue';
</script>

<template><Question v-for="q in questions" :key="q.id" :q="q" /></template>
