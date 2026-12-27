// "Find servers in a folder" test, with a folder layout like E:\MC Servers.
'use strict';
process.env.MCD_NO_SELFUPDATE = process.env.MCD_NO_SELFUPDATE || '1';   // test copies never update themselves from the real GitHub
const fs = require('fs'), path = require('path'), os = require('os');
const { spawn, execSync } = require('child_process');
const SRC = path.resolve(__dirname, '..'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mcscan-'));
const APP = path.join(TMP, 'app'), ROOT = path.join(TMP, 'MC Servers'), PORT = 19700 + Math.floor(Math.random() * 90);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, bad = 0; const check = (name, cond, extra = '') => { cond ? ok++ : bad++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); };
const w = (f, t = 'x') => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
(async () => {
  const atm = path.join(ROOT, 'ATM 10', 'ATM 10', 'server'), evo = path.join(ROOT, 'FTB E2');
  w(path.join(atm, 'server.properties'), 'motd=All The Mods 10 - 8.8\n'); w(path.join(atm, 'startserver.bat')); w(path.join(atm, 'mods', 'a.jar'));
  w(path.join(atm, 'world', 'level.dat')); w(path.join(atm, 'world', 'deep', 'server.properties'));          // must not be found inside a server
  w(path.join(evo, 'server.properties'), 'motd=FTB Evolution 2 - 1.13.2\n'); w(path.join(evo, 'run.bat')); w(path.join(evo, 'mods', 'b.jar'));
  w(path.join(ROOT, 'Old Stuff', 'notes.txt'));
  execSync(`cp -r "${SRC}/." "${APP}"`); fs.rmSync(path.join(APP, 'data'), { recursive: true, force: true }); fs.mkdirSync(path.join(APP, 'data'));
  fs.writeFileSync(path.join(APP, 'data', 'config.json'), JSON.stringify({ port: PORT, sessions: {}, servers: [] }));
  const app = spawn('node', ['server.js'], { cwd: APP }); let out = ''; app.stdout.on('data', d => out += d); app.stderr.on('data', d => out += d);
  let cookie = '';
  const api = async (m, u, b) => { const r = await fetch(`http://127.0.0.1:${PORT}${u}`, { method: m, headers: { cookie, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return r.json(); };
  try {
    await sleep(1500); await api('POST', '/api/setup', { password: 'secret123' });
    let j = await api('GET', `/api/scan?path=${encodeURIComponent(ROOT)}`);
    const names = j.servers.map(x => x.name).sort().join('|');
    check('finds both servers (and not the folder inside a world)', j.servers.length === 2 && names === 'ATM 10|FTB E2', JSON.stringify(j.servers));
    check('guesses each pack', j.servers.find(x => x.name === 'ATM 10').pack.source === 'curseforge' && j.servers.find(x => x.name === 'FTB E2').pack.source === 'ftb', JSON.stringify(j.servers.map(x => x.pack)));
    const r = await api('POST', '/api/servers/many', { servers: j.servers.map(x => ({ dir: x.dir, name: x.name === 'FTB E2' ? 'FTB Evolution 2' : 'All the Mods 10' })) });
    check('adds the picked servers with the names given', r.added.length === 2 && r.added.map(x => x.name).sort().join() === 'All the Mods 10,FTB Evolution 2', JSON.stringify(r));
    j = await api('GET', `/api/scan?path=${encodeURIComponent(ROOT)}`);
    check('a second look marks them as already added', j.servers.every(x => x.added), JSON.stringify(j.servers.map(x => x.added)));
    const again = await api('POST', '/api/servers/many', { servers: [{ dir: atm, name: 'dup' }] });
    check('adding the same server twice is refused', again.added.length === 0 && /already/.test(again.errors[0] || ''), JSON.stringify(again));
    const miss = await api('GET', `/api/scan?path=${encodeURIComponent(path.join(TMP, 'nope'))}`);
    check('a folder that does not exist is reported', /does not exist/.test(miss.error || ''));
  } finally {
    app.kill(); await sleep(700); fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    console.log(`\n${ok} passed, ${bad} failed`); if (bad) console.log(out.slice(-1500)); process.exit(bad ? 1 : 0);
  }
})();
