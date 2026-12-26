// Whitelist and player sign-ups. Checks names with Mojang, edits whitelist.json while a server is
// stopped (the running server is told with the whitelist command instead), and keeps sign-up
// requests from Discord in data/signups.json.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const MOJANG = process.env.MCD_MOJANG_API || 'https://api.mojang.com/users/profiles/minecraft';
const NAME_RE = /^[A-Za-z0-9_]{3,16}$/;

const dashed = id => String(id).replace(/-/g, '').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');

// Looks a Minecraft name up with Mojang: { name, uuid } (correctly capitalised) or null if no such player
async function profile(name) {
  name = String(name || '').trim();
  if (!NAME_RE.test(name)) throw new Error('Minecraft names are 3 to 16 letters, numbers or _ (no spaces).');
  const r = await fetch(`${MOJANG}/${encodeURIComponent(name)}`, { headers: { 'user-agent': 'server-console' }, signal: AbortSignal.timeout(15000) });
  if (r.status === 204 || r.status === 404) return null;
  if (!r.ok) throw new Error(`Couldn't check the name with Mojang right now (${r.status}). Try again in a minute.`);
  const j = await r.json(); return j && j.id ? { name: j.name, uuid: dashed(j.id) } : null;
}

const file = dir => path.join(dir, 'whitelist.json');
function read(dir) { try { const a = JSON.parse(fs.readFileSync(file(dir), 'utf8')); return Array.isArray(a) ? a : []; } catch { return []; } }
function write(dir, list) { fs.writeFileSync(file(dir), JSON.stringify(list, null, 2)); }
const has = (list, p) => list.some(e => (p.uuid && e.uuid === p.uuid) || String(e.name).toLowerCase() === String(p.name).toLowerCase());

// Adds or removes a player on one server. `send` runs a console command when the server is running.
// Returns 'added' | 'already' | 'removed' | 'not-listed'
function add(dir, p, send) {
  const list = read(dir); if (has(list, p)) return 'already';
  if (send && send(`whitelist add ${p.name}`)) { write(dir, [...list, { uuid: p.uuid, name: p.name }]); return 'added'; }  // the running server rewrites it too
  write(dir, [...list, { uuid: p.uuid, name: p.name }]); return 'added';
}
function remove(dir, name, send) {
  const list = read(dir), lower = String(name).toLowerCase(), left = list.filter(e => String(e.name).toLowerCase() !== lower);
  if (left.length === list.length) return 'not-listed';
  if (send) send(`whitelist remove ${list.find(e => String(e.name).toLowerCase() === lower).name}`);
  write(dir, left); return 'removed';
}
const enabled = props => String(props['white-list']).trim() === 'true';

// ---------- sign-up requests from Discord ----------
class Signups {
  constructor(f) { this.f = f; try { this.list = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { this.list = []; } }
  save() { try { fs.writeFileSync(this.f, JSON.stringify(this.list, null, 1)); } catch {} }
  byDiscord(id) { return this.list.find(x => x.discordId === id); }
  get(id) { return this.list.find(x => x.id === id); }
  pending() { return this.list.filter(x => x.status === 'pending'); }
  recent(n = 100) { return [...this.list].sort((a, b) => b.at - a.at).slice(0, n); }
  // a new request, or an update of a pending/denied one. Throws a friendly message if not allowed.
  request({ discordId, discordName, name, uuid, guildId }) {
    const cur = this.byDiscord(discordId);
    if (cur && cur.status === 'approved') throw new Error(`You're already signed up as **${cur.mcName}**. Ask an admin if you need a different name.`);
    if (cur && cur.status === 'denied' && Date.now() - (cur.decidedAt || 0) < 86400000) throw new Error('Your last request was turned down. You can ask again tomorrow, or talk to an admin.');
    const taken = this.list.find(x => x.uuid === uuid && x.discordId !== discordId && (x.status === 'pending' || x.status === 'approved'));
    if (taken) throw new Error(`**${name}** has already been signed up by someone else. Talk to an admin if that's your account.`);
    const entry = { id: cur ? cur.id : crypto.randomBytes(5).toString('hex'), discordId, discordName, mcName: name, uuid, guildId, status: 'pending', at: Date.now() };
    this.list = this.list.filter(x => x.discordId !== discordId); this.list.push(entry); this.save(); return entry;
  }
  // the approved sign-up for this Minecraft name, if any, marked as removed (they can sign up again)
  unlink(mcName) {
    const e = this.list.find(x => x.status === 'approved' && String(x.mcName).toLowerCase() === String(mcName).toLowerCase());
    if (!e) return null; Object.assign(e, { status: 'removed', removedAt: Date.now() }); this.save(); return e;
  }
  decide(id, status, by) {
    const e = this.get(id); if (!e) throw new Error('That request no longer exists.');
    if (e.status !== 'pending') throw new Error(`That request was already ${e.status}${e.decidedBy ? ' by ' + e.decidedBy : ''}.`);
    Object.assign(e, { status, decidedBy: by, decidedAt: Date.now() }); this.save(); return e;
  }
}

module.exports = { profile, read, add, remove, enabled, Signups, NAME_RE };
