/* Puts a page into <div id="app">. */
import { createApp } from 'vue';
import { whoAmI } from './base.js';
import { startLive } from './live.js';

export default function start(Page) {
  const app = createApp(Page);
  app.config.errorHandler = e => reportError(e);       // as any other mistake in a script; Vue would only write a line
  whoAmI();
  startLive();
  app.mount('#app');
}
