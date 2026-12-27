// Self-restart test: crash the console while a server runs, and check the restarted console
// takes the server back, tells Discord, and gives up after 4 crashes in 10 minutes.
'use strict';
process.env.MCD_NO_SELFUPDATE = process.env.MCD_NO_SELFUPDATE || '1';   // test copies never update themselves from the real GitHub
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const { spawn, execSync } = require('child_process');
const { alive } = require('../lib/runstate');
const SRC = path.resolve(__dirname, '..'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mcsr-'));
const APP = path.join(TMP, 'app'), SRV = path.join(TMP, 'srv'), PORT = 19100 + Math.floor(Math.random() * 90);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const KEEPER = process.env.MCD_NO_KEEPER !== '1';   // servers in keepers keep running; without, they're stopped and started again
console.log(KEEPER ? '(servers run in keepers)' : '(old style: servers are children of the console)');
let ok = 0, bad = 0; const check = (name, cond, extra = '') => { cond ? ok++ : bad++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); };

(async () => {
  execSync(`cp -r "${SRC}/." "${APP}"`); fs.rmSync(path.join(APP, 'data'), { recursive: true, force: true }); fs.mkdirSync(path.join(APP, 'data'));
  fs.mkdirSync(path.join(SRV, 'world'), { recursive: true }); fs.writeFileSync(path.join(SRV, 'server.properties'), 'motd=x\n');
  const msgs = []; const mock = http.createServer((q, s) => { let t = ''; q.on('data', d => t += d); q.on('end', () => { msgs.push(JSON.parse(t)); s.end(JSON.stringify({ status: 200, json: null })); }); }).listen(0);
  fs.writeFileSync(path.join(APP, 'data', 'config.json'), JSON.stringify({ port: PORT, sessions: {}, discord: { webhook: 'https://discord.com/api/webhooks/1/alerts', liveStatus: false },
    servers: [{ id: 'aaa', name: 'ATM10', dir: SRV, customCmd: `node "${path.join(SRC, 'test', 'fakemc.js')}"`, autoRestart: false, backup: { everyHours: 0, keep: 2 } }] }));
  // the same loop as "Start Server Console.bat"
  const runs = []; let exitCodes = [];
  const env = { ...process.env, MCD_TEST_HOOKS: '1', MCD_DISCORD_MOCK: `http://127.0.0.1:${mock.address().port}` };
  let current = null, loopDone;
  const loopEnded = new Promise(r => loopDone = r);
  (async function loop(restarted) {
    for (;;) {
      const p = spawn('node', ['server.js', ...(restarted ? ['--restarted'] : [])], { cwd: APP, env, stdio: ['ignore', 'pipe', 'pipe'] }); current = p; runs.push(p);
      p.stdout.on('data', () => {}); p.stderr.on('data', () => {});
      const code = await new Promise(r => p.on('exit', c => r(c)));
      exitCodes.push(code); if (code === 0 || code === 3) return loopDone(code);
      await sleep(1000); restarted = true;
    }
  })(false);
  const titles = () => msgs.flatMap(m => (m.body.embeds || []).map(e => `${e.title} :: ${e.description}`));
  let cookie = '';
  const api = async (m, u, b) => { const r = await fetch(`http://127.0.0.1:${PORT}${u}`, { method: m, headers: { cookie, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return r.json().catch(() => ({})); };
  const waitFor = async (fn, ms = 20000) => { const end = Date.now() + ms; while (Date.now() < end) { try { if (await fn()) return true; } catch {} await sleep(500); } return false; };
  const running = async () => (await api('GET', '/api/servers')).servers?.[0]?.status?.state === 'running';
  const serverPid = () => { try { return JSON.parse(fs.readFileSync(path.join(APP, 'data', 'run-state.json'), 'utf8')).children.aaa?.pid; } catch { return null; } };
  try {
    await sleep(1500); await api('POST', '/api/setup', { password: 'secret123' });
    await api('POST', '/api/servers/aaa/start');
    check('server starts', await waitFor(running));
    const pid1 = serverPid();
    await api('POST', '/api/_test/crash');
    check('console crashed (exit code 1)', await waitFor(() => exitCodes[0] === 1, 5000), JSON.stringify(exitCodes));
    check('the server kept running without the console', alive(pid1));
    if (KEEPER) {
      check('restarted console reconnects to the same server (no restart)', await waitFor(async () => (await running()) && serverPid() === pid1, 30000), `${serverPid()} vs ${pid1}`);
      const log = await api('GET', '/api/servers'); 
      check('the server is still controllable after reconnecting', (await api('POST', '/api/servers/aaa/command', { cmd: 'list' })).ok === true && alive(pid1));
    } else {
      check('restarted console takes the server back and starts it again', await waitFor(async () => (await running()) && serverPid() && serverPid() !== pid1, 30000));
      check('the orphaned copy was stopped', !alive(pid1));
    }
    await waitFor(() => titles().some(t => /Server Console restarted after a crash/.test(t)), 5000);
    const t = titles().find(t => /Server Console restarted after a crash/.test(t)) || '';
    check('Discord is told, with the error and the server', /Test crash/.test(t) && (KEEPER ? /Kept running: ATM10/ : /Servers restarted: ATM10/).test(t), titles().join(' | '));
    const act = await api('GET', '/api/activity');
    check('activity log notes the self-restart', (act.items || []).some(a => /restarted itself/.test(a.action)), JSON.stringify(act).slice(0, 300));
    for (let i = 0; i < 3; i++) { await waitFor(running, 30000); await api('POST', '/api/_test/crash'); await waitFor(() => exitCodes.length >= i + 2, 5000); }
    const code = await Promise.race([loopEnded, sleep(30000).then(() => 'timeout')]);
    check('gives up after 4 crashes in 10 minutes (exit code 3)', code === 3, `${code} ${JSON.stringify(exitCodes)}`);
    check('Discord is told it stopped trying', titles().some(t => /Server Console keeps crashing/.test(t)), titles().join(' | '));
    const last = serverPid() || pid1;
    check('after giving up, no server is left running behind the console', await waitFor(() => !alive(last) && !alive(pid1), 30000));
  } finally {
    for (const p of runs) { try { p.kill('SIGKILL'); } catch {} }
    try { execSync(`pkill -f "${path.join(SRC, 'test', 'fakemc.js')}"`); } catch {}
    mock.close(); await sleep(700); fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    console.log(`\n${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
  }
})();
