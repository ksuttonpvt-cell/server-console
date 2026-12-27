// Backup checking test: good, incomplete and corrupted backups, alerts, and pruning.
'use strict';
process.env.MCD_NO_SELFUPDATE = process.env.MCD_NO_SELFUPDATE || '1';   // test copies never update themselves from the real GitHub
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const { spawn, execSync } = require('child_process');
const { verify } = require('../lib/backupcheck');
const SRC = path.resolve(__dirname, '..'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mcbk-'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, bad = 0; const check = (name, cond, extra = '') => { cond ? ok++ : bad++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); };
const mkWorld = (dir, regions = 3) => {
  fs.mkdirSync(path.join(dir, 'world', 'region'), { recursive: true }); fs.mkdirSync(path.join(dir, 'world', 'DIM-1', 'region'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'world', 'level.dat'), 'level');
  for (let i = 0; i < regions; i++) fs.writeFileSync(path.join(dir, 'world', 'region', `r.${i}.0.mca`), Buffer.alloc(20000, i));
  fs.writeFileSync(path.join(dir, 'world', 'DIM-1', 'region', 'r.0.0.mca'), Buffer.alloc(20000, 9));
};

(async () => {
  try {
    // ---- the checker on its own
    const W = path.join(TMP, 'w'); mkWorld(W);
    execSync(`tar -czf good.tar.gz world`, { cwd: W });
    let r = await verify(path.join(W, 'good.tar.gz'), 'world', path.join(W, 'world'));
    check('good backup passes', r.state === 'ok' && r.regions === 4, JSON.stringify(r));
    execSync(`tar -czf nolevel.tar.gz world/region`, { cwd: W });
    r = await verify(path.join(W, 'nolevel.tar.gz'), 'world', path.join(W, 'world'));
    check('backup without level.dat is damaged', r.state === 'damaged' && /level\.dat/.test(r.detail), JSON.stringify(r));
    const full = fs.readFileSync(path.join(W, 'good.tar.gz')); fs.writeFileSync(path.join(W, 'cut.tar.gz'), full.subarray(0, Math.floor(full.length * 0.6)));
    r = await verify(path.join(W, 'cut.tar.gz'), 'world', path.join(W, 'world'));
    check('cut-off (corrupt) backup is damaged', r.state === 'damaged', JSON.stringify(r));
    execSync(`tar -czf part.tar.gz world/level.dat world/region/r.0.0.mca`, { cwd: W });
    for (let i = 3; i < 40; i++) fs.writeFileSync(path.join(W, 'world', 'region', `r.${i}.0.mca`), 'x');
    r = await verify(path.join(W, 'part.tar.gz'), 'world', path.join(W, 'world'));
    check('backup missing most of the map gets a warning', r.state === 'warning', JSON.stringify(r));

    // ---- inside the console, with a pretend Discord
    const APP = path.join(TMP, 'app'), SRV = path.join(TMP, 'srv'), PORT = 19000 + Math.floor(Math.random() * 90);
    execSync(`cp -r "${SRC}/." "${APP}"`); fs.rmSync(path.join(APP, 'data'), { recursive: true, force: true }); fs.mkdirSync(path.join(APP, 'data'));
    mkWorld(SRV); fs.writeFileSync(path.join(SRV, 'server.properties'), 'motd=x\n');
    const msgs = []; const mock = http.createServer((q, s) => { let t = ''; q.on('data', d => t += d); q.on('end', () => { msgs.push(JSON.parse(t)); s.end(JSON.stringify({ status: 200, json: null })); }); }).listen(0);
    fs.writeFileSync(path.join(APP, 'data', 'config.json'), JSON.stringify({ port: PORT, sessions: {}, discord: { webhook: 'https://discord.com/api/webhooks/1/alerts', liveStatus: false, events: { backup: true } },
      servers: [{ id: 'aaa', name: 'ATM10', dir: SRV, backup: { everyHours: 0, keep: 2 } }] }));
    const app = spawn('node', ['server.js'], { cwd: APP, env: { ...process.env, MCD_DISCORD_MOCK: `http://127.0.0.1:${mock.address().port}` } });
    await sleep(1500);
    const r0 = await fetch(`http://127.0.0.1:${PORT}/api/setup`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'secret123' }) });
    const cookie = r0.headers.get('set-cookie').split(';')[0];
    const api = async (m, u, b) => (await fetch(`http://127.0.0.1:${PORT}${u}`, { method: m, headers: { cookie, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined })).json();
    const titles = () => msgs.flatMap(m => (m.body.embeds || []).map(e => `${e.title} :: ${e.description}`));
    try {
      let j = await api('POST', '/api/servers/aaa/backups');
      check('"Back up now" checks the backup', j.check && j.check.state === 'ok', JSON.stringify(j));
      await sleep(500);
      check('Discord says "✅ Checked"', titles().some(t => /Backup saved/.test(t) && /✅ Checked/.test(t)), titles().join(' | '));
      const goodFile = j.file;
      fs.rmSync(path.join(SRV, 'world', 'region'), { recursive: true }); fs.rmSync(path.join(SRV, 'world', 'DIM-1'), { recursive: true });
      await sleep(1100); j = await api('POST', '/api/servers/aaa/backups');
      check('a backup without the map is flagged damaged', j.check && j.check.state === 'damaged', JSON.stringify(j));
      await sleep(500);
      check('Discord gets a red "Backup is damaged" alert', msgs.some(m => (m.body.embeds || []).some(e => /Backup is damaged/.test(e.title) && e.color === 0xed4245)), titles().join(' | '));
      let list = (await api('GET', '/api/servers/aaa/backups')).backups;
      check('the good backup is still kept', list.some(b => b.file === goodFile), JSON.stringify(list.map(b => b.file)));
      mkWorld(SRV);
      await sleep(1100); await api('POST', '/api/servers/aaa/backups'); await sleep(1100); await api('POST', '/api/servers/aaa/backups');
      list = (await api('GET', '/api/servers/aaa/backups')).backups;
      check('after newer good backups: damaged one removed, newest 2 good kept', list.length === 2 && list.every(b => b.check && b.check.state === 'ok'), JSON.stringify(list.map(b => [b.file, b.check && b.check.state])));
      const old = list[1].file; const c = await api('POST', '/api/servers/aaa/backups/check', { file: old });
      check('an existing backup can be checked on demand', c.check && c.check.state === 'ok', JSON.stringify(c));
    } finally { app.kill(); mock.close(); }
  } finally {
    await sleep(700); fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    console.log(`\n${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
  }
})();
