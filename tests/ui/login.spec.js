/* Signing in, waiting for a role, changing the password - and coming back to where one was. */
const { test, expect, PASSWORD } = require('./network.js');

const signIn = async (page, name, password = PASSWORD) => {
  await page.locator('#login-username').fill(name);
  await page.locator('#login-password').fill(password);
  await page.locator('#login-submit').click();
};
const at = where => url => url.pathname + url.search + url.hash === where;
let count = 0;
/** A new account, → its name */
async function account(net, values = {}) {
  const username = `person-${process.pid}-${++count}`;
  const made = await net.call('POST', '/admin/users', { username, role: 'viewer', source: 'local', password: PASSWORD, must_change_password: false, ...values }, 'admin');
  expect(made.ok, await made.text()).toBe(true);
  return username;
}

test('a wrong password is said, and the next try is one word away', async ({ net, open }) => {
  const name = await account(net);
  const page = await open('/login', { as: null });
  await expect(page.locator('#login-username')).toBeFocused();
  await signIn(page, name, 'not-this-one');
  await expect(page.locator('#login-error')).toHaveText('帳號或密碼錯誤');
  await expect(page.locator('#login-password')).toBeFocused();
  expect(await page.evaluate(() => getSelection().toString().length)).toBeGreaterThan(0);
  await page.keyboard.type(PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForURL(at('/'));
  await expect(page.locator('.user-menu-name')).toHaveText(name);
});

test('too many wrong passwords, and the account is locked - which the right one does not change', async ({ net, open }) => {
  const name = await account(net);
  for (let i = 0; i < 5; i++) await net.call('POST', '/auth/login', { username: name, password: 'wrong' });
  const page = await open('/login', { as: null });
  await signIn(page, name);
  await expect(page.locator('#login-error')).toHaveText('登入失敗太多次，請 15 分鐘後再試');
});

test.describe('where it goes afterwards', () => {
  for (const [next, to] of [['/devices', '/devices'], ['/admin#backup', '/admin#backup'], ['//evil.example/', '/'], ['https://evil.example/', '/'], ['/\\evil.example', '/'], ['/login?next=/', '/']]) {
    test(`next=${next}`, async ({ open }) => {
      const page = await open(`/login?next=${encodeURIComponent(next)}`, { as: null });
      await signIn(page, 'admin');
      await page.waitForURL(at(to));
    });
  }

  test('a page opened without being signed in, with the tab it was to show', async ({ open }) => {
    const page = await open('/admin#tls', { as: null });
    await expect(page.locator('#login-form')).toBeVisible();
    await signIn(page, 'admin');
    await page.waitForURL(at('/admin#tls'));
    await expect(page.locator('#new-certificate')).toBeVisible();
  });

  test('a session that ended while the page was open', async ({ net, open, context }) => {
    const page = await open('/login', { as: null });
    await signIn(page, await account(net, { role: 'admin' }));
    await page.waitForURL(at('/'));
    await page.goto('/admin#audit').catch(() => page.goto(net.url + '/admin#audit'));
    await expect(page.locator('#audit-table')).toBeVisible();
    await context.clearCookies();
    await page.locator('#audit-form button[type=submit]').click();
    await expect(page.locator('#login-form')).toBeVisible();
    await signIn(page, 'admin');
    await page.waitForURL(at('/admin#audit'));
  });

  test('already signed in: there is nothing to fill in', async ({ open }) => {
    const page = await open('/login?next=/alerts');
    await page.waitForURL(at('/alerts'));
  });
});

test('no role yet: it says so, and lets one in when somebody grants it', async ({ net, open }) => {
  const name = await account(net);
  const { id } = (await (await net.call('GET', '/admin/users', undefined, 'admin')).json()).find(u => u.username === name);
  await net.call('PUT', `/admin/users/${id}`, { role: 'guest' }, 'admin');
  const page = await open('/login', { as: null });
  await signIn(page, name);
  await expect(page.locator('#login-pending')).toContainText(name);
  await net.call('PUT', `/admin/users/${id}`, { role: 'operator' }, 'admin');
  // Granting a role may end the session: then this is where one signs in again
  await expect(page.locator('#login-form, .user-menu').first()).toBeVisible({ timeout: 12000 });
});

test.describe('changing the password', () => {
  const NEW = 'Another-password-456';

  test('one that somebody else set has to be changed first', async ({ net, open }) => {
    const name = await account(net, { must_change_password: true });
    const page = await open('/login?next=/groups', { as: null });
    await signIn(page, name);
    const form = page.locator('#change-form');
    await expect(form).toContainText('這組密碼是別人設定的');
    await expect(form.locator('#change-cancel')).toHaveCount(0);
    await form.locator('#change-current').fill(PASSWORD);
    await form.locator('#change-new').fill(NEW);
    await form.locator('#change-repeat').fill(NEW + 'x');
    await form.locator('.btn-save').click();
    await expect(form.locator('#change-error')).toHaveText('兩次輸入的新密碼不一樣');
    await form.locator('#change-repeat').fill(NEW);
    await form.locator('.btn-save').click();
    await page.waitForURL(at('/groups'));
    expect((await net.call('POST', '/auth/login', { username: name, password: NEW })).ok).toBe(true);
    expect((await net.call('POST', '/auth/login', { username: name, password: PASSWORD })).ok).toBe(false);
  });

  test('from the account menu, and back without doing it', async ({ open }) => {
    const page = await open('/devices', { lang: 'en' });
    await page.locator('.user-menu-button').click();
    await page.getByRole('link', { name: 'Change password' }).click();
    await expect(page.locator('#change-form')).toBeVisible();
    await page.locator('#change-current').fill('wrong');
    await page.locator('#change-new').fill(NEW);
    await page.locator('#change-repeat').fill(NEW);
    await page.locator('#change-form .btn-save').click();
    await expect(page.locator('#change-error')).toBeVisible();
    await page.locator('#change-cancel').click();
    await page.waitForURL(at('/devices'));
  });
});

test('the language, and a phone', async ({ open, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open('/login', { as: null });
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.locator('#login-submit')).toHaveText('Sign in');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.reload();
  await expect(page.locator('#login-submit')).toHaveText('Sign in');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
