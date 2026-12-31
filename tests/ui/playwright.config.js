const { defineConfig } = require('playwright/test');

// Each worker runs a server of its own (network.js), so tests that take
// devices down do not get in each other's way.
module.exports = defineConfig({
  testDir: __dirname,
  outputDir: `${__dirname}/test-results`,
  fullyParallel: true,
  workers: Number(process.env.UI_TEST_WORKERS || 2),
  retries: 0,                     // a test that only passes the second time is a problem to look at
  forbidOnly: !!process.env.CI,
  timeout: 30000,
  expect: { timeout: 7000 },
  reporter: process.env.CI ? [['list'], ['github']] : [['list']],
  use: {
    viewport: { width: 1440, height: 900 },
    locale: 'zh-TW',
    timezoneId: 'Asia/Taipei',
    screenshot: 'only-on-failure',
  },
});
