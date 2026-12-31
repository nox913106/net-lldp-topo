/* A server for each worker, with the small network of collector.py: `test` from here has
     net       the network itself: net.set('devices', { hostname: 'acc-01' }, { status: 'offline' }), as the collector writes it
     net.runner   root's side of the back office: what mf-topomon-runner does with a job (scripts/mf-topomon.sh), one step at a time
     open      a page of the application, signed in: await open('/devices', { as: 'viewer', lang: 'en', theme: 'light' })
   A test fails when the page reports a mistake of its own. */
const { spawn } = require('child_process');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { test: base, expect } = require('playwright/test');

const ROOT = path.join(__dirname, '../..');
const PYTHON = process.env.PYTHON || 'python3';
const PASSWORD = 'Test-password-123';

const freePort = () => new Promise((yes, no) => {
  const s = net.createServer().once('error', no).listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => yes(port)); });
});

class Runner {
  constructor(dir, requests, backups) { Object.assign(this, { dir, requests, backups }); }

  reset() {
    for (const d of [this.dir, this.requests, this.backups]) fs.rmSync(d, { recursive: true, force: true });
    fs.mkdirSync(path.join(this.dir, 'jobs'), { recursive: true });
    fs.mkdirSync(this.requests, { recursive: true });
    fs.mkdirSync(this.backups);
  }

  /** As root writes: under another name first, so that nobody reads half of it */
  write(name, value) {
    const to = path.join(this.dir, name);
    fs.writeFileSync(to + '.tmp', typeof value === 'string' ? value : JSON.stringify(value));
    fs.renameSync(to + '.tmp', to);
  }

  /** Waits for something to be asked for, and begins with it → the request, and what came with it */
  async take() {
    for (let end = Date.now() + 7000; ; await new Promise(r => setTimeout(r, 50))) {
      const name = fs.readdirSync(this.requests).find(n => n.endsWith('.json') && !n.startsWith('.'));
      if (name) {
        const job = JSON.parse(fs.readFileSync(path.join(this.requests, name), 'utf8')), with_ = path.join(this.requests, `${job.id}.files`);
        const files = fs.existsSync(with_) ? Object.fromEntries(fs.readdirSync(with_).map(n => [n, fs.readFileSync(path.join(with_, n), 'utf8')])) : {};
        this.write(`jobs/${job.id}.json`, { ...job, state: 'running', started_at: new Date().toISOString() });
        fs.rmSync(path.join(this.requests, name));
        fs.rmSync(with_, { recursive: true, force: true });
        return { ...job, files };
      }
      if (Date.now() > end) throw new Error('nobody asked for a job');
    }
  }

  log(job, text) { fs.appendFileSync(path.join(this.dir, 'jobs', `${job.id}.log`), text + '\n'); }

  finish({ files: _, ...job }, summary, state = 'ok') {
    this.write(`jobs/${job.id}.json`, { ...job, state, summary, started_at: new Date().toISOString(), finished_at: new Date().toISOString() });
  }

  backup(name, bytes = 1000, { trigger = 'manual', by = 'admin' } = {}) {
    fs.writeFileSync(path.join(this.backups, name), 'x'.repeat(bytes));
    const list = path.join(this.dir, 'backups.json'), had = fs.existsSync(list) ? JSON.parse(fs.readFileSync(list, 'utf8')) : {};
    this.write('backups.json', { ...had, [name]: { trigger, by } });
  }
}

class Server {
  async start() {
    this.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'topomon-ui-'));
    this.log = path.join(this.dir, 'server.log');
    fs.mkdirSync(path.join(this.dir, 'data'));
    const [runner, backups] = ['runner', 'backups'].map(n => path.join(this.dir, n));
    this.runner = new Runner(runner, path.join(this.dir, 'data/requests'), backups);
    this.runner.reset();
    this.env = { ...process.env, APP_RUNNER_DIR: runner, APP_BACKUP_DIR: backups, TZ: 'Asia/Taipei', DATABASE_URL: `sqlite+aiosqlite:///${this.dir}/app.db`, APP_DATA_DIR: path.join(this.dir, 'data'), APP_SECRET_KEY: '0'.repeat(64), PYTHONDONTWRITEBYTECODE: '1' };
    [this.port, this.other] = [await freePort(), await freePort()];
    this.url = `http://127.0.0.1:${this.port}`;
    this.collector = this.run([path.join(__dirname, 'collector.py'), String(this.other)]);
    await this.until(() => this.ask({ do: 'loud' }));
    await this.startApp();
  }

  run(args) {
    const out = fs.openSync(this.log, 'a');
    return spawn(PYTHON, args, { cwd: ROOT, env: this.env, stdio: ['ignore', out, out] });
  }

  async startApp() {
    this.app = this.run(['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', String(this.port)]);
    await this.until(async () => { if (!(await fetch(this.url + '/health')).ok) throw new Error('not yet'); });
  }

  async stopApp() { await this.end(this.app); }

  end(p) {
    return new Promise(done => {
      if (!p || p.exitCode !== null) return done();
      p.once('exit', done);
      p.kill('SIGTERM');
    });
  }

  async stop() {
    await Promise.all([this.end(this.app), this.end(this.collector)]);
    fs.rmSync(this.dir, { recursive: true, force: true });
  }

  async until(work) {
    const end = Date.now() + 25000;
    for (;;) {
      try { return await work(); } catch (e) {
        if (Date.now() > end) throw new Error(`the server did not start: ${e}\n${fs.readFileSync(this.log, 'utf8')}`);
        await new Promise(r => setTimeout(r, 100));
      }
    }
  }

  async ask(body) {
    const answer = await fetch(`http://127.0.0.1:${this.other}/`, { method: 'POST', body: JSON.stringify(body) });
    const data = await answer.json();
    if (!answer.ok) throw new Error(data.error);
    return data;
  }

  // -- what a test does to the network
  reset() { this.runner.reset(); return this.ask({ do: 'reset' }); }
  set(table, where, values) { return this.ask({ do: 'set', table, where, values }); }
  async add(table, values) { return (await this.ask({ do: 'add', table, values })).id; }
  delete(table, where) { return this.ask({ do: 'delete', table, where }); }
  async get(table, where = {}) { return (await this.ask({ do: 'get', table, where })).rows; }

  /** The cookie of an account, once per worker */
  async cookie(user) {
    this.cookies ??= {};
    this.cookies[user] ??= await this.login(user);
    return this.cookies[user];
  }

  async login(username, password = PASSWORD) {
    const answer = await this.call('POST', '/auth/login', { username, password });
    if (!answer.ok) throw new Error(await answer.text());
    const [name, value] = answer.headers.getSetCookie()[0].split(';')[0].split('=');
    return { name, value, url: this.url };
  }

  /** A request without a browser; as: the account that makes it */
  async call(method, where, body, as) {
    const headers = { 'Content-Type': 'application/json', 'X-Requested-With': 'tests' };
    if (as) { const c = await this.cookie(as); headers.Cookie = `${c.name}=${c.value}`; }
    return fetch(`${this.url}/api/v1${where}`, { method, headers, body: body && JSON.stringify(body) });
  }
}

const test = base.extend({
  server: [async ({}, use) => {
    const s = new Server();
    try { await s.start(); await use(s); } finally { await s.stop(); }
  }, { scope: 'worker' }],

  net: async ({ server }, use) => { await server.reset(); await use(server); },

  open: async ({ net: server, context, page }, use) => {
    const wrong = [];
    context.on('weberror', e => wrong.push(String(e.error()?.stack || e.error())));
    page.on('dialog', d => { wrong.push('alert: ' + d.message()); d.dismiss().catch(() => {}); });
    await use(async (where, { as = 'admin', lang = 'zh-TW', theme = 'dark', on = page, store = {} } = {}) => {
      if (as) await context.addCookies([await server.cookie(as)]);
      await on.addInitScript(s => { for (const [k, v] of Object.entries(s)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); }, { language: lang, theme, ...store });
      await on.goto(server.url + where);
      return on;
    });
    expect(wrong, 'mistakes on the page').toEqual([]);
  },
});

module.exports = { test, expect, PASSWORD };
