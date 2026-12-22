// Checks a backup right after it is made: can it be opened and read back in full,
// and does it hold the world's key files? A backup that only *looks* saved is
// found now, not on the day you need it.
'use strict';
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path');

function tar(args, { keepOut = false } = {}) {
  return new Promise(res => {
    let out = '', err = '';
    const c = spawn('tar', args, { windowsHide: true });
    c.stdout.on('data', d => { if (keepOut) out += d; });          // when reading everything back, just throw the data away
    c.stderr.on('data', d => { if (err.length < 4000) err += d; });
    c.on('error', e => res({ code: -1, out, err: e.message }));
    c.on('close', code => res({ code, out, err: err.trim() }));
  });
}

// Region files (.mca) in a world folder: the actual map. Counted to compare with the backup.
function countRegions(dir) {
  let n = 0;
  const walk = d => { let ents; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) { if (e.isDirectory()) walk(path.join(d, e.name)); else if (e.name.endsWith('.mca') && path.basename(d) === 'region') n++; } };
  walk(dir); return n;
}

// state: 'ok' | 'warning' (usable, but something looks off) | 'damaged' (don't rely on it)
async function verify(file, world, worldDir, { full = true } = {}) {
  const started = Date.now();
  const done = r => ({ ...r, at: Date.now(), secs: Math.round((Date.now() - started) / 1000) });
  const l = await tar(['-tf', file], { keepOut: true });
  if (l.code !== 0) return done({ state: 'damaged', detail: `The backup can't be opened${l.err ? `: ${l.err.split('\n')[0]}` : ''}.` });
  const pre = String(world).replace(/\\/g, '/') + '/';
  const entries = l.out.split(/\r?\n/).filter(Boolean).map(e => e.replace(/\\/g, '/').replace(/^\.\//, ''));
  const hasLevel = entries.includes(pre + 'level.dat');
  const regions = entries.filter(e => e.startsWith(pre) && /\/region\/[^/]+\.mca$/.test(e)).length;
  const missing = [];
  if (!hasLevel) missing.push("level.dat (the world's main file)");
  if (!regions) missing.push('the region files (the map itself)');
  if (missing.length) return done({ state: 'damaged', detail: `Incomplete: missing ${missing.join(' and ')}.`, regions, files: entries.length });
  if (full) {
    const r = await tar(['-xOf', file]);
    if (r.code !== 0) return done({ state: 'damaged', detail: `Some files in the backup can't be read back${r.err ? `: ${r.err.split('\n')[0]}` : ''}.`, regions, files: entries.length });
  }
  if (worldDir) {
    const live = countRegions(worldDir);
    if (live > 0 && regions < live * 0.95 && live - regions > 2)
      return done({ state: 'warning', detail: `Has ${regions} region files, but the world has ${live}. Part of the map may be missing from this backup.`, regions, files: entries.length });
  }
  return done({ state: 'ok', detail: `level.dat and ${regions} region file${regions === 1 ? '' : 's'}${full ? ', every file reads back fine' : ''}.`, regions, files: entries.length });
}

module.exports = { verify, countRegions };
