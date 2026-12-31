/* The settings page: what the collectors report, what is asked of the devices, and how this browser shows it all. */
const { test, expect } = require('./network.js');

const values = box => box.locator('.info-value');
const lease = (name, status, more = {}) => ({ name, owner: `${name}@host`, acquired_at: { ago: 600 }, renewed_at: { ago: 12 }, expires_at: { ago: -600 }, takeovers: 0, status, ...more });
const member = (index, count, damping, more = {}) => lease(`member-${index}`, { shard: { index, count }, intervals: { inventory: 300, fast: 60, addresses: 3600 }, damping: { offline_confirm_cycles: 3, link_flap_transitions: 0, trap_requires_poll: false, pending_offline: 0, flapping_links: 0, ...damping }, ...more });

test.describe('what the collectors report', () => {
  test('nobody reports, and then somebody does: the page follows', async ({ net, open }) => {
    const page = await open('/settings');
    const box = page.locator('#collector-status');
    await expect(box).toContainText('沒有收集器在回報');
    await net.add('collector_leases', member(0, 1, { pending_offline: 1, pending_offline_devices: [{ id: 5, failures: 2 }], flapping_links: 1, flapping_link_ids: [{ id: 1, transitions: 6 }] }, { traps: { received: 40, applied: 38, ignored: 2, dropped: 0, deferred: 1, known_addresses: 9 } }));
    await net.add('collector_leases', lease('fleet-wide', null, { takeovers: 4 }));
    await expect(box.locator('.info-grid').first().locator('.info-value')).toHaveText(['3', '關閉', '關閉', '1', '1', '1/1'], { timeout: 6000 });
    await expect(box.getByRole('row').filter({ hasText: 'acc-01' })).toContainText('2/3');
    await expect(box.getByRole('row').filter({ hasText: 'core-01 Gi1/0/1' })).toContainText('6 次狀態變化');
    await expect(page.locator('#collector-processes tbody td')).toHaveText(['—', 'member-0@host', /^1\d秒前$/, '300s / 60s / 3600s', '1']);
    await expect(box).toContainText('4 次接手');
    await expect(values(box).last()).toHaveText('9');
    // How long ago goes on without asking again
    const said = page.locator('#collector-processes tbody td').nth(2), first = parseInt(await said.textContent());
    await expect.poll(async () => parseInt(await said.textContent())).toBeGreaterThan(first + 1);
  });

  test('a part of the fleet nobody polls, and collectors that disagree', async ({ net, open }) => {
    await net.add('collector_leases', member(0, 3));
    await net.add('collector_leases', member(1, 3, { offline_confirm_cycles: 1 }));
    const page = await open('/settings', { lang: 'en' });
    await expect(page.locator('.collector-warning')).toHaveText([/Shard\(s\) 2 of 3 are not reporting: about 33%/, /disagree about offline_confirm_cycles/]);
    await expect(values(page.locator('#collector-status')).first()).toHaveText('1 / 3');
    await expect(values(page.locator('#collector-status')).nth(5)).toHaveText('2/3');
  });
});

test('how much there is, as it changes', async ({ net, open }) => {
  const page = await open('/settings');
  await expect(page.locator('#info-devices')).toHaveText('8');
  await expect(page.locator('#info-links')).toHaveText('7');
  await expect(page.locator('#info-alerts')).toHaveText('1');
  await net.set('alerts', { id: 1 }, { is_active: false });
  await net.set('merged_links', { id: 3 }, { is_excluded: true });
  await expect(page.locator('#info-alerts')).toHaveText('0', { timeout: 6000 });
  await expect(page.locator('#info-links')).toHaveText('6');
});

test.describe('where SNMP may go', () => {
  const back = async page => page.request.post(new URL('/api/v1/settings', page.url()).href, { headers: { 'X-Requested-With': 'tests' }, data: { default_community: 'public', allowed_subnets: [], enable_subnet_restriction: false, discovery_enabled: false, discovery_interval: 3600 } });

  test('it is saved as the server understood it, and what a colleague saved meanwhile stays', async ({ open, context }) => {
    const page = await open('/settings');
    const nets = page.locator('#allowed-subnets'), limit = page.locator('#enforce-subnet'), every = page.locator('#discovery-interval');
    await expect(nets).toBeEnabled();
    await nets.fill('10.1.2.3/8\n\n10.0.0.0/8\n192.168.4.0/24');
    // Somebody else, on another page
    const other = await open('/settings', { on: await context.newPage() });
    await expect(other.locator('#discovery-interval')).toBeEnabled();
    await other.locator('#discovery-interval').fill('7200');
    await other.locator('#btn-snmp-save').click();
    await expect(other.locator('.notice')).toContainText('SNMP 設定已儲存');
    await expect(every).toHaveValue('7200', { timeout: 6000 });          // it is seen here
    await expect(nets).toHaveValue('10.1.2.3/8\n\n10.0.0.0/8\n192.168.4.0/24');         // and what is being typed is left alone
    await limit.check();
    await page.locator('#btn-snmp-save').click();
    await expect(nets).toHaveValue('10.0.0.0/8\n192.168.4.0/24');
    await expect(other.locator('#allowed-subnets')).toHaveValue('10.0.0.0/8\n192.168.4.0/24', { timeout: 6000 });
    await page.reload();
    await expect(nets).toHaveValue('10.0.0.0/8\n192.168.4.0/24');
    await expect(limit).toBeChecked();
    await expect(every).toHaveValue('7200');
    // And it is acted on
    await page.locator('#test-ip').fill('172.16.0.1');
    await page.locator('#btn-snmpget').click();
    await expect(page.locator('#snmp-result')).toContainText('172.16.0.1');
    await expect(page.locator('#snmp-result')).toHaveClass(/fail/);
    expect((await back(page)).ok()).toBe(true);
  });

  test('something that is no network is refused, and what was typed is still there', async ({ open }) => {
    const page = await open('/settings', { lang: 'en' });
    await expect(page.locator('#allowed-subnets')).toBeEnabled();
    await page.locator('#allowed-subnets').fill('ten.net');
    await page.locator('#btn-snmp-save').click();
    await expect(page.locator('.notice')).toContainText("'ten.net' is not a network in CIDR form");
    await expect(page.locator('#allowed-subnets')).toHaveValue('ten.net');
  });
});

test.describe('alert profiles', () => {
  const card = (page, name) => page.locator('.profile-card').filter({ hasText: name });

  test('adding one, changing one, deleting one', async ({ net, open }) => {
    const page = await open('/settings');
    await expect(card(page, 'default').locator('.profile-thresholds')).toHaveText('CPU 70/90% | 記憶體 70/90% | 鏈路 70/90%');
    await page.getByRole('button', { name: '新增設定檔' }).click();
    const form = page.locator('#profile-modal');
    await form.locator('#btn-profile-save').click();
    await expect(form.getByRole('alert')).toHaveText('請輸入名稱。');
    await form.locator('#profile-name').fill('核心');
    await form.locator('#cpu-warning').fill('99');
    await form.locator('#btn-profile-save').click();
    await expect(form.getByRole('alert')).toContainText('嚴重要高於警告');
    await form.locator('#cpu-warning').fill('60');
    await form.locator('#profile-name').press('Enter');
    await expect(form).toHaveCount(0);
    await expect(card(page, '核心').locator('.profile-thresholds')).toHaveText('CPU 60/95% | 記憶體 85/95% | 鏈路 70/90%');
    const [made] = await net.get('alert_profiles', { name: '核心' });
    expect(made.thresholds).toEqual({ trap: { requires_poll: false }, cpu: { warning: 60, critical: 95, recovery_buffer: 10 }, memory: { warning: 85, critical: 95, recovery_buffer: 10 }, link_utilization: { warning: 70, critical: 90, recovery_buffer: 10 } });
    await net.set('devices', { hostname: 'core-01' }, { alert_profile_id: made.id });
    await card(page, '核心').getByRole('button', { name: '刪除' }).click();
    await page.getByRole('dialog').getByRole('button', { name: '刪除' }).click();
    await expect(card(page, '核心')).toHaveCount(0);
    expect((await net.get('devices', { hostname: 'core-01' }))[0].alert_profile_id).toBe(null);
  });

  test('what the form does not show is kept, and a name that is taken is said', async ({ net, open }) => {
    await net.add('alert_profiles', { name: 'edge', thresholds: { cpu: { warning: 50, critical: 60, recovery_buffer: 3 }, temperature: { warning: 40 }, trap: { requires_poll: true, other: 1 } } });
    const page = await open('/settings', { lang: 'en' });
    await card(page, 'edge').getByRole('button', { name: 'Edit' }).click();
    const form = page.locator('#profile-modal');
    await expect(form.locator('#trap-requires-poll')).toBeChecked();
    await form.locator('#cpu-critical').fill('70.5');
    await form.locator('#profile-name').fill('default');
    await form.locator('#btn-profile-save').click();
    await expect(form.getByRole('alert')).toContainText("A profile named 'default' already exists");
    await form.locator('#profile-name').fill('edge 2');
    await form.locator('#btn-profile-save').click();
    await expect(card(page, 'edge 2')).toContainText('CPU 50/70.5%');
    expect((await net.get('alert_profiles', { name: 'edge 2' }))[0].thresholds).toMatchObject({ cpu: { warning: 50, critical: 70.5, recovery_buffer: 3 }, temperature: { warning: 40 }, trap: { requires_poll: true, other: 1 } });
  });
});

test.describe('the tools', () => {
  const answers = (page, url, body) => page.route('**/api/v1' + url, r => { page.asked = r.request().postDataJSON(); return r.fulfill({ json: body }); });

  test('asking a device', async ({ open }) => {
    const page = await open('/settings');
    const said = page.locator('#snmp-result');
    await page.locator('#btn-snmpget').click();
    await expect(said).toHaveText('請輸入目標 IP');
    await answers(page, '/snmp/test', { success: true, count: 2, result: [{ oid: '1.3.1', value: '<b>one</b>' }, { oid: '1.3.2', value: 'two' }] });
    await page.locator('#test-ip').fill(' 10.0.0.1 ');
    await page.locator('#test-oid').selectOption('custom');
    await page.locator('#custom-oid').fill('1.3');
    await page.locator('#btn-snmpwalk').click();
    await expect(said).toContainText('(2)');
    await expect(said.locator('pre')).toHaveText('1.3.1: <b>one</b>\n1.3.2: two');
    expect(page.asked).toEqual({ ip: '10.0.0.1', community: 'public', oid: '1.3', method: 'walk' });
  });

  test('adding devices from an address', async ({ open }) => {
    const page = await open('/settings');
    await answers(page, '/discovery/manual', { success: true, discovered_count: 2, added_count: 1, devices: [{ ip: '10.0.0.1', hostname: 'core-01', is_new: false }, { ip: '10.0.0.9', hostname: null, is_new: true }] });
    await page.locator('#discover-ip').fill('10.0.0.1');
    await page.locator('#discover-ip').press('Enter');
    await expect(page.locator('#discover-result li')).toHaveText(['core-01已存在', '10.0.0.9新增']);
    await expect(page.locator('#discover-result p')).toHaveText('發現 2 個設備，新增 1 個');
  });
});

test('language, colours and the sound are this browser\'s', async ({ open }) => {
  const page = await open('/settings');
  await page.locator('#language-select').selectOption('en');
  await expect(page.getByRole('heading', { name: 'Appearance' })).toBeVisible();
  await page.locator('#theme-select').selectOption('light');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('switch').check();
  await page.locator('#btn-sound-test').click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('#language-select')).toHaveValue('en');
  await expect(page.getByRole('switch')).toBeChecked();
});

test('somebody who may only look: everything is there, nothing can be changed, and no community', async ({ open }) => {
  const page = await open('/settings', { as: 'viewer' });
  await expect(page.locator('#alert-profiles .profile-card')).toHaveCount(1);
  await expect(page.locator('#allowed-subnets')).toBeDisabled();
  for (const gone of ['#snmp-community', '#btn-snmp-save', '#snmp-test', '#discover', '#alert-profiles button']) await expect(page.locator(gone)).toHaveCount(0);
  const seen = await (await page.request.get(new URL('/api/v1/settings', page.url()).href)).json();
  expect(seen.default_community).toBe('');
});

for (const [width, lang] of [[1440, 'en'], [390, 'zh-TW'], [390, 'en']]) {
  test(`it fits ${width} px, ${lang}`, async ({ net, open, page }) => {
    await net.add('collector_leases', member(0, 1, {}, { traps: { received: 40 } }));
    await page.setViewportSize({ width, height: 844 });
    await open('/settings', { lang });
    await expect(page.locator('#collector-processes')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    if (width > 1000) return;
    await page.locator('#alert-profiles .profile-actions button').first().click();
    const box = await page.locator('#profile-modal .hierarchy-modal').boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
  });
}
