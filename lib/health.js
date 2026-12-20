// PC health: free disk space, installed Java versions, whether playit is running.
'use strict';
const fs = require('fs'), path = require('path');
const { execFile } = require('child_process');
const WIN = process.platform === 'win32';

function disk(dir) {
  try { const s = fs.statfsSync(dir); return { free: s.bavail * s.bsize, total: s.blocks * s.bsize, root: WIN ? path.parse(path.resolve(dir)).root : '/' }; }
  catch { return null; }
}

// Size of a folder (non-recursive into symlinks), in bytes
function folderSize(dir) {
  let total = 0;
  const walk = d => { let ents; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.isFile()) { try { total += fs.statSync(p).size; } catch {} } } };
  walk(dir); return total;
}

// Java installs in the usual Windows folders: [{ major, path }]
function javas() {
  if (!WIN) return [];
  const pf = process.env.ProgramFiles || 'C:\\Program Files', out = [];
  for (const vendor of ['Eclipse Adoptium', 'Java', 'Microsoft', 'Zulu', 'Amazon Corretto', 'BellSoft']) {
    const b = path.join(pf, vendor); let ds = []; try { ds = fs.readdirSync(b); } catch { continue; }
    for (const d of ds) { const j = path.join(b, d, 'bin', 'java.exe'); const m = d.match(/(\d+)/); if (m && fs.existsSync(j)) out.push({ major: +(+m[1] === 1 ? d.match(/1\.(\d+)/)?.[1] : m[1]), path: j }); }
  }
  return out.sort((a, b) => b.major - a.major);
}

// Is the playit agent running? true / false / null (unknown)
function playitRunning() {
  return new Promise(res => {
    if (!WIN) return res(null);
    execFile('tasklist', ['/FO', 'CSV', '/NH'], { windowsHide: true, maxBuffer: 1 << 22 }, (err, out) => res(err ? null : /"playit[^"]*\.exe"/i.test(String(out))));
  });
}

module.exports = { disk, folderSize, javas, playitRunning };
