// Bot test: runs the console with a pretend Discord and a pretend Minecraft server,
// then types slash commands as a normal player and as an admin.
'use strict';
process.env.MCD_NO_SELFUPDATE = process.env.MCD_NO_SELFUPDATE || '1';   // test copies never update themselves from the real GitHub
const fs = require('fs'), path = require('path'), os = require('os');
const { spawn, execSync } = require('child_process');
const mockDiscord = require('./mockdiscord');
const SRC = path.resolve(__dirname, '..'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mcbot-'));
const APP = path.join(TMP, 'app'), SRV = path.join(TMP, 'server'), PORT = 18900 + Math.floor(Math.random() * 90);
const TOKEN = 'MTAxMjM0NTY3ODkwMTIzNDU2.GabcDE.abcdefghijklmnopqrstuvwx';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, bad = 0; const check = (name, cond, extra = '') => { cond ? ok++ : bad++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); };

(async () => {
  const dc = await mockDiscord.start({ token: TOKEN });
  execSync(`cp -r "${SRC}/." "${APP}"`); fs.rmSync(path.join(APP, 'data'), { recursive: true, force: true }); fs.mkdirSync(path.join(APP, 'data'));
  fs.mkdirSync(path.join(SRV, 'world', 'region'), { recursive: true }); fs.writeFileSync(path.join(SRV, 'world', 'level.dat'), 'x'); fs.writeFileSync(path.join(SRV, 'world', 'region', 'r.0.0.mca'), 'map');
  fs.writeFileSync(path.join(SRV, 'server.properties'), 'motd=All The Mods 10 - 8.8\nmax-players=20\n');
  fs.writeFileSync(path.join(APP, 'data', 'config.json'), JSON.stringify({ port: PORT, sessions: {}, bot: { token: TOKEN, adminRoleId: '123456789012345678' },
    servers: [{ id: 'aaa', name: 'All the Mods 10', dir: SRV, customCmd: `node "${path.join(SRC, 'test', 'fakemc.js')}"`, ramGB: 12, autoRestart: false, backup: { everyHours: 0, keep: 3 } }] }));
  const app = spawn('node', ['server.js'], { cwd: APP, env: { ...process.env, MCD_DISCORD_API: dc.api, MCD_DISCORD_GATEWAY: dc.gateway } });
  let out = ''; app.stdout.on('data', d => out += d); app.stderr.on('data', d => out += d);
  const answers = tok => dc.log.filter(e => e.url && e.url.includes(tok));
  const answerText = tok => { const p = answers(tok).find(e => e.method === 'PATCH'); return p ? JSON.stringify(p.body) : ''; };
  const admin = { user: { id: '7', username: 'Ken' }, roles: ['123456789012345678'], permissions: '0' };
  try {
    await sleep(3000);
    check('bot connects with its token', dc.log.some(e => e.gateway === 2 && e.d.token === TOKEN && e.d.intents === 1));
    const reg = dc.log.find(e => e.method === 'PUT' && /\/applications\/999\/guilds\/777\/commands$/.test(e.url));
    check('slash commands set up in the Discord server', reg && ['status', 'players', 'start', 'stop', 'restart', 'backup', 'say'].every(n => reg.body.some(c => c.name === n)), JSON.stringify(reg && reg.body.map(c => c.name)));
    check('server choice offered', reg && reg.body.find(c => c.name === 'start').options[0].choices[0].value === 'aaa');
    let t = dc.command('status'); await sleep(1500);
    check('/status answers with a status card', answers(t).some(e => e.body && e.body.type === 5) && /OFFLINE/.test(answerText(t)), answerText(t));
    t = dc.command('start'); await sleep(1500);
    const deny = answers(t).find(e => e.body && e.body.type === 4);
    check('/start refused for a normal player (only they see it)', deny && deny.body.data.flags === 64 && /Only server admins/.test(deny.body.data.content), JSON.stringify(answers(t)));
    t = dc.command('start', {}, admin); await sleep(3500);
    check('/start works for the admin role', /Starting \*\*All the Mods 10\*\*/.test(answerText(t)), answerText(t));
    t = dc.command('players'); await sleep(1500);
    check('/players works for everyone', /All the Mods 10:\*\* 0 online/.test(answerText(t)), answerText(t));
    t = dc.command('say', { message: 'hello from discord' }, admin); await sleep(1500);
    check('/say sends the message into the game', /Sent to/.test(answerText(t)), answerText(t));
    t = dc.command('backup', {}, { user: { id: '9', username: 'Owner' }, roles: [], permissions: '8' }); await sleep(3000);
    check('/backup works for Discord server admins and says it was checked', /Backup of \*\*All the Mods 10\*\* saved/.test(answerText(t)) && /✅ Checked/.test(answerText(t)), answerText(t));
    t = dc.command('stop', {}, admin); await sleep(2500);
    check('/stop works for the admin role', /Stopping/.test(answerText(t)), answerText(t));
    const r = await fetch(`http://127.0.0.1:${PORT}/api/setup`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'secret123' }) });
    const cookie = r.headers.get('set-cookie').split(';')[0];
    const act = await (await fetch(`http://127.0.0.1:${PORT}/api/activity`, { headers: { cookie } })).json();
    const acts = act.items.map(a => `${a.action}:${a.who}`);
    check('activity log records who did what', ['start:Discord (Ken)', 'say:Discord (Ken)', 'backup:Discord (Owner)', 'stop:Discord (Ken)'].every(x => acts.includes(x)), JSON.stringify(acts));
    const st = await (await fetch(`http://127.0.0.1:${PORT}/api/settings`, { headers: { cookie } })).json();
    check('settings show the bot online, never the token', st.bot.state === 'online' && st.bot.hasToken && !JSON.stringify(st).includes(TOKEN), JSON.stringify(st.bot));
    const bad1 = await (await fetch(`http://127.0.0.1:${PORT}/api/settings`, { method: 'PUT', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ bot: { token: 'nope' } }) })).json();
    check('a wrong-looking token is rejected', /doesn't look like a bot token/.test(bad1.error || ''), JSON.stringify(bad1));
    check('nothing crashed', !/TypeError|ReferenceError|SyntaxError/.test(out), out.slice(-1500));
  } finally {
    app.kill(); dc.close(); await sleep(700); fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    console.log(`\n${ok} passed, ${bad} failed`); if (bad) console.log('--- console output ---\n' + out.slice(-3000));
    process.exit(bad ? 1 : 0);
  }
})();
