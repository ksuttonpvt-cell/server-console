// Remembers what the console is running (data/run-state.json), so that after a crash
// the restarted console can find Minecraft servers that kept running without it.
'use strict';
const fs = require('fs');
const { execFile } = require('child_process');
const WIN = process.platform === 'win32';

class RunState {
  constructor(file) {
    this.file = file;
    try { this.previous = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { this.previous = null; }
    this.now = { pid: process.pid, startedAt: Date.now(), clean: false, children: {} };
    this.write();
  }
  // true if the last run ended without a proper shutdown (crash, closed window, power cut)
  get previousUnclean() { return !!(this.previous && this.previous.clean === false); }
  setChild(serverId, pid, extra = {}) { this.now.children[serverId] = { pid, ...extra }; this.write(); }
  clearChild(serverId) { delete this.now.children[serverId]; this.write(); }
  markClean() { this.now.clean = true; this.write(); }
  write() { try { fs.writeFileSync(this.file, JSON.stringify(this.now, null, 1)); } catch {} }
}

function alive(pid) { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }

// Is that process still the server we started (and not some other program that got the same number)?
function looksLikeServer(pid, hint) {
  return new Promise(res => {
    if (!alive(pid)) return res(false);
    if (WIN) execFile('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { windowsHide: true }, (err, out) =>
      res(!err && /"(java|javaw|cmd)\.exe"/i.test(String(out))));
    else { let cmd = ''; try { cmd = fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').replace(/\0/g, ' '); } catch {} const q = t => String(t).replace(/["']/g, ''); res(/java/.test(cmd) || (!!hint && q(cmd).includes(q(hint)))); }
  });
}

function killTree(pid) {
  return new Promise(res => {
    if (WIN) execFile('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, () => res());
    else {
      // the process and everything it started (e.g. a shell running java)
      const kids = {}; try { for (const d of fs.readdirSync('/proc')) { if (!/^\d+$/.test(d)) continue; try { const pp = +fs.readFileSync(`/proc/${d}/stat`, 'utf8').split(') ')[1].split(' ')[1]; (kids[pp] = kids[pp] || []).push(+d); } catch {} } } catch {}
      const ids = [pid]; for (let i = 0; i < ids.length; i++) ids.push(...(kids[ids[i]] || []));
      for (const id of ids.reverse()) { try { process.kill(id, 'SIGKILL'); } catch {} }
      res();
    }
  });
}

module.exports = { RunState, alive, looksLikeServer, killTree };
