// Updates the Server Console itself from its GitHub repository, downloading only the files that
// changed. Files are compared by their git hash, so nothing is downloaded when they already match.
// Your data/ and servers/ folders are never touched. Every changed file is checked against GitHub's
// hash before anything is replaced, the old files are kept for "Undo", and server.js is checked for
// mistakes before the console restarts into it.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { execFileSync } = require('child_process');

const API = () => process.env.MCD_GH_API || 'https://api.github.com';
const RAW = () => process.env.MCD_GH_RAW || 'https://raw.githubusercontent.com';
const SKIP = /^(data|servers|node_modules|\.git|\.github)\//;
const CRLF = /\.(bat|cmd|ps1)$/i;          // Windows scripts are stored with LF and used with CRLF
const RUNNING = new Set(['Start Server Console.bat']);   // never rewrite the script that is running the console

const blobSha = buf => crypto.createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex');
const toLF = buf => Buffer.from(buf.toString('binary').replace(/\r\n/g, '\n'), 'binary');
const looksText = buf => !buf.subarray(0, 8000).includes(0);
// does this file on disk match GitHub's version? (with or without Windows line endings)
function same(file, sha) {
  let b; try { b = fs.readFileSync(file); } catch { return false; }
  return blobSha(b) === sha || (looksText(b) && blobSha(toLF(b)) === sha);
}

async function get(url, as = 'json') {
  const r = await fetch(url, { headers: { 'user-agent': 'server-console-updater', accept: as === 'json' ? 'application/vnd.github+json' : '*/*' }, signal: AbortSignal.timeout(60000) });
  if (r.status === 403 || r.status === 429) throw new Error('GitHub says to slow down. Try again in an hour.');
  if (r.status === 404) throw new Error("GitHub can't find the console's repository. Is it still public?");
  if (!r.ok) throw new Error(`GitHub answered ${r.status}.`);
  return as === 'json' ? r.json() : Buffer.from(await r.arrayBuffer());
}

class SelfUpdater {
  constructor(appDir, repo, branch = 'main') {
    this.app = appDir; this.repo = repo; this.branch = branch;
    this.dir = path.join(appDir, 'data', 'self-update'); fs.mkdirSync(this.dir, { recursive: true });
    this.stateFile = path.join(this.dir, 'state.json');
    try { this.state = JSON.parse(fs.readFileSync(this.stateFile, 'utf8')); } catch { this.state = {}; }
    this.last = null;
  }
  save() { fs.writeFileSync(this.stateFile, JSON.stringify(this.state, null, 1)); }

  // What's new on GitHub: { latest, commit, message, date, changed: [...], removed: [...], notes, skipped }
  async check() {
    const c = await get(`${API()}/repos/${this.repo}/commits/${this.branch}`);
    const tree = await get(`${API()}/repos/${this.repo}/git/trees/${c.sha}?recursive=1`);
    if (tree.truncated) throw new Error('The repository is too big to compare file by file.');
    const files = tree.tree.filter(t => t.type === 'blob' && !SKIP.test(t.path) && safe(t.path));
    const changed = files.filter(t => !same(path.join(this.app, t.path), t.sha));
    const known = new Set(files.map(t => t.path));
    const removed = (this.state.files || []).filter(p => !known.has(p) && !SKIP.test(p) && safe(p) && fs.existsSync(path.join(this.app, p)));
    let latest = null, notes = '';
    try { latest = JSON.parse(fs.readFileSync(path.join(this.app, 'package.json'), 'utf8')).version; } catch {}
    if (changed.some(f => f.path === 'package.json')) { try { latest = JSON.parse(await get(`${RAW()}/${this.repo}/${c.sha}/package.json`, 'raw')).version; } catch {} }
    if (changed.some(f => f.path === 'CHANGELOG.md')) { try { notes = firstSection((await get(`${RAW()}/${this.repo}/${c.sha}/CHANGELOG.md`, 'raw')).toString('utf8')); } catch {} }
    this.last = { checkedAt: Date.now(), latest, commit: c.sha, short: c.sha.slice(0, 7), message: ((c.commit || {}).message || '').split('\n')[0], date: ((c.commit || {}).committer || {}).date,
      changed: changed.map(f => ({ path: f.path, sha: f.sha, size: f.size })), removed, notes, all: files.map(f => f.path),
      skipped: changed.filter(f => RUNNING.has(f.path)).map(f => f.path) };
    this.last.available = this.last.changed.some(f => !RUNNING.has(f.path)) || removed.length > 0;
    return this.last;
  }

  // Downloads and checks every changed file, then swaps them in (keeping the old ones for Undo).
  async apply(info = this.last, log = () => {}) {
    if (!info) throw new Error('Check for updates first.');
    const want = info.changed.filter(f => !RUNNING.has(f.path));
    const stage = path.join(this.dir, 'new'); fs.rmSync(stage, { recursive: true, force: true });
    log(`Downloading ${want.length} changed file${want.length === 1 ? '' : 's'}...`);
    for (let i = 0; i < want.length; i += 6) {
      await Promise.all(want.slice(i, i + 6).map(async f => {
        const buf = await get(`${RAW()}/${this.repo}/${info.commit}/${f.path.split('/').map(encodeURIComponent).join('/')}`, 'raw');
        if (blobSha(buf) !== f.sha && blobSha(toLF(buf)) !== f.sha) throw new Error(`${f.path} didn't download correctly (its check didn't match). Nothing was changed.`);
        const out = path.join(stage, f.path); fs.mkdirSync(path.dirname(out), { recursive: true });
        fs.writeFileSync(out, CRLF.test(f.path) ? Buffer.from(toLF(buf).toString('binary').replace(/\n/g, '\r\n'), 'binary') : buf);
      }));
    }
    // a broken server.js would stop the console from starting, so check it before swapping anything
    const newServer = path.join(stage, 'server.js');
    if (fs.existsSync(newServer)) { try { execFileSync(process.execPath, ['--check', newServer], { stdio: 'pipe' }); } catch (e) { throw new Error('The new server.js has a mistake in it, so the update was not installed.'); } }
    log('All files checked. Installing...');
    const backup = path.join(this.dir, 'backup'); fs.rmSync(backup, { recursive: true, force: true }); fs.mkdirSync(backup, { recursive: true });
    const done = [], added = [];
    try {
      for (const f of want) {
        const dst = path.join(this.app, f.path), bak = path.join(backup, f.path);
        if (fs.existsSync(dst)) { fs.mkdirSync(path.dirname(bak), { recursive: true }); fs.copyFileSync(dst, bak); } else added.push(f.path);
        fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(path.join(stage, f.path), dst); done.push(f.path);
      }
      for (const p of info.removed) { const dst = path.join(this.app, p), bak = path.join(backup, p); fs.mkdirSync(path.dirname(bak), { recursive: true }); fs.renameSync(dst, bak); done.push(p); }
    } catch (e) {
      for (const p of done) { const bak = path.join(backup, p), dst = path.join(this.app, p); try { if (fs.existsSync(bak)) fs.copyFileSync(bak, dst); else fs.rmSync(dst, { force: true }); } catch {} }
      throw new Error(`Couldn't replace the files (${e.message}). Everything was put back.`);
    }
    fs.rmSync(stage, { recursive: true, force: true });
    this.state = { ...this.state, files: info.all, commit: info.commit, version: info.latest, updatedAt: Date.now(),
      undo: { files: want.map(f => f.path).filter(p => !added.includes(p)), added, removed: info.removed, fromVersion: this.state.version || null } };
    this.save(); this.last = null;
    log(`Installed ${want.length} file${want.length === 1 ? '' : 's'}${info.removed.length ? ` and removed ${info.removed.length}` : ''}.`);
    return { files: want.length, removed: info.removed.length };
  }

  // Puts back the files from before the last update.
  undo() {
    const u = this.state.undo; if (!u) throw new Error('There is no console update to undo.');
    const backup = path.join(this.dir, 'backup');
    for (const p of [...u.files, ...u.removed]) { const bak = path.join(backup, p); if (fs.existsSync(bak)) { fs.mkdirSync(path.dirname(path.join(this.app, p)), { recursive: true }); fs.copyFileSync(bak, path.join(this.app, p)); } }
    for (const p of u.added) fs.rmSync(path.join(this.app, p), { force: true });
    this.state = { ...this.state, undo: null, commit: null }; this.save(); this.last = null;
  }
}
// only plain relative paths inside the console folder
const safe = p => !!p && !p.includes('\\') && !p.split('/').some(x => x === '..' || x === '') && !path.isAbsolute(p);
function firstSection(md) { const m = md.split(/\n(?=## )/); return (m[1] || '').trim().slice(0, 1500); }

module.exports = { SelfUpdater, blobSha };
