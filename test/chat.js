// In-game chat test: chat, joins/leaves and [Server] messages are picked out of the log, and
// messages sent from the page reach the game as [Console].
'use strict';
process.env.MCD_NO_SELFUPDATE = process.env.MCD_NO_SELFUPDATE || '1';   // test copies never update themselves from the real GitHub
const fs = require('fs'), path = require('path'), os = require('os');
const { spawn, execSync } = require('child_process');
const SRC = path.resolve(__dirname, '..'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mcchat-'));
const APP = path.join(TMP, 'app'), SRV = path.join(TMP, 'srv'), PORT = 19010 + Math.floor(Math.random() * 30);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, bad = 0; const check = (name, cond, extra = '') => { cond ? ok++ : bad++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); };
(async () => {
  execSync(`cp -r "${SRC}/." "${APP}"`); fs.rmSync(path.join(APP, 'data'), { recursive: true, force: true }); fs.mkdirSync(path.join(APP, 'data'));
  fs.mkdirSync(SRV); fs.writeFileSync(path.join(SRV, 'server.properties'), 'motd=x\n');
  fs.writeFileSync(path.join(APP, 'data', 'config.json'), JSON.stringify({ port: PORT, sessions: {}, servers: [{ id: 'atm', name: 'ATM10', dir: SRV, customCmd: `node "${path.join(SRC, 'test', 'fakemc.js')}"`, autoRestart: false, backup: { everyHours: 0, keep: 2 } }] }));
  const app = spawn('node', ['server.js'], { cwd: APP }); let out = ''; app.stdout.on('data', d => out += d); app.stderr.on('data', d => out += d);
  let cookie = '';
  const api = async (m, u, b) => { const r = await fetch(`http://127.0.0.1:${PORT}${u}`, { method: m, headers: { cookie, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return r.json(); };
  // the chat history the page gets when it opens (first message of the live stream)
  const history = async () => { const ac = new AbortController(), r = await fetch(`http://127.0.0.1:${PORT}/api/servers/atm/events`, { headers: { cookie }, signal: ac.signal }), rd = r.body.getReader(); let t = ''; while (!t.includes('\n\n')) t += new TextDecoder().decode((await rd.read()).value); ac.abort(); const j = JSON.parse(t.slice(t.indexOf('data: ') + 6, t.indexOf('\n\n'))); j.chat.log = j.log; return j.chat; };
  try {
    await sleep(1500); await api('POST', '/api/setup', { password: 'secret123' });
    let r = await api('POST', '/api/servers/atm/chat', { text: 'hello?' });
    check('chat can\'t be sent while the server is off', /not running/.test(r.error || ''), JSON.stringify(r));
    await api('POST', '/api/servers/atm/start'); await sleep(3000);
    for (const c of ['join Steve', 'chat Steve hi everyone!', 'say Restart in 5 minutes', 'leave Steve']) await api('POST', '/api/servers/atm/command', { cmd: c });
    await sleep(800);
    let h = await history();
    check('players\' chat is picked out of the log', h.some(e => e.kind === 'chat' && e.name === 'Steve' && e.text === 'hi everyone!'), JSON.stringify(h));
    check('joins, leaves and [Server] messages too', h.some(e => e.kind === 'join' && e.name === 'Steve') && h.some(e => e.kind === 'leave') && h.some(e => e.kind === 'server' && e.text === 'Restart in 5 minutes'), JSON.stringify(h));
    r = await api('POST', '/api/servers/atm/chat', { text: 'Hi from the console "quotes" ok' }); await sleep(800);
    h = await history();
    check('a message from the page reaches the game as [Console] (quotes intact)', r.ok && h.log.some(e => /\]: \[Console\] Hi from the console "quotes" ok/.test(e.line)) && h.some(e => e.kind === 'me' && e.text === 'Hi from the console "quotes" ok'), JSON.stringify(h.log.slice(-3)));
    r = await api('POST', '/api/servers/atm/chat', { text: '   ' });
    check('an empty message is refused', /Type a message/.test(r.error || ''), JSON.stringify(r));
    check('nothing crashed', !/TypeError|ReferenceError|SyntaxError/.test(out), out.slice(-1500));
  } catch (e) { bad++; console.log('FAIL  the test itself stopped: ' + e.stack); } finally {
    app.kill(); try { execSync(`pkill -f "${path.join(SRC, 'test', 'fakemc.js')}"`); } catch {}
    await sleep(700); fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    console.log(`\n${ok} passed, ${bad} failed`); if (bad) console.log(out.slice(-2000)); process.exit(bad ? 1 : 0);
  }
})();
