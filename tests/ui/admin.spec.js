/* The back office. `net.runner` is root: a test takes the job that was asked for and says how it went. */
const { test, expect, PASSWORD } = require('./network.js');

const SOON = { timeout: 6000 };         // "without a reload"
const FILE = 'mf-topomon-20260102-023000.sql.gz';
const window_ = (page, name) => page.getByRole('dialog', { name });
const panel = (page, id) => page.locator('#' + id);
const TABS = ['status', 'users', 'ldap', 'audit', 'notify', 'backup', 'tls', 'sysinfo', 'version'];
const HEALTH = { enabled: true, interval_hours: 6, cert_warn_days: 30, disk_warn_percent: 85, backup_max_age_hours: 48, notify_ok: false };

test.describe('the frame', () => {
  test('every tab by its address, forwards and back', async ({ open }) => {
    const page = await open('/admin');
    const tab = page.locator('#admin-tabs a[aria-current=page]');
    await expect(tab).toHaveText('系統狀態');
    await page.getByRole('link', { name: '備份還原' }).click();
    await expect(tab).toHaveText('備份還原');
    await expect(panel(page, 'backups')).toBeVisible();
    await page.goBack();
    await expect(tab).toHaveText('系統狀態');
    await page.goto(page.url().split('#')[0] + '#version');
    await expect(panel(page, 'upgrade')).toBeVisible();
  });

  test('on a phone every tab is in sight, and no page is wider than the screen', async ({ net, open, page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    net.runner.backup(FILE);
    await open('/admin');
    await expect(page.locator('#admin-tabs a')).toHaveCount(9);
    for (const a of await page.locator('#admin-tabs a').all()) {
      const box = await a.boundingBox();
      expect(box.x + box.width).toBeLessThanOrEqual(390);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    for (const name of TABS) {
      await page.locator(`#admin-tabs a[href="#${name}"]`).click();
      await expect(page.locator('.admin-main .settings-section').first()).toBeVisible();
      await page.waitForLoadState('networkidle').catch(() => {});
      expect(await page.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(390);
    }
    // A row of a table stands as a card, with the name of each value
    await page.locator('#admin-tabs a[href="#backup"]').click();
    const cell = page.locator('#backup-table tbody td').nth(2);
    await expect(cell).toHaveAttribute('data-th', '大小');
    expect((await page.locator('#backup-table').getByRole('button', { name: '刪除' }).boundingBox()).x).toBeLessThan(390);
  });

  test('nobody but an administrator', async ({ net, open }) => {
    const page = await open('/devices', { as: 'operator' });
    await expect(page.getByRole('link', { name: '後台' })).toHaveCount(0);
    for (const [where, status] of [['/admin/users', 403], ['/admin/backups', 403]]) expect((await net.call('GET', where, undefined, 'operator')).status).toBe(status);
    expect((await page.request.get(net.url + '/static/app/admin.js')).status()).toBe(403);
  });

  test('something not saved: asked before it is left behind', async ({ open }) => {
    const page = await open('/admin#users', { lang: 'en' });
    const idle = page.locator('[name=idle_minutes]');
    await expect(idle).toBeEnabled();
    const had = await idle.inputValue();
    await idle.fill('77');
    await page.getByRole('link', { name: 'Audit log' }).click();
    const box = window_(page, /unsaved|Confirm/i).or(page.getByRole('dialog')).first();
    await expect(box).toContainText('There are unsaved changes');
    await box.getByRole('button', { name: 'Cancel' }).click();
    await expect(idle).toHaveValue('77');
    expect(new URL(page.url()).hash).toBe('#users');
    await page.getByRole('link', { name: 'Audit log' }).click();
    await page.getByRole('button', { name: 'Leave without saving' }).click();
    await expect(panel(page, 'audit')).toBeVisible();
    expect(new URL(page.url()).hash).toBe('#audit');
    await page.getByRole('link', { name: 'Accounts' }).click();
    await expect(idle).toHaveValue(had);
  });
});

test.describe('system status', () => {
  test('a check is made, and what a colleague saves in the form is seen - but not over what is being typed', async ({ net, open }) => {
    const page = await open('/admin');
    await page.locator('#health-run').click();
    await expect(page.locator('#health-items')).toContainText('資料庫');
    await expect(page.locator('#health-abnormal')).toContainText('收集器');
    const cert = page.locator('[name=cert_warn_days]'), disk = page.locator('[name=disk_warn_percent]');
    await expect(cert).toBeEnabled();
    await cert.fill('45');
    expect((await net.call('PUT', '/admin/settings/health', { ...HEALTH, disk_warn_percent: 91 }, 'admin')).ok).toBe(true);
    await expect(disk).toHaveValue('91', SOON);
    await expect(cert).toHaveValue('45');
    await panel(page, 'health-settings').getByRole('button', { name: '儲存' }).click();
    await expect(page.locator('.notice')).toContainText('已儲存');
    expect((await (await net.call('GET', '/admin/settings/health', undefined, 'admin')).json()).value).toMatchObject({ cert_warn_days: 45, disk_warn_percent: 91 });
    await cert.fill('0');
    await panel(page, 'health-settings').getByRole('button', { name: '儲存' }).click();
    expect(await cert.evaluate(e => e.validity.rangeUnderflow)).toBe(true);
    await cert.fill('45');
    await net.call('PUT', '/admin/settings/health', HEALTH, 'admin');
  });

  test('the check on the host: its log as it is written, and its end in the list', async ({ net, open }) => {
    const page = await open('/admin');
    await page.locator('#doctor-run').click();
    const box = window_(page, '完整健檢');
    await expect(box).toContainText('排隊');
    const job = await net.runner.take();
    expect(job).toMatchObject({ kind: 'doctor', by: 'admin' });
    net.runner.log(job, 'nginx: ok');
    await expect(box.locator('#job-log')).toContainText('nginx: ok');
    await expect(box.locator('.badge')).toHaveText('執行中');
    net.runner.finish(job, '全部正常');
    await expect(box.locator('.badge')).toHaveText('完成');
    await expect(box).toContainText('全部正常');
    await page.keyboard.press('Escape');
    await expect(box).toHaveCount(0);
    await expect(panel(page, 'jobs').getByRole('row').nth(1)).toContainText('全部正常', SOON);
    await expect(panel(page, 'doctor')).toContainText('完成');
    // And it can be read again
    await panel(page, 'jobs').getByRole('button', { name: '執行紀錄' }).click();
    await expect(box.locator('#job-log')).toContainText('nginx: ok');
  });
});

test.describe('accounts', () => {
  const row = (page, name) => page.locator('#users-table tbody tr').filter({ has: page.getByRole('cell', { name, exact: true }) });

  test('one is added, given another role, renamed its password, and removed: another page follows', async ({ net, open, context }) => {
    const name = `new-${process.pid}-${Date.now() % 1e6}`;
    const page = await open('/admin#users'), other = await open('/admin#users', { on: await context.newPage() });
    await expect(other.locator('#users-table')).toBeVisible();
    await page.locator('#user-add').click();
    const box = window_(page, '新增帳號');
    await box.locator('[name=username]').fill(name);
    await box.locator('[name=password]').fill('short');
    await box.getByRole('button', { name: '新增帳號' }).click();
    await expect(box.locator('.form-error')).toBeVisible();         // and nothing has to be typed again
    await expect(box.locator('[name=username]')).toHaveValue(name);
    await box.locator('[name=password]').fill(PASSWORD);
    await box.getByRole('button', { name: '新增帳號' }).click();
    await expect(box).toHaveCount(0);
    await expect(row(page, name)).toContainText('需換密碼');
    await expect(row(other, name)).toBeVisible(SOON);
    await row(page, name).getByRole('combobox').selectOption('operator');
    await expect(row(other, name).getByRole('combobox')).toHaveValue('operator', SOON);
    await row(other, name).getByRole('checkbox').click();
    await expect(row(page, name).getByRole('checkbox')).not.toBeChecked(SOON);
    await row(page, name).getByRole('checkbox').click();
    await expect(row(page, name).getByRole('checkbox')).toBeEnabled();
    await row(page, name).getByRole('button', { name: '重設密碼' }).click();
    const renew = window_(page, new RegExp(name));
    await renew.locator('[name=password]').fill('Quite-another-789');
    await renew.locator('[name=must_change_password]').uncheck();
    await renew.getByRole('button', { name: '重設密碼' }).click();
    await expect(renew).toHaveCount(0);
    expect((await net.call('POST', '/auth/login', { username: name, password: 'Quite-another-789' })).ok).toBe(true);
    await expect(row(page, name).locator('td').nth(6)).toHaveText('1', SOON);
    await row(page, name).getByRole('button', { name: '全部登出' }).click();
    await expect(row(page, name).locator('td').nth(6)).toHaveText('0', SOON);
    await row(page, name).getByRole('button', { name: '刪除' }).click();
    await page.getByRole('dialog').getByRole('button', { name: '刪除' }).click();
    await expect(row(page, name)).toHaveCount(0);
    await expect(row(other, name)).toHaveCount(0, SOON);
  });

  test('refused: the last administrator stays one, and the page says what is so', async ({ open }) => {
    const page = await open('/admin#users');
    const mine = page.locator('#users-table tbody tr').filter({ hasText: /^admin\s*你/ });
    await mine.getByRole('combobox').selectOption('viewer');
    await expect(page.locator('.notice')).toBeVisible();
    await expect(mine.getByRole('combobox')).toHaveValue('admin');
    await mine.getByRole('checkbox').click();
    await expect(mine.getByRole('checkbox')).toBeChecked();
  });
});

test('the directory: tried with what is in the form, and nothing is saved by that', async ({ net, open }) => {
  const page = await open('/admin#ldap');
  await expect(page.locator('[name=urls]')).toBeEnabled();
  await page.locator('[name=urls]').fill('ldap://127.0.0.1:1');
  await page.locator('[name=domain]').fill('corp.example');
  await page.locator('[name=timeout]').fill('1');
  await page.locator('#ldap-test button').click();
  await expect(page.locator('#ldap-result')).toContainText('失敗');
  const saved = async () => (await (await net.call('GET', '/admin/settings/ldap', undefined, 'admin')).json()).value;
  expect((await saved()).urls).toEqual([]);
  await page.locator('[name=urls]').fill('ldap://10.0.0.1\n\n  ldap://10.0.0.2 ');
  await panel(page, 'directory').getByRole('button', { name: '儲存' }).click();
  await expect(page.locator('[name=urls]')).toHaveValue('ldap://10.0.0.1\nldap://10.0.0.2');
  expect(await saved()).toMatchObject({ enabled: false, urls: ['ldap://10.0.0.1', 'ldap://10.0.0.2'], domain: 'corp.example', timeout: 1 });
  await net.call('PUT', '/admin/settings/ldap', { ...await saved(), urls: [], domain: '' }, 'admin');
  await expect(page.locator('[name=urls]')).toHaveValue('', SOON);
});

test.describe('the audit log', () => {
  test('what is done elsewhere appears at the top; it can be narrowed down, and taken along', async ({ net, open }) => {
    const page = await open('/admin#audit');
    const rows = page.locator('#audit-table tbody tr');
    await expect(page.locator('#audit-total')).toBeVisible();
    await net.call('POST', '/groups', { name: `Audited ${Date.now()}`, color: '#ffffff' }, 'operator');
    await expect(rows.first()).toContainText('operator', SOON);
    await page.locator('[name=username]').selectOption('operator');
    await page.locator('#audit-form button[type=submit]').click();
    await expect.poll(async () => new Set(await rows.locator('td:nth-child(2)').allTextContents())).toEqual(new Set(['operator']));
    await page.locator('[name=q]').fill('nothing-is-called-this');
    await page.keyboard.press('Enter');
    await expect(panel(page, 'audit')).toContainText('共 0 筆');
    const file = await page.request.get(new URL(await page.locator('#audit-csv').getAttribute('href'), page.url()).href);
    expect((await file.text()).trim().split('\n')).toHaveLength(1);
  });

  test('more than fit on a page: all of them, once each, also while new ones come', async ({ net, open }) => {
    await Promise.all(Array.from({ length: 230 }, (_, i) => net.add('audit_log', { username: 'machine', action: 'test.many', target: `thing ${i}`, method: 'POST', path: '/x', status: 200, at: { ago: 3000 - i } })));
    const page = await open('/admin#audit');
    const rows = page.locator('#audit-table tbody tr');
    await expect(rows).toHaveCount(200);
    await page.locator('#audit-more').click();
    await expect.poll(() => rows.count()).toBeGreaterThanOrEqual(230);
    await expect(page.locator('#audit-more')).toHaveCount(0);
    await net.add('audit_log', { username: 'machine', action: 'test.late', target: 'the newest', method: 'POST', path: '/x', status: 200 });
    await expect(rows.first()).toContainText('the newest', SOON);
    const things = (await rows.locator('td:nth-child(4)').allTextContents()).filter(x => x.startsWith('thing'));
    expect(new Set(things).size).toBe(230);
    expect(things).toHaveLength(230);
  });
});

test.describe('notifications', () => {
  test('two people at once: each keeps what is theirs, and a password never comes back', async ({ net, open, context }) => {
    const page = await open('/admin#notify'), other = await open('/admin#notify', { on: await context.newPage() });
    const save = p => p.locator('.save-bar button').click(), cards = p => p.locator('.channel-card');
    await expect(page.locator('[name=public_url]')).toBeEnabled();
    await expect(page.locator('.save-bar button')).toBeDisabled();
    await page.getByRole('button', { name: '+ Email' }).click();
    const mail = cards(page).first();
    await mail.locator('[name=name]').fill('Night shift');
    await mail.locator('[name=smtp_host]').fill('127.0.0.1');
    await mail.locator('[name=smtp_port]').fill('1');
    await mail.locator('[name=smtp_user]').fill('robot');
    await mail.locator('[name=smtp_password]').fill('very-secret-word');
    await mail.locator('[name=mail_from]').fill('a@example.com');
    await mail.locator('[name=mail_to]').fill('b@example.com; c@example.com');
    await mail.getByLabel('恢復').uncheck();
    await expect(page.locator('.save-bar')).toContainText('尚未儲存');
    await save(page);
    await expect(page.locator('.save-bar')).not.toContainText('尚未儲存');
    await expect(mail.locator('[name=mail_to]')).toHaveValue('b@example.com, c@example.com');
    expect(await mail.locator('[name=smtp_password]').inputValue()).not.toContain('secret');
    // The other one has begun with something else
    await other.locator('[name="alert_new.title"]').fill('Look: {device}');
    await expect(cards(other)).toHaveCount(1, SOON);
    await mail.locator('[name=name]').fill('Day shift');
    await save(page);
    await expect(cards(other).locator('[name=name]')).toHaveValue('Day shift', SOON);
    await expect(other.locator('[name="alert_new.title"]')).toHaveValue('Look: {device}');
    await save(other);
    await expect(page.locator('[name="alert_new.title"]')).toHaveValue('Look: {device}', SOON);
    const value = (await (await net.call('GET', '/admin/notifications', undefined, 'admin')).json()).value;
    expect(value.channels).toHaveLength(1);
    expect(value.channels[0]).toMatchObject({ name: 'Day shift', type: 'email', mail_to: ['b@example.com', 'c@example.com'], events: ['alert_new', 'health_failed'] });
    // A test that fails says why, and changes nothing
    await mail.getByRole('button', { name: '發送測試' }).click();
    await expect(page.locator('.notice')).toBeVisible();
    await panel(page, 'templates').getByRole('button', { name: '還原預設' }).first().click();
    await mail.getByRole('button', { name: '移除' }).click();
    await expect(cards(page)).toHaveCount(0);
    await save(page);
    await expect(cards(other)).toHaveCount(0, SOON);
    await expect(other.locator('[name="alert_new.title"]')).not.toHaveValue('Look: {device}');
  });

  test('what could not be sent, and trying it again', async ({ net, open }) => {
    const page = await open('/admin#notify');
    const list = panel(page, 'deliveries');
    await expect(list).toContainText('沒有');
    const id = await net.add('notification_deliveries', { channel_id: 'abcdefgh', channel_name: 'NOC', channel_type: 'teams', title: 'acc-01 is down', body: 'x', event_ids: [], status: 'failed', attempts: 6, last_error: 'HTTP 500' });
    await expect(list.getByRole('row').nth(1)).toContainText('HTTP 500', SOON);
    await list.getByRole('button', { name: '重送' }).click();
    await expect.poll(async () => (await net.get('notification_deliveries', { id }))[0].status).toBe('pending');
    await expect(list.locator('.badge')).toHaveText('待送', SOON);
  });
});

test.describe('backups', () => {
  test('one is made: the page says so while it goes on, and there it is', async ({ net, open, context }) => {
    const page = await open('/admin#backup'), other = await open('/admin#backup', { on: await context.newPage() });
    await expect(panel(other, 'backups')).toContainText('沒有');
    await page.locator('#backup-now').click();
    await expect(window_(page, '備份')).toBeVisible();
    await expect(other.locator('#backup-busy')).toContainText('admin', SOON);
    await expect(other.locator('#backup-now')).toBeDisabled();
    const job = await net.runner.take();
    net.runner.backup(FILE, 2048);
    net.runner.finish(job, '備份完成');
    await expect(other.locator('#backup-table')).toContainText(FILE, SOON);
    await expect(other.locator('#backup-table')).toContainText('2.0 KB');
    await expect(other.locator('#backup-busy')).toHaveCount(0);
    await expect(other.locator('#backup-now')).toBeEnabled();
    // It is handed out for a password only
    await other.getByRole('button', { name: '下載' }).click();
    const box = window_(other, /下載/);
    await box.locator('[name=password]').fill('not-mine');
    await box.getByRole('button', { name: '下載' }).click();
    await expect(box.locator('.form-error')).toBeVisible();
    await box.locator('[name=password]').fill(PASSWORD);
    const [file] = await Promise.all([other.waitForEvent('download'), box.getByRole('button', { name: '下載' }).click()]);
    expect(file.suggestedFilename()).toBe(FILE);
    await expect(box).toHaveCount(0);
    // And removed
    await other.getByRole('button', { name: '刪除' }).click();
    await other.getByRole('dialog').getByRole('button', { name: '刪除' }).click();
    expect(await net.runner.take()).toMatchObject({ kind: 'delete-backup', args: { name: FILE } });
  });

  test('putting one back: the word and the password, and the server goes away meanwhile', async ({ net, open }) => {
    net.runner.backup(FILE);
    const page = await open('/admin#backup');
    await page.getByRole('button', { name: '還原' }).click();
    const box = window_(page, /還原/), go = box.getByRole('button', { name: '還原' });
    await expect(go).toBeDisabled();
    await box.locator('[name=confirm]').fill('RESTORE');
    await box.locator('[name=password]').fill('not-mine');
    await go.click();
    await expect(box.locator('.form-error')).toBeVisible();
    await expect(box.locator('[name=confirm]')).toHaveValue('RESTORE');
    await box.locator('[name=password]').fill(PASSWORD);
    await go.click();
    const job = await net.runner.take();
    expect(job).toMatchObject({ kind: 'restore', args: { name: FILE } });
    const progress = page.locator('#job-window');
    net.runner.log(job, 'stopping the service');
    await expect(progress.locator('#job-log')).toContainText('stopping the service');
    await net.stopApp();
    try {
      await expect(progress).toContainText('重新連線', { timeout: 9000 });
      net.runner.finish(job, '已還原');
    } finally { await net.startApp(); }
    await expect(progress.locator('.badge')).toHaveText('完成', { timeout: 9000 });
    await expect(progress).toContainText('已還原');
  });

  test('a reboot in the middle of a job: it failed, and the next one can be asked for', async ({ net, open }) => {
    const id = '20200101-000000-0000000a';
    net.runner.write(`jobs/${id}.json`, { id, kind: 'backup', by: 'admin', state: 'running', requested_at: '2020-01-01T00:00:00+00:00', started_at: '2020-01-01T00:00:01+00:00' });
    const page = await open('/admin#backup');
    await expect(page.locator('#backup-now')).toBeEnabled();
    await expect(page.locator('#backup-busy')).toHaveCount(0);
    await page.goto(page.url().replace('#backup', '#status'));
    await expect(panel(page, 'jobs').getByRole('row').nth(1)).toContainText('失敗');
  });

  test('when they are made: a day of the week, and the next time', async ({ net, open }) => {
    const page = await open('/admin#backup', { lang: 'en' });
    const box = panel(page, 'schedule');
    await expect(box.locator('[name=frequency]')).toBeEnabled();
    await expect(box.locator('[name=weekday]')).toHaveCount(0);
    await box.locator('[name=frequency]').selectOption('weekly');
    await box.locator('[name=weekday]').selectOption({ label: 'Wednesday' });
    await box.locator('[name=time]').fill('04:15');
    await box.getByRole('button', { name: 'Save' }).click();
    await expect(box).toContainText('04:15:00');
    const value = (await (await net.call('GET', '/admin/settings/backup', undefined, 'admin')).json()).value;
    expect(value).toMatchObject({ frequency: 'weekly', weekday: 2, time: '04:15' });
    const next = (await box.textContent()).match(/\d{4}-\d\d-\d\d/)[0];
    expect(new Date(next + 'T00:00:00Z').getUTCDay()).toBe(3);
    await net.call('PUT', '/admin/settings/backup', { ...value, frequency: 'daily', weekday: 0, time: '02:30' }, 'admin');
  });
});

test('a certificate: one that does not fit its key is refused, and what is installed appears', async ({ net, open }) => {
  const page = await open('/admin#tls');
  await expect(panel(page, 'certificate')).not.toContainText('讀取中');
  const file = (name, text) => ({ name, mimeType: 'application/x-pem-file', buffer: Buffer.from(text) });
  await page.locator('[name=cert]').setInputFiles(file('a.pem', 'no certificate'));
  await page.locator('[name=key]').setInputFiles(file('a.key', 'no key'));
  await page.locator('#tls-form button').click();
  await expect(page.locator('.notice')).toBeVisible();
  expect(await page.locator('[name=cert]').evaluate(e => e.files.length)).toBe(1);
  const later = days => new Date(Date.now() + days * 86400000).toISOString();
  net.runner.write('tls.json', { subject: 'CN=topomon.example', issuer: 'CN=Example CA', san: 'DNS:topomon.example', not_before: later(-10), not_after: later(12.5), fingerprint: 'AB:CD', self_signed: false });
  const id = '20260102-030405-0000000b';
  net.runner.write(`jobs/${id}.json`, { id, kind: 'tls', by: 'admin', state: 'ok', summary: 'installed', finished_at: later(0) });
  await expect(panel(page, 'certificate')).toContainText('CN=topomon.example', SOON);
  await expect(panel(page, 'certificate').locator('.badge')).toHaveText('還有 12 天');
});

test('the version: looking for a newer one, and going to it', async ({ net, open }) => {
  const commit = n => ({ sha: `000000${n}`, date: '2026-01-02T03:04:05+00:00', subject: `Change ${n}` });
  net.runner.write('version.json', { commit: 'abc1234', date: '2026-01-01T00:00:00+00:00', branch: 'main', last_good: 'abc1234', remote: 'https://git.example/x', recent: [commit(1)] });
  const page = await open('/admin#version');
  await expect(panel(page, 'version')).toContainText('abc1234 · 2026-01-01 08:00:00');
  await expect(panel(page, 'upgrade')).toContainText('還沒有檢查過');
  await page.locator('#update-check').click();
  const job = await net.runner.take();
  net.runner.write('update.json', { checked_at: '2026-01-03T00:00:00+00:00', behind: [commit(3), commit(2)] });
  net.runner.finish(job, '2');
  await expect(panel(page, 'upgrade').locator('.commits tr')).toHaveText([/Change 3/, /Change 2/], SOON);
  await page.keyboard.press('Escape');
  await page.locator('#upgrade-run').click();
  const box = window_(page, '升級到最新版');
  await box.locator('[name=confirm]').fill('upgrade');
  await expect(box.locator('.btn-primary')).toBeDisabled();
  await box.locator('[name=confirm]').fill('UPGRADE');
  await box.locator('.btn-primary').click();
  expect(await net.runner.take()).toMatchObject({ kind: 'upgrade', by: 'admin' });
  await expect(page.locator('#job-window')).toBeVisible();
});

test('what it runs on, in words, and as a file', async ({ open }) => {
  const page = await open('/admin#sysinfo', { lang: 'en' });
  await expect(panel(page, 'si-hardware').locator('dt')).toHaveText(['Host name', 'Processor', 'Load (1 / 5 / 15 min)', 'Memory', 'Swap']);
  await expect(panel(page, 'si-disks').locator('tbody td:first-child')).toHaveText(['Application', 'Data', 'Backups']);
  await expect(panel(page, 'si-config')).toContainText('COLLECTOR_INTERVAL');
  await expect(panel(page, 'si-packages').locator('tbody tr').first()).toBeVisible();
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#sys-json').click()]);
  expect(file.suggestedFilename()).toMatch(/^mf-topomon-sysinfo-.*\.json$/);
});
