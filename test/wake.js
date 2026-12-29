// Scheduled wake-ups: while asleep, the server is started every N hours and falls asleep again
// on its own; these wake-ups don't post in Discord, but a player waking it still does.
'use strict';
process.env.MCD_NO_SELFUPDATE = process.env.MCD_NO_SELFUPDATE || '1';   // test copies never update themselves from the real GitHub
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), net = require('net');
const { spawn, execSync } = require('child_process');
const { _proto: P } = require('../lib/sleeper');
const SRC = path.resolve(__dirname, '..'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mcwake-'));
const APP = path.join(TMP, 'app'), SRV = path.join(TMP, 'srv'), PORT = 19960 + Math.floor(Math.random() * 30), MCPORT = 26100 + Math.floor(Math.random() * 300);
const UNIT = 2000;   // one "minute"; one "hour" is 60 of them, so 0.05 hours is 6 seconds
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, bad = 0; const check = (name, cond, extra = '') => { cond ? ok++ : bad++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); };
function join(name) {      // a player trying to join while it sleeps
  return new Promise((ok, fail) => { const s = net.connect(MCPORT, '127.0.0.1'); s.on('error', fail); s.on('connect', () => { const port = Buffer.alloc(2); port.writeUInt16BE(MCPORT); s.write(P.packet(0, P.varInt(767), P.str('localhost'), port, P.varInt(2))); s.write(P.packet(0, P.str(name), Buffer.alloc(16))); }); s.on('data', () => { s.end(); ok(); }); setTimeout(() => { s.destroy(); ok(); }, 3000); });
}
(async () => {
  execSync(`cp -r "${SRC}/." "${APP}"`); fs.rmSync(path.join(APP, 'data'), { recursive: true, force: true }); fs.mkdirSync(path.join(APP, 'data'));
  fs.mkdirSync(SRV); fs.writeFileSync(path.join(SRV, 'server.properties'), `motd=x\nserver-port=${MCPORT}\n`);
  const msgs = []; const mock = http.createServer((q, s) => { let t = ''; q.on('data', d => t += d); q.on('end', () => { msgs.push(JSON.parse(t)); s.end(JSON.stringify({ status: 200, json: null })); }); }).listen(0);
  fs.writeFileSync(path.join(APP, 'data', 'config.json'), JSON.stringify({ port: PORT, sessions: {}, discord: { webhook: 'https://discord.com/api/webhooks/1/x', liveStatus: false, events: {} },
    servers: [{ id: 'atm', name: 'ATM10', dir: SRV, customCmd: `node "${path.join(SRC, 'test', 'fakemc.js')}"`, autoRestart: false, backup: { everyHours: 0, keep: 2 }, idle: { sleep: true, sleepMinutes: 2, wakeEveryHours: 0.05 } }] }));
  const app = spawn('node', ['server.js'], { cwd: APP, env: { ...process.env, MCD_IDLE_UNIT_MS: String(UNIT), MCD_DISCORD_MOCK: `http://127.0.0.1:${mock.address().port}` } });
  let out = ''; app.stdout.on('data', d => out += d); app.stderr.on('data', d => out += d);
  let cookie = '';
  const api = async (m, u, b) => { const r = await fetch(`http://127.0.0.1:${PORT}${u}`, { method: m, headers: { cookie, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return r.json(); };
  const state = async () => (await api('GET', '/api/servers')).servers[0].status.state;
  const waitState = async (w, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (await state() === w) return true; await sleep(300); } return false; };
  const titles = () => msgs.flatMap(m => (m.body.embeds || []).map(e => e.title));
  const count = re => titles().filter(t => re.test(t)).length;
  try {
    await sleep(1500); await api('POST', '/api/setup', { password: 'secret123' });
    await api('POST', '/api/servers/atm/start');
    check('falls asleep when empty', await waitState('sleeping', 20000));
    await sleep(800); const asleepAlerts = count(/is sleeping/), upAlerts = count(/Server is UP/);
    check('wakes up by itself on schedule', await waitState('running', 20000));
    check('...and falls asleep again on its own', await waitState('sleeping', 20000));
    await sleep(800);
    check('scheduled wake-ups don\'t post in Discord', count(/is sleeping/) === asleepAlerts && count(/Server is UP/) === upAlerts && count(/waking up/) === 0, titles().join(' | '));
    check('the activity log shows them', (await api('GET', '/api/activity')).items.some(a => a.who === 'scheduled wake-up' && a.action === 'wake server'));
    await join('Steve'); await waitState('running', 15000); await sleep(800);
    check('a player waking it still posts in Discord as before', count(/waking up/) === 1, titles().join(' | '));
    const r = await api('PUT', '/api/servers/atm', { idle: { wakeEveryHours: 99 } });
    check('more than 48 hours is refused', /1 to 48 hours/.test(r.error || ''), JSON.stringify(r));
    check('nothing crashed', !/TypeError|ReferenceError|SyntaxError/.test(out), out.slice(-1500));
  } catch (e) { bad++; console.log('FAIL  the test itself stopped: ' + e.stack); } finally {
    app.kill(); mock.close(); try { execSync(`pkill -f "${path.join(SRC, 'test', 'fakemc.js')}"`); } catch {}
    await sleep(700); fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    console.log(`\n${ok} passed, ${bad} failed`); if (bad) console.log(out.slice(-2500)); process.exit(bad ? 1 : 0);
  }
})();
