// CPU priority test (on Linux "nice" values): set when the server starts, changed while it runs.
'use strict';
process.env.MCD_NO_SELFUPDATE = process.env.MCD_NO_SELFUPDATE || '1';   // test copies never update themselves from the real GitHub
const fs = require('fs'), path = require('path'), os = require('os');
const { spawn, execSync } = require('child_process');
const SRC = path.resolve(__dirname, '..'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mcprio-'));
const APP = path.join(TMP, 'app'), SRV = path.join(TMP, 'srv'), PORT = 19880 + Math.floor(Math.random() * 30);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, bad = 0; const check = (name, cond, extra = '') => { cond ? ok++ : bad++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); };
const niceOf = pid => { try { return +fs.readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1].split(' ')[16]; } catch { return null; } };
const tree = pid => { const kids = {}; for (const d of fs.readdirSync('/proc')) { if (!/^\d+$/.test(d)) continue; try { const pp = +fs.readFileSync(`/proc/${d}/stat`, 'utf8').split(') ')[1].split(' ')[1]; (kids[pp] = kids[pp] || []).push(+d); } catch {} } const ids = [pid]; for (let i = 0; i < ids.length; i++) ids.push(...(kids[ids[i]] || [])); return ids; };
(async () => {
  if (process.getuid && process.getuid() !== 0) { console.log('(skipped: raising priority on Linux needs root)\n\n0 passed, 0 failed'); process.exit(0); }
  execSync(`cp -r "${SRC}/." "${APP}"`); fs.rmSync(path.join(APP, 'data'), { recursive: true, force: true }); fs.mkdirSync(path.join(APP, 'data'));
  fs.mkdirSync(SRV); fs.writeFileSync(path.join(SRV, 'server.properties'), 'motd=x\n');
  fs.writeFileSync(path.join(APP, 'data', 'config.json'), JSON.stringify({ port: PORT, sessions: {}, servers: [{ id: 'atm', name: 'ATM10', dir: SRV, customCmd: `node "${path.join(SRC, 'test', 'fakemc.js')}"`, autoRestart: false, priority: 'above', backup: { everyHours: 0, keep: 2 } }] }));
  const app = spawn('node', ['server.js'], { cwd: APP }); let out = ''; app.stdout.on('data', d => out += d); app.stderr.on('data', d => out += d);
  let cookie = '';
  const api = async (m, u, b) => { const r = await fetch(`http://127.0.0.1:${PORT}${u}`, { method: m, headers: { cookie, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return r.json(); };
  const serverNices = () => { const pid = JSON.parse(fs.readFileSync(path.join(APP, 'data', 'run-state.json'), 'utf8')).children.atm.pid; return tree(pid).map(niceOf).filter(n => n !== null); };
  try {
    await sleep(1500); await api('POST', '/api/setup', { password: 'secret123' });
    await api('POST', '/api/servers/atm/start'); await sleep(4000);
    let n = serverNices();
    check('"above normal" is set when the server starts (every process of it)', n.length && n.every(x => x === -5), JSON.stringify(n));
    await api('PUT', '/api/servers/atm', { priority: 'high' }); await sleep(1500); n = serverNices();
    check('changing it to "high" applies straight away', n.length && n.every(x => x === -10), JSON.stringify(n));
    await api('PUT', '/api/servers/atm', { priority: 'normal' }); await sleep(1500); n = serverNices();
    check('and back to "normal"', n.length && n.every(x => x === 0), JSON.stringify(n));
    const r = await api('PUT', '/api/servers/atm', { priority: 'realtime' });
    check('only normal / above normal / high are allowed', /Pick normal/.test(r.error || ''), JSON.stringify(r));
    check('nothing crashed', !/TypeError|ReferenceError|SyntaxError/.test(out), out.slice(-1500));
  } catch (e) { bad++; console.log('FAIL  the test itself stopped: ' + e.stack); } finally {
    app.kill(); try { execSync(`pkill -f "${path.join(SRC, 'test', 'fakemc.js')}"`); } catch {} try { execSync(`pkill -f "${path.join(APP, 'lib', 'host.js')}"`); } catch {}
    await sleep(700); fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    console.log(`\n${ok} passed, ${bad} failed`); if (bad) console.log(out.slice(-2000)); process.exit(bad ? 1 : 0);
  }
})();
