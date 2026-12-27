// Automatic updates test, like a real PC: a console that was on "tell me" with a server running
// and a player online. A new version appears on (a pretend) GitHub: the console switches to
// automatic, installs it by itself shortly after, restarts into it, and the Minecraft server
// keeps running the whole time.
'use strict';
process.env.MCD_NO_SELFUPDATE = process.env.MCD_NO_SELFUPDATE || '1';   // test copies never update themselves from the real GitHub
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), crypto = require('crypto');
const { spawn, execSync } = require('child_process');
const SRC = path.resolve(__dirname, '..'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mcauto-'));
const APP = path.join(TMP, 'app'), SRV = path.join(TMP, 'srv'), PORT = 19050 + Math.floor(Math.random() * 40);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, bad = 0; const check = (name, cond, extra = '') => { cond ? ok++ : bad++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); };
const blob = b => crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');
const lf = b => Buffer.from(b.toString('binary').replace(/\r\n/g, '\n'), 'binary');
const walk = (d, base = d) => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => { const p = path.join(d, e.name); if (['.git', 'data', 'servers', 'node_modules'].includes(e.name)) return []; return e.isDirectory() ? walk(p, base) : [path.relative(base, p).split(path.sep).join('/')]; });
let remote = {}, commit = '';
function publish(changes) {
  remote = {}; for (const f of walk(SRC)) remote[f] = lf(fs.readFileSync(path.join(SRC, f)));
  for (const [f, v] of Object.entries(changes)) remote[f] = Buffer.from(typeof v === 'function' ? v(remote[f].toString()) : v);
  commit = crypto.createHash('sha1').update(String(Math.random())).digest('hex');
}
const gh = http.createServer((q, s) => {
  const u = decodeURIComponent(q.url);
  if (u === '/api/repos/me/sc/commits/main') return s.end(JSON.stringify({ sha: commit, commit: { message: 'New version', committer: { date: new Date().toISOString() } } }));
  if (u === `/api/repos/me/sc/git/trees/${commit}?recursive=1`) return s.end(JSON.stringify({ truncated: false, tree: Object.entries(remote).map(([p, b]) => ({ path: p, type: 'blob', sha: blob(b), size: b.length })) }));
  const m = u.match(/^\/raw\/me\/sc\/(\w+)\/(.+)$/); if (m && m[1] === commit && remote[m[2]]) return s.end(remote[m[2]]);
  s.writeHead(404); s.end('{}');
}).listen(0);
(async () => {
  execSync(`cp -r "${SRC}/." "${APP}"`); for (const d of ['data', '.git']) fs.rmSync(path.join(APP, d), { recursive: true, force: true }); fs.mkdirSync(path.join(APP, 'data'));
  fs.mkdirSync(SRV); fs.writeFileSync(path.join(SRV, 'server.properties'), 'motd=x\n');
  const cur = require(path.join(SRC, 'package.json')).version;
  fs.writeFileSync(path.join(APP, 'data', 'config.json'), JSON.stringify({ port: PORT, sessions: {}, selfUpdate: { mode: 'notify', time: '04:00' },
    servers: [{ id: 'atm', name: 'ATM10', dir: SRV, customCmd: `node "${path.join(SRC, 'test', 'fakemc.js')}"`, autoRestart: false, autoStart: true, backup: { everyHours: 0, keep: 2 } }] }));
  publish({});        // GitHub has the same files: nothing to do at first
  const ghp = gh.address().port;
  const env = { ...process.env, MCD_GH_API: `http://127.0.0.1:${ghp}/api`, MCD_GH_RAW: `http://127.0.0.1:${ghp}/raw`, MCD_GH_REPO: 'me/sc', MCD_SELFCHECK_DELAY_MS: '1500', MCD_SELFCHECK_EVERY_MS: '4000' };
  let out = '', app, exited; const run = () => { app = spawn('node', ['server.js'], { cwd: APP, env }); app.stdout.on('data', d => out += d); app.stderr.on('data', d => out += d); exited = new Promise(r => app.on('exit', r)); };
  let cookie = '';
  const api = async (m, u, b) => { const r = await fetch(`http://127.0.0.1:${PORT}${u}`, { method: m, headers: { cookie, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return r.json(); };
  const spid = () => { try { return JSON.parse(fs.readFileSync(path.join(APP, 'data', 'run-state.json'), 'utf8')).children.atm.pid; } catch { return null; } };
  const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
  try {
    run(); await sleep(1500); await api('POST', '/api/setup', { password: 'secret123' }); await sleep(5000);
    await api('POST', '/api/servers/atm/command', { cmd: 'join Steve' });
    const st0 = await api('GET', '/api/console-update');
    check('a console that was on "tell me" is now on automatic', st0.mode === 'auto', st0.mode);
    const pid1 = spid();
    // a new version appears on GitHub
    publish({ 'package.json': t => t.replace(/"version": "[^"]+"/, '"version": "9.9.9"'), 'server.js': t => t + '\n// 9.9.9\n' });
    const code = await Promise.race([exited, sleep(30000).then(() => 'timeout')]);
    check('it installs the update by itself within a few seconds of the check (restart code 4)', code === 4, String(code));
    check('the Minecraft server kept running', !!pid1 && alive(pid1));
    run(); await sleep(6000);
    const st = await api('GET', '/api/console-update'), sv = await api('GET', '/api/servers');
    check('it came back on the new version', st.version === '9.9.9', st.version);
    check('same server, still running, player still online: no downtime', spid() === pid1 && sv.servers[0].status.state === 'running' && sv.servers[0].status.players.includes('Steve'), JSON.stringify(sv.servers[0].status).slice(0, 200));
    check('the activity log shows the automatic update', (await api('GET', '/api/activity')).items.some(a => a.action === 'console updated' && a.who === 'automatic console update'));
    // someone who picks "tell me" on purpose keeps it
    await api('PUT', '/api/settings', { selfUpdate: { mode: 'notify', time: '04:00' } });
    app.kill('SIGTERM'); await exited; run(); await sleep(4000);
    check('choosing "tell me" on purpose is kept after a restart', (await api('GET', '/api/console-update')).mode === 'notify');
    publish({ 'server.js': t => t + '\n// another\n' }); await sleep(7000);
    const st2 = await api('GET', '/api/console-update');
    check('...and then it waits for "Update now" instead of installing', app.exitCode === null && st2.last && st2.last.available, JSON.stringify(st2.last && st2.last.available));
    check('nothing crashed', !/TypeError|ReferenceError|SyntaxError/.test(out), out.slice(-1500));
  } catch (e) { bad++; console.log('FAIL  the test itself stopped: ' + e.stack); } finally {
    try { app.kill(); } catch {} gh.close(); try { execSync(`pkill -f "${path.join(SRC, 'test', 'fakemc.js')}"`); } catch {} try { execSync(`pkill -f "${path.join(APP, 'lib', 'host.js')}"`); } catch {}
    await sleep(700); fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    console.log(`\n${ok} passed, ${bad} failed`); if (bad) console.log(out.slice(-2500)); process.exit(bad ? 1 : 0);
  }
})();
