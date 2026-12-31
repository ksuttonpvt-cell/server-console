// World pregeneration test: start, live progress, finished (Discord), pause while players are on
// and carry on when they leave, cancel, a server without Chunky, and no sleeping while it runs.
'use strict';
process.env.MCD_NO_SELFUPDATE = process.env.MCD_NO_SELFUPDATE || '1';   // test copies never update themselves from the real GitHub
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const { spawn, execSync } = require('child_process');
const SRC = path.resolve(__dirname, '..'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mcpregen-'));
const APP = path.join(TMP, 'app'), SRV = path.join(TMP, 'srv'), PORT = 19920 + Math.floor(Math.random() * 30), MCPORT = 26500 + Math.floor(Math.random() * 300);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, bad = 0; const check = (name, cond, extra = '') => { cond ? ok++ : bad++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); };
(async () => {
  execSync(`cp -r "${SRC}/." "${APP}"`); fs.rmSync(path.join(APP, 'data'), { recursive: true, force: true }); fs.mkdirSync(path.join(APP, 'data'));
  fs.mkdirSync(path.join(SRV, 'mods'), { recursive: true }); fs.writeFileSync(path.join(SRV, 'server.properties'), `motd=x\nserver-port=${MCPORT}\n`);
  const msgs = []; const mock = http.createServer((q, s) => { let t = ''; q.on('data', d => t += d); q.on('end', () => { msgs.push(JSON.parse(t)); s.end(JSON.stringify({ status: 200, json: null })); }); }).listen(0);
  fs.writeFileSync(path.join(APP, 'data', 'config.json'), JSON.stringify({ port: PORT, sessions: {}, discord: { webhook: 'https://discord.com/api/webhooks/1/x', liveStatus: false, events: {} },
    servers: [{ id: 'atm', name: 'ATM10', dir: SRV, customCmd: `node "${path.join(SRC, 'test', 'fakemc.js')}"`, autoRestart: false, backup: { everyHours: 0, keep: 2 }, idle: { sleep: true, sleepMinutes: 1 } }] }));
  const app = spawn('node', ['server.js'], { cwd: APP, env: { ...process.env, MCD_IDLE_UNIT_MS: '2000', MCD_DISCORD_MOCK: `http://127.0.0.1:${mock.address().port}` } });
  let out = ''; app.stdout.on('data', d => out += d); app.stderr.on('data', d => out += d);
  let cookie = '';
  const api = async (m, u, b) => { const r = await fetch(`http://127.0.0.1:${PORT}${u}`, { method: m, headers: { cookie, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return r.json(); };
  const pg = async () => (await api('GET', '/api/servers/atm/pregen')).pregen;
  const state = async () => (await api('GET', '/api/servers')).servers[0].status.state;
  const until = async (fn, ms) => { const end = Date.now() + ms; while (Date.now() < end) { const v = await fn(); if (v) return v; await sleep(300); } return null; };
  const titles = () => msgs.flatMap(m => (m.body.embeds || []).map(e => `${e.title} :: ${e.description}`));
  try {
    await sleep(1500); await api('POST', '/api/setup', { password: 'secret123' });
    let r = await api('POST', '/api/servers/atm/pregen', { radius: 2000 });
    check('a stopped server can\'t be pregenerated', /Start the server first/.test(r.error || ''), JSON.stringify(r));
    await api('POST', '/api/servers/atm/start'); await until(async () => await state() === 'running', 20000);
    r = await api('POST', '/api/servers/atm/pregen', { radius: 100 });
    check('silly radiuses are refused', /between 250 and 30,000/.test(r.error || ''), JSON.stringify(r));
    r = await api('POST', '/api/servers/atm/pregen', { radius: 2000, pauseForPlayers: true });
    check('it starts (Chunky is set up for spawn and the radius)', r.pregen && r.pregen.radius === 2000 && r.pregen.total === 62500, JSON.stringify(r));
    const mid = await until(async () => { const p = await pg(); return p.phase === 'running' && p.percent > 0 && p.percent < 100 ? p : null; }, 10000);
    check('live progress: percent, chunks, time left and speed', mid && mid.chunks > 0 && mid.eta && mid.rate === 1234.5, JSON.stringify(mid));
    check('it doesn\'t fall asleep while generating, even with nobody on', await state() === 'running');
    r = await api('POST', '/api/servers/atm/pregen', { radius: 2000 });
    check('only one at a time', /already going/.test(r.error || ''), JSON.stringify(r));
    await api('POST', '/api/servers/atm/command', { cmd: 'join Steve' });
    const paused = await until(async () => { const p = await pg(); return p.phase === 'paused' && p.pausedByPlayers ? p : null; }, 8000);
    check('pauses by itself while a player is online', !!paused, JSON.stringify(await pg()));
    await api('POST', '/api/servers/atm/command', { cmd: 'leave Steve' });
    check('...and carries on when they leave', !!(await until(async () => (await pg()).phase === 'running', 8000)), JSON.stringify(await pg()));
    const done = await until(async () => { const p = await pg(); return p.phase === 'done' ? p : null; }, 20000);
    check('it finishes at 100% with the chunk count and time', done && done.percent === 100 && done.chunks === 62500 && done.took === '0:00:03', JSON.stringify(await pg()));
    await sleep(500);
    check('Discord is told it\'s done', titles().some(t => /World pregenerated/.test(t) && /2,000 blocks/.test(t)), titles().join(' | '));
    check('and now it can fall asleep again', !!(await until(async () => await state() === 'sleeping', 12000)));
    // cancel
    await api('POST', '/api/servers/atm/start'); await until(async () => await state() === 'running', 20000);
    await api('POST', '/api/servers/atm/pregen', { radius: 5000, pauseForPlayers: false }); await until(async () => (await pg()).phase === 'running', 8000);
    await api('POST', '/api/servers/atm/pregen', { action: 'cancel' });
    check('it can be cancelled (Chunky\'s confirmation is answered)', !!(await until(async () => (await pg()).phase === 'cancelled', 10000)), JSON.stringify(await pg()));
    // no Chunky
    fs.writeFileSync(path.join(SRV, 'mods', 'nochunky'), '');
    await api('POST', '/api/servers/atm/pregen', { radius: 1000 });
    const f = await until(async () => { const p = await pg(); return p.phase === 'failed' ? p : null; }, 10000);
    check('a server without Chunky gets a clear message', f && /doesn't have the Chunky mod/.test(f.error), JSON.stringify(await pg()));
    check('nothing crashed', !/TypeError|ReferenceError|SyntaxError/.test(out), out.slice(-1500));
  } catch (e) { bad++; console.log('FAIL  the test itself stopped: ' + e.stack); } finally {
    app.kill(); mock.close(); try { execSync(`pkill -f "${path.join(SRC, 'test', 'fakemc.js')}"`); } catch {}
    await sleep(700); fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    console.log(`\n${ok} passed, ${bad} failed`); if (bad) console.log(out.slice(-2500)); process.exit(bad ? 1 : 0);
  }
})();
