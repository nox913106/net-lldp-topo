/* The groups page: the tree, and moving devices about - while others do the same. */
const { test, expect } = require('./network.js');

const group = (page, name) => page.locator('#groups-tree .group-item').filter({ has: page.locator('.group-name', { hasText: new RegExp(`^${name}$`) }) });
const devices = page => page.locator('#device-list .device-hostname');
const tick = (page, name) => page.locator('.device-row').filter({ hasText: name }).getByRole('checkbox');
const form = page => page.locator('#group-modal');
const members = async (net, g) => (await net.get('device_group_members', { group_id: g })).map(m => m.device_id).sort();

test.describe('the tree', () => {
  test('groups in groups, how many devices each has, and what is in one', async ({ net, open }) => {
    await net.add('device_groups', { id: 3, name: 'Floor 2', parent_id: 1, color: '#ff0000' });
    const page = await open('/groups');
    await expect(page.locator('.group-item')).toHaveText([/^Building A3$/, /^Floor 20$/, /^Building B2$/, /^未分配3$/]);
    const indent = name => group(page, name).evaluate(e => parseFloat(getComputedStyle(e).paddingLeft));
    expect(await indent('Floor 2')).toBeGreaterThan(await indent('Building A') + 10);
    await expect(group(page, 'Floor 2').locator('.group-color')).toHaveCSS('background-color', 'rgb(255, 0, 0)');
    await expect(page.locator('#group-title')).toHaveText('選擇群組');
    await expect(page.locator('#assignment-toolbar')).toHaveCount(0);
    await group(page, 'Building A').click();
    await expect(page.locator('#group-title')).toHaveText('Building A');
    await expect(devices(page)).toHaveText(['acc-01', 'acc-02', 'dist-01']);
    await expect(page.locator('.device-status').first()).toHaveText('線上');
    await group(page, '未分配').click();
    await expect(devices(page)).toHaveText(['ap-01', 'core-01', 'fw-01']);
    await expect(page.locator('#btn-edit-group, #btn-remove')).toHaveCount(0);
    await group(page, 'Floor 2').click();
    await expect(page.locator('#device-list')).toContainText('這個群組還沒有設備');
  });

  test('a new group is opened; one that is changed keeps what was not touched', async ({ net, open }) => {
    const page = await open('/groups', { as: 'operator' });
    await page.locator('#btn-add-group').click();
    await page.locator('#btn-modal-save').click();
    await expect(form(page).locator('.form-error')).toHaveText('群組需要一個名稱。');
    await page.locator('#group-name').fill('Warehouse');
    await page.locator('#group-parent').selectOption({ label: 'Building B' });
    await page.locator('#btn-modal-save').click();
    await expect(page.locator('#group-title')).toHaveText('Warehouse');
    await page.locator('#btn-edit-group').click();
    await expect(page.locator('#group-parent')).toHaveValue('2');
    await page.locator('#group-description').fill('Cold storage');
    await net.set('device_groups', { name: 'Warehouse' }, { color: '#123456' });
    await page.locator('#btn-modal-save').click();
    await expect(form(page)).toHaveCount(0);
    expect((await net.get('device_groups', { name: 'Warehouse' }))[0]).toMatchObject({ parent_id: 2, description: 'Cold storage', color: '#123456' });
  });

  test('a group is not offered a place inside itself', async ({ net, open }) => {
    await net.add('device_groups', { id: 3, name: 'Floor 2', parent_id: 1 });
    await net.add('device_groups', { id: 4, name: 'Rack 7', parent_id: 3 });
    const page = await open('/groups');
    await group(page, 'Building A').click();
    await page.locator('#btn-edit-group').click();
    await expect(page.locator('#group-parent option')).toHaveText(['無 (頂層)', 'Building B']);
  });

  test('deleting a group keeps its devices', async ({ net, open }) => {
    const page = await open('/groups');
    await group(page, 'Building B').click();
    await page.locator('#btn-delete-group').click();
    await page.getByRole('dialog').getByRole('button', { name: '刪除' }).click();
    await expect(group(page, 'Building B')).toHaveCount(0);
    await expect(page.locator('#group-title')).toHaveText('選擇群組');
    await expect(page.locator('#unassigned-count')).toHaveText('5');
    expect(await net.get('devices')).toHaveLength(8);
  });
});

test.describe('devices', () => {
  test('from unassigned into a group, from there to another, and out again', async ({ net, open }) => {
    const page = await open('/groups');
    await group(page, '未分配').click();
    await page.locator('#btn-move').click();
    await expect(page.locator('.notice')).toContainText('請先選擇要移到哪個群組');
    await page.locator('#move-to-group').selectOption({ label: 'Building A' });
    await page.locator('#btn-move').click();
    await expect(page.locator('.notice')).toContainText('請先勾選至少一台設備');
    await tick(page, 'fw-01').check();
    await tick(page, 'core-01').check();
    await page.locator('#btn-move').click();
    await expect(devices(page)).toHaveText(['ap-01']);
    await expect(group(page, 'Building A').locator('.group-count')).toHaveText('5');
    expect(await members(net, 1)).toEqual([1, 2, 3, 5, 6]);

    await group(page, 'Building A').click();
    await tick(page, 'fw-01').check();
    await page.locator('#move-to-group').selectOption({ label: 'Building B' });
    await page.locator('#btn-move').click();
    await expect(devices(page)).toHaveText(['acc-01', 'acc-02', 'core-01', 'dist-01']);
    expect(await members(net, 1)).toEqual([1, 3, 5, 6]);
    expect(await members(net, 2)).toEqual([2, 4, 7]);

    await tick(page, 'core-01').check();
    await page.locator('#btn-remove').click();
    await expect(devices(page)).toHaveText(['acc-01', 'acc-02', 'dist-01']);
    await expect(page.locator('#unassigned-count')).toHaveText('2');
  });

  test('what is ticked stays ticked when the page brings itself up to date, except what is gone', async ({ net, open }) => {
    const page = await open('/groups');
    await group(page, 'Building A').click();
    await tick(page, 'acc-01').check();
    await tick(page, 'acc-02').check();
    await page.locator('#move-to-group').selectOption({ label: 'Building B' });
    await net.set('devices', { hostname: 'acc-01' }, { status: 'offline' });
    await expect(page.locator('.device-row').filter({ hasText: 'acc-01' }).locator('.device-status')).toHaveText('離線', { timeout: 6000 });
    await expect(tick(page, 'acc-01')).toBeChecked();
    await net.delete('device_group_members', { device_id: 6 });          // a colleague took acc-02 out
    await expect(devices(page)).toHaveText(['acc-01', 'dist-01'], { timeout: 6000 });
    await expect(page.locator('#move-to-group')).toHaveValue('2');
    await page.locator('#btn-move').click();
    await expect(devices(page)).toHaveText(['dist-01']);
    expect(await members(net, 2)).toEqual([4, 5, 7]);
  });

  test('the group that is open is deleted by somebody else', async ({ net, open }) => {
    const page = await open('/groups');
    await group(page, 'Building B').click();
    await expect(devices(page)).toHaveCount(2);
    await net.delete('device_group_members', { group_id: 2 });
    await net.delete('device_groups', { id: 2 });
    await expect(page.locator('#group-title')).toHaveText('選擇群組', { timeout: 6000 });
    await expect(devices(page)).toHaveCount(0);
  });

  test('a refusal says why, and nothing is unticked', async ({ open, page }) => {
    await page.route('**/api/v1/groups/2/devices', r => (r.request().method() === 'POST' ? r.fulfill({ status: 500, json: { detail: 'database is resting' } }) : r.continue()));
    await open('/groups');
    await group(page, 'Building A').click();
    await tick(page, 'acc-01').check();
    await page.locator('#move-to-group').selectOption({ label: 'Building B' });
    await page.locator('#btn-move').click();
    await expect(page.locator('.notice')).toContainText('database is resting');
    await expect(tick(page, 'acc-01')).toBeChecked();
  });

  test('somebody who may only look sees the groups and nothing to press', async ({ open }) => {
    const page = await open('/groups', { as: 'viewer', lang: 'en' });
    await group(page, 'Building A').click();
    await expect(devices(page)).toHaveCount(3);
    await expect(page.locator('#btn-add-group, #btn-edit-group, #btn-delete-group, #assignment-toolbar, .device-row input')).toHaveCount(0);
  });
});

test('on a phone: the groups above, the devices below, and nothing sticks out', async ({ open, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open('/groups');
  await group(page, 'Building A').click();
  await expect(devices(page)).toHaveCount(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await expect(page.locator('#btn-move')).toBeInViewport();
  await tick(page, 'acc-01').check();
});
