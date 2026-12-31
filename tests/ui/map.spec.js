/* The topology page. The part "live" is what a page made with a timer cannot do: the change is there within seconds. */
const { test, expect } = require('./network.js');

const node = (page, name) => page.locator('#topology-svg g.node').filter({ has: page.locator('.node-hostname', { hasText: new RegExp(`^${name}$`) }) });
const transform = page => page.locator('#topology-svg > g').getAttribute('transform');
/** Until the picture has stopped moving (fitting it to the window takes half a second) */
async function still(page) {
  let was;
  await expect.poll(async () => { const now = await transform(page); const same = now === was; was = now; return same && !!now; }, { intervals: [300] }).toBe(true);
}
const full = async page => { await page.getByRole('button', { name: '完整地圖' }).click(); await expect(page.locator('#topology-svg g.node')).toHaveCount(8); };

test.describe('the map', () => {
  test('shows the backbone first, then everything, then one group', async ({ open }) => {
    const page = await open('/');
    await expect(page.locator('#topology-svg g.node')).toHaveCount(4);
    await expect(node(page, 'core-01')).toHaveClass(/device-core status-online/);
    await expect(page.locator('#last-update-time')).toHaveText(/\d+:\d+:\d+/);
    await full(page);
    await expect(page.locator('#topology-svg g.link-group')).toHaveCount(7);
    await expect(page.locator('#group-select')).toBeHidden();
    await page.getByRole('button', { name: '群組視圖' }).click();
    await page.locator('#group-select').selectOption({ label: 'Building A (3)' });
    await expect(page.locator('#topology-svg g.node')).toHaveCount(4);     // and the core above it
  });

  test('counts the devices that answer and the open alerts', async ({ open }) => {
    const page = await open('/');
    await expect(page.locator('#ops-status')).toHaveText('4/4 線上1 活動告警');
    await expect(page.locator('#alerts-count')).toHaveText('1');
    await expect(page.locator('#alerts-list .alert-item.warning')).toContainText('acc-03 CPU 74.0%');
  });

  test('a device: its panel, what it hangs on, and its details', async ({ open }) => {
    const page = await open('/');
    await full(page);
    await node(page, 'acc-03').click();
    const panel = page.locator('#detail-panel');
    await expect(panel.locator('#panel-title')).toHaveText('acc-03');
    await expect(panel).toContainText('10.0.2.3');
    await expect(panel.locator('.seg-meter.warning b')).toHaveText('74.0%');
    await expect(panel.locator('#device-alerts-list')).toContainText('acc-03 CPU 74.0%');
    await expect(page.locator('#focus-bar')).toContainText('acc-03');
    await expect(page.locator('#focus-bar .focus-hop')).toHaveText(['acc-03', 'dist-02', 'core-01']);
    await page.locator('#focus-bar .focus-hop').nth(1).click();
    await expect(panel.locator('#panel-title')).toHaveText('dist-02');
    await panel.getByRole('button', { name: /檢視完整詳情|查看完整/ }).click();
    const details = page.locator('#hierarchy-modal');
    await expect(details.locator('h2')).toContainText('dist-02');
    await expect(details).toContainText('acc-03');
    await details.locator('.btn-close').click();
    await expect(details).toHaveCount(0);
    await page.locator('#panel-close').click();
    await expect(panel).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(page.locator('#focus-bar')).toBeHidden();
  });

  test('a link: both ends, its use and its ports', async ({ open }) => {
    const page = await open('/');
    await page.locator('#topology-svg g.link-group path').first().dispatchEvent('click');
    const panel = page.locator('#detail-panel');
    await expect(panel).toContainText('core-01');
    await expect(panel.locator('.port-item')).toHaveCount(1);
    await expect(panel).toContainText('0.5%');
  });

  test('a device from another page: /?focus=', async ({ open }) => {
    const page = await open('/?focus=7');
    await expect(page.locator('#panel-title')).toHaveText('acc-03');
    await expect(page.locator('#focus-bar')).toContainText('acc-03');
    expect(new URL(page.url()).search).toBe('');
  });

  test('the layout, the rotation and the automatic focus are remembered', async ({ open }) => {
    const page = await open('/');
    await page.locator('.layout-btn[data-layout="force"]').click();
    await page.locator('#rotate-btn').click();
    await page.locator('#rotate-interval').selectOption('15');
    await page.locator('#autofocus-btn').click();
    await expect(page.locator('#rotate-status')).toHaveText(/1\/3 · 1\ds/);
    await page.reload();
    await expect(page.locator('.layout-btn.active')).toHaveAttribute('data-layout', 'force');
    await expect(page.locator('#rotate-btn')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#rotate-interval')).toHaveValue('15');
    await expect(page.locator('#autofocus-btn')).toHaveAttribute('aria-pressed', 'false');
  });

  test('a name from a device is text, never part of the page', async ({ open, net }) => {
    await net.set('devices', { hostname: 'dist-01' }, { hostname: '<img src=x onerror=alert(1)>', vendor: '<b>x</b>' });
    await net.set('alerts', { id: 1 }, { message: '<img src=x onerror=alert(2)>' });
    const page = await open('/?focus=3');
    await expect(page.locator('#panel-title')).toHaveText('<img src=x onerror=alert(1)>');
    await expect(page.locator('#detail-panel')).toContainText('<b>x</b>');
    await expect(page.locator('#alerts-list')).toContainText('<img src=x onerror=alert(2)>');
    await expect(page.locator('img')).toHaveCount(0);
  });

  for (const [lang, words] of Object.entries({ en: ['Overview', 'Active Alerts', 'Online'], 'zh-CN': ['概览', '活动告警', '在线'] })) {
    test(`in ${lang}`, async ({ open }) => {
      const page = await open('/', { lang });
      for (const word of words) await expect(page.locator('body')).toContainText(word);
    });
  }

  test('a viewer sees the map, and no way into the back office', async ({ open }) => {
    const page = await open('/', { as: 'viewer' });
    await expect(page.locator('#topology-svg g.node')).toHaveCount(4);
    await page.locator('.user-menu-button').click();
    await expect(page.locator('.user-menu-list')).toContainText('viewer');
    await expect(page.locator('.header a[href="/admin"]')).toHaveCount(0);
  });
});

/* On a phone the pages are behind one button; before, the menu went out of the picture and took the account with it */
test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('everything is on the page, and the way to the other pages is a button', async ({ open }) => {
    for (const lang of ['zh-TW', 'en']) {
      const page = await open('/', { lang });
      await expect(page.locator('#topology-svg g.node')).toHaveCount(4);
      const out = await page.evaluate(() => [...document.querySelectorAll('.header *, .topology-controls *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); }).map(e => e.className || e.tagName));
      expect(out, 'outside the picture').toEqual([]);
      await expect(page.locator('.nav a[href="/devices"]')).toBeHidden();
      await page.locator('.nav-toggle').tap();
      await expect(page.locator('.nav a[href="/devices"]')).toBeVisible();
      await page.locator('#topology-svg').tap({ position: { x: 300, y: 300 } });
      await expect(page.locator('.nav a[href="/devices"]')).toBeHidden();
      await page.locator('.user-menu-button').tap();
      await expect(page.locator('.user-menu-logout')).toBeInViewport({ ratio: 1 });
      await page.locator('.user-menu-button').tap();
      await page.evaluate(() => localStorage.removeItem('language'));
    }
  });
});

test.describe('live', () => {
  test('a device goes down: its colour, the count, the alert and the focus, and all back again', async ({ open, net }) => {
    const page = await open('/');
    await full(page);
    await net.set('devices', { hostname: 'acc-01' }, { status: 'offline' });
    await net.add('alerts', { device_id: 5, alert_type: 'device_offline', severity: 'critical', message: 'acc-01 is offline', is_active: true });
    await expect(node(page, 'acc-01')).toHaveClass(/status-offline/, { timeout: 4000 });
    await expect(page.locator('#ops-status')).toHaveText('7/8 線上2 活動告警', { timeout: 4000 });
    await expect(page.locator('#alerts-list')).toContainText('acc-01 is offline');
    await expect(page.locator('#focus-bar')).toContainText('acc-01', { timeout: 4000 });
    // The device and its way up are framed in what the bar leaves free
    await still(page);
    const [bar, device, core] = [await page.locator('#focus-bar').boundingBox(), await node(page, 'acc-01').boundingBox(), await node(page, 'core-01').boundingBox()];
    for (const box of [device, core]) expect(box.y, 'not behind the bar').toBeGreaterThanOrEqual(bar.y + bar.height);
    await net.set('devices', { hostname: 'acc-01' }, { status: 'managed' });
    await net.delete('alerts', { device_id: 5 });
    await expect(node(page, 'acc-01')).toHaveClass(/status-online/, { timeout: 4000 });
    await expect(page.locator('#focus-bar')).toBeHidden({ timeout: 4000 });
    await expect(page.locator('#ops-status')).toHaveText('8/8 線上1 活動告警', { timeout: 4000 });
  });

  test('new traffic changes the numbers and nothing else: not the view, not the open panel', async ({ open, net }) => {
    const page = await open('/');
    await full(page);
    await still(page);
    const map = page.locator('#topology-svg');
    await map.hover({ position: { x: 300, y: 300 } });
    await page.mouse.wheel(0, -300);
    await node(page, 'acc-03').dispatchEvent('click');
    await still(page);
    const [before, drawn] = [await transform(page), await node(page, 'acc-01').elementHandle()];
    await net.set('devices', { hostname: 'acc-03' }, { cpu_percent: 91.5 });
    await net.set('merged_links', { id: 6 }, { utilization_in_percent: 88.0 });
    await expect(page.locator('#detail-panel .seg-meter.critical b')).toHaveText('91.5%', { timeout: 4000 });
    await expect(map.locator('.lbl-short', { hasText: '88%' })).toHaveCount(1, { timeout: 4000 });
    expect(await transform(page)).toBe(before);
    expect(await drawn.evaluate(e => e.isConnected), 'the devices are not drawn anew').toBe(true);
    await expect(page.locator('#loading-overlay')).toBeHidden();
  });

  test('a device that is found appears, one that is removed goes', async ({ open, net }) => {
    const page = await open('/');
    await full(page);
    await net.add('devices', { hostname: 'acc-new', ip_address: '10.0.2.9', device_type: 'access', status: 'managed', parent_device_id: 4, snmp_community: 'public' });
    await expect(node(page, 'acc-new')).toHaveCount(1, { timeout: 4000 });
    await net.delete('devices', { hostname: 'acc-new' });
    await expect(node(page, 'acc-new')).toHaveCount(0, { timeout: 4000 });
  });

  test('a new group is in the list at once, and the choice stays', async ({ open, net }) => {
    const page = await open('/');
    await page.getByRole('button', { name: '群組視圖' }).click();
    await page.locator('#group-select').selectOption('1');
    await net.add('device_groups', { name: 'Building C', display_order: 3 });
    await expect(page.locator('#group-select option')).toContainText(['選擇群組...', 'Building A (3)', 'Building B (2)', 'Building C (0)'], { timeout: 4000 });
    await expect(page.locator('#group-select')).toHaveValue('1');
  });

  test('says so while the server is away, and catches up when it is back', async ({ open, net }) => {
    const page = await open('/');
    await expect(page.locator('.live-dot')).toHaveAttribute('data-state', 'live');
    await net.stopApp();
    await expect(page.locator('.live-dot')).toHaveAttribute('data-state', 'lost');
    await net.set('devices', { hostname: 'dist-02' }, { status: 'offline' });
    await net.startApp();
    await expect(node(page, 'dist-02')).toHaveClass(/status-offline/, { timeout: 15000 });
    await expect(page.locator('.live-dot')).toHaveAttribute('data-state', 'live');
  });
});
