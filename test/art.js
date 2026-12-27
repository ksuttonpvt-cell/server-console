// Artwork test: pictures read from mod files and the Minecraft game file (pretend ones built
// here), the Mods list, switching a mod off, safety checks, and player heads with a cache.
'use strict';
process.env.MCD_NO_SELFUPDATE = process.env.MCD_NO_SELFUPDATE || '1';   // test copies never update themselves from the real GitHub
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), zlib = require('zlib');
const { spawn, execSync } = require('child_process');
const SRC = path.resolve(__dirname, '..'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mcart-'));
const APP = path.join(TMP, 'app'), SRV = path.join(TMP, 'srv'), PORT = 19300 + Math.floor(Math.random() * 90);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, bad = 0; const check = (name, cond, extra = '') => { cond ? ok++ : bad++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); };
// a tiny PNG (1x1) with a marker in it, so we can tell pictures apart
const png = tag => { const b = Buffer.from('89504e470d0a1a0a0000000d494844520000001000000010080600000000', 'hex'); return Buffer.concat([b, Buffer.from(tag)]); };
// a small zip writer: entries stored, or deflated when deflate=true
function zip(file, entries, deflate) {
  const parts = [], cd = []; let off = 0;
  for (const [name, data0] of Object.entries(entries)) {
    const data = Buffer.from(data0), comp = deflate ? zlib.deflateRawSync(data) : data, n = Buffer.from(name), crc = zlib.crc32 ? zlib.crc32(data) : 0;
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(deflate ? 8 : 0, 8); h.writeUInt32LE(crc >>> 0, 14); h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(deflate ? 8 : 0, 10); c.writeUInt32LE(crc >>> 0, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42);
    parts.push(h, n, comp); cd.push(c, n); off += 30 + n.length + comp.length;
  }
  const cdb = Buffer.concat(cd), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(cd.length / 2, 8); e.writeUInt16LE(cd.length / 2, 10); e.writeUInt32LE(cdb.length, 12); e.writeUInt32LE(off, 16);
  fs.writeFileSync(file, Buffer.concat([...parts, cdb, e]));
}
(async () => {
  execSync(`cp -r "${SRC}/." "${APP}"`); fs.rmSync(path.join(APP, 'data'), { recursive: true, force: true }); fs.mkdirSync(path.join(APP, 'data'));
  fs.mkdirSync(path.join(SRV, 'mods'), { recursive: true }); fs.mkdirSync(path.join(SRV, 'mods-disabled')); fs.writeFileSync(path.join(SRV, 'server.properties'), 'motd=x\n');
  zip(path.join(SRV, 'mods', 'farmersdelight-1.2.jar'), { 'META-INF/neoforge.mods.toml': 'modLoader="javafml"\n[[mods]]\nmodId="farmersdelight"\nversion="${file.jarVersion}"\ndisplayName="Farmer\'s Delight"\nlogoFile="fd_logo.png"\nauthors="vectorwing"\n',
    'META-INF/MANIFEST.MF': 'Implementation-Version: 1.2.3\n', 'fd_logo.png': png('LOGO-FD'), 'assets/farmersdelight/textures/item/tomato.png': png('TOMATO'), 'assets/farmersdelight/textures/item/cabbage.png': png('CABBAGE'), 'assets/farmersdelight/textures/block/stove_side.png': png('SIDE') }, true);
  zip(path.join(SRV, 'mods-disabled', 'oldmod.jar'), { 'META-INF/neoforge.mods.toml': "[[mods]]\nmodId='oldmod'\ndisplayName='Old Mod'\nversion='0.1'\n" }, false);
  const game = path.join(TMP, '1.21.1.jar');
  zip(game, { 'assets/minecraft/textures/item/diamond.png': png('DIAMOND'), 'assets/minecraft/textures/block/dirt.png': png('DIRT'), 'data/x.json': '{}' }, true);
  let headHits = 0; const heads = http.createServer((q, s) => { headHits++; if (heads.down) { s.writeHead(500); return s.end(); } s.writeHead(200, { 'content-type': 'image/png' }); s.end(png('HEAD:' + q.url)); }).listen(0);
  fs.writeFileSync(path.join(APP, 'data', 'config.json'), JSON.stringify({ port: PORT, sessions: {}, art: { gameJar: game }, servers: [{ id: 'atm', name: 'ATM10', dir: SRV, backup: { everyHours: 0, keep: 2 } }] }));
  const app = spawn('node', ['server.js'], { cwd: APP, env: { ...process.env, MCD_HEADS: `http://127.0.0.1:${heads.address().port}/avatar` } }); let out = ''; app.stdout.on('data', d => out += d); app.stderr.on('data', d => out += d);
  let cookie = '';
  const raw = async (u, auth = true) => { const r = await fetch(`http://127.0.0.1:${PORT}${u}`, { headers: auth ? { cookie } : {} }); return { status: r.status, type: r.headers.get('content-type'), body: Buffer.from(await r.arrayBuffer()) }; };
  const api = async (m, u, b) => { const r = await fetch(`http://127.0.0.1:${PORT}${u}`, { method: m, headers: { cookie, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return r.json(); };
  const has = (r, tag) => r.status === 200 && r.body.includes(Buffer.from(tag));
  try {
    await sleep(1500); await api('POST', '/api/setup', { password: 'secret123' });
    const a = await api('GET', '/api/art');
    check('finds the game\'s pictures', a.game === game && a.vanilla.includes('diamond') && a.vanilla.includes('dirt') && !a.vanilla.includes('emerald'), JSON.stringify(a));
    check('a vanilla picture, read from inside the (compressed) game file', has(await raw('/api/art/v/diamond'), 'DIAMOND') && (await raw('/api/art/v/diamond')).type === 'image/png');
    check('a picture the game file doesn\'t have: not found', (await raw('/api/art/v/emerald')).status === 404);
    check('pictures need a login', (await raw('/api/art/v/diamond', false)).status === 401);
    const m = await api('GET', '/api/servers/atm/mods'), fd = m.mods.find(x => x.id === 'farmersdelight'), old = m.mods.find(x => x.id === 'oldmod');
    check('lists mods with name (apostrophe kept), version and author', fd && fd.name === "Farmer's Delight" && fd.version === '1.2.3' && fd.authors === 'vectorwing' && fd.logo && fd.pics === 2, JSON.stringify(fd));   // stove_side is skipped: block sides look odd on their own
    check('switched-off mods are listed too', old && old.enabled === false && old.name === 'Old Mod', JSON.stringify(old));
    const pic = (f, n) => raw(`/api/servers/atm/mods/pic?f=${encodeURIComponent(f)}&n=${n}`);
    check('a mod\'s logo and its item pictures', has(await pic('farmersdelight-1.2.jar', -1), 'LOGO-FD') && has(await pic('farmersdelight-1.2.jar', 0), 'CABBAGE') && has(await pic('farmersdelight-1.2.jar', 1), 'TOMATO'));
    check('no reading outside the mods\' pictures', (await pic('../server.properties', -1)).status === 404 && (await pic('farmersdelight-1.2.jar', 99)).status === 404 && (await pic('oldmod.jar', -1)).status === 404);
    await api('POST', '/api/servers/atm/disable-mod', { file: 'farmersdelight-1.2.jar' });
    const m2 = await api('GET', '/api/servers/atm/mods');
    check('switching a mod off shows straight away, and its pictures still load', m2.mods.find(x => x.id === 'farmersdelight').enabled === false && has(await pic('farmersdelight-1.2.jar', -1), 'LOGO-FD'));
    let h = await raw('/api/head/Notch');
    check('player heads come from the skin service', has(h, 'HEAD:/avatar/Notch/64') && headHits === 1);
    await raw('/api/head/Notch'); check('...and are kept, not fetched again', headHits === 1, String(headHits));
    heads.down = true; fs.utimesSync(path.join(APP, 'data', 'heads', 'notch.png'), new Date(0), new Date(0));
    check('if the skin service is down, the saved face is still shown', has(await raw('/api/head/Notch'), 'HEAD:'));
    check('names that aren\'t Minecraft names are refused', (await raw('/api/head/..%2F..%2Fconfig')).status === 404);
    const bad1 = await api('PUT', '/api/settings', { art: { gameJar: path.join(TMP, 'nope.jar') } });
    check('a game file that doesn\'t exist is refused', /wasn't found/.test(bad1.error || ''), JSON.stringify(bad1));
    check('nothing crashed', !/TypeError|ReferenceError|SyntaxError/.test(out), out.slice(-1500));
  } catch (e) { bad++; console.log('FAIL  the test itself stopped: ' + e.stack); } finally {
    app.kill(); heads.close(); await sleep(700); fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    console.log(`\n${ok} passed, ${bad} failed`); if (bad) console.log(out.slice(-2000)); process.exit(bad ? 1 : 0);
  }
})();
