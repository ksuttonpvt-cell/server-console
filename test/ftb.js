// FTB update test: builds a pack version from a pretend FTB file list, reusing files the server
// already has, then runs the whole update in the console.
'use strict';
process.env.MCD_NO_SELFUPDATE = process.env.MCD_NO_SELFUPDATE || '1';   // test copies never update themselves from the real GitHub
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), crypto = require('crypto');
const { spawn, execSync } = require('child_process');
const SRC = path.resolve(__dirname, '..'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mcftb-'));
const APP = path.join(TMP, 'app'), SRV = path.join(TMP, 'srv'), PORT = 19400 + Math.floor(Math.random() * 90);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, bad = 0; const check = (name, cond, extra = '') => { cond ? ok++ : bad++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); };
const w = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
const r = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
const ls = d => { try { return fs.readdirSync(d).sort(); } catch { return []; } };
const sha1 = t => crypto.createHash('sha1').update(t).digest('hex');

(async () => {
  // what FTB says version 1.13.2 contains
  const blobs = {}, hits = [];
  const file = (p, name, content, extra = {}) => { const id = Object.keys(blobs).length; blobs[id] = content; return { path: p, name, url: `BASE/blob/${id}`, mirrors: [], sha1: sha1(content), size: Buffer.byteLength(content), clientonly: false, ...extra }; };
  const files = [
    file('./mods', 'same-1.0.jar', 'same jar'), file('./mods', 'new-2.0.jar', 'new jar'), file('./mods', 'fancyclouds-1.0.jar', 'client only', { clientonly: true }),
    file('./config', 'a.toml', 'config a'), file('./config/sub', 'b.toml', 'config b v2'), file('./kubejs/server_scripts', 's.js', 'script v2'),
    file('./datapacks/pack', 'x.json', '{"x":2}'), file('./shaderpacks', 'pretty.zip', 'shader'), file('./', 'default-server.properties', 'motd=FTB'),
  ];
  let corrupt = false;
  const mock = http.createServer((q, s) => {
    const base = `http://127.0.0.1:${mock.address().port}`;
    if (q.url === '/ftb/modpack/135') return s.end(JSON.stringify({ id: 135, name: 'FTB Evolution 2', versions: [{ id: 1, name: '1.13.1', type: 'release', updated: 1000 }, { id: 2, name: '1.13.2', type: 'release', updated: 2000 }] }));
    if (q.url === '/ftb/modpack/135/2') return s.end(JSON.stringify({ id: 2, name: '1.13.2', targets: [{ name: 'minecraft', version: '26.1.2' }, { name: 'neoforge', version: '26.1.2.130' }], files: files.map(f => ({ ...f, url: f.url.replace('BASE', base) })) }));
    if (q.url === '/ftb/modpack/135/9') return s.end(JSON.stringify({ id: 9, name: 'evil', files: [{ path: './../..', name: 'x.txt', url: base + '/blob/0', sha1: sha1('same jar') }] }));
    const m = q.url.match(/^\/blob\/(\d+)$/); if (m) { hits.push(+m[1]); return s.end(corrupt ? 'garbage' : blobs[m[1]]); }
    let t = ''; q.on('data', d => t += d); q.on('end', () => s.end(JSON.stringify({ status: 200, json: null })));
  }).listen(0);
  const mp = mock.address().port; process.env.MCD_FTB_API = `http://127.0.0.1:${mp}/ftb`;
  const ftb = require('../lib/ftb');

  // the "1.13.1" server
  w(path.join(SRV, 'mods', 'same-1.0.jar'), 'same jar'); w(path.join(SRV, 'mods', 'old-1.0.jar'), 'old jar');
  w(path.join(SRV, 'config', 'a.toml'), 'config a'); w(path.join(SRV, 'config', 'sub', 'b.toml'), 'config b v1');
  w(path.join(SRV, 'kubejs', 'server_scripts', 's.js'), 'script v1'); w(path.join(SRV, 'world', 'level.dat'), 'l'); w(path.join(SRV, 'world', 'region', 'r.0.0.mca'), 'map');
  w(path.join(SRV, 'server.properties'), 'motd=FTB Evolution 2 - 1.13.1\nserver-port=25565\n'); w(path.join(SRV, 'user_jvm_args.txt'), '-Xmx10G\n');
  try {
    // ---- the builder on its own
    const out = path.join(TMP, 'build'); hits.length = 0;
    const res = await ftb.build(SRV, '135', 2, out);
    check('only changed and new files are downloaded; matching ones are reused', res.reused === 2 && res.downloaded === 5 && hits.length === 5, JSON.stringify({ reused: res.reused, downloaded: res.downloaded, hits }));
    check('client-only mods and shader packs are left out', !fs.existsSync(path.join(out, 'mods', 'fancyclouds-1.0.jar')) && !fs.existsSync(path.join(out, 'shaderpacks')));
    check('files land in the right folders with the right contents', r(path.join(out, 'config', 'sub', 'b.toml')) === 'config b v2' && r(path.join(out, 'mods', 'same-1.0.jar')) === 'same jar' && r(path.join(out, 'default-server.properties')) === 'motd=FTB');
    check('records the version and NeoForge version', JSON.parse(r(path.join(out, '.ftb-version.json'))).neoforge === '26.1.2.130');
    let err = await ftb.build(SRV, '135', 9, path.join(TMP, 'evil')).then(() => null, e => e.message);
    check('an unsafe path in the file list is refused', /unsafe path/.test(err || ''), err);
    corrupt = true; err = await ftb.build(path.join(TMP, 'empty'), '135', 2, path.join(TMP, 'bad')).then(() => null, e => e.message); corrupt = false;
    check('a damaged download is caught by its checksum', /checksum/.test(err || ''), err);

    // ---- the whole update inside the console
    execSync(`cp -r "${SRC}/." "${APP}"`); fs.rmSync(path.join(APP, 'data'), { recursive: true, force: true }); fs.mkdirSync(path.join(APP, 'data'));
    w(path.join(APP, 'data', 'config.json'), JSON.stringify({ port: PORT, sessions: {}, discord: { webhook: 'https://discord.com/api/webhooks/1/a', liveStatus: false },
      servers: [{ id: 'evo', name: 'FTB Evolution 2', packName: 'Evo2', dir: SRV, customCmd: `node "${path.join(SRC, 'test', 'fakemc.js')}"`, autoRestart: false, backup: { everyHours: 0, keep: 3 } }] }));
    const app = spawn('node', ['server.js'], { cwd: APP, env: { ...process.env, MCD_DISCORD_MOCK: `http://127.0.0.1:${mp}/discord`, MCD_FTB_API: `http://127.0.0.1:${mp}/ftb` } });
    let log = ''; app.stdout.on('data', d => log += d); app.stderr.on('data', d => log += d);
    let cookie = '';
    const api = async (m, u, b) => { const x = await fetch(`http://127.0.0.1:${PORT}${u}`, { method: m, headers: { cookie, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); const sc = x.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return x.json(); };
    const waitPhase = async (ph, ms = 60000) => { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await api('GET', '/api/servers/evo/updates'); if (ph.includes(v.upd.phase)) return v; await sleep(700); } return v; };
    try {
      await sleep(1500); await api('POST', '/api/setup', { password: 'secret123' });
      let v = await api('GET', '/api/servers/evo/updates');
      check('recognised as FTB pack 135, on 1.13.1', v.pack.source === 'ftb' && v.pack.project === '135' && v.installed === '1.13.1', JSON.stringify(v.pack) + v.installed);
      v = await api('POST', '/api/servers/evo/updates/check');
      check('1.13.2 is newer and can be built automatically', v.latest && v.latest.version === '1.13.2' && v.latest.newer && v.latest.canDownload, JSON.stringify(v.latest));
      await api('POST', '/api/servers/evo/updates/download');
      v = await waitPhase(['ready', 'idle']);
      const p = v.upd.plan;
      check('preview is ready: datapacks/mods/config/kubejs replaced, old mod listed as leftover, NeoForge 26.1.2.130', v.upd.phase === 'ready' && ['config', 'datapacks', 'kubejs', 'mods'].every(d => p.replace.includes(d)) && p.mods.leftovers.map(l => l.file).join() === 'old-1.0.jar' && p.neoforge.to === '26.1.2.130', JSON.stringify(v.upd).slice(0, 600));
      await api('POST', '/api/servers/evo/updates/apply', { keepMods: [] });
      v = await waitPhase(['done', 'failed']);
      check('update finishes and the server runs', v.upd.phase === 'done' && v.running, JSON.stringify(v.upd).slice(0, 400));
      check('server has the 1.13.2 files and kept its settings and world', ls(path.join(SRV, 'mods')).join() === 'new-2.0.jar,same-1.0.jar' && r(path.join(SRV, 'config', 'sub', 'b.toml')) === 'config b v2' && r(path.join(SRV, 'user_jvm_args.txt')) === '-Xmx10G\n' && r(path.join(SRV, 'world', 'region', 'r.0.0.mca')) === 'map' && /1\.13\.2/.test(r(path.join(SRV, 'server.properties'))), ls(path.join(SRV, 'mods')).join());
      const h = await api('GET', '/api/health');
      check('console now knows this server needs Java 25 (from NeoForge 26.1.2.130)', h.servers[0].javaNeeded === 25, JSON.stringify(h.servers[0]));
      await api('POST', '/api/servers/evo/updates/rollback', { restoreWorld: false }); v = await waitPhase(['rolledback', 'failed']); await sleep(2500);
      check('rollback puts the 1.13.1 files back', ls(path.join(SRV, 'mods')).join() === 'old-1.0.jar,same-1.0.jar' && r(path.join(SRV, 'config', 'sub', 'b.toml')) === 'config b v1' && !fs.existsSync(path.join(SRV, '.ftb-version.json')), ls(path.join(SRV, 'mods')).join());
      check('nothing crashed', !/TypeError|ReferenceError|SyntaxError/.test(log), log.slice(-1500));
    } finally { app.kill(); }
  } finally {
    mock.close(); try { execSync(`pkill -f "${path.join(SRC, 'test', 'fakemc.js')}"`); } catch {}
    await sleep(700); fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    console.log(`\n${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
  }
})();
