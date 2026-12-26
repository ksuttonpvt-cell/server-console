// Where a modpack's new versions come from, and downloading server files.
// - CurseForge: version checks use cfwidget (no key needed); downloading the server
//   files automatically needs a free CurseForge API key (console.curseforge.com).
// - FTB: the public FTB API lists versions.
'use strict';
const fs = require('fs');
const CF_API = process.env.MCD_CF_API || 'https://api.curseforge.com/v1';
const CFWIDGET = process.env.MCD_CFWIDGET || 'https://api.cfwidget.com';
const FTB_API = process.env.MCD_FTB_API || 'https://api.feed-the-beast.com/v1/modpacks/public';

const versionOf = s => { const m = String(s || '').match(/(\d+(?:\.\d+)+)(?=[^\d]*$)/); return m ? m[1] : null; };
function cmpVer(a, b) {
  const x = String(a).split(/[.\-+]/), y = String(b).split(/[.\-+]/);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const p = parseInt(x[i] || '0', 10) || 0, q = parseInt(y[i] || '0', 10) || 0; if (p !== q) return p - q; }
  return 0;
}
async function getJson(url, headers = {}) {
  const r = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'server-console', ...headers }, signal: AbortSignal.timeout(20000) });
  if (r.status === 403 && url.startsWith(CF_API)) throw new Error('CurseForge refused the API key. Check it in Dashboard settings.');
  if (!r.ok) throw new Error(`${new URL(url).hostname} answered ${r.status}`);
  return r.json();
}

// Guess the pack from the server's name or MOTD, for a sensible default
function guess(name, motd) {
  const t = `${name} ${motd}`.toLowerCase();
  if (/all the mods 10|atm ?10/.test(t) && !/sky/.test(t)) return { source: 'curseforge', project: 'all-the-mods-10' };
  if (/evolution 2|evo ?2|ftne2|ftb ?e2/.test(t)) return { source: 'ftb', project: '135' };
  return { source: '', project: '' };
}

// -> { version, name, date, fileId, serverFileId, page, canDownload }
async function latest(pack, { cfKey } = {}) {
  if (!pack || !pack.source || !pack.project) throw new Error('Choose where this pack comes from first.');
  if (pack.source === 'ftb') {
    const d = await getJson(`${FTB_API}/modpack/${encodeURIComponent(pack.project)}`);
    const v = (d.versions || []).filter(v => v.type === 'release').sort((a, b) => b.updated - a.updated)[0];
    if (!v) throw new Error('FTB lists no release versions for this pack.');
    const target = n => (v.targets || []).find(t => t.name === n);
    return { version: v.name, name: `${d.name} ${v.name}`, date: v.updated * 1000, fileId: v.id, mc: target('minecraft')?.version, loader: target('neoforge')?.version,
      page: `https://www.feed-the-beast.com/modpacks/${d.id}?tab=versions`, canDownload: true, packName: d.name, packId: String(d.id) };
  }
  if (pack.source === 'curseforge') {
    if (cfKey) {
      const modId = /^\d+$/.test(pack.project) ? pack.project : (await cfwidget(pack.project)).id;
      const d = await getJson(`${CF_API}/mods/${modId}/files?pageSize=50`, { 'x-api-key': cfKey });
      const f = (d.data || []).filter(f => f.releaseType === 1 && !f.isServerPack).sort((a, b) => Date.parse(b.fileDate) - Date.parse(a.fileDate))[0];
      if (!f) throw new Error('CurseForge lists no release files for this pack.');
      return { version: versionOf(f.displayName) || versionOf(f.fileName), name: f.displayName, date: Date.parse(f.fileDate), fileId: f.id, serverFileId: f.serverPackFileId || null, modId,
        page: `https://www.curseforge.com/projects/${modId}`, canDownload: !!f.serverPackFileId };
    }
    const w = await cfwidget(pack.project);
    const f = (w.files || []).filter(f => f.type === 'release').sort((a, b) => Date.parse(b.uploaded_at) - Date.parse(a.uploaded_at))[0];
    if (!f) throw new Error('CurseForge lists no release files for this pack.');
    const slug = /^\d+$/.test(pack.project) ? null : pack.project;
    return { version: versionOf(f.display) || versionOf(f.name), name: f.display, date: Date.parse(f.uploaded_at), fileId: f.id, modId: w.id,
      page: slug ? `https://www.curseforge.com/minecraft/modpacks/${slug}/files/${f.id}` : `https://www.curseforge.com/projects/${w.id}`, canDownload: false };
  }
  throw new Error('Unknown pack source: ' + pack.source);
}
function cfwidget(project) { return getJson(/^\d+$/.test(project) ? `${CFWIDGET}/${project}` : `${CFWIDGET}/minecraft/modpacks/${encodeURIComponent(project)}`); }

// Downloads the server files of a CurseForge release (needs an API key). onProgress(bytes, total)
async function downloadServerFiles(info, cfKey, dest, onProgress = () => {}) {
  if (!cfKey) throw new Error('Automatic downloads need a CurseForge API key (Dashboard settings).');
  if (!info.serverFileId) throw new Error("This version has no server files on CurseForge yet. Try again later, or download them yourself.");
  const f = (await getJson(`${CF_API}/mods/${info.modId}/files/${info.serverFileId}`, { 'x-api-key': cfKey })).data;
  const url = f.downloadUrl || `https://edge.forgecdn.net/files/${Math.floor(f.id / 1000)}/${f.id % 1000}/${encodeURIComponent(f.fileName)}`;
  const r = await fetch(url, { signal: AbortSignal.timeout(30 * 60000) });
  if (!r.ok || !r.body) throw new Error(`Download failed: ${r.status}`);
  const total = Number(r.headers.get('content-length')) || f.fileLength || 0, out = fs.createWriteStream(dest); let got = 0, last = 0;
  for await (const chunk of r.body) {
    got += chunk.length; if (!out.write(chunk)) await new Promise(ok => out.once('drain', ok));
    if (Date.now() - last > 1000) { last = Date.now(); onProgress(got, total); }
  }
  await new Promise((ok, bad) => out.end(err => err ? bad(err) : ok())); onProgress(got, total);
  return { file: dest, name: f.fileName };
}

module.exports = { latest, guess, downloadServerFiles, cmpVer, versionOf };
