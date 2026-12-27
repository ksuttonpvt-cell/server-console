// Console self-update test, with a pretend GitHub: only changed files are downloaded, data/ is
// untouched, the running start script is left alone, servers stop and start again around the
// restart, Undo works, and a damaged download or a broken server.js is refused.
'use strict';
process.env.MCD_NO_SELFUPDATE = process.env.MCD_NO_SELFUPDATE || '1';   // test copies never update themselves from the real GitHub
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), crypto = require('crypto');
const { spawn, execSync } = require('child_process');
const SRC = path.resolve(__dirname, '..'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mcself-'));
const APP = path.join(TMP, 'app'), SRV = path.join(TMP, 'srv'), PORT = 19800 + Math.floor(Math.random() * 90);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, bad = 0; const check = (name, cond, extra = '') => { cond ? ok++ : bad++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); };
const blob = b => crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');
const lf = b => Buffer.from(b.toString('binary').replace(/\r\n/g, '\n'), 'binary');
const walk = (d, base = d) => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => { const p = path.join(d, e.name); if (['.git', 'data', 'servers', 'node_modules'].includes(e.name)) return []; return e.isDirectory() ? walk(p, base) : [path.relative(base, p).split(path.sep).join('/')]; });

// ---- the pretend GitHub: a copy of the console with a few changes, stored the way git stores it (LF)
let remote = {}, commit = '', corrupt = null; const rawHits = [];
function publish(changes) {
  remote = {}; for (const f of walk(SRC)) remote[f] = lf(fs.readFileSync(path.join(SRC, f)));
  for (const [f, v] of Object.entries(changes)) { if (v === null) delete remote[f]; else remote[f] = Buffer.from(typeof v === 'function' ? v(remote[f].toString()) : v); }
  commit = crypto.createHash('sha1').update(JSON.stringify(Object.keys(remote)) + Math.random()).digest('hex');
}
const gh = http.createServer((q, s) => {
  const u = decodeURIComponent(q.url);
  if (u === '/api/repos/me/sc/commits/main') return s.end(JSON.stringify({ sha: commit, commit: { message: 'Test update\n\nmore', committer: { date: new Date().toISOString() } } }));
  if (u === `/api/repos/me/sc/git/trees/${commit}?recursive=1`) return s.end(JSON.stringify({ truncated: false, tree: Object.entries(remote).map(([p, b]) => ({ path: p, type: 'blob', sha: blob(b), size: b.length })) }));
  const m = u.match(/^\/raw\/me\/sc\/(\w+)\/(.+)$/);
  if (m && m[1] === commit && remote[m[2]]) { rawHits.push(m[2]); return s.end(corrupt === m[2] ? Buffer.from('oops') : remote[m[2]]); }
  s.writeHead(404); s.end('{}');
}).listen(0);
const ver = v => t => t.replace(/"version": "[^"]+"/, `"version": "${v}"`);
const msgs = []; const dmock = http.createServer((q, s) => { let t = ''; q.on('data', d => t += d); q.on('end', () => { msgs.push(JSON.parse(t)); s.end(JSON.stringify({ status: 200, json: null })); }); }).listen(0);

(async () => {
  execSync(`cp -r "${SRC}/." "${APP}"`); for (const d of ['data', '.git']) fs.rmSync(path.join(APP, d), { recursive: true, force: true }); fs.mkdirSync(path.join(APP, 'data'));
  fs.mkdirSync(SRV); fs.writeFileSync(path.join(SRV, 'server.properties'), 'motd=All The Mods 10 - 8.8\n');
  const curVer = require(path.join(SRC, 'package.json')).version;
  fs.writeFileSync(path.join(APP, 'data', 'config.json'), JSON.stringify({ port: PORT, sessions: {}, selfUpdate: { mode: 'notify', autoSince: 'test' }, discord: { webhook: 'https://discord.com/api/webhooks/1/x', liveStatus: false, events: {} },
    servers: [{ id: 'atm', name: 'ATM10', dir: SRV, customCmd: `node "${path.join(SRC, 'test', 'fakemc.js')}"`, autoRestart: false, autoStart: true, backup: { everyHours: 0, keep: 2 } }] }));
  const ghp = gh.address().port;
  const env = { ...process.env, MCD_GH_API: `http://127.0.0.1:${ghp}/api`, MCD_GH_RAW: `http://127.0.0.1:${ghp}/raw`, MCD_GH_REPO: 'me/sc', MCD_SELFCHECK_DELAY_MS: '9999999', MCD_SELFUPDATE_WAIT_MS: '1500', MCD_DISCORD_MOCK: `http://127.0.0.1:${dmock.address().port}` };
  let out = '', app; const run = () => { app = spawn('node', ['server.js'], { cwd: APP, env }); app.stdout.on('data', d => out += d); app.stderr.on('data', d => out += d); return new Promise(r => app.on('exit', r)); };
  let cookie = '';
  const api = async (m, u, b) => { const r = await fetch(`http://127.0.0.1:${PORT}${u}`, { method: m, headers: { cookie, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return r.json(); };
  const appJs = () => fs.readFileSync(path.join(APP, 'public', 'app.js'), 'utf8');
  const origApp = appJs(), origBat = fs.readFileSync(path.join(APP, 'Start Server Console.bat'));
  try {
    publish({ 'public/app.js': t => t + '\n// new in 9.9.9\n', 'lib/extra.js': '// a new file\n', 'package.json': ver('9.9.9'),
      'CHANGELOG.md': t => t.replace('# Changelog\n', '# Changelog\n\n## 9.9.9 — test release\n\n- Something new.\n'), 'Start Server Console.bat': t => t + 'rem changed\n' });
    let exited = run(); await sleep(1500); await api('POST', '/api/setup', { password: 'secret123' }); await sleep(4000);
    await api('POST', '/api/servers/atm/command', { cmd: 'join Steve' }); await sleep(500);
    const c = (await api('POST', '/api/console-update/check')).last; await sleep(800);
    const names = c.changed.map(f => f.path).sort().join();
    check('finds exactly the changed files (Windows line endings don\'t count as changes)', names === 'CHANGELOG.md,Start Server Console.bat,lib/extra.js,package.json,public/app.js', names);
    check('shows the new version and its changelog', c.latest === '9.9.9' && /Something new/.test(c.notes) && c.message === 'Test update', JSON.stringify({ l: c.latest, n: c.notes, m: c.message }));
    check('the running start script is left for the installer', c.skipped.join() === 'Start Server Console.bat');
    check('a Discord notice says an update is ready', msgs.some(m => JSON.stringify(m).includes('Console update available')), JSON.stringify(msgs.map(m => m.body.embeds && m.body.embeds[0].title)));
    rawHits.length = 0;
    const spid = () => { try { return JSON.parse(fs.readFileSync(path.join(APP, 'data', 'run-state.json'), 'utf8')).children.atm.pid; } catch { return null; } };
    const pid1 = spid(), alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
    await api('POST', '/api/console-update/install'); const code = await Promise.race([exited, sleep(30000).then(() => 'timeout')]);
    check('installs and restarts the console (code 4)', code === 4, String(code));
    check('the Minecraft server kept running while the console restarted', !!pid1 && alive(pid1), String(pid1));
    check('downloaded only the changed files', rawHits.sort().join() === 'CHANGELOG.md,lib/extra.js,package.json,public/app.js', rawHits.join());
    check('the files are now the new ones', appJs().endsWith('// new in 9.9.9\n') && fs.existsSync(path.join(APP, 'lib', 'extra.js')) && /9\.9\.9/.test(fs.readFileSync(path.join(APP, 'package.json'), 'utf8')));
    check('settings and the start script are untouched', fs.readFileSync(path.join(APP, 'Start Server Console.bat')).equals(origBat) && JSON.parse(fs.readFileSync(path.join(APP, 'data', 'config.json'), 'utf8')).servers[0].id === 'atm');
    check('no player warning or waiting needed', /1 server keeps running through the restart/.test(out) && !/Players are online, so waiting/.test(out), out.slice(-800));
    exited = run(); await sleep(6500);
    let st = await api('GET', '/api/console-update'), sv = await api('GET', '/api/servers');
    check('comes back on the new version', st.version === '9.9.9', st.version);
    check('the console reconnects to the same server: zero downtime', (sv.servers || sv)[0].status.state === 'running' && spid() === pid1 && alive(pid1), JSON.stringify(sv).slice(0, 300));
    check('Steve is still online after the update', (sv.servers || sv)[0].status.players.length === 1 || /Steve/.test(JSON.stringify(sv)), JSON.stringify((sv.servers || sv)[0].status).slice(0, 300));
    const act = await api('GET', '/api/activity');
    check('activity log and Discord say it updated with no downtime, not that it crashed', act.items.some(x => x.action === 'console updated' && x.detail === `${curVer} → 9.9.9`) && msgs.some(m => /Kept running: ATM10 \(no downtime\)/.test(JSON.stringify(m))) && !msgs.some(m => JSON.stringify(m).includes('crashed and started itself')), JSON.stringify(act.items.slice(0, 4)));
    rawHits.length = 0; const c2 = (await api('POST', '/api/console-update/check')).last;
    check('a second check: up to date, nothing downloaded', !c2.available && rawHits.length === 0, JSON.stringify(c2.changed.map(f => f.path)) + rawHits);
    // ---- undo
    await api('POST', '/api/console-update/undo'); const code2 = await Promise.race([exited, sleep(30000).then(() => 'timeout')]);
    check('Undo puts the old files back and restarts', code2 === 4 && appJs() === origApp && !fs.existsSync(path.join(APP, 'lib', 'extra.js')) && new RegExp(`"version": "${curVer}"`).test(fs.readFileSync(path.join(APP, 'package.json'), 'utf8')), String(code2));
    exited = run(); await sleep(6000);
    st = await api('GET', '/api/console-update'); check('back on the old version', st.version === curVer, st.version);
    // ---- an update that only changes the web page: nothing restarts
    publish({ 'public/app.js': t => t + '\n// page-only tweak\n', 'README.md': t => t + '\nmore docs\n' });
    await api('POST', '/api/console-update/check'); await api('POST', '/api/console-update/install'); await sleep(2500);
    st = await api('GET', '/api/console-update');
    check('a page-only update installs without restarting anything', st.job.phase === 'done' && app.exitCode === null && appJs().endsWith('// page-only tweak\n') && alive(pid1) && spid() === pid1, JSON.stringify(st.job) + ' exit=' + app.exitCode);
    // put things back for the next checks
    publish({}); await api('POST', '/api/console-update/check'); await api('POST', '/api/console-update/install'); await sleep(2500);

    // ---- a damaged download
    publish({ 'public/app.js': t => t + '\n// another change\n', 'lib/extra.js': '// a new file\n' });
    corrupt = 'public/app.js'; await api('POST', '/api/console-update/check'); await api('POST', '/api/console-update/install'); await sleep(3000);
    st = await api('GET', '/api/console-update');
    check('a damaged download is refused and nothing changes', st.job.phase === 'failed' && /didn't download correctly/.test(st.job.error) && appJs() === origApp && !fs.existsSync(path.join(APP, 'lib', 'extra.js')), JSON.stringify(st.job));
    // ---- a broken server.js
    corrupt = null; publish({ 'server.js': t => t + '\nthis is not javascript (\n' });
    await api('POST', '/api/console-update/check'); await api('POST', '/api/console-update/install'); await sleep(3000);
    st = await api('GET', '/api/console-update');
    check('an update with a broken server.js is refused', st.job.phase === 'failed' && /mistake/.test(st.job.error) && !/not javascript/.test(fs.readFileSync(path.join(APP, 'server.js'), 'utf8')), JSON.stringify(st.job));
    check('the console kept running through all that', app.exitCode === null);
    check('nothing crashed', !/TypeError|ReferenceError|SyntaxError(?!.*not javascript)/.test(out.replace(/this is not javascript[^\n]*/g, '')), out.slice(-1500));
  } finally {
    try { app.kill(); } catch {} gh.close(); try { execSync(`pkill -f "${path.join(APP, 'lib', 'host.js')}"`); } catch {} dmock.close(); try { execSync(`pkill -f "${path.join(SRC, 'test', 'fakemc.js')}"`); } catch {}
    await sleep(700); fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    console.log(`\n${ok} passed, ${bad} failed`); if (bad) console.log(out.slice(-3000)); process.exit(bad ? 1 : 0);
  }
})();
