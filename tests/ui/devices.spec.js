/* The devices page: finding, sorting, adding, changing, deleting - while the collector goes on writing. */
const { test, expect } = require('./network.js');

const row = (page, name) => page.locator('#devices-tbody tr').filter({ has: page.getByRole('rowheader', { name, exact: true }) });
const names = page => page.locator('#devices-tbody th');
const form = page => page.locator('#device-modal');
const more = async (net, n) => { for (let i = 1; i <= n; i++) await net.add('devices', { hostname: `sw-${String(i).padStart(2, '0')}`, ip_address: `10.9.0.${i}`, status: 'managed', vendor: 'fortinet', snmp_community: 'public' }); };

test.describe('the list', () => {
  test('what is known of a device, in words', async ({ net, open }) => {
    await net.set('devices', { hostname: 'acc-02' }, { status: 'offline', cpu_percent: 93, last_seen: { ago: 7500 }, vendor: 'unknown' });
    await net.set('devices', { hostname: 'ap-01' }, { last_seen: null, status: 'unknown', vendor: null, device_type: null });
    const page = await open('/devices');
    await expect(names(page)).toHaveText(['acc-01', 'acc-02', 'acc-03', 'ap-01', 'core-01', 'dist-01', 'dist-02', 'fw-01']);
    await expect(row(page, 'core-01').locator('td')).toHaveText(['10.0.0.1', 'Cisco IOS', '核心交換機', '線上', '21%', '40%', '剛剛', '編輯刪除']);
    await expect(row(page, 'acc-02').locator('td')).toHaveText(['10.0.2.2', '未知', '接入交換機', '離線', '93%', '29%', '2 小時前', '編輯刪除']);
    await expect(row(page, 'acc-02').locator('.metric-bar-fill').first()).toHaveClass(/critical/);
    await expect(row(page, 'ap-01').locator('td')).toHaveText(['10.0.3.1', '-', '-', '未知', 'N/A', 'N/A', '從未', '編輯刪除']);
  });

  test('search, filters and sorting are over all devices, not over one page', async ({ net, open }) => {
    await more(net, 45);
    const page = await open('/devices', { lang: 'en' });
    await expect(names(page)).toHaveCount(20);
    await expect(page.locator('#pagination button')).toHaveText(['←', '1', '2', '3', '→']);
    await page.getByRole('button', { name: '3', exact: true }).click();
    await expect(names(page)).toHaveCount(13);
    await page.locator('#search-input').fill('acc-');
    await expect(names(page)).toHaveText(['acc-01', 'acc-02', 'acc-03']);       // and it is the first page again
    await page.getByRole('button', { name: /^CPU/ }).click();
    await page.getByRole('button', { name: /^CPU/ }).click();
    await expect(names(page)).toHaveText(['acc-03', 'acc-02', 'acc-01']);
    await expect(page.locator('th[aria-sort]')).toHaveAttribute('aria-sort', 'descending');
    await page.locator('#search-input').fill('');
    await page.locator('#vendor-filter').selectOption('fortinet');
    await expect(names(page).first()).toHaveText('sw-01');
    await page.locator('#status-filter').selectOption('offline');
    await expect(page.locator('#devices-tbody')).toHaveText('No devices found.');
  });

  test('many pages: only those around this one, and the ends', async ({ net, open }) => {
    await more(net, 200);
    const page = await open('/devices');
    await expect(page.locator('#pagination')).toHaveText('←123…11→');
    await page.getByRole('button', { name: '11', exact: true }).click();
    await expect(page.locator('#pagination')).toHaveText('←1…91011→');
    await expect(names(page)).toHaveCount(8);
    await expect(page.getByRole('button', { name: '下一頁' })).toBeDisabled();
  });

  test('what the collector writes appears, and a scroll is not lost', async ({ net, open }) => {
    await more(net, 15);
    const page = await open('/devices');
    await expect(names(page)).toHaveCount(20);
    const box = page.locator('.devices-table-container');
    await box.evaluate(b => { b.scrollTop = 120; });
    await net.set('devices', { hostname: 'acc-01' }, { status: 'offline', cpu_percent: null });
    await expect(row(page, 'acc-01').locator('.status-badge')).toHaveText('離線', { timeout: 6000 });
    await expect(row(page, 'acc-01').locator('td').nth(4)).toHaveText('N/A');
    expect(await box.evaluate(b => b.scrollTop)).toBe(120);
    await net.add('devices', { hostname: 'aaa-new', ip_address: '10.9.9.9', status: 'managed', snmp_community: 'public' });
    await expect(names(page).first()).toHaveText('aaa-new', { timeout: 6000 });
  });

  test('the last device of the last page goes: the page before it is shown', async ({ net, open }) => {
    await more(net, 13);
    const page = await open('/devices');
    await page.getByRole('button', { name: '2', exact: true }).click();
    await expect(names(page)).toHaveText(['sw-13']);
    await net.delete('devices', { hostname: 'sw-13' });
    await expect(names(page)).toHaveCount(20, { timeout: 6000 });
    await expect(page.locator('#pagination')).toHaveCount(0);
  });

  test('nothing there yet, and an answer that does not come', async ({ net, open, page }) => {
    let away = false;
    await page.route('**/api/v1/devices?*', r => (away ? r.fulfill({ status: 500, json: { detail: 'database is resting' } }) : r.continue()));
    await net.delete('merged_links', {});
    await net.delete('raw_links', {});
    await net.delete('device_group_members', {});
    await net.delete('alert_history', {});
    await net.delete('alerts', {});
    await net.delete('devices', {});
    await open('/devices');
    await expect(page.locator('#devices-tbody')).toContainText('還沒有設備');
    away = true;
    await page.locator('#status-filter').selectOption('offline');
    await expect(page.locator('.load-error')).toContainText('database is resting');
    away = false;
    await page.locator('.load-error button').click();
    await expect(page.locator('.load-error')).toHaveCount(0);
  });
});

test.describe('adding, changing, deleting', () => {
  test('a new device: what is needed is asked for, and a name that is taken is refused', async ({ net, open }) => {
    const page = await open('/devices', { as: 'operator' });
    await page.locator('#btn-add-device').click();
    await expect(page.locator('#device-autodiscover')).toBeChecked();
    await page.locator('#btn-modal-save').click();
    await expect(form(page).locator('.form-error')).toHaveText('主機名稱、IP 位址與 SNMP community 都要填。');
    await page.locator('#device-hostname').fill('core-01');
    await page.locator('#device-ip').fill('10.7.7.7');
    await page.locator('#device-community').fill('secret');
    await page.locator('#device-type').selectOption('router');
    await page.locator('#btn-modal-save').click();
    await expect(form(page).locator('.form-error')).toContainText("'core-01' already exists");
    await page.locator('#device-hostname').fill('edge-01');
    await page.locator('#device-hostname').press('Enter');
    await expect(form(page)).toHaveCount(0);
    await expect(row(page, 'edge-01')).toContainText('路由器');
    const [d] = await net.get('devices', { hostname: 'edge-01' });
    expect(d).toMatchObject({ ip_address: '10.7.7.7', snmp_community: 'secret', device_type: 'router', vendor: null, status: 'unknown' });
  });

  test('changing one field leaves alone what others wrote in the meantime', async ({ net, open }) => {
    await net.set('devices', { hostname: 'acc-01' }, { vendor: 'acme', device_type: 'l3-switch' });      // neither is in the lists
    const page = await open('/devices');
    await row(page, 'acc-01').getByRole('button', { name: '編輯' }).click();
    await expect(page.locator('#device-vendor')).toHaveValue('acme');
    await expect(page.locator('#device-type')).toHaveValue('l3-switch');
    await page.locator('#device-ip').fill('10.0.2.99');
    await net.set('devices', { hostname: 'acc-01' }, { hostname: 'acc-01-new', status: 'offline' });
    await expect(row(page, 'acc-01-new')).toHaveCount(1, { timeout: 6000 });
    await expect(page.locator('#device-ip')).toHaveValue('10.0.2.99');                                   // what is being written stays
    await page.locator('#btn-modal-save').click();
    await expect(form(page)).toHaveCount(0);
    const [d] = await net.get('devices', { id: 5 });
    expect(d).toMatchObject({ hostname: 'acc-01-new', ip_address: '10.0.2.99', vendor: 'acme', device_type: 'l3-switch', snmp_community: 'public' });
  });

  test('a device without a community of its own can still be changed', async ({ net, open }) => {
    await net.set('devices', { hostname: 'ap-01' }, { snmp_community: null });
    const page = await open('/devices');
    await row(page, 'ap-01').getByRole('button', { name: '編輯' }).click();
    await page.locator('#device-autodiscover').uncheck();
    await page.locator('#btn-modal-save').click();
    await expect(form(page)).toHaveCount(0);
    expect((await net.get('devices', { hostname: 'ap-01' }))[0]).toMatchObject({ snmp_community: null, auto_discover: false });
  });

  test('deleting asks first', async ({ net, open }) => {
    const page = await open('/devices');
    await row(page, 'acc-03').getByRole('button', { name: '刪除' }).click();
    const question = page.getByRole('dialog');
    await expect(question).toContainText('確定刪除 acc-03？');
    await question.getByRole('button', { name: '取消' }).click();
    await expect(names(page)).toHaveCount(8);
    await row(page, 'acc-03').getByRole('button', { name: '刪除' }).click();
    await question.getByRole('button', { name: '刪除' }).click();
    await expect(names(page)).toHaveCount(7);
    expect(await net.get('devices', { hostname: 'acc-03' })).toEqual([]);
  });

  test('somebody who may only look is not offered what would be refused, nor told the SNMP community', async ({ open }) => {
    const page = await open('/devices', { as: 'viewer' });
    await expect(names(page)).toHaveCount(8);
    await expect(page.locator('#btn-add-device')).toHaveCount(0);
    await expect(page.locator('#devices-tbody button')).toHaveCount(0);
    const { devices } = await page.evaluate(async () => (await fetch('/api/v1/devices')).json());
    expect(devices.map(d => d.snmp_community)).toEqual(Array(8).fill(null));
  });
});

test('on a phone: everything can be reached, and the page itself does not move sideways', async ({ open, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open('/devices');
  await expect(names(page)).toHaveCount(8);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await row(page, 'acc-01').getByRole('button', { name: '編輯' }).click();
  await expect(names(page).first()).toBeInViewport();      // the names stay beside what is looked at
  const box = await form(page).locator('.hierarchy-modal').boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await expect(page.locator('#btn-modal-save')).toBeInViewport();
});
