// The "keeper": a tiny program that holds one Minecraft server, so the server keeps running while
// the Server Console restarts (for an update, or after a crash). The console talks to it over a
// local connection (127.0.0.1 only, with a secret token): it gets the server's output and sends
// commands. The keeper remembers the last few hundred lines, so a reconnecting console can show
// them. When the server stops, the keeper tells the console (or leaves a note if the console is
// away) and closes.
//
//   node lib/host.js <spec.json>        (started by the console, detached and hidden)
//
// In the console, HostChild looks like a normal child process (pid, stdout, stderr, stdin, exit).
'use strict';
const fs = require('fs'), path = require('path'), net = require('net'), crypto = require('crypto');
const { spawn, execFile } = require('child_process');
const { EventEmitter } = require('events');
const WIN = process.platform === 'win32';
const BACKLOG = 400;

// ---------------------------------------------------------------- the keeper itself
function runHost(specFile) {
  const spec = JSON.parse(fs.readFileSync(specFile, 'utf8')); try { fs.unlinkSync(specFile); } catch {}
  const clients = new Set(), lines = []; let ready = false, done = false, exitInfo = null;
  const logErr = m => { try { fs.appendFileSync(spec.errFile, `[${new Date().toISOString()}] ${m}\n`); } catch {} };
  process.on('uncaughtException', e => logErr('keeper: ' + (e.stack || e)));
  // the server is started once the console has connected (or after 10 s), so no output is missed
  let child = null, startedAt = null;
  const send = (c, m) => { try { c.write(JSON.stringify(m) + '\n'); } catch {} };
  const all = m => { for (const c of clients) send(c, m); };
  const keep = kind => { let buf = ''; return d => {
    const s = d.toString(); all({ t: 'out', k: kind, d: s });
    buf += s; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).replace(/\r$/, ''); buf = buf.slice(i + 1); lines.push([kind, l]); if (lines.length > BACKLOG) lines.shift(); if (/Done \([\d.,]+s\)!/.test(l)) ready = true; }
  }; };
  const finish = (code, error) => {
    if (done) return; done = true; exitInfo = { t: 'exit', code, error };
    if (clients.size) all(exitInfo);
    else try { fs.writeFileSync(spec.exitFile, JSON.stringify({ code, error, at: Date.now(), tail: lines.slice(-80) })); } catch {}
    try { fs.unlinkSync(spec.infoFile); } catch {}
    setTimeout(() => process.exit(0), clients.size ? 1500 : 200);
  };
  const startServer = () => {
    if (child) return; startedAt = Date.now();
    child = spawn(spec.cmd, spec.args, { cwd: spec.cwd, shell: !!spec.shell, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    child.stdout.on('data', keep('out')); child.stderr.on('data', keep('err')); child.stdin.on('error', () => {});
    child.on('error', e => { all({ t: 'error', m: e.message }); finish(-1, e.message); });
    child.on('exit', code => finish(code));
  };
  setTimeout(startServer, 10000);

  const token = spec.token;
  const server = net.createServer(sock => {
    let authed = false, buf = '';
    sock.setEncoding('utf8'); sock.on('error', () => {});
    sock.on('close', () => clients.delete(sock));
    sock.on('data', d => {
      buf += d; let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        let m; try { m = JSON.parse(buf.slice(0, i)); } catch { m = {}; } buf = buf.slice(i + 1);
        if (!authed) {
          if (m.t !== 'auth' || typeof m.token !== 'string' || m.token.length !== token.length || !crypto.timingSafeEqual(Buffer.from(m.token), Buffer.from(token))) { sock.destroy(); return; }
          authed = true; clients.add(sock); startServer();
          send(sock, { t: 'hello', pid: child.pid, startedAt, ready, backlog: lines });
          if (exitInfo) send(sock, exitInfo);
          continue;
        }
        if (m.t === 'in' && typeof m.d === 'string') { try { child.stdin.write(m.d); } catch {} }
        else if (m.t === 'kill' && child) killTree(child.pid);
      }
    });
  });
  server.listen(0, '127.0.0.1', () => {
    fs.writeFileSync(spec.infoFile, JSON.stringify({ port: server.address().port, token, hostPid: process.pid, label: spec.label }));
  });
}
function killTree(pid) {
  if (!pid) return;
  if (WIN) execFile('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, () => {});
  else { try { require('./runstate').killTree(pid); } catch { try { process.kill(pid, 'SIGKILL'); } catch {} } }
}

// ---------------------------------------------------------------- the console's side
class HostChild extends EventEmitter {
  constructor() { super(); this.isHost = true; this.stdout = new EventEmitter(); this.stderr = new EventEmitter(); this.stdin = { write: d => this._send({ t: 'in', d: String(d) }), on() {} }; this.exited = false; }
  _send(m) { if (!this.sock || this.sock.destroyed) return false; this.sock.write(JSON.stringify(m) + '\n'); return true; }
  kill() { this._send({ t: 'kill' }); }
  _connect(info) {
    return new Promise((ok, fail) => {
      const sock = net.connect(info.port, '127.0.0.1'); let buf = '', hello = false;
      const t = setTimeout(() => { sock.destroy(); fail(new Error('The server keeper did not answer.')); }, 5000);
      sock.setEncoding('utf8');
      sock.on('connect', () => sock.write(JSON.stringify({ t: 'auth', token: info.token }) + '\n'));
      sock.on('error', e => { if (!hello) { clearTimeout(t); fail(e); } });
      sock.on('close', () => { clearTimeout(t); if (!hello) return fail(new Error('The server keeper closed the connection.')); if (!this.exited) { this.exited = true; this.emit('exit', null); } });
      sock.on('data', d => {
        buf += d; let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          let m; try { m = JSON.parse(buf.slice(0, i)); } catch { m = {}; } buf = buf.slice(i + 1);
          if (m.t === 'hello') { hello = true; clearTimeout(t); this.sock = sock; this.pid = m.pid; this.startedAt = m.startedAt; this.ready = m.ready; this.backlog = m.backlog || []; ok(this); }
          else if (m.t === 'out') (m.k === 'err' ? this.stderr : this.stdout).emit('data', Buffer.from(m.d));
          else if (m.t === 'error') this.emit('error', new Error(m.m));
          else if (m.t === 'exit') { if (!this.exited) { this.exited = true; this.emit('exit', m.code); } sock.end(); }
        }
      });
    });
  }
  // Start a server inside a new keeper. files: { dir } holds <id>.json (how to reach it) etc.
  static async launch(id, plan, cwd, dir) {
    fs.mkdirSync(dir, { recursive: true });
    for (const f of [`${id}.json`, `${id}.exit.json`]) { try { fs.unlinkSync(path.join(dir, f)); } catch {} }
    const token = crypto.randomBytes(24).toString('hex'), specFile = path.join(dir, `${id}.spec.json`);
    const infoFile = path.join(dir, `${id}.json`);
    fs.writeFileSync(specFile, JSON.stringify({ cmd: plan.cmd, args: plan.args, shell: !!plan.shell, cwd, label: plan.label, token, infoFile, exitFile: path.join(dir, `${id}.exit.json`), errFile: path.join(dir, 'keeper-errors.log') }));
    const h = spawn(process.execPath, [__filename, specFile], { cwd: path.dirname(__dirname), detached: true, stdio: 'ignore', windowsHide: true });
    h.unref();
    for (let i = 0; i < 100; i++) {          // wait for it to say where it's listening (up to 10 s)
      await new Promise(r => setTimeout(r, 100));
      let info; try { info = JSON.parse(fs.readFileSync(infoFile, 'utf8')); } catch { continue; }
      return new HostChild()._connect(info);
    }
    let exit = null; try { exit = JSON.parse(fs.readFileSync(path.join(dir, `${id}.exit.json`), 'utf8')); } catch {}
    throw new Error(exit && exit.error ? exit.error : 'The server keeper did not start.');
  }
  // Reconnect to a server that kept running while the console was away.
  // Returns { child } if it's still running, { exit } if it stopped meanwhile, or null.
  static async attach(id, dir) {
    const infoFile = path.join(dir, `${id}.json`), exitFile = path.join(dir, `${id}.exit.json`);
    let exit = null; try { exit = JSON.parse(fs.readFileSync(exitFile, 'utf8')); fs.unlinkSync(exitFile); } catch {}
    let info; try { info = JSON.parse(fs.readFileSync(infoFile, 'utf8')); } catch { return exit ? { exit } : null; }
    try { return { child: await new HostChild()._connect(info) }; }
    catch { try { fs.unlinkSync(infoFile); } catch {} return exit ? { exit } : null; }     // the keeper is gone (e.g. the PC restarted)
  }
}

if (require.main === module) runHost(process.argv[2]);
module.exports = { HostChild };
