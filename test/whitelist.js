// Whitelist and sign-up test: /whitelist for admins, /signup for players with approve buttons and DMs,
// automatic and off modes, and the web page's whitelist and requests.
'use strict';
process.env.MCD_NO_SELFUPDATE = process.env.MCD_NO_SELFUPDATE || '1';   // test copies never update themselves from the real GitHub
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const { spawn, execSync } = require('child_process');
const mockDiscord = require('./mockdiscord');
const SRC = path.resolve(__dirname, '..'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mcwl-'));
const APP = path.join(TMP, 'app'), A = path.join(TMP, 'atm'), B = path.join(TMP, 'evo'), PORT = 19500 + Math.floor(Math.random() * 90);
const TOKEN = 'MTAxMjM0NTY3ODkwMTIzNDU2.GabcDE.abcdefghijklmnopqrstuvwx', ROLE = '123456789012345678';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, bad = 0; const check = (name, cond, extra = '') => { cond ? ok++ : bad++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); };
const names = f => { try { return JSON.parse(fs.readFileSync(path.join(f, 'whitelist.json'), 'utf8')).map(e => e.name).sort().join(); } catch { return ''; } };
const PROFILES = { steve: ['069a79f444e94726a5befca90e38aaf5', 'Steve'], alex: ['ec561538f3fd461daff5086b22154bce', 'Alex'], alexb: ['11111111222233334444555555555555', 'AlexB'], carl: ['22222222333344445555666666666666', 'Carl'], dana: ['33333333444455556666777777777777', 'Dana'] };

(async () => {
  const dc = await mockDiscord.start({ token: TOKEN });
  const mojang = http.createServer((q, s) => { const n = decodeURIComponent(q.url.split('/').pop()).toLowerCase(); const p = PROFILES[n]; if (!p) { s.writeHead(204); return s.end(); } s.end(JSON.stringify({ id: p[0], name: p[1] })); }).listen(0);
  execSync(`cp -r "${SRC}/." "${APP}"`); fs.rmSync(path.join(APP, 'data'), { recursive: true, force: true }); fs.mkdirSync(path.join(APP, 'data'));
  for (const d of [A, B]) { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'server.properties'), 'white-list=true\n'); }
  fs.writeFileSync(path.join(APP, 'data', 'config.json'), JSON.stringify({ port: PORT, sessions: {}, bot: { token: TOKEN, adminRoleId: ROLE }, discord: { address: 'mc.example.com', liveStatus: false }, signup: { mode: 'approve', playerRoleId: '999999999999999999' },
    servers: [{ id: 'atm', name: 'ATM10', dir: A, customCmd: `node "${path.join(SRC, 'test', 'fakemc.js')}"`, autoRestart: false, backup: { everyHours: 0, keep: 2 } }, { id: 'evo', name: 'Evo2', dir: B, autoRestart: false, backup: { everyHours: 0, keep: 2 } }] }));
  const app = spawn('node', ['server.js'], { cwd: APP, env: { ...process.env, MCD_DISCORD_API: dc.api, MCD_DISCORD_GATEWAY: dc.gateway, MCD_MOJANG_API: `http://127.0.0.1:${mojang.address().port}/users/profiles/minecraft` } });
  let out = ''; app.stdout.on('data', d => out += d); app.stderr.on('data', d => out += d);
  const said = tok => { const p = dc.log.filter(e => e.url && e.url.includes(tok)); return JSON.stringify(p.map(e => e.body)); };
  const admin = { user: { id: '7', username: 'Ken' }, roles: [ROLE], permissions: '0' };
  const player = { user: { id: '55', username: 'alexplays' }, roles: [], permissions: '0' };
  let cookie = '';
  const api = async (m, u, b) => { const r = await fetch(`http://127.0.0.1:${PORT}${u}`, { method: m, headers: { cookie, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return r.json(); };
  try {
    await sleep(3000); await api('POST', '/api/setup', { password: 'secret123' });
    await api('POST', '/api/servers/atm/start'); await sleep(2500);
    const reg = dc.log.filter(e => e.method === 'PUT' && /commands$/.test(e.url)).pop();
    const wlc = reg && reg.body.find(c => c.name === 'whitelist');
    check('/whitelist (add, remove, list, requests) and /signup are set up', wlc && ['add', 'remove', 'list', 'requests'].every(n => wlc.options.some(o => o.name === n && o.type === 1)) && reg.body.some(c => c.name === 'signup'), JSON.stringify(reg && reg.body.map(c => c.name)));
    let t = dc.subcommand('whitelist', 'add', { player: 'Steve' }, player); await sleep(1200);
    check('/whitelist is refused for normal players', /Only server admins/.test(said(t)), said(t));
    t = dc.subcommand('whitelist', 'add', { player: 'steve' }, admin); await sleep(1500);
    check('/whitelist add puts the player on every server, with the right capitalisation', names(A) === 'Steve' && names(B) === 'Steve' && /\*\*Steve\*\* added to the whitelist of \*\*ATM10\*\*/.test(said(t)), said(t));
    check('the whitelist entry has the real UUID', JSON.parse(fs.readFileSync(path.join(A, 'whitelist.json'), 'utf8'))[0].uuid === '069a79f4-44e9-4726-a5be-fca90e38aaf5');
    t = dc.subcommand('whitelist', 'add', { player: 'nobodyxyz' }, admin); await sleep(1200);
    check('a name with no Minecraft account is caught', /no Minecraft account called \*\*nobodyxyz\*\*/.test(said(t)), said(t));
    t = dc.subcommand('whitelist', 'remove', { player: 'Steve', server: 'evo' }, admin); await sleep(1200);
    check('/whitelist remove for one server', names(A) === 'Steve' && names(B) === '' && /removed from/.test(said(t)), said(t));
    t = dc.subcommand('whitelist', 'list', {}, admin); await sleep(1200);
    check('/whitelist list shows each server', /ATM10\*\* \(whitelist on\): Steve/.test(said(t)) && /Evo2\*\* \(whitelist on\): nobody yet/.test(said(t)), said(t));
    // ---- sign-ups
    t = dc.command('signup', { minecraft_name: 'alexb' }, player); await sleep(1200);
    t = dc.command('signup', { minecraft_name: 'alex' }, player); await sleep(1200);
    check('/signup answers privately and says an admin will look', /"flags":64/.test(said(t)) && /Request sent for \*\*Alex\*\*/.test(said(t)), said(t));
    let su = await api('GET', '/api/signups');
    check('one pending request per Discord user (the newer name replaces the older)', su.list.length === 1 && su.list[0].mcName === 'Alex' && su.list[0].status === 'pending', JSON.stringify(su.list));
    t = dc.subcommand('whitelist', 'requests', {}, admin); await sleep(1200);
    const reqMsg = dc.log.filter(e => e.url && e.url.includes(t) && e.method === 'PATCH').pop();
    const btn = reqMsg && reqMsg.body.components && reqMsg.body.components[0].components[0].custom_id;
    check('/whitelist requests lists it with Approve / Deny buttons', /Alex/.test(reqMsg && reqMsg.body.content) && /^su:a:/.test(btn || ''), JSON.stringify(reqMsg && reqMsg.body));
    t = dc.click(btn, player); await sleep(1000);
    check('a normal player clicking Approve is refused', /Only server admins can approve/.test(said(t)) && names(A) === 'Steve', said(t));
    t = dc.click(btn, admin); await sleep(1500);
    check('the admin approves: message updates and Alex is on every whitelist', /"type":7/.test(said(t)) && /Approved \*\*Alex\*\*/.test(said(t)) && names(A) === 'Alex,Steve' && names(B) === 'Alex', said(t) + names(A) + '|' + names(B));
    const dm = dc.log.find(e => e.url && /\/channels\/dm-55\/messages$/.test(e.url));
    check('Alex gets a DM with the join address', dc.log.some(e => e.url && /users\/@me\/channels$/.test(e.url) && e.body.recipient_id === '55') && dm && /approved/.test(dm.body.content) && /mc\.example\.com/.test(dm.body.content), JSON.stringify(dm));
    const roleCalls = m => dc.log.filter(e => e.method === m && /\/members\/55\/roles\/999999999999999999$/.test(e.url || ''));
    check('approving gives them the player role', roleCalls('PUT').length === 1 && /Gave them the <@&999999999999999999> role/.test(said(t)), JSON.stringify(dc.log.filter(e => /roles/.test(e.url || '')).map(e => e.method + ' ' + e.url)));
    t = dc.command('signup', { minecraft_name: 'alexb' }, player); await sleep(1200);
    check('signing up again after approval is refused politely', /already signed up as \*\*Alex\*\*/.test(said(t)), said(t));
    // ---- the role follows the whitelist
    t = dc.subcommand('whitelist', 'remove', { player: 'Alex', server: 'evo' }, admin); await sleep(1200);
    check('removed from one server but still on another: keeps the role', roleCalls('DELETE').length === 0 && !/Took away/.test(said(t)), said(t));
    t = dc.subcommand('whitelist', 'remove', { player: 'alex' }, admin); await sleep(1500);
    check('removed from every server: the role is taken away', roleCalls('DELETE').length === 1 && /Took away alexplays's <@&999999999999999999> role/.test(said(t)) && !names(A).includes('Alex'), said(t));
    t = dc.command('signup', { minecraft_name: 'alex' }, player); await sleep(1200);
    check('after being removed they can sign up again', /Request sent for \*\*Alex\*\*/.test(said(t)), said(t));
    su = await api('GET', '/api/signups'); await api('POST', `/api/signups/${su.list.find(x => x.mcName === 'Alex' && x.status === 'pending').id}/approve`);
    check('approving on the web page gives the role too', roleCalls('PUT').length === 2 && names(A).includes('Alex'));
    // ---- the web page
    t = dc.command('signup', { minecraft_name: 'dana' }, { user: { id: '66', username: 'dana' }, roles: [], permissions: '0' }); await sleep(1200);
    su = await api('GET', '/api/signups'); const dana = su.list.find(x => x.mcName === 'Dana');
    su = await api('POST', `/api/signups/${dana.id}/deny`);
    check('a request can be denied on the web page', su.list.find(x => x.mcName === 'Dana').status === 'denied' && !names(A).includes('Dana'));
    let w = await api('POST', '/api/servers/evo/whitelist', { name: 'carl' });
    check('web page: add to one server\'s whitelist', w.name === 'Carl' && names(B) === 'Alex,Carl', JSON.stringify(w));
    w = await api('DELETE', '/api/servers/evo/whitelist?name=Carl');
    check('web page: remove', names(B) === 'Alex');
    // ---- automatic and off
    await api('PUT', '/api/settings', { signup: { mode: 'auto', roleId: '' } }); dc.failRoles = true;
    t = dc.command('signup', { minecraft_name: 'carl' }, { user: { id: '77', username: 'carl' }, roles: [], permissions: '0' }); await sleep(1500);
    check('automatic mode lets people straight in', /You're in! \*\*Carl\*\*/.test(said(t)) && names(A) === 'Alex,Carl,Steve', said(t) + names(A));
    const actR = await api('GET', '/api/activity');
    check('a bot without Manage Roles: still let in, and the reason is logged', actR.items.some(x => x.action === 'player role failed' && /Manage Roles/.test(x.detail)), JSON.stringify(actR.items.slice(0, 5)));
    check('the player role setting is kept when sign-up settings are saved', (await api('GET', '/api/settings')).signup.playerRoleId === '999999999999999999');
    await api('PUT', '/api/settings', { signup: { mode: 'off', roleId: '' } }); await sleep(2500);
    t = dc.command('signup', { minecraft_name: 'steve' }, { user: { id: '88', username: 'x' }, roles: [], permissions: '0' }); await sleep(1000);
    const last = dc.log.filter(e => e.method === 'PUT' && /commands$/.test(e.url)).pop();
    check('off: /signup is removed and refused', !last.body.some(c => c.name === 'signup') && /turned off/.test(said(t)), said(t));
    const act = await api('GET', '/api/activity');
    check('activity log records approvals, denials and whitelist changes', ['approve sign-up', 'deny sign-up', 'whitelist add', 'whitelist remove'].every(a => act.items.some(x => x.action === a)), JSON.stringify(act.items.map(x => x.action)));
    check('nothing crashed', !/TypeError|ReferenceError|SyntaxError/.test(out), out.slice(-1500));
  } finally {
    app.kill(); dc.close(); mojang.close(); try { execSync(`pkill -f "${path.join(SRC, 'test', 'fakemc.js')}"`); } catch {}
    await sleep(700); fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    console.log(`\n${ok} passed, ${bad} failed`); if (bad) console.log(out.slice(-2500)); process.exit(bad ? 1 : 0);
  }
})();
