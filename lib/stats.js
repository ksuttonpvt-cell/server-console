// Numbers for the daily summary: who played and for how long, uptime, TPS, crashes, backups.
// Kept per server in data/stats/<id>.json and saved every few minutes, so a console restart
// doesn't lose the day.
'use strict';
const fs = require('fs'), path = require('path');

const fresh = since => ({ since, play: {}, online: {}, peak: { n: 0, at: null }, newPlayers: [], upMs: 0, seenMs: 0,
  tpsSum: 0, tpsN: 0, tpsMin: null, lag: 0, crashes: 0, restarts: 0, backups: { ok: 0, warning: 0, damaged: 0 }, updates: [] });

class DayStats {
  constructor(dir, id) {
    this.file = path.join(dir, `${id}.json`); this.knownFile = path.join(dir, `${id}-players.json`);
    fs.mkdirSync(dir, { recursive: true });
    try { this.d = { ...fresh(Date.now()), ...JSON.parse(fs.readFileSync(this.file, 'utf8')) }; } catch { this.d = fresh(Date.now()); }
    try { this.known = new Set(JSON.parse(fs.readFileSync(this.knownFile, 'utf8'))); } catch { this.known = new Set(); }
    // anyone "online" when the console stopped is counted from now on
    for (const n of Object.keys(this.d.online)) this.d.online[n] = Date.now();
    this.dirty = false;
  }
  save() {
    if (!this.dirty) return; this.dirty = false;
    try { fs.writeFileSync(this.file, JSON.stringify(this.d)); fs.writeFileSync(this.knownFile, JSON.stringify([...this.known])); } catch {}
  }
  join(name, now = Date.now()) {
    if (!this.d.online[name]) this.d.online[name] = now;
    if (!this.known.has(name)) { this.known.add(name); if (!this.d.newPlayers.includes(name)) this.d.newPlayers.push(name); }
    const n = Object.keys(this.d.online).length; if (n > this.d.peak.n) this.d.peak = { n, at: now };
    this.dirty = true;
  }
  leave(name, now = Date.now()) {
    const t = this.d.online[name]; if (t == null) return;
    this.d.play[name] = (this.d.play[name] || 0) + (now - t); delete this.d.online[name]; this.dirty = true;
  }
  everyoneLeft(now = Date.now()) { for (const n of Object.keys(this.d.online)) this.leave(n, now); }
  // called every few seconds: dt since the last call, and whether the server was running
  tick(running, dt) { if (dt <= 0 || dt > 120000) return; this.d.seenMs += dt; if (running) this.d.upMs += dt; this.dirty = true; }
  tps(v) { if (v == null) return; this.d.tpsSum += v; this.d.tpsN++; if (this.d.tpsMin == null || v < this.d.tpsMin) this.d.tpsMin = v; this.dirty = true; }
  count(what) { this.d[what]++; this.dirty = true; }
  backup(state) { if (this.d.backups[state] != null) { this.d.backups[state]++; this.dirty = true; } }
  update(text) { this.d.updates.push(text); this.dirty = true; }

  // The numbers so far, with play time of people still online counted up to now
  snapshot(now = Date.now()) {
    const d = this.d, play = { ...d.play };
    for (const [n, t] of Object.entries(d.online)) play[n] = (play[n] || 0) + (now - t);
    const total = Math.max(now - d.since, 1);
    return { since: d.since, until: now, players: Object.entries(play).sort((a, b) => b[1] - a[1]), peak: d.peak, newPlayers: d.newPlayers,
      online: Object.keys(d.online), uptime: d.seenMs ? d.upMs / Math.max(total, d.seenMs) : null, tpsAvg: d.tpsN ? d.tpsSum / d.tpsN : null, tpsMin: d.tpsMin,
      lag: d.lag, crashes: d.crashes, restarts: d.restarts, backups: d.backups, updates: d.updates };
  }
  // after a summary is posted: start a new day, keeping who's online right now
  reset(now = Date.now()) {
    const online = Object.keys(this.d.online); this.d = fresh(now);
    for (const n of online) this.d.online[n] = now;
    this.d.peak = { n: online.length, at: online.length ? now : null }; this.dirty = true; this.save();
  }
}

const dur = ms => { const m = Math.round(ms / 60000); return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`; };

// One Discord embed for one server's day. extra: { disk, version, newer, latest, packName }
function summaryEmbed(name, s, extra = {}) {
  const f = [], problems = [];
  const people = s.players.filter(([, ms]) => ms >= 60000);
  f.push({ name: 'Players', inline: false, value: people.length
    ? `${people.length} played${s.peak.n ? ` · peak ${s.peak.n} online${s.peak.at ? ` at <t:${Math.floor(s.peak.at / 1000)}:t>` : ''}` : ''}\n${people.slice(0, 8).map(([n, ms]) => `- ${n}: ${dur(ms)}`).join('\n')}${people.length > 8 ? `\n- …and ${people.length - 8} more` : ''}${s.newPlayers.length ? `\n🆕 New: ${s.newPlayers.slice(0, 10).join(', ')}` : ''}`
    : 'Nobody played.' });
  if (s.uptime != null) {
    const pct = Math.min(100, s.uptime * 100);
    if (pct < 95) problems.push('downtime');
    if (s.crashes) problems.push('crash');
    f.push({ name: 'Uptime', inline: true, value: `${pct.toFixed(pct >= 99.95 || pct < 10 ? 0 : 1)}% online${s.crashes ? `\n${s.crashes} crash${s.crashes > 1 ? 'es' : ''}` : '\nNo crashes'}${s.restarts ? `\nDaily restart ✓` : ''}` });
  }
  if (s.tpsAvg != null) {
    if (s.tpsMin != null && s.tpsMin < 15) problems.push('lag');
    f.push({ name: 'Performance', inline: true, value: `${s.tpsAvg.toFixed(1)} TPS average\nlowest ${s.tpsMin.toFixed(1)}${s.lag ? `\n${s.lag} lag spell${s.lag > 1 ? 's' : ''}` : ''}` });
  }
  const b = s.backups, nb = b.ok + b.warning + b.damaged;
  if (b.damaged) problems.push('backup');
  f.push({ name: 'Backups', inline: true, value: nb ? `${nb} made${b.damaged ? `\n⛔ ${b.damaged} damaged` : b.warning ? `\n⚠️ ${b.warning} with a warning` : '\nall checked ✅'}` : 'None made' });
  if (extra.disk) { const gb = extra.disk.free / 2 ** 30; if (extra.lowDisk) problems.push('disk'); f.push({ name: 'Disk', inline: true, value: `${gb.toFixed(0)} GB free${extra.lowDisk ? ' ⚠️' : ''}` }); }
  if (extra.version) f.push({ name: 'Modpack', inline: true, value: `${extra.packName ? extra.packName + ' ' : ''}${extra.version}${extra.newer ? `\n🆕 ${extra.latest} is out` : ''}` });
  if (s.updates.length) f.push({ name: 'Updates', inline: false, value: s.updates.slice(-3).join('\n') });
  const color = problems.some(p => ['crash', 'backup', 'disk'].includes(p)) ? 0xed4245 : problems.length ? 0xfee75c : 0x57f287;
  return { title: `📊 Daily summary - ${name}`, description: `<t:${Math.floor(s.since / 1000)}:f> to <t:${Math.floor(s.until / 1000)}:f>`, color, fields: f, timestamp: new Date(s.until).toISOString() };
}

module.exports = { DayStats, summaryEmbed, dur };
