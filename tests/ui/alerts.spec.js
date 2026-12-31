/* The alerts page. An alert in these tests is written by the collector (collector.py), as it is in real life. */
const { test, expect } = require('./network.js');

const card = (page, text) => page.locator('.alert-card').filter({ hasText: text });
/** An alert of a device by its number in the network (core-01 is 1) */
const alarm = (net, device, more = {}) => net.add('alerts', { device_id: device, alert_type: 'device_offline', severity: 'critical', message: `Device ${device} is offline`, is_active: true, triggered_at: { ago: 30 }, ...more });
const detail = page => page.locator('#alert-detail-modal');
const form = page => page.locator('#ack-modal');

test.describe('the list', () => {
  test('counts, filters and what happened lately', async ({ net, open }) => {
    await alarm(net, 2);
    await alarm(net, 3, { is_active: false, recovered_at: { ago: 10 }, message: 'Device 3 was offline' });
    await alarm(net, 4, { is_active: false, triggered_at: { ago: 300000 }, recovered_at: { ago: 200000 }, message: 'Long over' });
    const page = await open('/alerts');
    await expect(page.locator('#stat-critical')).toHaveText('1');
    await expect(page.locator('#stat-warning')).toHaveText('1');
    await expect(page.locator('#stat-info')).toHaveText('0');
    await expect(page.locator('#stat-resolved')).toHaveText('1');
    await expect(page.locator('.alert-card')).toHaveCount(2);
    await page.getByRole('button', { name: '嚴重', exact: true }).click();
    await expect(page.locator('.alert-card')).toHaveText(/fw-01 · Device 2 is offline/);      // which one, whatever the message says
    await page.getByRole('button', { name: '警告', exact: true }).click();
    await expect(page.locator('.alert-card')).toHaveText(/acc-03 CPU 74.0%/);
    await page.getByRole('button', { name: '全部', exact: true }).click();
    await expect(page.locator('.alert-card')).toHaveCount(4);
    await expect(page.locator('.history-item')).toHaveCount(4);
  });

  test('nothing is wrong: it says so', async ({ net, open }) => {
    await net.delete('alert_history', {});
    await net.delete('alerts', {});
    const page = await open('/alerts', { lang: 'en' });
    await expect(page.locator('#alerts-list')).toHaveText('No alerts! Everything is running smoothly.');
    await expect(page.locator('#history-list')).toHaveText('No recent activity');
    await expect(page.locator('#btn-ack-all')).toBeDisabled();
  });

  test('an outage with its cause: the devices behind it unfold, and stay so', async ({ net, open }) => {
    await alarm(net, 3, { details: { is_root_cause: true, impact_count: 2, affected_hostnames: ['acc-01', 'acc-02'] } });
    const page = await open('/alerts');
    await expect(page.locator('.root-cause-tag')).toHaveText('根本原因');
    await page.locator('.affected-devices-summary').click();
    await expect(page.locator('.affected-device-item')).toHaveText([/acc-01/, /acc-02/]);
    await alarm(net, 2);
    await expect(page.locator('.alert-card')).toHaveCount(3);
    await expect(page.locator('.affected-device-item')).toHaveCount(2);
  });

  test('the server cannot answer: it says why, and there is a way to ask again', async ({ open, page }) => {
    let away = true;
    await page.route('**/api/v1/alerts/active', r => (away ? r.fulfill({ status: 500, json: { detail: 'database is resting' } }) : r.continue()));
    await open('/alerts');
    await expect(page.locator('.load-error')).toContainText('database is resting');
    away = false;
    await page.locator('.load-error button').click();
    await expect(page.locator('.alert-card')).toHaveCount(1);
    await expect(page.locator('.load-error')).toHaveCount(0);
  });
});

test.describe('acknowledging', () => {
  test('from the list: a reason is needed; who did it is who is logged in', async ({ net, open }) => {
    const page = await open('/alerts', { as: 'operator' });
    await card(page, 'acc-03').getByRole('button', { name: '確認' }).click();
    await form(page).getByRole('button', { name: '確認', exact: true }).click();
    await expect(page.locator('#ack-error')).toHaveText('請輸入原因');
    await page.locator('#ack-reason').fill('Backup is running');
    await form(page).getByRole('button', { name: '確認', exact: true }).click();
    await expect(form(page)).toHaveCount(0);
    await expect(card(page, 'acc-03')).toContainText('✓ 已確認 · operator');
    const [row] = await net.get('alerts', { id: 1 });
    expect(row).toMatchObject({ acknowledge_reason: 'Backup is running', is_suppressed: 'False' });
  });

  test('from the window of an alert, with a pause', async ({ net, open }) => {
    const page = await open('/alerts');
    await card(page, 'acc-03').click();
    await expect(detail(page)).toContainText('10.0.2.3');
    await detail(page).getByRole('button', { name: '確認告警' }).click();
    await page.locator('#ack-reason').fill('Known');
    await form(page).getByText('自訂時長').click();
    await page.locator('#suppress-value').fill('0');
    await form(page).getByRole('button', { name: '確認', exact: true }).click();
    await expect(page.locator('#ack-error')).toContainText('1 到 9999');
    await page.locator('#suppress-value').fill('2');
    await page.locator('#suppress-unit').selectOption('hours');
    await form(page).getByRole('button', { name: '確認', exact: true }).click();
    await expect(form(page)).toHaveCount(0);
    await expect(detail(page).locator('.ack-history-item')).toContainText('admin · 暫停推播 2 小時');
    await expect(detail(page).locator('.quiet-now')).toContainText('推播已暫停');
    const [row] = await net.get('alerts', { id: 1 });
    expect(new Date(row.suppress_until) - new Date(row.acknowledged_at)).toBe(2 * 3600e3);
    await detail(page).getByRole('button', { name: '恢復推播' }).click();
    await page.locator('[data-modal]').last().getByRole('button', { name: '恢復推播' }).click();
    await expect(detail(page).locator('.quiet-now')).toHaveCount(0);
    await expect(detail(page).locator('.ack-history-item').first()).toContainText('恢復推播 · admin');
  });

  test('all at once: the reason and the pause go to every one that is still open', async ({ net, open }) => {
    const [a, b, done] = [await alarm(net, 2), await alarm(net, 3), await alarm(net, 4, { acknowledged_at: { ago: 5 }, acknowledged_by: 'somebody', acknowledge_reason: 'Before' })];
    const page = await open('/alerts');
    await page.locator('#btn-ack-all').click();
    await expect(form(page).locator('h2')).toHaveText('確認 3 個告警');
    await page.locator('#ack-reason').fill('Power is off');
    await form(page).getByText('直到解決').click();
    await net.set('alerts', { id: b }, { is_active: false, recovered_at: { ago: 0 } });      // ends while the reason is written
    await expect(page.locator('#stat-critical')).toHaveText('2');
    await expect(page.locator('#ack-reason')).toHaveValue('Power is off');
    await form(page).getByRole('button', { name: '確認', exact: true }).click();
    await expect(page.locator('.notice')).toContainText('已確認 2 個告警');
    const rows = Object.fromEntries((await net.get('alerts')).map(r => [r.id, r]));
    expect(rows[a]).toMatchObject({ acknowledge_reason: 'Power is off', is_suppressed: 'True', suppress_until: null });
    expect(rows[1]).toMatchObject({ acknowledge_reason: 'Power is off', is_suppressed: 'True' });
    expect(rows[b].acknowledged_at).toBe(null);
    expect(rows[done].acknowledge_reason).toBe('Before');
    await expect(page.locator('#btn-ack-all')).toBeDisabled();
  });

  test('the server refuses: the window stays, with what was written', async ({ open, page }) => {
    await open('/alerts');
    await page.route('**/acknowledge', r => r.fulfill({ status: 500, json: { detail: 'disk is full' } }));
    await card(page, 'acc-03').getByRole('button', { name: '確認' }).click();
    await page.locator('#ack-reason').fill('Backup is running');
    await form(page).getByRole('button', { name: '確認', exact: true }).click();
    await expect(page.locator('#ack-error')).toHaveText('disk is full');
    await page.mouse.click(5, 400);                            // beside it: a slip of the hand does not throw it away
    await expect(page.locator('#ack-reason')).toHaveValue('Backup is running');
    await page.keyboard.press('Escape');
    await expect(form(page)).toHaveCount(0);
  });

  test('what was written: another note, a correction, and taking one back', async ({ net, open }) => {
    await net.set('alerts', { id: 1 }, { acknowledged_at: { ago: 60 }, acknowledged_by: 'operator', acknowledge_reason: 'First', is_suppressed: true });
    await net.add('alert_history', { alert_id: 1, event_type: 'acknowledged', event_time: { ago: 60 }, details: { acknowledged_by: 'operator', reason: 'First', suppress_duration: 'until_resolved' } });
    const page = await open('/alerts');
    await card(page, 'acc-03').click();
    const items = detail(page).locator('.ack-history-item');
    await expect(items).toHaveText(/operator · 暫停推播 直到解決\s*First/);
    await detail(page).getByRole('button', { name: '新增記錄' }).click();
    await page.locator('#ack-reason').fill('Second');
    await form(page).getByRole('button', { name: '確認', exact: true }).click();
    await expect(items).toHaveCount(2);
    await expect(items.first()).toContainText('Second');
    await items.last().getByRole('button', { name: '編輯' }).click();
    const box = page.locator('[data-modal]').last();
    await expect(box.locator('input')).toHaveValue('First');
    await box.locator('input').fill('First, corrected');
    await box.locator('input').press('Enter');
    await expect(items.last()).toContainText('First, corrected');
    await items.last().getByRole('button', { name: '刪除' }).click();
    await expect(box.getByRole('button', { name: '刪除' })).toBeDisabled();
    await box.locator('input[type=text]').fill('Wrong device');
    await box.getByText('同時恢復推播').click();
    await box.getByRole('button', { name: '刪除' }).click();
    await expect(items.last()).toContainText('刪除者: admin — Wrong device');
    await expect(items.last().getByRole('button')).toHaveCount(0);
    await expect(detail(page).locator('.quiet-now')).toHaveCount(0);
  });

  test('a viewer sees everything and can change nothing', async ({ net, open }) => {
    await net.set('alerts', { id: 1 }, { acknowledged_at: { ago: 60 }, acknowledged_by: 'operator' });
    await net.add('alert_history', { alert_id: 1, event_type: 'acknowledged', event_time: { ago: 60 }, details: { acknowledged_by: 'operator', reason: 'First' } });
    await alarm(net, 2);
    const page = await open('/alerts', { as: 'viewer' });
    await expect(page.locator('.alert-card')).toHaveCount(2);
    await expect(page.locator('.user-menu-role')).toHaveText('檢視者');
    await expect(page.locator('.alerts-content button.btn-ack')).toHaveCount(0);
    await card(page, 'acc-03').click();
    await expect(detail(page).locator('.ack-history-item')).toContainText('First');
    await expect(detail(page).getByRole('button')).toHaveText(['×', '關閉']);
  });
});

test.describe('live', () => {
  test('an alert appears, and leaves when it is over; the open window says so', async ({ net, open }) => {
    const page = await open('/alerts');
    await expect(page.locator('.alert-card')).toHaveCount(1);
    await page.evaluate(() => { window.before = document.querySelector('.alert-card'); });
    const id = await alarm(net, 2);
    await expect(card(page, 'Device 2 is offline')).toBeVisible({ timeout: 4000 });
    expect(await page.evaluate(() => window.before.isConnected), 'the others stay where they are').toBe(true);
    await card(page, 'Device 2 is offline').click();
    await expect(page.locator('#alert-state')).toHaveText('未解決');
    await net.set('alerts', { id }, { is_active: false, recovered_at: { ago: 0 } });
    await expect(page.locator('#alert-state')).toHaveText('已解決', { timeout: 4000 });
    await expect(page.locator('.alert-card')).toHaveCount(1);
    await expect(page.locator('#stat-resolved')).toHaveText('1');
  });

  test('somebody else acknowledges it', async ({ open, browser, server }) => {
    const page = await open('/alerts');
    await card(page, 'acc-03').click();
    await expect(detail(page).getByRole('button', { name: '確認告警' })).toBeVisible();
    const other = await browser.newContext();
    await other.addCookies([await server.cookie('operator')]);
    const said = await other.request.post(server.url + '/api/v1/alerts/1/acknowledge', { headers: { 'X-Requested-With': 'tests' }, data: { reason: 'Mine' } });
    expect(said.ok()).toBe(true);
    await expect(detail(page).locator('.ack-history-item')).toContainText('Mine', { timeout: 4000 });
    await expect(detail(page).getByRole('button', { name: '新增記錄' })).toBeVisible();
    await other.close();
  });

  test('the sound: once for what is new, not for what was there', async ({ net, open, page }) => {
    await page.addInitScript(() => { window.played = []; addEventListener('DOMContentLoaded', () => { window.AlertSound.playCritical = () => window.played.push('critical'); window.AlertSound.playWarning = () => window.played.push('warning'); }); });
    await open('/alerts', { store: { notify_sound: 'true' } });
    await expect(page.locator('.alert-card')).toHaveCount(1);
    expect(await page.evaluate(() => window.played)).toEqual([]);
    await alarm(net, 2);
    await expect.poll(() => page.evaluate(() => window.played)).toEqual(['critical']);
  });
});

for (const [width, height] of [[1440, 900], [1024, 768], [390, 844]]) for (const lang of ['zh-TW', 'en']) {
  test(`${width} wide, ${lang}: nothing sticks out, everything can be reached`, async ({ net, open, page }) => {
    await page.setViewportSize({ width, height });
    for (let i = 2; i <= 8; i++) await alarm(net, i, { message: `Device ${i} is offline: no answer from 10.0.0.${i} for a while, and the interface Gi1/0/${i} of its neighbour is down as well` });
    await open('/alerts', { lang });
    await expect(page.locator('.alert-card')).toHaveCount(8);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.locator('.alert-card').last().scrollIntoViewIfNeeded();
    await expect(page.locator('.alert-card').last()).toBeInViewport();
    await page.locator('.history-item').last().scrollIntoViewIfNeeded();
    await expect(page.locator('.history-item').last()).toBeInViewport();
    await page.locator('.alert-card').first().click();
    const box = await detail(page).locator('.hierarchy-modal').boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y + box.height).toBeLessThanOrEqual(height);
  });
}
