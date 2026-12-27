// End-to-end test: runs the console against the pretend server with a pretend Discord.
// Usage: node test/integration.js <crash-report-file>
'use strict';
process.env.MCD_NO_SELFUPDATE = process.env.MCD_NO_SELFUPDATE || '1';   // test copies never update themselves from the real GitHub
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const { spawn, execSync } = require('child_process');
const SRC = path.resolve(__dirname, '..'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mcd-'));
const APP = path.join(TMP, 'app'), SRV = path.join(TMP, 'server'), PORT = 18800 + Math.floor(Math.random() * 100);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, bad = 0; const check = (name, cond, extra = '') => { cond ? ok++ : bad++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); };

(async () => {
  execSync(`cp -r "${SRC}/." "${APP}"`); fs.rmSync(path.join(APP, 'data'), { recursive: true, force: true });
  fs.mkdirSync(path.join(SRV, 'mods'), { recursive: true }); fs.mkdirSync(path.join(SRV, 'world'));
  fs.writeFileSync(path.join(SRV, 'world', 'level.dat'), 'x'); fs.writeFileSync(path.join(SRV, 'mods', 'polyeng-0.4.1.jar'), 'jar');
  fs.writeFileSync(path.join(SRV, 'startserver.bat'), 'set NEOFORGE_VERSION=21.1.268\n'); fs.writeFileSync(path.join(SRV, 'server.properties'), 'motd=All The Mods 10 - 8.8\nmax-players=20\nserver-port=25565\n');
  fs.mkdirSync(path.join(SRV, 'ATM10-ServerCheck')); fs.writeFileSync(path.join(SRV, 'ATM10-ServerCheck', 'status-message-id.txt'), '111222333\n');
  // pretend Discord
  const msgs = []; let nextId = 500;
  const mock = http.createServer((q, r) => { let t = ''; q.on('data', d => t += d); q.on('end', () => {
    const m = JSON.parse(t); msgs.push(m);
    const edit404 = m.method === 'PATCH' && m.url.endsWith('/111222333');   // the old ServerCheck message was deleted
    r.end(JSON.stringify(edit404 ? { status: 404 } : { status: 200, json: m.url.includes('wait=true') ? { id: String(nextId++) } : null }));
  }); }).listen(0);
  const hook = n => `https://discord.com/api/webhooks/123/${n}`;
  fs.mkdirSync(path.join(APP, 'data'), { recursive: true });
  fs.writeFileSync(path.join(APP, 'data', 'config.json'), JSON.stringify({ port: PORT, servers: [{ id: 'aaa', name: 'All the Mods 10', dir: SRV, customCmd: `node "${path.join(SRC, 'test', 'fakemc.js')}"`, ramGB: 12, autoRestart: false, dailyRestart: '', packName: 'ATM10', backup: { everyHours: 0, keep: 3 } }],
    discord: { webhook: hook('alerts'), statusWebhook: hook('status'), address: 'bloom.playit.plus', liveStatus: true, events: {} }, sessions: {} }));
  const app = spawn('node', ['server.js'], { cwd: APP, env: { ...process.env, MCD_DISCORD_MOCK: `http://127.0.0.1:${mock.address().port}`, FAKE_CRASH: process.argv[2] || path.join(__dirname, "fixtures", "crash-leftover-addon.txt") } });
  let out = ''; app.stdout.on('data', d => out += d); app.stderr.on('data', d => out += d);
  await sleep(1500);
  let cookie = '';
  const api = async (method, url, data) => { const r = await fetch(`http://127.0.0.1:${PORT}${url}`, { method, headers: { 'content-type': 'application/json', cookie }, body: data ? JSON.stringify(data) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return r.json(); };
  const since = () => msgs.length; const after = n => msgs.slice(n);
  const titles = list => list.flatMap(m => (m.body?.embeds || []).map(e => e.title));
  try {
    await api('POST', '/api/setup', { password: 'secret123' });
    await sleep(4000); // first status push
    check('old ServerCheck status message reused, then reposted after 404', msgs.some(m => m.method === 'PATCH' && m.url.endsWith('/111222333')) && msgs.some(m => m.url.includes('status?wait=true')), JSON.stringify(msgs.map(m => m.method + ' ' + m.url)));
    check('offline status shown', titles(msgs).some(t => /OFFLINE/.test(t)), titles(msgs).join(' | '));
    let n = since(); await api('POST', '/api/servers/aaa/start'); await sleep(7000);
    const t1 = titles(after(n));
    check('UP alert posted', t1.some(t => /Server is UP - All the Mods 10/.test(t)), t1.join(' | '));
    check('status edited to ONLINE', after(n).some(m => m.method === 'PATCH' && /ONLINE/.test(m.body.embeds[0].title)), t1.join(' | '));
    const st = after(n).filter(m => m.method === 'PATCH').pop()?.body.embeds[0];
    check('status shows modpack + Minecraft version', st && st.fields.some(f => f.name === 'Modpack' && f.value === 'ATM10 8.8') && st.fields.some(f => f.name === 'Minecraft' && f.value === '1.21.1'), JSON.stringify(st?.fields));
    n = since(); await api('POST', '/api/servers/aaa/command', { cmd: 'join Steve' }); await sleep(6500);
    const t2 = titles(after(n));
    check('join alert', t2.includes('📥 Steve joined'), t2.join(' | '));
    check('status lists Steve', after(n).some(m => m.method === 'PATCH' && JSON.stringify(m.body).includes('- Steve')), '');
    n = since(); await api('POST', '/api/servers/aaa/command', { cmd: 'lag 9' }); await sleep(80000);
    check('lag alert after ~1 minute of low TPS', titles(after(n)).some(t => /Server is lagging/.test(t)), titles(after(n)).join(' | '));
    n = since(); await api('POST', '/api/servers/aaa/command', { cmd: 'crash' }); await sleep(6500);
    const crashMsg = after(n).find(m => (m.body?.embeds || []).some(e => /Server crashed/.test(e.title)));
    check('crash alert explains the cause', crashMsg && /polyeng needs "polymorph"/.test(crashMsg.body.embeds[0].description), JSON.stringify(crashMsg?.body));
    const pr = await api('GET', '/api/servers/aaa/problems');
    const fix = pr.lastCrash?.items.find(i => i.action);
    check('problems API offers "Disable polyeng"', fix && fix.action.file === 'polyeng-0.4.1.jar', JSON.stringify(pr).slice(0, 300));
    await api('POST', '/api/servers/aaa/disable-mod', { file: 'polyeng-0.4.1.jar' });
    check('mod moved to mods-disabled', fs.existsSync(path.join(SRV, 'mods-disabled', 'polyeng-0.4.1.jar')) && !fs.existsSync(path.join(SRV, 'mods', 'polyeng-0.4.1.jar')));
    const h = await api('GET', '/api/health');
    check('health reports disk space', h.servers[0].disk && h.servers[0].disk.free > 0, JSON.stringify(h).slice(0, 200));
  } finally {
    app.kill(); mock.close(); await sleep(700); fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    console.log(`\n${ok} passed, ${bad} failed`); if (bad) console.log('--- console output ---\n' + out.slice(-3000));
    process.exit(bad ? 1 : 0);
  }
})();
