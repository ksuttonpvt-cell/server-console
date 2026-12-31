// Install Chunky / spark from (a pretend) Modrinth: right build for the loader and Minecraft
// version, SHA-1 checked, refused when already installed or when the download is damaged.
'use strict';
process.env.MCD_NO_SELFUPDATE = process.env.MCD_NO_SELFUPDATE || '1';   // test copies never update themselves from the real GitHub
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), zlib = require('zlib'), crypto = require('crypto');
const { spawn, execSync } = require('child_process');
const SRC = path.resolve(__dirname, '..'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mcinst-'));
const APP = path.join(TMP, 'app'), SRV = path.join(TMP, 'srv'), PORT = 19850 + Math.floor(Math.random() * 30);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, bad = 0; const check = (name, cond, extra = '') => { cond ? ok++ : bad++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); };
function jar(toml) {   // a one-file zip that looks like a mod
  const data = Buffer.from(toml), n = Buffer.from('META-INF/neoforge.mods.toml'), crc = zlib.crc32(data) >>> 0;
  const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
  const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28);
  const cd = Buffer.concat([c, n]), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(1, 8); e.writeUInt16LE(1, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(30 + n.length + data.length, 16);
  return Buffer.concat([h, n, data, cd, e]);
}
(async () => {
  const chunky = jar('[[mods]]\nmodId="chunky"\ndisplayName="Chunky"\nversion="1.4.23"\n'), spark = jar('[[mods]]\nmodId="spark"\nversion="1.10.124"\n');
  const sha = b => crypto.createHash('sha1').update(b).digest('hex'), asked = [];
  const mr = http.createServer((q, s) => {
    const u = new URL(q.url, 'http://x'); asked.push(decodeURIComponent(u.pathname + u.search));
    const base = `http://127.0.0.1:${mr.address().port}`;
    let m = /^\/v2\/project\/(\w+)\/version$/.exec(u.pathname);
    if (m) {
      const gv = JSON.parse(u.searchParams.get('game_versions'))[0], ld = JSON.parse(u.searchParams.get('loaders'))[0];
      if (gv !== '1.21.1' || ld !== 'neoforge') return s.end('[]');
      if (m[1] === 'chunky') return s.end(JSON.stringify([{ version_number: '1.4.23', version_type: 'release', files: [{ primary: true, filename: 'Chunky-NeoForge-1.4.23.jar', url: base + '/f/chunky.jar', hashes: { sha1: sha(chunky) } }] }]));
      if (m[1] === 'spark') return s.end(JSON.stringify([{ version_number: '1.10.124', version_type: 'release', files: [{ primary: true, filename: 'spark-1.10.124-neoforge.jar', url: base + '/f/spark.jar', hashes: { sha1: 'deadbeef' } }] }]));   // wrong check on purpose
    }
    if (u.pathname === '/f/chunky.jar') return s.end(chunky);
    if (u.pathname === '/f/spark.jar') return s.end(spark);
    s.writeHead(404); s.end();
  }).listen(0);
  execSync(`cp -r "${SRC}/." "${APP}"`); fs.rmSync(path.join(APP, 'data'), { recursive: true, force: true }); fs.mkdirSync(path.join(APP, 'data'));
  const EVO = path.join(TMP, 'evo');
  for (const [d, neo] of [[SRV, '21.1.268'], [EVO, '26.1.2.7']]) { fs.mkdirSync(path.join(d, 'mods'), { recursive: true }); fs.writeFileSync(path.join(d, 'server.properties'), 'motd=x\n'); fs.writeFileSync(path.join(d, 'startserver.bat'), `set NEOFORGE_VERSION=${neo}\n`); }
  fs.writeFileSync(path.join(APP, 'data', 'config.json'), JSON.stringify({ port: PORT, sessions: {}, servers: [{ id: 'atm', name: 'ATM10', dir: SRV, backup: { everyHours: 0, keep: 2 } }, { id: 'evo', name: 'Evo2', dir: EVO, backup: { everyHours: 0, keep: 2 } }] }));
  const app = spawn('node', ['server.js'], { cwd: APP, env: { ...process.env, MCD_MODRINTH: `http://127.0.0.1:${mr.address().port}/v2` } }); let out = ''; app.stdout.on('data', d => out += d); app.stderr.on('data', d => out += d);
  let cookie = '';
  const api = async (m, u, b) => { const r = await fetch(`http://127.0.0.1:${PORT}${u}`, { method: m, headers: { cookie, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return r.json(); };
  try {
    await sleep(1500); await api('POST', '/api/setup', { password: 'secret123' });
    check('before: Chunky is missing', (await api('GET', '/api/servers/atm/pregen')).hasChunky === false);
    let r = await api('POST', '/api/servers/atm/install-mod', { mod: 'chunky' });
    check('installs the NeoForge 1.21.1 build of Chunky (worked out from NeoForge 21.1.268)', r.ok && r.mc === '1.21.1' && r.loader === 'neoforge' && fs.existsSync(path.join(SRV, 'mods', 'Chunky-NeoForge-1.4.23.jar')) && asked.some(a => /chunky\/version\?loaders=\["neoforge"\]&game_versions=\["1\.21\.1"\]/.test(a)), JSON.stringify(r) + asked.join(' '));
    check('the file is exactly what Modrinth published', fs.readFileSync(path.join(SRV, 'mods', 'Chunky-NeoForge-1.4.23.jar')).equals(chunky));
    check('after: the pregeneration card sees Chunky', (await api('GET', '/api/servers/atm/pregen')).hasChunky === true);
    r = await api('POST', '/api/servers/atm/install-mod', { mod: 'chunky' });
    check('installing it twice is caught', /already installed/.test(r.error || ''), JSON.stringify(r));
    r = await api('POST', '/api/servers/atm/install-mod', { mod: 'spark' });
    check('a damaged download is refused and nothing is saved', /didn't download correctly/.test(r.error || '') && !fs.readdirSync(path.join(SRV, 'mods')).some(f => /spark/.test(f)), JSON.stringify(r));
    r = await api('POST', '/api/servers/evo/install-mod', { mod: 'chunky' });
    check('a Minecraft version with no build gets a clear message (26.1.2 from NeoForge 26.1.2.7)', /no neoforge build for Minecraft 26\.1\.2/.test(r.error || ''), JSON.stringify(r));
    r = await api('POST', '/api/servers/atm/install-mod', { mod: 'somethingelse' });
    check('only Chunky and spark can be installed this way', /Only Chunky and spark/.test(r.error || ''), JSON.stringify(r));
    check('the activity log notes the install', (await api('GET', '/api/activity')).items.some(a => a.action === 'install Chunky'));
    check('nothing crashed', !/TypeError|ReferenceError|SyntaxError/.test(out), out.slice(-1500));
  } catch (e) { bad++; console.log('FAIL  the test itself stopped: ' + e.stack); } finally {
    app.kill(); mr.close(); await sleep(700); fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    console.log(`\n${ok} passed, ${bad} failed`); if (bad) console.log(out.slice(-2000)); process.exit(bad ? 1 : 0);
  }
})();
