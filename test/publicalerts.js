// Public alerts channel test: players get up/down, daily summary and friendly crash messages;
// admin-only things (crash details, backups, disk) stay in the admin channel.
'use strict';
process.env.MCD_NO_SELFUPDATE = process.env.MCD_NO_SELFUPDATE || '1';   // test copies never update themselves from the real GitHub
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const { spawn, execSync } = require('child_process');
const SRC = path.resolve(__dirname, '..'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mcpub-'));
const APP = path.join(TMP, 'app'), SRV = path.join(TMP, 'srv'), PORT = 19960 + Math.floor(Math.random() * 30);
const ADMIN = 'https://discord.com/api/webhooks/1/admin', PUB = 'https://discord.com/api/webhooks/2/public';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, bad = 0; const check = (name, cond, extra = '') => { cond ? ok++ : bad++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); };
(async () => {
  execSync(`cp -r "${SRC}/." "${APP}"`); fs.rmSync(path.join(APP, 'data'), { recursive: true, force: true }); fs.mkdirSync(path.join(APP, 'data'));
  fs.mkdirSync(path.join(SRV, 'world'), { recursive: true }); fs.writeFileSync(path.join(SRV, 'world', 'level.dat'), 'l');
  fs.writeFileSync(path.join(SRV, 'server.properties'), 'motd=All The Mods 10 - 8.8\n');
  const msgs = []; const mock = http.createServer((q, s) => { let t = ''; q.on('data', d => t += d); q.on('end', () => { msgs.push(JSON.parse(t)); s.end(JSON.stringify({ status: 200, json: null })); }); }).listen(0);
  fs.writeFileSync(path.join(APP, 'data', 'config.json'), JSON.stringify({ port: PORT, sessions: {}, discord: { webhook: ADMIN, address: 'mc.example.com', liveStatus: false },
    servers: [{ id: 'atm', name: 'ATM10', dir: SRV, customCmd: `node "${path.join(SRC, 'test', 'fakemc.js')}"`, autoRestart: true, backup: { everyHours: 0, keep: 2 } }] }));
  const app = spawn('node', ['server.js'], { cwd: APP, env: { ...process.env, MCD_DISCORD_MOCK: `http://127.0.0.1:${mock.address().port}` } });
  let out = ''; app.stdout.on('data', d => out += d); app.stderr.on('data', d => out += d);
  let cookie = '';
  const api = async (m, u, b) => { const r = await fetch(`http://127.0.0.1:${PORT}${u}`, { method: m, headers: { cookie, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return r.json(); };
  const to = u => msgs.filter(m => m.url.startsWith(u)).flatMap(m => (m.body.embeds || []).map(e => ({ ...e, user: m.body.username })));
  const state = async () => (await api('GET', '/api/servers')).servers[0].status.state;
  const waitState = async (w, ms = 20000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await state() === w) return true; await sleep(300); } return false; };
  try {
    await sleep(1500); await api('POST', '/api/setup', { password: 'secret123' });
    const events = { start: true, stop: true, crash: true, join: true, leave: true, backup: true, daily: true, lag: true, disk: true, update: true, signup: true, sleep: true };
    let r = await api('PUT', '/api/settings', { discord: { webhook: ADMIN, publicWebhook: 'https://example.com/not-discord', events } });
    check('a public webhook that isn\'t Discord is refused', /not a Discord webhook/.test(r.error || ''), JSON.stringify(r));
    await api('PUT', '/api/settings', { discord: { webhook: ADMIN, publicWebhook: PUB, publicEvents: { start: true, stop: true, crash: true, daily: true, sleep: true, summary: true }, events, address: 'mc.example.com' } });
    await api('POST', '/api/servers/atm/start'); await waitState('running'); await sleep(800);
    check('"server is up" goes to both channels', to(ADMIN).some(e => /Server is UP/.test(e.title)) && to(PUB).some(e => /Server is UP/.test(e.title) && /mc\.example\.com/.test(e.description)), JSON.stringify(to(PUB)));
    await api('POST', '/api/servers/atm/command', { cmd: 'join Steve' }); await api('POST', '/api/servers/atm/backups'); await sleep(1500);
    check('joins and backups stay out of the public channel', to(ADMIN).some(e => /joined/.test(e.title)) && !to(PUB).some(e => /joined|Backup/.test(e.title)), JSON.stringify(to(PUB).map(e => e.title)));
    await api('POST', '/api/servers/atm/command', { cmd: 'crash' }); await sleep(2500);
    const pc = to(PUB).find(e => /DOWN/.test(e.title)), ac = to(ADMIN).find(e => /crashed/i.test(e.title));
    check('a crash: players get a friendly note without the details', pc && /restarting by itself/.test(pc.description) && !/Why|Fix|Exit code/.test(pc.description), JSON.stringify(pc));
    check('...admins still get the crash details', ac && /Why|Exit code/.test(ac.description), JSON.stringify(ac));
    await waitState('running', 30000);
    await api('POST', '/api/summary/send'); await sleep(800);
    const ps = to(PUB).find(e => /Daily summary/.test(e.title)), as = to(ADMIN).find(e => /Daily summary/.test(e.title));
    check('the daily summary goes to both', ps && as);
    check('...the public one leaves out disk space and backups', ps && !ps.fields.some(f => ['Disk', 'Backups'].includes(f.name)) && ps.fields.some(f => f.name === 'Players') && as.fields.some(f => f.name === 'Backups'), JSON.stringify(ps && ps.fields.map(f => f.name)));
    await api('PUT', '/api/settings', { discord: { publicEvents: { start: false, stop: false, crash: true, daily: true, sleep: true, summary: true } } });
    const before = to(PUB).length; await api('POST', '/api/servers/atm/stop'); await waitState('stopped'); await sleep(800);
    check('public alerts can be switched off one by one', to(PUB).length === before && to(ADMIN).some(e => /stopped/i.test(e.title)), JSON.stringify(to(PUB).slice(before)));
    check('the other settings are kept when only some are saved', (await api('GET', '/api/settings')).discord.publicWebhook === PUB);
    check('nothing crashed', !/TypeError|ReferenceError|SyntaxError/.test(out), out.slice(-1500));
  } finally {
    app.kill(); mock.close(); try { execSync(`pkill -f "${path.join(SRC, 'test', 'fakemc.js')}"`); } catch {}
    await sleep(700); fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    console.log(`\n${ok} passed, ${bad} failed`); if (bad) console.log(out.slice(-2500)); process.exit(bad ? 1 : 0);
  }
})();
