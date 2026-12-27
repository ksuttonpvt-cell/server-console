// Announcements test: posted only while players are online, on their own timers, one at a time.
// (MCD_ANNOUNCE_UNIT_MS makes "1 minute" last 3 seconds here.)
'use strict';
process.env.MCD_NO_SELFUPDATE = process.env.MCD_NO_SELFUPDATE || '1';   // test copies never update themselves from the real GitHub
const fs = require('fs'), path = require('path'), os = require('os');
const { spawn, execSync } = require('child_process');
const SRC = path.resolve(__dirname, '..'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mcan-'));
const APP = path.join(TMP, 'app'), SRV = path.join(TMP, 'srv'), PORT = 19300 + Math.floor(Math.random() * 90);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, bad = 0; const check = (name, cond, extra = '') => { cond ? ok++ : bad++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); };
(async () => {
  execSync(`cp -r "${SRC}/." "${APP}"`); fs.rmSync(path.join(APP, 'data'), { recursive: true, force: true }); fs.mkdirSync(path.join(APP, 'data'));
  fs.mkdirSync(SRV, { recursive: true }); fs.writeFileSync(path.join(SRV, 'server.properties'), 'motd=x\n');
  fs.writeFileSync(path.join(APP, 'data', 'config.json'), JSON.stringify({ port: PORT, sessions: {}, discord: { liveStatus: false },
    servers: [{ id: 'aaa', name: 'ATM10', dir: SRV, customCmd: `node "${path.join(SRC, 'test', 'fakemc.js')}"`, autoRestart: false, backup: { everyHours: 0, keep: 2 } }] }));
  const app = spawn('node', ['server.js'], { cwd: APP, env: { ...process.env, MCD_ANNOUNCE_UNIT_MS: '3000' } });
  app.stdout.on('data', () => {}); app.stderr.on('data', () => {});
  let cookie = '';
  const api = async (m, u, b) => { const r = await fetch(`http://127.0.0.1:${PORT}${u}`, { method: m, headers: { cookie, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return r.json(); };
  const log = async () => { const r = await fetch(`http://127.0.0.1:${PORT}/api/servers/aaa/events`, { headers: { cookie }, signal: AbortSignal.timeout(1500) }).catch(() => null); if (!r) return [];
    const reader = r.body.getReader(); const { value } = await reader.read(); reader.cancel(); const first = new TextDecoder().decode(value).split('\n')[0].slice(6); return JSON.parse(first).log.map(e => e.line); };
  const heard = (lines, t) => lines.filter(l => l.includes(`]: [Server] ${t}`)).length;
  try {
    await sleep(1500); await api('POST', '/api/setup', { password: 'secret123' });
    let r = await api('PUT', '/api/servers/aaa', { announcements: [{ text: 'too often', everyMin: 2 }] });
    check('refuses a message more often than every 5 minutes', /every 5 minutes/.test(r.error || ''), JSON.stringify(r));
    r = await api('PUT', '/api/servers/aaa', { announcements: [{ text: '  ', everyMin: 10 }] });
    check('refuses an empty message', /empty/.test(r.error || ''), JSON.stringify(r));
    r = await api('PUT', '/api/servers/aaa', { announcements: [{ text: 'Join our Discord!', everyMin: 5, enabled: true }, { text: 'Restart at 2 AM', everyMin: 10, enabled: true }, { text: 'Paused one', everyMin: 5, enabled: false }] });
    check('saves announcements', r.server && r.server.announcements.length === 3 && r.server.announcements.every(a => a.id), JSON.stringify(r).slice(0, 300));
    await api('POST', '/api/servers/aaa/start'); await sleep(14000);
    let l = await log();
    check('nothing is posted while nobody is online', heard(l, 'Join our Discord!') === 0, l.slice(-5).join(' / '));
    await api('POST', '/api/servers/aaa/command', { cmd: 'join Steve' }); await sleep(47000);
    l = await log();
    const a = heard(l, 'Join our Discord!'), b = heard(l, 'Restart at 2 AM');
    check('with a player online, each repeats on its own timer (every 15s ≈ 3, every 30s ≈ 1)', a >= 2 && a <= 4 && b >= 1 && b <= 2, `discord=${a} restart=${b}`);
    check('a paused message is never posted', heard(l, 'Paused one') === 0);
    const r2 = await api('POST', '/api/servers/aaa/announce', { text: 'Hello from the web page' }); await sleep(1500);
    check('"Send now" posts right away', r2.ok && heard(await log(), 'Hello from the web page') === 1, JSON.stringify(r2));
  } finally {
    app.kill(); try { execSync(`pkill -f "${path.join(SRC, 'test', 'fakemc.js')}"`); } catch {}
    await sleep(700); fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    console.log(`\n${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
  }
})();
