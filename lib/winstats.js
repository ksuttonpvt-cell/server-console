// Memory and CPU time of a process on Windows, from one PowerShell that stays open.
// Starting PowerShell takes about half a second of CPU, so starting a new one every few seconds
// per server was a noticeable load. If the long-running one misbehaves, it falls back to
// starting PowerShell for that one reading, as before.
'use strict';
const { spawn, execFile } = require('child_process');

let ps = null, queue = [], buf = '', seq = 0, broken = 0;
function start() {
  if (ps || broken >= 3) return ps;
  try {
    ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-NoLogo', '-Command', '-'], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  } catch { broken++; return null; }
  ps.stdout.setEncoding('utf8');
  ps.stdout.on('data', d => {
    buf += d; let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      const m = /^@@(\d+) (\S+) (\S+)$/.exec(line); if (!m) continue;
      const q = queue.find(x => x.id === +m[1]); if (!q) continue;
      queue = queue.filter(x => x !== q); clearTimeout(q.t); q.ok([+m[2] || 0, +m[3] || 0]);
    }
  });
  const dead = () => { ps = null; buf = ''; broken++; for (const q of queue) { clearTimeout(q.t); q.fail(new Error('PowerShell closed')); } queue = []; };
  ps.on('exit', dead); ps.on('error', dead); ps.stdin.on('error', () => {});
  return ps;
}
// tree: also count processes it started (e.g. a .bat that runs java)
function script(pid, tree, id) {
  const ids = tree ? `$all=Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId; $ids=@(${pid}); $i=0; while($i -lt $ids.Count){ $ids += @($all | ?{ $_.ParentProcessId -eq $ids[$i] } | %{ $_.ProcessId }); $i++ }` : `$ids=@(${pid})`;
  return `${ids}; $ws=0; $ms=0; foreach($x in $ids){ $p=Get-Process -Id $x -ErrorAction SilentlyContinue; if($p){ $ws+=$p.WorkingSet64; $ms+=$p.TotalProcessorTime.TotalMilliseconds } }; "@@${id} $ws $ms"`;
}
function oneShot(pid, tree) {
  return new Promise(res => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script(pid, tree, 0)], { windowsHide: true, timeout: 20000 }, (err, out) => {
    const m = /@@0 (\S+) (\S+)/.exec(String(out || '')); res(m ? [+m[1] || 0, +m[2] || 0] : [0, 0]);
  }));
}
// -> [working set bytes, CPU milliseconds]
function procStats(pid, tree) {
  pid = Math.floor(+pid); if (!(pid > 0)) return Promise.resolve([0, 0]);
  const p = start(); if (!p) return oneShot(pid, tree);
  const id = ++seq;
  return new Promise((ok, fail) => {
    const q = { id, ok, fail, t: setTimeout(() => { queue = queue.filter(x => x !== q); try { ps && ps.kill(); } catch {} fail(new Error('timeout')); }, 15000) };
    queue.push(q);
    try { p.stdin.write(script(pid, tree, id) + '\n'); } catch (e) { clearTimeout(q.t); queue = queue.filter(x => x !== q); fail(e); }
  }).catch(() => oneShot(pid, tree));
}
function close() { try { ps && ps.kill(); } catch {} ps = null; }

module.exports = { procStats, close };
