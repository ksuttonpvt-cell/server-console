// Pack update test: version checks, preparing an update from a server-files zip, applying it,
// a failed update, and rolling back. Uses a pretend server, pretend Discord and pretend pack sites.
'use strict';
process.env.MCD_NO_SELFUPDATE = process.env.MCD_NO_SELFUPDATE || '1';   // test copies never update themselves from the real GitHub
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const { spawn, execSync } = require('child_process');
const SRC = path.resolve(__dirname, '..'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mcup-'));
const APP = path.join(TMP, 'app'), SRV = path.join(TMP, 'srv'), PORT = 19200 + Math.floor(Math.random() * 90);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, bad = 0; const check = (name, cond, extra = '') => { cond ? ok++ : bad++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); };
const w = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
const r = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
const ls = d => { try { return fs.readdirSync(d).sort(); } catch { return []; } };
function makeZip(name, files) {                         // a server-files zip with one top folder, like ATM's
  const dir = path.join(TMP, 'zipsrc-' + name); for (const [f, t] of Object.entries(files)) w(path.join(dir, name.replace(/\.zip$/, ''), f), t);
  execSync(`python3 -I -c "import shutil,sys; shutil.make_archive(sys.argv[1], 'zip', sys.argv[2])" "${path.join(TMP, name.replace(/\.zip$/, ''))}" "${dir}"`);
  return path.join(TMP, name);
}

(async () => {
  // ---- the "8.7" server
  for (const m of ['a-1.0.jar', 'b-1.0.jar', 'polymorph-1.0.jar', 'Chunky-NeoForge-1.4.27.jar']) w(path.join(SRV, 'mods', m), m);
  w(path.join(SRV, 'config', 'x.toml'), 'old config'); w(path.join(SRV, 'kubejs', 's.js'), 'old script');
  w(path.join(SRV, 'local', 'mine.txt'), 'my own'); w(path.join(SRV, 'local', 'pack.txt'), 'pack v1');
  w(path.join(SRV, 'startserver.bat'), 'set NEOFORGE_VERSION=21.1.266\n'); w(path.join(SRV, 'user_jvm_args.txt'), '-Xmx12G\n');
  w(path.join(SRV, 'server.properties'), 'motd=All The Mods 10 - 8.7\nenable-rcon=false\n');
  w(path.join(SRV, 'world', 'level.dat'), 'level'); w(path.join(SRV, 'world', 'region', 'r.0.0.mca'), 'map v1');
  const good = makeZip('ServerFiles-8.8.zip', { 'mods/a-1.1.jar': 'a2', 'mods/b-1.0.jar': 'b-1.0.jar', 'mods/c-1.0.jar': 'c', 'config/x.toml': 'new config', 'kubejs/s.js': 'new script',
    'local/pack.txt': 'pack v2', 'startserver.bat': 'set NEOFORGE_VERSION=21.1.268\n', 'user_jvm_args.txt': '-Xmx8G\n', 'server.properties': 'motd=A Minecraft Server\n', 'server-icon.png': 'png' });
  const broken = makeZip('ServerFiles-8.9.zip', { 'mods/a-1.2.jar': 'a3', 'mods/crashme.jar': 'boom', 'config/x.toml': 'newer config', 'startserver.bat': 'set NEOFORGE_VERSION=21.1.268\n' });
  // ---- pretend Discord + pretend cfwidget / FTB
  const msgs = []; let latest = '8.8';
  const mock = http.createServer((q, s) => {
    if (q.url.startsWith('/cfwidget/')) return s.end(JSON.stringify({ id: 925200, files: [{ id: 1, display: 'All the Mods 10-8.7', name: 'x', type: 'release', uploaded_at: '2026-12-08T00:00:00Z' }, { id: 2, display: `All the Mods 10-${latest}`, name: 'y', type: 'release', uploaded_at: '2026-12-19T00:00:00Z' }] }));
    let t = ''; q.on('data', d => t += d); q.on('end', () => { msgs.push(JSON.parse(t)); s.end(JSON.stringify({ status: 200, json: null })); });
  }).listen(0);
  const mp = mock.address().port;
  execSync(`cp -r "${SRC}/." "${APP}"`); fs.rmSync(path.join(APP, 'data'), { recursive: true, force: true }); fs.mkdirSync(path.join(APP, 'data'));
  w(path.join(APP, 'data', 'config.json'), JSON.stringify({ port: PORT, sessions: {}, discord: { webhook: 'https://discord.com/api/webhooks/1/alerts', liveStatus: false },
    servers: [{ id: 'aaa', name: 'All the Mods 10', packName: 'ATM10', dir: SRV, customCmd: `node "${path.join(SRC, 'test', 'fakemc.js')}"`, autoRestart: true, backup: { everyHours: 0, keep: 5 } }] }));
  const app = spawn('node', ['server.js'], { cwd: APP, env: { ...process.env, MCD_DISCORD_MOCK: `http://127.0.0.1:${mp}`, MCD_CFWIDGET: `http://127.0.0.1:${mp}/cfwidget` } });
  let out = ''; app.stdout.on('data', d => out += d); app.stderr.on('data', d => out += d);
  let cookie = '';
  const api = async (m, u, b) => { const res = await fetch(`http://127.0.0.1:${PORT}${u}`, { method: m, headers: { cookie, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return res.json(); };
  const waitPhase = async (phases, ms = 60000) => { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await api('GET', '/api/servers/aaa/updates'); if (phases.includes(v.upd.phase)) return v; await sleep(700); } return v; };
  const titles = () => msgs.flatMap(m => (m.body.embeds || []).map(e => `${e.title} :: ${e.description}`));
  try {
    await sleep(1500); await api('POST', '/api/setup', { password: 'secret123' });
    let v = await api('GET', '/api/servers/aaa/updates');
    check('pack guessed from the name (CurseForge all-the-mods-10), version 8.7 read from the MOTD', v.pack.source === 'curseforge' && v.pack.project === 'all-the-mods-10' && v.installed === '8.7', JSON.stringify(v.pack) + v.installed);
    await api('POST', '/api/servers/aaa/start'); await sleep(2500);
    v = await api('POST', '/api/servers/aaa/updates/check');
    check('finds 8.8 is newer', v.latest && v.latest.version === '8.8' && v.latest.newer, JSON.stringify(v.latest));
    await sleep(300);
    check('Discord: "New version" alert', titles().some(t => /New version: ATM10 8\.8/.test(t)), titles().join(' | '));
    v = await api('POST', '/api/servers/aaa/updates/prepare', { zip: good });
    const p = v.upd.plan;
    check('preview: replaces mods/config/kubejs, merges local, keeps your settings', p && ['config', 'kubejs', 'mods'].every(d => p.replace.includes(d)) && p.merge.includes('local') && p.keep.includes('user_jvm_args.txt') && p.keep.includes('server.properties'), JSON.stringify(p));
    check('preview: 1 new, 1 updated, 1 unchanged mod; Chunky + polymorph not in the new pack', p.mods.added.join() === 'c-1.0.jar' && p.mods.updated.length === 1 && p.mods.unchanged === 1 && p.mods.leftovers.map(l => l.file).sort().join() === 'Chunky-NeoForge-1.4.27.jar,polymorph-1.0.jar', JSON.stringify(p.mods));
    check('preview: NeoForge 21.1.266 → 21.1.268, version 8.8', p.neoforge.from === '21.1.266' && p.neoforge.to === '21.1.268' && p.version === '8.8');
    check('nothing changed on the server yet', r(path.join(SRV, 'config', 'x.toml')) === 'old config' && ls(path.join(SRV, 'mods')).length === 4);
    await api('POST', '/api/servers/aaa/updates/apply', { keepMods: ['Chunky-NeoForge-1.4.27.jar'] });
    v = await waitPhase(['done', 'failed']);
    check('update finishes and the server runs again', v.upd.phase === 'done' && v.running, JSON.stringify(v.upd));
    check('mods: new pack + your Chunky, no leftover polymorph', ls(path.join(SRV, 'mods')).join() === 'Chunky-NeoForge-1.4.27.jar,a-1.1.jar,b-1.0.jar,c-1.0.jar', ls(path.join(SRV, 'mods')).join());
    check('configs and scripts replaced', r(path.join(SRV, 'config', 'x.toml')) === 'new config' && r(path.join(SRV, 'kubejs', 's.js')) === 'new script');
    check('local merged: pack file updated, your own file kept', r(path.join(SRV, 'local', 'pack.txt')) === 'pack v2' && r(path.join(SRV, 'local', 'mine.txt')) === 'my own');
    check('your memory settings and server.properties kept; MOTD now 8.8', r(path.join(SRV, 'user_jvm_args.txt')) === '-Xmx12G\n' && /motd=All The Mods 10 - 8\.8/.test(r(path.join(SRV, 'server.properties'))) && /enable-rcon=false/.test(r(path.join(SRV, 'server.properties'))));
    check('new startserver.bat and server icon copied; world untouched', /21\.1\.268/.test(r(path.join(SRV, 'startserver.bat'))) && r(path.join(SRV, 'server-icon.png')) === 'png' && r(path.join(SRV, 'world', 'region', 'r.0.0.mca')) === 'map v1');
    const bk = (await api('GET', '/api/servers/aaa/backups')).backups;
    check('a checked backup was made before the update', bk.some(b => /_update\./.test(b.file) && b.check && b.check.state === 'ok'), JSON.stringify(bk));
    check('Discord: "Updated to 8.8"', titles().some(t => /Updated to 8\.8/.test(t)), titles().join(' | '));
    check('installed version is now 8.8', v.installed === '8.8', v.installed);
    // ---- a broken update, then roll back
    w(path.join(SRV, 'world', 'region', 'r.0.0.mca'), 'map v2 (played on 8.8)');
    latest = '8.9';
    v = await api('POST', '/api/servers/aaa/updates/prepare', { zip: broken });
    check('remembers that you keep Chunky', v.upd.plan.mods.leftovers.find(l => l.file === 'Chunky-NeoForge-1.4.27.jar')?.keep === true, JSON.stringify(v.upd.plan.mods.leftovers));
    await api('POST', '/api/servers/aaa/updates/apply', { keepMods: ['Chunky-NeoForge-1.4.27.jar'] });
    v = await waitPhase(['done', 'failed']);
    check('a broken update is reported as failed, with the reason', v.upd.phase === 'failed' && /crashme needs neoforge 99\.0/.test(v.upd.error), JSON.stringify(v.upd.error));
    await sleep(500);
    check('Discord: "Update to 8.9 failed" with the reason and "Roll back"', titles().some(t => /Update to 8\.9 failed/.test(t) && /crashme/.test(t) && /Roll back/.test(t)), titles().join(' | '));
    check('no automatic restarts during the failed update', !/Auto-restart in 10 seconds/.test(JSON.stringify(await api('GET', '/api/servers/aaa/updates'))));
    w(path.join(SRV, 'world', 'region', 'r.0.0.mca'), 'map v3 (damaged by 8.9)');
    await api('POST', '/api/servers/aaa/updates/rollback', { restoreWorld: true });
    v = await waitPhase(['rolledback', 'failed']); await sleep(3000);
    check('rolled back: 8.8 mods and configs are back', ls(path.join(SRV, 'mods')).join() === 'Chunky-NeoForge-1.4.27.jar,a-1.1.jar,b-1.0.jar,c-1.0.jar' && r(path.join(SRV, 'config', 'x.toml')) === 'new config', ls(path.join(SRV, 'mods')).join());
    check('world restored from just before the update', r(path.join(SRV, 'world', 'region', 'r.0.0.mca')) === 'map v2 (played on 8.8)', r(path.join(SRV, 'world', 'region', 'r.0.0.mca')));
    check('MOTD back to 8.8, server running again', /8\.8/.test(r(path.join(SRV, 'server.properties'))) && (await api('GET', '/api/servers/aaa/updates')).running);
    check('history shows both updates', (await api('GET', '/api/servers/aaa/updates')).history.filter(h => h.state !== 'prepared').map(h => h.state).join() === 'rolled back,applied');
    check('nothing crashed', !/TypeError|ReferenceError|SyntaxError/.test(out), out.slice(-1500));
  } finally {
    app.kill(); mock.close(); try { execSync(`pkill -f "${path.join(SRC, 'test', 'fakemc.js')}"`); } catch {}
    await sleep(700); fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    console.log(`\n${ok} passed, ${bad} failed`); if (bad) console.log(out.slice(-2500)); process.exit(bad ? 1 : 0);
  }
})();
