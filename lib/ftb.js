// Builds the server files of an FTB pack version from FTB's public file list, so FTB packs
// (FTB Evolution 2) update like CurseForge ones without running FTB's installer by hand.
// Files the server already has (same checksum) are copied locally; only changed ones are downloaded.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const FTB_API = process.env.MCD_FTB_API || 'https://api.feed-the-beast.com/v1/modpacks/public';
const SKIP_TOP = new Set(['shaderpacks', 'resourcepacks']);   // client-side looks, not used by a server

async function getJson(url) {
  const r = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'server-console' }, signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`FTB answered ${r.status}`);
  return r.json();
}
const versionManifest = (packId, versionId) => getJson(`${FTB_API}/modpack/${encodeURIComponent(packId)}/${encodeURIComponent(versionId)}`);

// The files a server needs, with safe relative paths: [{ rel, url, mirrors, sha1, size }]
function serverFiles(manifest) {
  const out = [];
  for (const f of manifest.files || []) {
    if (f.clientonly) continue;
    const dir = String(f.path || '').replace(/\\/g, '/').replace(/^\.?\/*/, '').replace(/\/+$/, '');
    const rel = (dir ? dir + '/' : '') + f.name;
    const parts = rel.split('/');
    if (!f.name || parts.some(p => !p || p === '.' || p === '..') || /^[a-z]:/i.test(rel) || rel.includes('\0')) throw new Error(`FTB's file list has an unsafe path: ${rel}`);
    if (SKIP_TOP.has(parts[0]) && parts.length > 1) continue;
    out.push({ rel, url: f.url, mirrors: f.mirrors || [], sha1: String(f.sha1 || (f.hashes && f.hashes.sha1) || '').toLowerCase(), size: f.size || 0 });
  }
  return out;
}

function sha1File(p) {
  return new Promise((res, rej) => { const h = crypto.createHash('sha1'); fs.createReadStream(p).on('data', d => h.update(d)).on('error', rej).on('end', () => res(h.digest('hex'))); });
}
async function sameFile(p, f) {
  try { const st = fs.statSync(p); if (!st.isFile() || (f.size && st.size !== f.size)) return false; return !f.sha1 || (await sha1File(p)) === f.sha1; } catch { return false; }
}

async function download(f, dest) {
  let lastErr;
  for (const url of [f.url, ...f.mirrors].filter(Boolean)) for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'server-console' }, signal: AbortSignal.timeout(5 * 60000) });
      if (!r.ok) throw new Error(`answered ${r.status}`);
      const buf = Buffer.from(await r.arrayBuffer());
      if (f.sha1 && crypto.createHash('sha1').update(buf).digest('hex') !== f.sha1) throw new Error('the download was damaged (checksum mismatch)');
      fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, buf);
      return buf.length;
    } catch (e) { lastErr = e; await new Promise(ok => setTimeout(ok, 500 * (attempt + 1))); }
  }
  throw new Error(`Could not download ${f.rel}: ${lastErr ? lastErr.message : 'no link'}`);
}

// Builds the version's server files in `dest`. onProgress({ done, total, downloaded, reused, bytes })
async function build(serverDir, packId, versionId, dest, onProgress = () => {}, { concurrency = 12 } = {}) {
  const manifest = await versionManifest(packId, versionId);
  const files = serverFiles(manifest), total = files.length;
  const st = { done: 0, total, downloaded: 0, reused: 0, bytes: 0 }; let last = 0;
  const tick = () => { if (Date.now() - last > 700 || st.done === total) { last = Date.now(); onProgress({ ...st }); } };
  let next = 0, failed = null;
  const worker = async () => {
    while (!failed && next < files.length) {
      const f = files[next++], out = path.join(dest, ...f.rel.split('/')), have = path.join(serverDir, ...f.rel.split('/'));
      try {
        if (await sameFile(have, f)) { fs.mkdirSync(path.dirname(out), { recursive: true }); fs.copyFileSync(have, out, fs.constants.COPYFILE_FICLONE); st.reused++; }
        else { st.bytes += await download(f, out); st.downloaded++; }
      } catch (e) { failed = e; }
      st.done++; tick();
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, files.length || 1) }, worker));
  if (failed) throw failed;
  const target = n => (manifest.targets || []).find(t => t.name === n);
  const info = { packId: String(packId), versionId: manifest.id, version: manifest.name, minecraft: target('minecraft')?.version || null, neoforge: target('neoforge')?.version || null, java: target('java')?.version || null };
  fs.writeFileSync(path.join(dest, '.ftb-version.json'), JSON.stringify(info, null, 1));
  onProgress({ ...st }); return { ...st, ...info };
}

module.exports = { build, serverFiles, versionManifest };
