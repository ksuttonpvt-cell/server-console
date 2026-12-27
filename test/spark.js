// Spark lag profile test: start a profile, get the report link (page, activity log, Discord),
// one at a time, automatic profile when the lag alert fires, and a server without spark.
'use strict';
process.env.MCD_NO_SELFUPDATE = process.env.MCD_NO_SELFUPDATE || '1';   // test copies never update themselves from the real GitHub
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), zlib = require('zlib');
const { spawn, execSync } = require('child_process');
const SRC = path.resolve(__dirname, '..'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mcspark-'));
const APP = path.join(TMP, 'app'), SRV = path.join(TMP, 'srv'), PORT = 19100 + Math.floor(Math.random() * 90);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, bad = 0; const check = (name, cond, extra = '') => { cond ? ok++ : bad++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); };
function jar(file, toml) {   // a one-file stored zip, enough to look like a mod
  const data = Buffer.from(toml), n = Buffer.from('META-INF/neoforge.mods.toml'), crc = zlib.crc32(data) >>> 0;
  const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
  const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28);
  const cd = Buffer.concat([c, n]), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(1, 8); e.writeUInt16LE(1, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(30 + n.length + data.length, 16);
  fs.writeFileSync(file, Buffer.concat([h, n, data, cd, e]));
}
(async () => {
  execSync(`cp -r "${SRC}/." "${APP}"`); fs.rmSync(path.join(APP, 'data'), { recursive: true, force: true }); fs.mkdirSync(path.join(APP, 'data'));
  fs.mkdirSync(path.join(SRV, 'mods'), { recursive: true }); fs.writeFileSync(path.join(SRV, 'server.properties'), 'motd=x\n'); fs.writeFileSync(path.join(SRV, 'startserver.bat'), 'set NEOFORGE_VERSION=21.1.268\n');
  jar(path.join(SRV, 'mods', 'spark-1.10.124-neoforge.jar'), '[[mods]]\nmodId="spark"\ndisplayName="spark"\nversion="1.10.124"\n');
  const msgs = []; const mock = http.createServer((q, s) => { let t = ''; q.on('data', d => t += d); q.on('end', () => { msgs.push(JSON.parse(t)); s.end(JSON.stringify({ status: 200, json: null })); }); }).listen(0);
  fs.writeFileSync(path.join(APP, 'data', 'config.json'), JSON.stringify({ port: PORT, sessions: {}, discord: { webhook: 'https://discord.com/api/webhooks/1/x', liveStatus: false, events: {} },
    servers: [{ id: 'atm', name: 'ATM10', dir: SRV, customCmd: `node "${path.join(SRC, 'test', 'fakemc.js')}"`, autoRestart: false, backup: { everyHours: 0, keep: 2 } }] }));
  const app = spawn('node', ['server.js'], { cwd: APP, env: { ...process.env, MCD_DISCORD_MOCK: `http://127.0.0.1:${mock.address().port}` } }); let out = ''; app.stdout.on('data', d => out += d); app.stderr.on('data', d => out += d);
  let cookie = '';
  const api = async (m, u, b) => { const r = await fetch(`http://127.0.0.1:${PORT}${u}`, { method: m, headers: { cookie, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return r.json(); };
  const until = async (fn, ms) => { const end = Date.now() + ms; while (Date.now() < end) { const v = await fn(); if (v) return v; await sleep(500); } return null; };
  const alerts = () => msgs.flatMap(m => (m.body.embeds || []).map(e => `${e.title} :: ${e.description}`));
  try {
    await sleep(1500); await api('POST', '/api/setup', { password: 'secret123' });
    let r = await api('POST', '/api/servers/atm/spark', { seconds: 30 });
    check('a stopped server can\'t be profiled', /Start the server first/.test(r.error || ''), JSON.stringify(r));
    await api('POST', '/api/servers/atm/start'); await until(async () => (await api('GET', '/api/servers')).servers[0].status.state === 'running', 20000);
    let s = await api('GET', '/api/servers/atm/spark');
    check('it sees that the spark mod is installed', s.hasSpark === true && s.running === true, JSON.stringify(s));
    r = await api('POST', '/api/servers/atm/spark', { seconds: 10 });
    const r2 = await api('POST', '/api/servers/atm/spark', { seconds: 10 });
    check('one profile at a time', r.seconds === 10 && /already running/.test(r2.error || ''), JSON.stringify([r, r2]));
    s = await until(async () => { const x = await api('GET', '/api/servers/atm/spark'); return x.job && x.job.phase !== 'running' ? x : null; }, 15000);
    check('the report link comes back', s && s.job.phase === 'done' && s.job.url === 'https://spark.lucko.me/Test10', JSON.stringify(s));
    await sleep(500);
    check('...and is posted in Discord and the activity log', alerts().some(a => /Lag report ready/.test(a) && /spark\.lucko\.me\/Test10/.test(a)) && (await api('GET', '/api/activity')).items.some(a => a.action === 'lag profile (Spark)'), alerts().join(' | '));
    // the lag alert starts one by itself
    await api('POST', '/api/servers/atm/command', { cmd: 'lag 9' });
    const auto = await until(async () => alerts().find(a => /spark\.lucko\.me\/Test60/.test(a)), 90000);
    check('when it lags, a profile runs by itself and the link is posted', !!auto && alerts().some(a => /lagging/i.test(a) && /Spark lag profile is running/.test(a)), alerts().join(' | '));
    s = await api('GET', '/api/servers/atm/spark');
    check('...started by "automatic (lag alert)"', s.job.who === 'automatic (lag alert)', JSON.stringify(s.job));
    check('the link is found even with color codes around it', s.job && /^https:\/\/spark\.lucko\.me\/Test\d+$/.test(s.job.url || ''), JSON.stringify(s.job));
    // a spark that doesn't print the link: it's read from spark's own activity file
    fs.writeFileSync(path.join(SRV, 'mods', 'sparkquiet'), '');
    await sleep(1000); r = await api('POST', '/api/servers/atm/spark', { seconds: 10 });
    s = await until(async () => { const x = await api('GET', '/api/servers/atm/spark'); return x.job && x.job.phase !== 'running' ? x : null; }, 30000);
    check('when spark doesn\'t print the link, it\'s read from spark\'s activity file', s && s.job.phase === 'done' && s.job.url === 'https://spark.lucko.me/Quiet10', JSON.stringify(s));
    fs.unlinkSync(path.join(SRV, 'mods', 'sparkquiet'));
    // without spark
    fs.writeFileSync(path.join(SRV, 'mods', 'nospark'), '');
    await api('POST', '/api/servers/atm/spark', { seconds: 10 });
    s = await until(async () => { const x = await api('GET', '/api/servers/atm/spark'); return x.job && x.job.phase !== 'running' ? x : null; }, 15000);
    check('a server without spark gets a clear message', s && s.job.phase === 'failed' && /doesn't have the spark mod/.test(s.job.error), JSON.stringify(s));
    await api('PUT', '/api/servers/atm', { autoSpark: false });
    check('the automatic profile can be switched off', (await api('GET', '/api/servers/atm/spark')).autoSpark === false);
    check('nothing crashed', !/TypeError|ReferenceError|SyntaxError/.test(out), out.slice(-1500));
  } catch (e) { bad++; console.log('FAIL  the test itself stopped: ' + e.stack); } finally {
    app.kill(); mock.close(); try { execSync(`pkill -f "${path.join(SRC, 'test', 'fakemc.js')}"`); } catch {}
    await sleep(700); fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    console.log(`\n${ok} passed, ${bad} failed`); if (bad) console.log(out.slice(-2500)); process.exit(bad ? 1 : 0);
  }
})();
