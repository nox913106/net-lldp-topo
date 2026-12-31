/* Not start.js: nobody is logged in yet, so there is nothing to follow */
import { createApp } from 'vue';
import Login from './Login.vue';

const app = createApp(Login);
app.config.errorHandler = e => reportError(e);
app.mount('#app');
