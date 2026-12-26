// Reads crash reports and server logs and explains what went wrong in plain
// language, with a fix. Each problem can carry an action the dashboard offers
// as a button (e.g. disable a mod).
'use strict';
const fs = require('fs'), path = require('path');

// modid -> { jar, name } from the mod list a crash report prints
function modTable(text) {
  const map = {};
  const re = /^\s*(\S+\.jar)\s*\|([^|\n]*)\|\s*([\w.\-]+)\s*\|\s*([^|\n]*)\|/gm; let m;
  while ((m = re.exec(text))) map[m[3]] = { jar: m[1], name: m[2].trim(), version: m[4].trim() };
  return map;
}

// "com.illusivesoulworks.polymorph.api.PolymorphApi" -> "polymorph"
function guessModFromClass(cls) {
  const parts = String(cls).replace(/\//g, '.').split('.').filter(Boolean);
  const skip = new Set(['com', 'net', 'org', 'io', 'dev', 'me', 'de', 'fr', 'uk', 'co', 'mods', 'mod', 'api', 'common', 'client', 'server', 'core']);
  const words = parts.slice(0, -1).filter(p => !skip.has(p.toLowerCase()) && /^[a-z]/.test(p));
  return words[1] || words[0] || null;
}

function analyze(text, { source = 'log' } = {}) {
  const items = [], seen = new Set();
  const add = it => { const k = it.kind + '|' + (it.mod || '') + '|' + (it.title || ''); if (!seen.has(k)) { seen.add(k); items.push(it); } };
  const mods = modTable(text);
  const jarOf = id => mods[id] && mods[id].jar;

  // 1. "Mod X requires Y 1.2 or above / Currently, Y is 1.1"
  for (const m of text.matchAll(/Mod (\S+) requires (\S+) ([\w.\-+]+) or above\s*\n?\s*Currently, \S+ is ([\w.\-+]+|not installed)/g)) {
    const [, mod, dep, need, have] = m;
    if (dep === 'neoforge' || dep === 'forge') add({ kind: 'loader', mod, title: `${mod} needs ${dep} ${need} or newer`, detail: `This server is running ${dep} ${have}.`,
      fix: `Copy the new pack's startserver.bat into the server folder and start again: the dashboard installs ${dep} ${need} for you.` });
    else add({ kind: 'dependency', mod, title: `${mod} needs ${dep} ${need} or newer`, detail: have === 'not installed' ? `${dep} is not installed.` : `You have ${dep} ${have}.`,
      fix: `Install or update ${dep}, or remove ${mod} if it isn't part of your pack.`, action: jarOf(mod) && { type: 'disable-mod', file: jarOf(mod), label: `Disable ${mod}` } });
  }
  // 2. Missing or unsupported mandatory dependencies
  for (const m of text.matchAll(/Mod ID: '([^']+)', Requested by: '([^']+)', Expected range: '([^']+)', Actual version: '([^']+)'/g)) {
    const [, dep, by, range, actual] = m;
    if (dep === 'neoforge' || dep === 'forge') continue; // covered by 1.
    const missing = /MISSING/i.test(actual);
    add({ kind: 'dependency', mod: by, title: missing ? `${by} needs ${dep}, which isn't installed` : `${by} needs a different version of ${dep}`,
      detail: missing ? `Required: ${dep} ${range}.` : `Required: ${range}. Installed: ${actual}.`,
      fix: missing ? `If ${by} isn't part of your pack (often a leftover from an older pack version), disable it. Otherwise add ${dep}.` : `Make the ${dep} version match your pack.`,
      action: jarOf(by) && { type: 'disable-mod', file: jarOf(by), label: `Disable ${by}` } });
  }
  // 3. "-- Mod loading issue for: X --" blocks
  const blocks = text.split(/^-- Mod loading issue for: /m).slice(1).map(b => {
    const id = b.match(/^([\w.\-]+)/)?.[1];
    const file = b.match(/Mod file: .*?([^/\\\n]+\.jar)\s*$/m)?.[1];
    const why = b.match(/Failure message: (.*)$/m)?.[1]?.trim();
    const missingClass = b.match(/(?:ClassNotFoundException|NoClassDefFoundError):?\s*([\w.$/]+)/)?.[1];
    const fromMod = b.match(/from mod ([\w.\-]+)/)?.[1];
    return { id, file, why, missingClass, fromMod };
  }).filter(b => b.id);
  const failing = new Set(blocks.map(b => b.id));
  for (const b of blocks) {
    if (b.fromMod && b.fromMod !== b.id && failing.has(b.fromMod)) {
      add({ kind: 'collateral', mod: b.id, title: `${b.id} failed only because ${b.fromMod} broke`, detail: `${b.id} itself is fine.`, fix: `Fix ${b.fromMod} and this goes away.` });
      continue;
    }
    const needs = b.missingClass && guessModFromClass(b.missingClass);
    add({ kind: 'mod-load', mod: b.id, title: needs ? `${b.id} needs "${needs}", which isn't installed` : `${b.id} failed to load`,
      detail: [b.why, b.missingClass && `Missing: ${b.missingClass}`].filter(Boolean).join(' '),
      fix: needs ? `${b.file || b.id} is probably an add-on left over from an older pack version, after "${needs}" was removed. Disable it.` : `Check that ${b.id} belongs to this pack version, or disable it.`,
      action: (b.file || jarOf(b.id)) && { type: 'disable-mod', file: b.file || jarOf(b.id), label: `Disable ${b.id}` } });
  }
  // 4. duplicates
  for (const m of text.matchAll(/(?:Found duplicate mods?|Duplicate mods? found)[^\n]*\n?([^\n]*)/gi))
    add({ kind: 'duplicate', title: 'The same mod is in the mods folder twice', detail: (m[0] + '').trim().slice(0, 300), fix: 'Keep the newest file of that mod and remove the others. This usually happens when new mods are copied on top of an old mods folder.' });
  // 5. ticking entity / block entity
  const tick = text.match(/Description: Ticking (block entity|entity)/);
  if (tick) {
    const type = text.match(/(?:Entity Type|Name|Block entity type|Block type):\s*([^\n(]+)/)?.[1]?.trim();
    const where = text.match(/(?:Entity's Exact location|Block location):\s*([^\n]+)/)?.[1]?.trim();
    add({ kind: 'ticking', title: `A ${tick[1]} crashed the server${type ? `: ${type}` : ''}`, detail: where ? `Location: ${where}` : '',
      fix: tick[1] === 'entity' ? 'Remove that mob or item at that spot (e.g. with /kill near the location), or break the machine causing it.' : 'Break or remove that block. If the server crashes before you can, restore the latest backup.' });
  }
  // 6. memory / Java / port / freeze
  if (/java\.lang\.OutOfMemoryError/.test(text)) add({ kind: 'memory', title: 'The server ran out of memory', detail: '', fix: 'Give the server more memory in Server settings (10-12 GB for All the Mods 10), or look for a runaway farm with /spark profile.' });
  const cls = text.match(/UnsupportedClassVersionError.*class file version (\d+)/);
  if (cls) { const need = +cls[1] - 44; add({ kind: 'java', title: `Wrong Java version: this pack needs Java ${need}`, detail: '', fix: `Install Java ${need} from adoptium.net, then clear the Java path in Server settings so the dashboard finds it.` }); }
  const locked = /([^\s:]+\.(?:jar|dat|mca|json|toml)): The process cannot access the file because it is being used by another process/i.exec(text);
  if (locked) add({ kind: 'locked', title: 'A file is in use by another program, probably a second copy of this server', detail: `Locked file: ${locked[1]}`, fix: 'Another copy of this server is probably still running (an old start script, Task Scheduler task or a leftover java.exe). Check Task Manager → Details for java.exe and end it, disable old scheduled tasks or startup shortcuts that start the server, then start it from the console. If only one copy is running, add the server folder to your antivirus exclusions.' });
  if (/FAILED TO BIND TO PORT|Address already in use/i.test(text)) add({ kind: 'port', title: 'Another program is already using the server port', detail: '', fix: 'Another server (or an old copy of this one) is still running. Stop it, or check Task Manager for a leftover java.exe.' });
  if (/A single server tick took [\d.]+ seconds|Considering it to be crashed/.test(text)) add({ kind: 'watchdog', title: 'The server froze and was stopped by the watchdog', detail: '', fix: 'Something took too long in one tick (a huge machine, chunk generation, a stuck mod). Run /spark profile next time it lags to find it.' });

  // fallback: the report's own description and first cause
  if (!items.length) {
    const desc = text.match(/^Description: (.*)$/m)?.[1];
    const cause = text.match(/^(?:Caused by: )?([\w.$]+(?:Exception|Error)[^\n]*)/m)?.[1];
    if (desc || cause) add({ kind: 'unknown', title: desc || 'The server crashed', detail: cause || '', fix: 'Not a known problem pattern. Send the crash report for help.' });
  }
  const primary = items.find(i => i.kind !== 'collateral') || items[0] || null;
  return { source, items, summary: primary ? primary.title : null };
}

// Newest crash report written after `since` (ms), else null
function newestCrashReport(dir, since = 0) {
  const d = path.join(dir, 'crash-reports'); let best = null;
  try { for (const f of fs.readdirSync(d)) { if (!f.endsWith('.txt')) continue; const t = fs.statSync(path.join(d, f)).mtimeMs; if (t >= since && (!best || t > best.time)) best = { file: f, time: t }; } } catch {}
  return best && { ...best, path: path.join(d, best.file) };
}

// Explain the latest problem: a crash report since `since`, else the end of logs/latest.log
function explain(dir, since = 0) {
  const cr = newestCrashReport(dir, since);
  if (cr) { const r = analyze(fs.readFileSync(cr.path, 'utf8'), { source: 'crash-reports/' + cr.file }); r.time = cr.time; if (r.items.length) return r; }
  try {
    const log = path.join(dir, 'logs', 'latest.log'), st = fs.statSync(log);
    if (st.mtimeMs >= since) {
      const fd = fs.openSync(log, 'r'), len = Math.min(st.size, 400000), buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, st.size - len); fs.closeSync(fd);
      const r = analyze(buf.toString('utf8'), { source: 'logs/latest.log' }); r.time = st.mtimeMs; if (r.items.length) return r;
    }
  } catch {}
  return null;
}

module.exports = { analyze, explain, newestCrashReport, modTable, guessModFromClass };
