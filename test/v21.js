// 2.1.0 test: the Discord control panel (buttons and who may press them), skipping backups when
// nobody played, backup copies to a second folder, keeping backups by count/age/type, and
// sharing a log on mclo.gs with IP addresses hidden.
'use strict';
process.env.MCD_NO_SELFUPDATE = process.env.MCD_NO_SELFUPDATE || '1';   // test copies never update themselves from the real GitHub
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const { spawn, execSync } = require('child_process');
const mockDiscord = require('./mockdiscord');
const SRC = path.resolve(__dirname, '..'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mcv21-'));
const APP = path.join(TMP, 'app'), SRV = path.join(TMP, 'srv'), COPY = path.join(TMP, 'second drive'), PORT = 19200 + Math.floor(Math.random() * 90);
const TOKEN = 'MTAxMjM0NTY3ODkwMTIzNDU2.GabcDE.abcdefghijklmnopqrstuvwx', ADMIN = '123456789012345678', PLAYERS = '223456789012345678';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, bad = 0; const check = (name, cond, extra = '') => { cond ? ok++ : bad++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); };
(async () => {
  const dc = await mockDiscord.start({ token: TOKEN });
  let uploaded = null; const mclogs = http.createServer((q, s) => { let t = ''; q.on('data', d => t += d); q.on('end', () => { uploaded = new URLSearchParams(t).get('content'); s.end(JSON.stringify({ success: true, id: 'abc', url: 'https://mclo.gs/abc', raw: 'https://api.mclo.gs/1/raw/abc' })); }); }).listen(0);
  const hooks = []; const hookSrv = http.createServer((q, s) => { let t = ''; q.on('data', d => t += d); q.on('end', () => { hooks.push(JSON.parse(t)); s.end(JSON.stringify({ status: 200, json: null })); }); }).listen(0);
  execSync(`cp -r "${SRC}/." "${APP}"`); fs.rmSync(path.join(APP, 'data'), { recursive: true, force: true }); fs.mkdirSync(path.join(APP, 'data'));
  fs.mkdirSync(path.join(SRV, 'world', 'region'), { recursive: true }); fs.mkdirSync(path.join(SRV, 'logs')); fs.mkdirSync(path.join(SRV, 'crash-reports'));
  fs.writeFileSync(path.join(SRV, 'world', 'level.dat'), 'l'); fs.writeFileSync(path.join(SRV, 'world', 'region', 'r.0.0.mca'), 'm');
  fs.writeFileSync(path.join(SRV, 'server.properties'), 'motd=x\nrcon.password=hunter2\n');
  fs.writeFileSync(path.join(SRV, 'logs', 'latest.log'), '[12:00:00] [Server thread/INFO]: Steve[/203.0.113.5:51234] logged in with entity id 1\nrcon.password=hunter2\nAll good\n');
  fs.writeFileSync(path.join(SRV, 'crash-reports', 'crash-2026.txt'), '---- Minecraft Crash Report ----\nfrom 2001:db8:85a3:0:0:8a2e:370:7334\n');
  fs.writeFileSync(path.join(APP, 'data', 'config.json'), JSON.stringify({ port: PORT, sessions: {}, bot: { token: TOKEN, adminRoleId: ADMIN }, discord: { webhook: 'https://discord.com/api/webhooks/1/x', liveStatus: false, events: {} },
    servers: [{ id: 'atm', name: 'ATM10', dir: SRV, customCmd: `node "${path.join(SRC, 'test', 'fakemc.js')}"`, autoRestart: false, backup: { everyHours: 0, keep: 3, keepUpdates: 2 } }] }));
  const app = spawn('node', ['server.js'], { cwd: APP, env: { ...process.env, MCD_TEST_HOOKS: '1', MCD_DISCORD_API: dc.api, MCD_DISCORD_GATEWAY: dc.gateway, MCD_DISCORD_MOCK: `http://127.0.0.1:${hookSrv.address().port}`, MCD_MCLOGS: `http://127.0.0.1:${mclogs.address().port}/1/log` } });
  let out = ''; app.stdout.on('data', d => out += d); app.stderr.on('data', d => out += d);
  let cookie = '';
  const api = async (m, u, b) => { const r = await fetch(`http://127.0.0.1:${PORT}${u}`, { method: m, headers: { cookie, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return r.json(); };
  const state = async () => (await api('GET', '/api/servers')).servers[0].status.state;
  const waitState = async (w, ms = 20000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await state() === w) return true; await sleep(300); } return false; };
  const said = tok => JSON.stringify(dc.log.filter(e => e.url && e.url.includes(tok)).map(e => e.body));
  const admin = { user: { id: '7', username: 'Ken' }, roles: [ADMIN], permissions: '0' }, friend = { user: { id: '8', username: 'Pal' }, roles: [PLAYERS], permissions: '0' }, stranger = { user: { id: '9', username: 'Nob' }, roles: [], permissions: '0' };
  const BK = path.join(APP, 'data', 'backups', 'atm'), list = () => fs.existsSync(BK) ? fs.readdirSync(BK).filter(f => /\.tar\.gz$/.test(f)).sort() : [];
  try {
    await sleep(3000); await api('POST', '/api/setup', { password: 'secret123' });
    // ---- control panel
    let t = dc.command('panel', {}, stranger); await sleep(1200);
    check('/panel is for admins only', /Only server admins/.test(said(t)), said(t));
    t = dc.command('panel', {}, admin); await sleep(1500);
    const post = dc.log.find(e => e.method === 'POST' && /\/channels\/chan1\/messages$/.test(e.url));
    const ids = post ? post.body.components[0].components.map(c => c.custom_id) : [];
    check('/panel posts a status message with Start / Restart / Stop / Back up buttons', post && post.body.embeds.length === 1 && ids.join() === 'pn:start:atm,pn:restart:atm,pn:stop:atm,pn:backup:atm' && /Control panel posted/.test(said(t)), JSON.stringify(post && post.body).slice(0, 400));
    t = dc.click('pn:start:atm', friend); await sleep(1000);
    check('without a panel role, a friend can\'t press Start', /not allowed to start/.test(said(t)) && await state() === 'stopped', said(t));
    await api('PUT', '/api/settings', { bot: { panelRoleId: PLAYERS } });
    t = dc.click('pn:start:atm', friend); 
    check('with the panel role, a friend can start the server', await waitState('running') && /"type":7/.test(said(t)), said(t));
    t = dc.click('pn:stop:atm', friend); await sleep(1000);
    check('...but not stop it', /Only server admins can stop/.test(said(t)) && await state() === 'running', said(t));
    for (let i = 0; i < 40 && !dc.log.some(e => e.method === 'PATCH' && /\/channels\/chan1\/messages\/msg1$/.test(e.url)); i++) await sleep(500);   // at most one update every 15 s
    check('the panel message updates itself when the server changes', dc.log.some(e => e.method === 'PATCH' && /\/channels\/chan1\/messages\/msg1$/.test(e.url) && JSON.stringify(e.body).includes('ONLINE')), JSON.stringify(dc.log.filter(e => e.method === 'PATCH').map(e => e.url)));
    const act = await api('GET', '/api/activity');
    check('button presses go in the activity log', act.items.some(a => a.action === 'start (control panel)' && /Pal/.test(a.who)), JSON.stringify(act.items.slice(0, 3)));
    check('the bot settings kept the panel and admin role', (await api('GET', '/api/settings')).bot.panel === true && (await api('GET', '/api/settings')).bot.adminRoleId === ADMIN);
    // ---- skip backups when nobody played
    let r = await api('POST', '/api/servers/atm/_test/backup', { why: 'scheduled' });
    check('the first automatic backup is made', !!r.file, JSON.stringify(r));
    r = await api('POST', '/api/servers/atm/_test/backup', { why: 'scheduled' });
    check('nobody played since: the next automatic one is skipped', r.file === null && JSON.stringify(await api('GET', '/api/servers/atm')).length > 0, JSON.stringify(r));
    await api('POST', '/api/servers/atm/command', { cmd: 'join Steve' }); await api('POST', '/api/servers/atm/command', { cmd: 'leave Steve' }); await sleep(500);
    r = await api('POST', '/api/servers/atm/_test/backup', { why: 'scheduled' });
    check('after someone played, it backs up again', !!r.file, JSON.stringify(r));
    r = await api('POST', '/api/servers/atm/backups');
    check('"Back up now" is never skipped', !!r.file, JSON.stringify(r));
    // ---- a copy on a second drive
    let bad1 = await api('PUT', '/api/servers/atm', { backup: { copyTo: 'relative/folder' } });
    check('a copy folder must be a full path', /full folder path/.test(bad1.error || ''), JSON.stringify(bad1));
    await api('PUT', '/api/servers/atm', { backup: { copyTo: COPY } });
    r = await api('POST', '/api/servers/atm/backups'); const bl = await api('GET', '/api/servers/atm/backups');
    check('each backup is copied to the second folder and checked', fs.existsSync(path.join(COPY, 'ATM10', r.file)) && bl.lastCopy && bl.lastCopy.ok, JSON.stringify(bl.lastCopy));
    fs.rmSync(path.join(COPY, 'ATM10'), { recursive: true }); fs.writeFileSync(path.join(COPY, 'ATM10'), 'a file where the folder should be');
    r = await api('POST', '/api/servers/atm/backups'); await sleep(500);
    const bl2 = await api('GET', '/api/servers/atm/backups');
    check('a failed copy is reported (and the backup itself is kept)', bl2.lastCopy && !bl2.lastCopy.ok && list().includes(r.file) && hooks.some(h => /Backup copy failed/.test(JSON.stringify(h))), JSON.stringify(bl2.lastCopy));
    fs.rmSync(path.join(COPY, 'ATM10')); await api('PUT', '/api/servers/atm', { backup: { copyTo: '' } });
    // ---- keeping backups by count, age and type
    const mk = (name, daysOld) => { const f = path.join(BK, name); fs.writeFileSync(f, fs.readFileSync(path.join(BK, list()[0]))); const t0 = (Date.now() - daysOld * 86400000) / 1000; fs.utimesSync(f, t0, t0); };
    for (const f of list()) fs.unlinkSync(path.join(BK, f));
    fs.writeFileSync(path.join(BK, 'seed.tar.gz'), ''); execSync(`tar -czf "${path.join(BK, 'seed.tar.gz')}" -C "${SRV}" world`);
    mk('world_u1_update.tar.gz', 30); mk('world_u2_update.tar.gz', 20); mk('world_u3_update.tar.gz', 10);
    mk('world_old1_daily.tar.gz', 40); mk('world_old2_daily.tar.gz', 35); mk('world_new_daily.tar.gz', 1); fs.unlinkSync(path.join(BK, 'seed.tar.gz'));
    await api('PUT', '/api/servers/atm', { backup: { keep: 3, keepDays: 14, keepUpdates: 2 } });
    r = await api('POST', '/api/servers/atm/backups');
    const left = list();
    check('routine backups older than the day limit are deleted', !left.some(f => /old[12]_daily/.test(f)) && left.includes('world_new_daily.tar.gz'), left.join());
    check('before-update backups are kept separately (newest 2)', left.includes('world_u2_update.tar.gz') && left.includes('world_u3_update.tar.gz') && !left.includes('world_u1_update.tar.gz'), left.join());
    // ---- share a log
    let s = await api('POST', '/api/servers/atm/share-log', { what: 'latest' });
    check('the log is shared and a link comes back', s.url === 'https://mclo.gs/abc', JSON.stringify(s));
    check('IP addresses and passwords are blanked out before uploading', uploaded && !uploaded.includes('203.0.113.5') && !uploaded.includes('hunter2') && uploaded.includes('[ip hidden]') && uploaded.includes('All good'), uploaded);
    s = await api('POST', '/api/servers/atm/share-log', { what: 'crash' });
    check('the newest crash report can be shared too (IPv6 hidden)', s.url && /Crash Report/.test(uploaded) && !uploaded.includes('2001:db8'), uploaded);
    check('nothing crashed', !/TypeError|ReferenceError|SyntaxError/.test(out), out.slice(-1500));
  } catch (e) { bad++; console.log('FAIL  the test itself stopped: ' + e.stack); } finally {
    app.kill(); dc.close(); mclogs.close(); hookSrv.close(); try { execSync(`pkill -f "${path.join(SRC, 'test', 'fakemc.js')}"`); } catch {}
    await sleep(700); fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    console.log(`\n${ok} passed, ${bad} failed`); if (bad) console.log(out.slice(-2500)); process.exit(bad ? 1 : 0);
  }
})();
