// Daily summary test: players, peak, new players, TPS, backups and uptime, kept across a console
// restart; the post, the fresh start after it, and the automatic post at the set time.
'use strict';
process.env.MCD_NO_SELFUPDATE = process.env.MCD_NO_SELFUPDATE || '1';   // test copies never update themselves from the real GitHub
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const { spawn, execSync } = require('child_process');
const SRC = path.resolve(__dirname, '..'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mcsum-'));
const APP = path.join(TMP, 'app'), SRV = path.join(TMP, 'srv'), PORT = 19600 + Math.floor(Math.random() * 90);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, bad = 0; const check = (name, cond, extra = '') => { cond ? ok++ : bad++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); };
(async () => {
  execSync(`cp -r "${SRC}/." "${APP}"`); fs.rmSync(path.join(APP, 'data'), { recursive: true, force: true }); fs.mkdirSync(path.join(APP, 'data'));
  fs.mkdirSync(path.join(SRV, 'world', 'region'), { recursive: true }); fs.writeFileSync(path.join(SRV, 'world', 'level.dat'), 'l'); fs.writeFileSync(path.join(SRV, 'world', 'region', 'r.0.0.mca'), 'm');
  fs.writeFileSync(path.join(SRV, 'server.properties'), 'motd=All The Mods 10 - 8.8\nmax-players=20\n'); fs.writeFileSync(path.join(SRV, 'startserver.bat'), 'set NEOFORGE_VERSION=21.1.268\n');
  const msgs = []; const mock = http.createServer((q, s) => { let t = ''; q.on('data', d => t += d); q.on('end', () => { msgs.push(JSON.parse(t)); s.end(JSON.stringify({ status: 200, json: null })); }); }).listen(0);
  fs.writeFileSync(path.join(APP, 'data', 'config.json'), JSON.stringify({ port: PORT, sessions: {}, discord: { webhook: 'https://discord.com/api/webhooks/1/alerts', liveStatus: false, events: {} }, summary: { enabled: false, time: '09:00' },
    servers: [{ id: 'atm', name: 'All the Mods 10', packName: 'ATM10', dir: SRV, customCmd: `node "${path.join(SRC, 'test', 'fakemc.js')}"`, autoRestart: false, autoStart: true, backup: { everyHours: 0, keep: 3 } }] }));
  const env = { ...process.env, MCD_DISCORD_MOCK: `http://127.0.0.1:${mock.address().port}` };
  let app = spawn('node', ['server.js'], { cwd: APP, env }); let out = ''; const grab = a => { a.stdout.on('data', d => out += d); a.stderr.on('data', d => out += d); }; grab(app);
  let cookie = '';
  const api = async (m, u, b) => { const r = await fetch(`http://127.0.0.1:${PORT}${u}`, { method: m, headers: { cookie, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return r.json(); };
  const summaries = () => msgs.filter(m => (m.body.embeds || []).some(e => /Daily summary/.test(e.title)));
  const field = (e, n) => (e.fields.find(f => f.name === n) || {}).value || '';
  try {
    await sleep(1500); await api('POST', '/api/setup', { password: 'secret123' }); await sleep(4000);   // starts by itself (autoStart)
    await api('POST', '/api/servers/atm/command', { cmd: 'join Steve' }); await api('POST', '/api/servers/atm/command', { cmd: 'join Alex' });
    await api('POST', '/api/servers/atm/command', { cmd: 'lag 9' }); await sleep(25000);
    await api('POST', '/api/servers/atm/command', { cmd: 'lag 20' }); await sleep(42000);
    await api('POST', '/api/servers/atm/command', { cmd: 'leave Alex' }); await api('POST', '/api/servers/atm/backups');
    // restart the console in the middle of the day: the numbers must survive
    app.kill('SIGTERM'); await new Promise(r => app.on('exit', r)); await sleep(500);
    app = spawn('node', ['server.js'], { cwd: APP, env }); grab(app); await sleep(6000);
    const so = await api('GET', '/api/summary');
    check('numbers survive a console restart', so.servers && so.servers[0].players.length === 2, JSON.stringify(so).slice(0, 300));
    await api('POST', '/api/summary/send'); await sleep(500);
    const e = summaries()[0] && summaries()[0].body.embeds[0];
    check('a summary is posted for the server', e && /Daily summary - All the Mods 10/.test(e.title), JSON.stringify(e).slice(0, 300));
    check('players with their play time, the peak and new players', /2 played/.test(field(e, 'Players')) && /- (Steve|Alex): 1m/.test(field(e, 'Players')) && /peak 2 online/.test(field(e, 'Players')) && /New: (Steve, Alex|Alex, Steve)/.test(field(e, 'Players')), field(e, 'Players'));
    check('performance shows the lag (lowest TPS 9)', /lowest 9\.0/.test(field(e, 'Performance')), field(e, 'Performance'));
    check('backups: 1 made and checked', /1 made/.test(field(e, 'Backups')) && /checked ✅/.test(field(e, 'Backups')), field(e, 'Backups'));
    check('uptime, disk and modpack version are there', /% online/.test(field(e, 'Uptime')) && /GB free/.test(field(e, 'Disk')) && /ATM10 8\.8/.test(field(e, 'Modpack')), JSON.stringify(e.fields.map(f => f.name)));
    check('yellow because of the lag, not red', e.color === 0xfee75c, e.color);
    await sleep(1000); await api('POST', '/api/summary/send'); await sleep(500);
    const e2 = summaries()[1] && summaries()[1].body.embeds[0];
    check('after posting, the numbers start fresh', e2 && /Nobody played/.test(field(e2, 'Players')) && /None made/.test(field(e2, 'Backups')), JSON.stringify(e2 && e2.fields));
    // automatic post at the set time
    const now = new Date(), hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const cfgFile = path.join(APP, 'data', 'config.json');
    let r = await api('PUT', '/api/settings', { summary: { enabled: true, time: '25:99' } });
    check('a bad time is refused', /Pick a time/.test(r.error || ''), JSON.stringify(r));
    app.kill('SIGTERM'); await new Promise(x => app.on('exit', x));
    const c = JSON.parse(fs.readFileSync(cfgFile, 'utf8')); c.summary = { enabled: true, time: hhmm, lastSent: null }; fs.writeFileSync(cfgFile, JSON.stringify(c));
    const before = summaries().length; app = spawn('node', ['server.js'], { cwd: APP, env }); grab(app); await sleep(36000);
    check('posts by itself at the set time', summaries().length === before + 1, `${before} -> ${summaries().length}`);
    await sleep(32000);
    check('and only once that day', summaries().length === before + 1, `${summaries().length}`);
    check('nothing crashed', !/TypeError|ReferenceError|SyntaxError/.test(out), out.slice(-1500));
  } finally {
    app.kill(); mock.close(); try { execSync(`pkill -f "${path.join(SRC, 'test', 'fakemc.js')}"`); } catch {}
    await sleep(700); fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    console.log(`\n${ok} passed, ${bad} failed`); if (bad) console.log(out.slice(-2000)); process.exit(bad ? 1 : 0);
  }
})();
