// Pack updates: compare a new server-files zip with the server, then swap it in,
// keeping everything needed to roll back. All moves stay inside the server folder
// (.console-update/<id>/), so they are quick renames even for big packs.
'use strict';
const fs = require('fs'), path = require('path');
const { execFile } = require('child_process');
const WIN = process.platform === 'win32';

// Never copied from a new pack: your own settings and data
const KEEP_FILES = new Set(['user_jvm_args.txt', 'server.properties', 'eula.txt', 'ops.json', 'whitelist.json', 'banned-players.json', 'banned-ips.json', 'usercache.json', 'usernamecache.json']);
// Never replaced: worlds, logs, NeoForge itself (installed separately) and console folders
const NEVER_DIRS = new Set(['libraries', 'logs', 'crash-reports', 'backups', 'mods-disabled', '.console-update', 'world', 'servers', '.fabric', '.cache']);
// Merged (new files added and updated, your own files kept) instead of replaced
const MERGE_DIRS = new Set(['local']);

const exists = p => fs.existsSync(p);
const stamp = () => new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const run = (cmd, args, opts = {}) => new Promise(res => execFile(cmd, args, { windowsHide: true, maxBuffer: 1 << 24, ...opts }, (err, out, errOut) => res({ err, out: String(out || ''), errOut: String(errOut || '') })));

// "sophisticatedbackpacks-1.21.1-3.23.4.jar" -> "sophisticatedbackpacks"; "ae2-19.2.17.jar" -> "ae2"
function modKey(file) { return file.replace(/\.jar$/i, '').replace(/[-_+ ](?:mc|neoforge-|forge-|fabric-)?v?\d.*$/i, '').toLowerCase(); }
// the pack version in a zip name like "ServerFiles-8.8.zip" or "All the Mods 10-8.8.zip"
function versionFromName(name) { const m = String(name).match(/(\d+(?:\.\d+)+)(?=[^\d]*$)/); return m ? m[1] : null; }
function neoforgeIn(dir) {
  for (const f of ['startserver.bat', 'startserver.sh', 'run.bat', 'run.sh']) { try { const m = fs.readFileSync(path.join(dir, f), 'utf8').match(/NEOFORGE_VERSION\s*=\s*"?([0-9][\w.\-]*)/i); if (m) return m[1]; } catch {} }
  try { return JSON.parse(fs.readFileSync(path.join(dir, '.ftb-version.json'), 'utf8')).neoforge || null; } catch { return null; }   // FTB packs built by the console
}
const jars = d => { try { return fs.readdirSync(d).filter(f => /\.jar$/i.test(f)); } catch { return []; } };
const isWorld = d => exists(path.join(d, 'level.dat'));

async function extract(zip, dest) {
  fs.mkdirSync(dest, { recursive: true });
  const r = WIN || !/\.zip$/i.test(zip) ? await run('tar', ['-xf', zip, '-C', dest]) : await run('unzip', ['-q', '-o', zip, '-d', dest]);
  if (r.err) throw new Error('Could not unzip the server files: ' + (r.errOut || r.err.message).split('\n')[0]);
  // many server packs put everything inside one folder
  const items = fs.readdirSync(dest).filter(f => !f.startsWith('.') && f !== '__MACOSX');
  return items.length === 1 && fs.statSync(path.join(dest, items[0])).isDirectory() ? path.join(dest, items[0]) : dest;
}

// Unzips the new pack next to the server and works out what would change. Nothing in the server changes yet.
async function prepare(serverDir, zip, opts = {}) {
  if (!exists(zip)) throw new Error('Zip file not found: ' + zip);
  const id = stamp(), base = path.join(serverDir, '.console-update', id);
  const root = await extract(zip, path.join(base, 'new'));
  return analyze(serverDir, id, root, { ...opts, zip: path.basename(zip), version: opts.version || versionFromName(zip) });
}
// A folder for a new update, to build the files in (FTB packs): { id, dir }. Then call prepareBuilt.
function newUpdate(serverDir) { const id = stamp(), dir = path.join(serverDir, '.console-update', id, 'new'); fs.mkdirSync(dir, { recursive: true }); return { id, dir }; }
function prepareBuilt(serverDir, id, opts = {}) { return analyze(serverDir, id, path.join(serverDir, '.console-update', id, 'new'), opts); }

function analyze(serverDir, id, root, { keepMods = [], worldName = 'world', zip = null, version = null } = {}) {
  const base = path.join(serverDir, '.console-update', id);
  const top = fs.readdirSync(root, { withFileTypes: true });
  const dirs = top.filter(e => e.isDirectory()).map(e => e.name), files = top.filter(e => e.isFile()).map(e => e.name);
  if (!dirs.includes('mods') && !dirs.includes('config')) throw new Error("This doesn't look like server files: there's no mods or config folder in it. Download the server files (often called ServerFiles-x.y.zip), not the normal pack.");
  const skipDir = d => NEVER_DIRS.has(d) || d === worldName || /ServerCheck$/i.test(d) || isWorld(path.join(root, d));
  const replace = dirs.filter(d => !skipDir(d) && !MERGE_DIRS.has(d)), merge = dirs.filter(d => MERGE_DIRS.has(d));
  const copy = files.filter(f => !KEEP_FILES.has(f) && !/\.log$/i.test(f)), keep = files.filter(f => KEEP_FILES.has(f));
  // mods: what's added, updated, and what's left over from the old version
  const oldJ = jars(path.join(serverDir, 'mods')), newJ = jars(path.join(root, 'mods'));
  const oldBy = new Map(oldJ.map(f => [modKey(f), f])), newBy = new Map(newJ.map(f => [modKey(f), f]));
  const added = newJ.filter(f => !oldBy.has(modKey(f))), updated = [], leftovers = [];
  let unchanged = 0;
  for (const [k, f] of newBy) if (oldBy.has(k)) { if (oldBy.get(k) === f) unchanged++; else updated.push({ from: oldBy.get(k), to: f }); }
  const remembered = new Set(keepMods.map(modKey));
  for (const [k, f] of oldBy) if (!newBy.has(k)) leftovers.push({ file: f, keep: remembered.has(k) });
  const plan = { id, zip, version, createdAt: Date.now(), replace, merge, copy, keep,
    mods: { added, updated, leftovers, unchanged }, neoforge: { from: neoforgeIn(serverDir), to: neoforgeIn(root) }, root: path.relative(base, root) };
  fs.writeFileSync(path.join(base, 'plan.json'), JSON.stringify(plan, null, 1));
  return plan;
}

const rm = p => fs.rmSync(p, { recursive: true, force: true });
function move(from, to) { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.renameSync(from, to); }

// Swaps the new pack in. Old folders and files are moved to .console-update/<id>/old for rollback.
function apply(serverDir, id, { keepMods = [], version = null } = {}) {
  const base = path.join(serverDir, '.console-update', id), plan = JSON.parse(fs.readFileSync(path.join(base, 'plan.json'), 'utf8'));
  const root = path.join(base, plan.root), old = path.join(base, 'old'), done = { replaced: [], merged: [], files: [], keptMods: [] };
  const record = () => fs.writeFileSync(path.join(base, 'applied.json'), JSON.stringify({ ...done, at: Date.now(), state: 'applied' }, null, 1));
  fs.mkdirSync(old, { recursive: true });
  try {
    for (const d of plan.replace) {
      if (exists(path.join(serverDir, d))) move(path.join(serverDir, d), path.join(old, d));
      move(path.join(root, d), path.join(serverDir, d)); done.replaced.push(d); record();
    }
    for (const d of plan.merge) {
      const cur = path.join(serverDir, d);
      if (exists(cur)) fs.cpSync(cur, path.join(old, d), { recursive: true });
      fs.cpSync(path.join(root, d), cur, { recursive: true, force: true }); done.merged.push(d); record();
    }
    fs.mkdirSync(path.join(old, '_files'), { recursive: true });
    for (const f of [...plan.copy, 'server.properties']) {
      const cur = path.join(serverDir, f), had = exists(cur);
      if (had) fs.copyFileSync(cur, path.join(old, '_files', f));
      if (f !== 'server.properties') fs.copyFileSync(path.join(root, f), cur);
      done.files.push({ name: f, had }); record();
    }
    // mods you added yourself, carried over from the old mods folder
    for (const m of keepMods) { const src = path.join(old, 'mods', path.basename(m)); if (exists(src)) { fs.copyFileSync(src, path.join(serverDir, 'mods', path.basename(m))); done.keptMods.push(path.basename(m)); } }
    // the MOTD shows the pack version: update the number in it
    const props = path.join(serverDir, 'server.properties');
    if (version && exists(props)) {
      const t = fs.readFileSync(props, 'utf8');
      fs.writeFileSync(props, t.replace(/^(motd=.*?)(\d+(?:\.\d+)+)(?!.*\d+\.\d+)/m, (all, a) => a + version));
    }
    record();
  } catch (e) { record(); e.message = 'Update stopped halfway: ' + e.message + ' Use Roll back to undo the part that was done.'; throw e; }
  rm(path.join(base, 'new'));
  return { ...done, plan };
}

// Puts the old pack back exactly as it was before apply().
function rollback(serverDir, id) {
  const base = path.join(serverDir, '.console-update', id), old = path.join(base, 'old');
  const done = JSON.parse(fs.readFileSync(path.join(base, 'applied.json'), 'utf8'));
  if (done.state === 'rolled back') throw new Error('This update was already rolled back.');
  for (const d of done.replaced) { rm(path.join(serverDir, d)); if (exists(path.join(old, d))) move(path.join(old, d), path.join(serverDir, d)); }
  for (const d of done.merged) { rm(path.join(serverDir, d)); if (exists(path.join(old, d))) move(path.join(old, d), path.join(serverDir, d)); }
  for (const f of done.files) {
    const saved = path.join(old, '_files', f.name), cur = path.join(serverDir, f.name);
    if (f.had && exists(saved)) fs.copyFileSync(saved, cur); else if (!f.had) rm(cur);
  }
  fs.writeFileSync(path.join(base, 'applied.json'), JSON.stringify({ ...done, state: 'rolled back', rolledBackAt: Date.now() }, null, 1));
  return done;
}

// Past updates for this server, newest first
function history(serverDir) {
  const d = path.join(serverDir, '.console-update'); let ids = []; try { ids = fs.readdirSync(d); } catch {}
  return ids.sort().reverse().map(id => {
    let plan = null, applied = null; try { plan = JSON.parse(fs.readFileSync(path.join(d, id, 'plan.json'), 'utf8')); } catch {}
    try { applied = JSON.parse(fs.readFileSync(path.join(d, id, 'applied.json'), 'utf8')); } catch {}
    return plan && { id, version: plan.version, zip: plan.zip, createdAt: plan.createdAt, state: applied ? applied.state : 'prepared', at: applied && applied.at };
  }).filter(Boolean);
}
// Keeps rollback data for the newest `keep` applied updates; removes the rest (and abandoned previews)
function cleanup(serverDir, keep = 2, except = null) {
  let n = 0;
  for (const h of history(serverDir)) {
    if (h.id === except) continue;
    if (h.state === 'prepared' || ++n > keep) rm(path.join(serverDir, '.console-update', h.id));
  }
}

module.exports = { prepare, newUpdate, prepareBuilt, apply, rollback, history, cleanup, modKey, versionFromName, neoforgeIn };
