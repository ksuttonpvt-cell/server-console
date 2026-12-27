// Sleep mode and idle memory saver test. A small Minecraft client checks what players see while
// the server sleeps, that joining wakes it, that the whitelist decides who can wake it, and that
// sleeping survives a console restart. The memory saver adds its Java settings and asks Java to
// free memory once nobody is playing.
'use strict';
process.env.MCD_NO_SELFUPDATE = process.env.MCD_NO_SELFUPDATE || '1';   // test copies never update themselves from the real GitHub
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), net = require('net');
const { spawn, execSync } = require('child_process');
const { _proto: P } = require('../lib/sleeper');
const SRC = path.resolve(__dirname, '..'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mcsleep-'));
const APP = path.join(TMP, 'app'), SRV = path.join(TMP, 'srv'), PORT = 19900 + Math.floor(Math.random() * 50), MCPORT = 25600 + Math.floor(Math.random() * 300);
const UNIT = 2000;   // "one minute" in this test
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, bad = 0; const check = (name, cond, extra = '') => { cond ? ok++ : bad++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); };

// ---- a tiny Minecraft client: server-list ping, and a join attempt
function mc(next, name) {
  return new Promise((ok, fail) => {
    const s = net.connect(MCPORT, '127.0.0.1'); let buf = Buffer.alloc(0); const got = [];
    const t = setTimeout(() => { s.destroy(); fail(new Error('timeout')); }, 5000);
    s.on('error', e => { clearTimeout(t); fail(e); });
    s.on('connect', () => {
      const port = Buffer.alloc(2); port.writeUInt16BE(MCPORT);
      s.write(P.packet(0, P.varInt(767), P.str('localhost\0FML3\0'), port, P.varInt(next)));
      if (next === 1) s.write(P.packet(0)); else s.write(P.packet(0, P.str(name), Buffer.alloc(16)));
    });
    s.on('data', d => {
      buf = Buffer.concat([buf, d]);
      for (;;) {
        const L = P.readVarInt(buf, 0); if (!L || buf.length < L[1] + L[0]) break;
        const pk = buf.subarray(L[1], L[1] + L[0]); buf = buf.subarray(L[1] + L[0]);
        const [id, p] = P.readVarInt(pk, 0); got.push([id, pk.subarray(p)]);
        if (next === 1 && id === 0) { const ping = Buffer.alloc(8); ping.writeBigInt64BE(42n); s.write(P.packet(1, ping)); }
        if (next === 1 && id === 1) { clearTimeout(t); s.end(); return ok({ status: JSON.parse(P.readStr(got[0][1], 0)[0]), pong: pk.subarray(p).readBigInt64BE() }); }
        if (next === 2 && id === 0) { clearTimeout(t); s.end(); return ok({ kick: JSON.parse(P.readStr(pk, p)[0]).text }); }
      }
    });
  });
}

(async () => {
  execSync(`cp -r "${SRC}/." "${APP}"`); fs.rmSync(path.join(APP, 'data'), { recursive: true, force: true }); fs.mkdirSync(path.join(APP, 'data'));
  fs.mkdirSync(SRV); fs.writeFileSync(path.join(SRV, 'server.properties'), `motd=All The Mods 10 - 8.8\nserver-port=${MCPORT}\nmax-players=20\nwhite-list=true\n`);
  fs.writeFileSync(path.join(SRV, 'whitelist.json'), JSON.stringify([{ uuid: 'x', name: 'Steve' }]));
  fs.writeFileSync(path.join(SRV, 'server.jar'), 'not really');
  // a pretend "java" that records how it was started, then runs the pretend server
  const fakeJava = path.join(TMP, 'java'), argsFile = path.join(TMP, 'java-args.txt'), jcmdLog = path.join(TMP, 'jcmd.txt'), fakeJcmd = path.join(TMP, 'jcmd');
  fs.writeFileSync(fakeJava, `#!/bin/sh\necho "$@" > "${argsFile}"\nexec node "${path.join(SRC, 'test', 'fakemc.js')}"\n`); fs.chmodSync(fakeJava, 0o755);
  fs.writeFileSync(fakeJcmd, `#!/bin/sh\necho "$@" >> "${jcmdLog}"\necho "Command executed successfully"\n`); fs.chmodSync(fakeJcmd, 0o755);
  const msgs = []; const mock = http.createServer((q, s) => { let t = ''; q.on('data', d => t += d); q.on('end', () => { msgs.push(JSON.parse(t)); s.end(JSON.stringify({ status: 200, json: null })); }); }).listen(0);
  fs.writeFileSync(path.join(APP, 'data', 'config.json'), JSON.stringify({ port: PORT, sessions: {}, discord: { webhook: 'https://discord.com/api/webhooks/1/x', address: 'mc.example.com', liveStatus: false, events: {} },
    servers: [{ id: 'atm', name: 'ATM10', dir: SRV, javaPath: fakeJava, autoRestart: false, backup: { everyHours: 0, keep: 2 }, idle: { memSaver: true, trimMinutes: 1, sleep: true, sleepMinutes: 3 } }] }));
  const env = { ...process.env, MCD_IDLE_UNIT_MS: String(UNIT), MCD_JCMD: fakeJcmd, MCD_DISCORD_MOCK: `http://127.0.0.1:${mock.address().port}` };
  let out = '', app; const run = () => { app = spawn('node', ['server.js'], { cwd: APP, env }); app.stdout.on('data', d => out += d); app.stderr.on('data', d => out += d); return new Promise(r => app.on('exit', r)); };
  let cookie = '';
  const api = async (m, u, b) => { const r = await fetch(`http://127.0.0.1:${PORT}${u}`, { method: m, headers: { cookie, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return r.json(); };
  const state = async () => (await api('GET', '/api/servers')).servers[0].status.state;
  const waitState = async (want, ms = 30000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await state() === want) return true; await sleep(400); } return false; };
  const titles = () => msgs.flatMap(m => (m.body.embeds || []).map(e => e.title));
  try {
    let exited = run(); await sleep(1500); await api('POST', '/api/setup', { password: 'secret123' });
    await api('POST', '/api/servers/atm/start'); check('server starts', await waitState('running'));
    const jargs = fs.readFileSync(argsFile, 'utf8');
    check('memory saver adds its Java settings after the pack\'s own', /-Xmx\d+G -Xms1G -XX:-AlwaysPreTouch -XX:MinHeapFreeRatio=10 -XX:MaxHeapFreeRatio=25/.test(jargs) && /-jar server\.jar nogui/.test(jargs), jargs);
    await api('POST', '/api/servers/atm/command', { cmd: 'join Steve' }); await sleep(3 * UNIT);
    check('nothing happens while someone is playing', await state() === 'running' && !fs.existsSync(jcmdLog));
    await api('POST', '/api/servers/atm/command', { cmd: 'leave Steve' });
    await sleep(2.6 * UNIT);
    const jl = fs.existsSync(jcmdLog) ? fs.readFileSync(jcmdLog, 'utf8') : '';
    check('after a minute with nobody on, Java is asked to free memory', /^\d+ GC\.run$/m.test(jl), jl);
    check('...only once, not over and over', jl.trim().split('\n').length === 1, jl);
    check('after 3 minutes with nobody on, it goes to sleep', await waitState('sleeping', 6 * UNIT));
    check('Discord is told it\'s sleeping', titles().some(t => /💤 ATM10 is sleeping/.test(t)), titles().join(' | '));
    let st = await mc(1);
    check('players see it in their server list as sleeping', /sleeping/i.test(st.status.description.text) && st.status.version.protocol === 767 && st.status.players.max === 20 && st.pong === 42n, JSON.stringify(st.status));
    let r = await mc(2, 'Griefer');
    check('someone not on the whitelist can\'t wake it', /not on this server's whitelist/.test(r.kick) && await state() === 'sleeping', r.kick);
    r = await mc(2, 'steve');
    check('a whitelisted player trying to join is told it\'s waking up', /Waking the server up/.test(r.kick), r.kick);
    check('...and the server starts', await waitState('running', 15000));
    check('Discord says who woke it', titles().some(t => /⏰ ATM10 is waking up/.test(t)) && msgs.some(m => /\*\*steve\*\* tried to join/.test(JSON.stringify(m))), titles().join(' | '));
    check('back asleep after being empty again', await waitState('sleeping', 8 * UNIT));
    // restart the console while asleep: it keeps sleeping
    app.kill('SIGTERM'); await exited; await sleep(500);
    let closed = false; try { await mc(1); } catch { closed = true; }
    check('(the console is closed: nothing answers)', closed);
    exited = run(); await sleep(5000);
    check('after a console restart it\'s still asleep and answering', await state() === 'sleeping' && /sleeping/i.test((await mc(1)).status.description.text));
    // turning it off for real
    await api('POST', '/api/servers/atm/stop'); await sleep(800);
    let gone = false; try { await mc(1); } catch { gone = true; }
    check('Turn off ends sleep mode and frees the port', await state() === 'stopped' && gone);
    // with sleep mode off, an empty server just keeps running
    await api('PUT', '/api/servers/atm', { idle: { sleep: false } });
    await api('POST', '/api/servers/atm/start'); await waitState('running'); await sleep(5 * UNIT);
    check('with sleep mode off it stays running', await state() === 'running');
    const bad1 = await api('PUT', '/api/servers/atm', { idle: { sleepMinutes: 0 } });
    check('silly minute values are refused', /between 1 and 1440/.test(bad1.error || ''), JSON.stringify(bad1));
    check('nothing crashed', !/TypeError|ReferenceError|SyntaxError/.test(out), out.slice(-1500));
  } finally {
    try { app.kill(); } catch {} mock.close(); try { execSync(`pkill -f "${path.join(SRC, 'test', 'fakemc.js')}"`); } catch {}
    await sleep(700); fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    console.log(`\n${ok} passed, ${bad} failed`); if (bad) console.log(out.slice(-3000)); process.exit(bad ? 1 : 0);
  }
})();
