// Activity log: who did what, from the web page or Discord. One JSON line per entry
// in data/activity.log, trimmed so it never grows past a few thousand lines.
'use strict';
const fs = require('fs');

class Activity {
  constructor(file, keep = 3000) { this.file = file; this.keep = keep; this.n = 0; }
  add(entry) {
    const line = JSON.stringify({ t: Date.now(), ...entry }) + '\n';
    try { fs.appendFileSync(this.file, line); } catch { return; }
    if (++this.n % 200 === 0) this.trim();
  }
  trim() {
    try { const lines = fs.readFileSync(this.file, 'utf8').split('\n').filter(Boolean);
      if (lines.length > this.keep) fs.writeFileSync(this.file, lines.slice(-this.keep).join('\n') + '\n'); } catch {}
  }
  recent(limit = 200) {
    try { return fs.readFileSync(this.file, 'utf8').split('\n').filter(Boolean).slice(-limit).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean).reverse(); }
    catch { return []; }
  }
}
module.exports = { Activity };
