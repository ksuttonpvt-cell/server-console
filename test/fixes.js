// Checks for bugs found in the 1.8.1 bug hunt, so they stay fixed.
'use strict';
process.env.MCD_NO_SELFUPDATE = process.env.MCD_NO_SELFUPDATE || '1';   // test copies never update themselves from the real GitHub
const fs = require('fs'), path = require('path'), os = require('os');
const { spawn, execSync } = require('child_process');
const SRC = path.resolve(__dirname, '..'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mcfix-'));
const APP = path.join(TMP, 'app'), SRV = path.join(TMP, 'srv'), PORT = 19400 + Math.floor(Math.random() * 90);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, bad = 0; const check = (name, cond, extra = '') => { cond ? ok++ : bad++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); };
(async () => {
  // ---- without the console running
  const D = require('../lib/discord');
  check('Discord messages never ping (@everyone in a name stays text)', D.noPings({ content: '@everyone wants to play' }).allowed_mentions.parse.length === 0 && D.noPings({ embeds: [{ title: 'x' }] }).allowed_mentions.parse.length === 0);
  const { Bot } = require('../lib/bot'); const b = new Bot({ token: 'x', handler: {} }); b.appId = '123';
  check('the bot invite asks for Manage Roles and posting rights (player role, control panel)', /permissions=268454912/.test(b.info().invite), b.info().invite);
  const wl = require('../lib/whitelist'); const su = new wl.Signups(path.join(TMP, 'su.json'));
  const e = su.request({ discordId: '1', discordName: 'a', name: 'Alex', uuid: 'u1' }); su.decide(e.id, 'approved', 'me'); su.unlink('alex');
  let reused = true; try { su.request({ discordId: '2', discordName: 'b', name: 'Alex', uuid: 'u1' }); } catch { reused = false; }
  check('a removed player\'s name can be signed up by someone else', reused);

  // ---- with the console running
  execSync(`cp -r "${SRC}/." "${APP}"`); fs.rmSync(path.join(APP, 'data'), { recursive: true, force: true }); fs.mkdirSync(path.join(APP, 'data'));
  fs.mkdirSync(path.join(SRV, 'world', 'region'), { recursive: true }); fs.writeFileSync(path.join(SRV, 'world', 'level.dat'), 'the real world');
  fs.writeFileSync(path.join(SRV, 'server.properties'), 'motd=x\n'); fs.mkdirSync(path.join(SRV, 'config'));
  fs.writeFileSync(path.join(APP, 'data', 'config.json'), JSON.stringify({ port: PORT, sessions: { old: 1000, fresh: Date.now() + 1e9 }, servers: [{ id: 'atm', name: 'ATM10', dir: SRV, backup: { everyHours: 0, keep: 3 } }] }));
  const app = spawn('node', ['server.js'], { cwd: APP }); let out = ''; app.stdout.on('data', d => out += d); app.stderr.on('data', d => out += d);
  let cookie = '';
  const api = async (m, u, bd) => { const r = await fetch(`http://127.0.0.1:${PORT}${u}`, { method: m, headers: { cookie, 'content-type': 'application/json' }, body: bd ? JSON.stringify(bd) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return r.json(); };
  try {
    await sleep(1500); await api('POST', '/api/setup', { password: 'secret123' });
    // a big config with é, ü and emoji all through it: arrives in many pieces, must not be garbled
    const text = Array.from({ length: 6000 }, (_, i) => `# réglage ${i}: über 🌸 ✓`).join('\n');
    await api('PUT', '/api/servers/atm/files', { path: 'config/big.toml', content: text });
    check('saving a big file with é, ü and emoji keeps every letter', fs.readFileSync(path.join(SRV, 'config', 'big.toml'), 'utf8') === text);
    // a damaged backup: the restore fails and the world is put back
    const BK = path.join(APP, 'data', 'backups', 'atm'); fs.mkdirSync(BK, { recursive: true }); fs.writeFileSync(path.join(BK, 'world_bad.tar.gz'), 'not an archive');
    const r = await api('POST', '/api/servers/atm/restore', { file: 'world_bad.tar.gz' });
    check('a failed restore puts the world back', /Extract failed|no "world" folder/.test(r.error || '') && fs.readFileSync(path.join(SRV, 'world', 'level.dat'), 'utf8') === 'the real world', JSON.stringify(r) + ' ' + fs.readdirSync(SRV));
    // backups leave out lock files (a running server locks session.lock, which emptied backups on Windows)
    fs.writeFileSync(path.join(SRV, 'world', 'session.lock'), 'locked'); fs.writeFileSync(path.join(SRV, 'world', 'region', 'r.0.0.mca'), 'map');
    const bk = await api('POST', '/api/servers/atm/backups');
    const listing = bk.file ? execSync(`tar -tzf "${path.join(BK, bk.file)}"`).toString() : '';
    check('backups leave out session.lock but keep the world', /world\/level\.dat/.test(listing) && /r\.0\.0\.mca/.test(listing) && !/session\.lock/.test(listing) && bk.check && bk.check.state !== 'damaged', JSON.stringify(bk) + listing);
    await sleep(5500);
    const cfg = JSON.parse(fs.readFileSync(path.join(APP, 'data', 'config.json'), 'utf8'));
    check('expired logins are cleaned out (current ones kept)', !('old' in cfg.sessions) && 'fresh' in cfg.sessions, JSON.stringify(Object.keys(cfg.sessions)));
    check('nothing crashed', !/TypeError|ReferenceError|SyntaxError/.test(out), out.slice(-1500));
  } catch (e) { bad++; console.log('FAIL  the test itself stopped: ' + e.stack); } finally {
    app.kill(); await sleep(700); fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    console.log(`\n${ok} passed, ${bad} failed`); if (bad) console.log(out.slice(-2000)); process.exit(bad ? 1 : 0);
  }
})();
