// Server Console: runs and watches your Minecraft servers. Run: node server.js   (Node 18.15+; no npm install needed)
'use strict';
const http = require('http'), https = require('https'), fs = require('fs'), fsp = fs.promises;
const path = require('path'), os = require('os'), crypto = require('crypto');
const { spawn, execFile } = require('child_process');
const D = require('./lib/discord'), crash = require('./lib/crash'), health = require('./lib/health');
const { Bot } = require('./lib/bot'), { Activity } = require('./lib/activity'), bcheck = require('./lib/backupcheck');
const rcon = require('./lib/rcon'), { RunState, alive, looksLikeServer, killTree } = require('./lib/runstate');
const packs = require('./lib/packs'), updater = require('./lib/updater'), ftb = require('./lib/ftb'), wl = require('./lib/whitelist');
const { DayStats, summaryEmbed } = require('./lib/stats');
const { SelfUpdater } = require('./lib/selfupdate');
const { HostChild } = require('./lib/host');
const winstats = require('./lib/winstats');
const art = require('./lib/art');
const { Sleeper, wakePolicy, serverIcon } = require('./lib/sleeper');
const IDLE_UNIT = Number(process.env.MCD_IDLE_UNIT_MS) || 60000;     // one minute (tests make it shorter)
const IDLE_DEFAULTS = { memSaver: false, trimMinutes: 10, sleep: false, sleepMinutes: 30, wakeEveryHours: 0 };
const HOSTS = path.join(__dirname, 'data', 'hosts');      // where server keepers say how to reach them
const USE_HOST = process.env.MCD_NO_KEEPER !== '1';

const WIN = process.platform === 'win32';
const ROOT = __dirname;
let VERSION = (() => { try { return require('./package.json').version; } catch { return 'dev'; } })();
const DATA = path.join(ROOT, 'data');
const PUB = path.join(ROOT, 'public');
const CFG_FILE = path.join(DATA, 'config.json');
fs.mkdirSync(path.join(DATA, 'backups'), { recursive: true });
fs.mkdirSync(path.join(DATA, 'uploads'), { recursive: true });
fs.mkdirSync(path.join(ROOT, 'servers'), { recursive: true });

// ---------- crashes of the console itself ----------
// "Start Server Console.bat" starts it again with --restarted after a crash.
const RESTARTED = process.argv.includes('--restarted');
const CRASH_LOG = path.join(DATA, 'console-crash.log');
function noteCrash(kind, err) {
  const txt = `[${new Date().toISOString()}] ${kind}: ${(err && err.stack) || err}\n`;
  try { fs.appendFileSync(CRASH_LOG, txt); if (fs.statSync(CRASH_LOG).size > 200000) { const t = fs.readFileSync(CRASH_LOG, 'utf8'); fs.writeFileSync(CRASH_LOG, t.slice(-100000)); } } catch {}
  console.error(txt);
}
process.on('uncaughtException', e => { noteCrash('Crash', e); process.exit(1); });
process.on('unhandledRejection', e => noteCrash('Unhandled error (kept running)', e));
const runState = new RunState(path.join(DATA, 'run-state.json'));

// ---------- config ----------
let cfg = { port: 8765, servers: [], discord: { webhook: '', events: { start: true, stop: true, crash: true, join: false, leave: false, backup: false } }, sessions: {} };
try { cfg = Object.assign(cfg, JSON.parse(fs.readFileSync(CFG_FILE, 'utf8'))); } catch {}
// settings added over time: fill in defaults without touching what's already set
const EVENT_KEYS = ['start', 'stop', 'crash', 'join', 'leave', 'backup', 'daily', 'lag', 'disk', 'update', 'signup', 'sleep', 'pregen'];
const EVENT_DEFAULTS = { start: true, stop: true, crash: true, join: true, leave: true, backup: true, daily: true, lag: true, disk: true, update: true, signup: true, sleep: true, pregen: true };
cfg.discord = { webhook: '', statusWebhook: '', address: '', liveStatus: true, ...(cfg.discord || {}) };
cfg.discord.events = { ...EVENT_DEFAULTS, ...(cfg.discord.events || {}) };
cfg.health = { minFreeGB: 20, ...(cfg.health || {}) };
cfg.bot = { token: '', adminRoleId: '', ...(cfg.bot || {}) };
cfg.curseforgeKey = cfg.curseforgeKey || '';
// Discord sign-ups: 'approve' (an admin approves each request), 'auto' (let anyone in) or 'off'
cfg.signup = { mode: 'approve', roleId: '', playerRoleId: '', ...(cfg.signup || {}) };
// the daily summary post: on by default, at 9:00 in the morning (this PC's time)
cfg.summary = { enabled: true, time: '09:00', lastSent: null, ...(cfg.summary || {}) };
// where the Minecraft game is installed, for vanilla pictures on the page (found automatically if blank)
cfg.art = { gameJar: '', ...(cfg.art || {}) };
// updates of the console itself from GitHub: 'notify' (tell me, I click Update), 'auto' (install at the set time when nobody is playing) or 'off'
cfg.selfUpdate = { mode: 'auto', time: '04:00', notified: null, ...(cfg.selfUpdate || {}) };
// 2.2.1: updates install by themselves (servers keep running through them). Consoles set up before
// this were on "tell me" by default; move them to automatic once. Choosing a mode later is kept.
if (!cfg.selfUpdate.autoSince) { if (cfg.selfUpdate.mode === 'notify') cfg.selfUpdate.mode = 'auto'; cfg.selfUpdate.autoSince = '2.2.1'; }
let saveT = null;
function save() { clearTimeout(saveT); saveT = setTimeout(() => fs.writeFile(CFG_FILE, JSON.stringify(cfg, null, 2), () => {}), 200); }
const PORT = Number(process.env.PORT) || cfg.port || 8765;
const activity = new Activity(path.join(DATA, 'activity.log'));
// who did something on the web page, for the activity log
const webWho = req => 'web page (' + String(req.socket.remoteAddress || '').replace(/^::ffff:/, '').replace(/^(127\.0\.0\.1|::1)$/, 'this PC') + ')';
function logAct(who, action, server, detail) { activity.add({ who, action, server: server ? server.name : undefined, detail }); }

// ---------- helpers ----------
const sleep = ms => new Promise(r => setTimeout(r, ms));
const exists = p => fs.existsSync(p);
const stamp = () => { const d = new Date(), z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}-${z(d.getMinutes())}-${z(d.getSeconds())}`; };
const run = (cmd, args, opts = {}) => new Promise(res => execFile(cmd, args, { windowsHide: true, maxBuffer: 1 << 24, ...opts }, (err, out, errOut) => res({ err, out: String(out || ''), errOut: String(errOut || '') })));
function readProps(dir) {
  const o = {}; try {
    for (const l of fs.readFileSync(path.join(dir, 'server.properties'), 'utf8').split(/\r?\n/)) {
      if (!l || l.startsWith('#')) continue; const i = l.indexOf('='); if (i > 0) o[l.slice(0, i).trim()] = l.slice(i + 1);
    }
  } catch {} return o;
}
function writeProps(dir, changes) {
  const f = path.join(dir, 'server.properties'); let lines = [];
  try { lines = fs.readFileSync(f, 'utf8').split(/\r?\n/); } catch {}
  const left = { ...changes };
  lines = lines.map(l => { const i = l.indexOf('='); if (l.startsWith('#') || i < 0) return l; const k = l.slice(0, i).trim(); if (k in left) { const v = left[k]; delete left[k]; return `${k}=${v}`; } return l; });
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  for (const k in left) lines.push(`${k}=${left[k]}`);
  fs.writeFileSync(f, lines.join(WIN ? '\r\n' : '\n') + (WIN ? '\r\n' : '\n'));
}
function within(base, rel) { const p = path.resolve(base, rel || '.'); if (p !== base && !p.startsWith(base + path.sep)) throw new Error('Path outside server folder'); return p; }
// compares versions like 21.1.99 and 21.1.268 by number, not as text
function cmpVer(a, b) {
  const x = String(a).split(/[.\-+]/), y = String(b).split(/[.\-+]/);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const p = parseInt(x[i] || '0', 10), q = parseInt(y[i] || '0', 10);
    if ((p || 0) !== (q || 0)) return (p || 0) - (q || 0);
  }
  return 0;
}
// the NeoForge version the pack's own start script asks for (e.g. ATM's startserver.bat)
function wantedNeoForge(dir) {
  for (const f of ['startserver.bat', 'startserver.sh', 'run.bat', 'run.sh']) {
    try { const m = fs.readFileSync(path.join(dir, f), 'utf8').match(/NEOFORGE_VERSION\s*=\s*"?([0-9][\w.\-]*)/i); if (m) return m[1]; } catch {}
  }
  return ftbVersion(dir).neoforge || null;   // FTB packs the console built
}
// what the console wrote when it last built this server's FTB pack: { version, neoforge, ... }
function ftbVersion(dir) { try { return JSON.parse(fs.readFileSync(path.join(dir, '.ftb-version.json'), 'utf8')) || {}; } catch { return {}; } }
function findArgsFile(dir) {
  const name = WIN ? 'win_args.txt' : 'unix_args.txt';
  const want = wantedNeoForge(dir);
  if (want && exists(path.join(dir, 'libraries/net/neoforged/neoforge', want, name)))
    return { rel: `libraries/net/neoforged/neoforge/${want}/${name}`, loader: 'neoforge', version: want };
  for (const base of ['libraries/net/neoforged/neoforge', 'libraries/net/minecraftforge/forge', 'libraries/net/neoforged/forge']) {
    const b = path.join(dir, base); if (!exists(b)) continue;
    const vers = fs.readdirSync(b).filter(v => exists(path.join(b, v, name))).sort(cmpVer);
    if (vers.length) return { rel: `${base}/${vers[vers.length - 1]}/${name}`, loader: base.includes('neoforge') ? 'neoforge' : 'forge', version: vers[vers.length - 1] };
  }
  return null;
}
// Which Java a pack needs, from its loader version. null = unknown.
function javaNeeded(dir) {
  const a = findArgsFile(dir); const v = (a && a.version) || wantedNeoForge(dir); if (!v) return null;
  const [maj, min] = v.split('.').map(n => parseInt(n, 10));
  if (!a || a.loader === 'neoforge') {
    if (maj >= 26) return 25;                       // Minecraft 26.x
    if (maj === 21 || (maj === 20 && min >= 5)) return 21; // Minecraft 1.20.5 - 1.21.x
    if (maj === 20) return 17;
  } else if (a.loader === 'forge') {
    if (maj >= 51) return 21; if (maj >= 37) return 17;
  }
  return null;
}
// Finds an installed Java of that version in the usual folders (Windows).
function findJava(major) {
  if (!WIN || !major) return null;
  const pf = process.env.ProgramFiles || 'C:\\Program Files';
  const places = [['Eclipse Adoptium', `jdk-${major}`], ['Eclipse Adoptium', `jre-${major}`], ['Java', `jdk-${major}`], ['Microsoft', `jdk-${major}`], ['Zulu', `zulu-${major}`], ['Amazon Corretto', `jdk${major}`], ['BellSoft', `LibericaJDK-${major}`]];
  for (const [vendor, prefix] of places) {
    const b = path.join(pf, vendor); if (!exists(b)) continue;
    for (const d of fs.readdirSync(b).filter(d => d.toLowerCase().startsWith(prefix.toLowerCase())).sort(cmpVer).reverse()) {
      const j = path.join(b, d, 'bin', 'java.exe');
      if (d.slice(prefix.length).match(/^($|[.\-_+])/) && exists(j)) return j;
    }
  }
  return null;
}
function javaFor(s) { return s.javaPath || findJava(javaNeeded(s.dir)) || 'java'; }
function findJar(dir) {
  try { const jars = fs.readdirSync(dir).filter(f => f.endsWith('.jar') && !/installer/i.test(f));
    return jars.find(f => /fabric|paper|purpur|server|minecraft|quilt/i.test(f)) || jars[0] || null; } catch { return null; }
}
function readRam(dir) {
  try { const m = fs.readFileSync(path.join(dir, 'user_jvm_args.txt'), 'utf8').match(/^\s*-Xmx(\d+)([GgMm])/m); if (m) return m[2].toLowerCase() === 'g' ? +m[1] : Math.round(m[1] / 1024); } catch {}
  return null;
}
function writeRam(dir, gb) {
  const f = path.join(dir, 'user_jvm_args.txt'); let t = '';
  try { t = fs.readFileSync(f, 'utf8'); } catch { t = '# JVM arguments (written by the dashboard)\n'; }
  t = t.split(/\r?\n/).filter(l => !/^\s*-Xm[xs]/.test(l)).join('\n').replace(/\n*$/, '\n');
  t += `-Xms${Math.min(4, gb)}G\n-Xmx${gb}G\n`;
  fs.writeFileSync(f, t);
}

// ---------- Discord ----------
const ALERT_TITLE = { start: 'Server is UP', stop: 'Server stopped', crash: 'Server crashed', join: 'joined', leave: 'left', backup: 'Backup saved', daily: 'Daily restart', lag: 'Server is lagging', disk: 'Disk space is low', update: 'Pack update', signup: 'Sign-up', sleep: 'Sleep mode', pregen: 'Pregeneration' };
// Posts an alert to the alerts webhook (or the status one if that's all there is).
// Public alerts: a second channel for players, with only up/down, daily restarts, sleep and the summary.
const PUBLIC_KEYS = ['start', 'stop', 'crash', 'daily', 'sleep', 'summary'];
function discord(kind, server, text, title) {
  const d = cfg.discord, url = d.webhook || d.statusWebhook;
  const head = title || (server ? `${ALERT_TITLE[kind] || kind} - ${server.name}` : ALERT_TITLE[kind] || 'Dashboard');
  if (url && (kind === 'backupbad' || d.events?.[kind])) D.post(url, { username: 'Server Console', embeds: [D.alertEmbed(kind, head, text)] }).catch(e => console.log('Discord alert failed: ' + e.message));
  publicAlert(kind, server, text, head);
}
function publicAlert(kind, server, text, head) {
  const d = cfg.discord; if (!d.publicWebhook || !server || !PUBLIC_KEYS.includes(kind) || !d.publicEvents?.[kind]) return;
  if (kind === 'crash') {    // players don't need the crash details
    const addr = server.address || d.address;
    head = `Server is DOWN - ${server.name}`;
    text = server.autoRestart ? `It went down unexpectedly and is restarting by itself. Back in a few minutes${addr ? ' at `' + addr + '`' : ''}.` : 'It went down unexpectedly. An admin has been told and will look at it.';
  }
  D.post(d.publicWebhook, { username: server.name, embeds: [D.alertEmbed(kind, head, text)] }).catch(e => console.log('Public Discord alert failed: ' + e.message));
}

// ---------- server process manager ----------
const ANNOUNCE_UNIT = Number(process.env.MCD_ANNOUNCE_UNIT_MS) || 60000; // one minute (tests make it shorter)
const POLL_RE = /There are \d+ of a max|Mean tick time|Mean TPS|ms\/tick|TPS from last|\bTPS:|Turned off world auto-saving|Turned on world auto-saving|Automatic saving is now (enabled|disabled)|Saving the game \(this may take a moment!\)|Saved the game/;
const procs = new Map();

class Mc {
  constructor(s) {
    this.s = s; this.child = null; this.state = 'stopped'; this.log = []; this.clients = new Set();
    this.players = new Set(); this.maxPlayers = null; this.tps = null; this.mspt = null; this.ram = null; this.cpu = null;
    this.startedAt = null; this.readyAt = null; this.hist = []; this.crashes = []; this.lastCpu = null; this.suppressUntil = 0;
    this.statsT = setInterval(() => this.sample(), WIN ? 8000 : 5000);
    this.pollT = setInterval(() => this.poll(), 20000);
    this.busy = null; this.lastBackup = Date.now(); this.warned = {}; this.playedSinceBackup = true;
    this.restarting = false; this.lastCrash = null; this.mcVersion = null; this.downSince = Date.now();
    this.upd = { phase: 'idle', log: [], plan: null, error: null }; this.latestInfo = null; this.updating = false;
    this.stats = new DayStats(path.join(DATA, 'stats'), s.id); this.lastTick = Date.now(); this.lastStatsSave = Date.now();
    if (!s.pack) { s.pack = { ...packs.guess(s.name, readProps(s.dir).motd), keepMods: [] }; save(); }
    this.lagCount = 0; this.lagAlerted = false; this.statusSentAt = 0; this.statusBusy = false; this.statusAgain = false;
    // reuse the live status message ServerCheck.ps1 already posted, if it is in this server folder
    if (!s.discordStatusId) try {
      for (const d of fs.readdirSync(s.dir)) if (/ServerCheck$/i.test(d)) { const id = fs.readFileSync(path.join(s.dir, d, 'status-message-id.txt'), 'utf8').trim(); if (/^\d+$/.test(id)) { s.discordStatusId = id; save(); break; } }
    } catch {}
    setTimeout(() => this.pushStatus(true), 4000);
  }
  // ---- Discord live status (one message per server that edits itself) ----
  discordInfo() {
    const props = readProps(this.dir), address = this.s.address || cfg.discord.address;
    return { name: this.s.name, state: this.state, restarting: this.restarting, address, players: [...this.players], maxPlayers: this.maxPlayers || +props['max-players'] || null,
      tps: this.tps, mspt: this.mspt, readyAt: this.readyAt, motd: props.motd, packName: this.s.packName, mcVersion: this.mcVersion, ram: this.ram, sys: sysNow,
      crash: this.lastCrash && this.lastCrash.summary, downSince: this.state === 'stopped' || this.state === 'crashed' ? this.downSince : null,
      icon: address ? `https://api.mcsrvstat.us/icon/${encodeURIComponent(address)}` : null, intervalSec: 60 };
  }
  // force = something changed (state, join...): send soon. Otherwise at most once a minute.
  async pushStatus(force) {
    if (force) refreshPanel(true);
    const d = cfg.discord, url = d.statusWebhook || d.webhook; if (!d.liveStatus || !url) return;
    if (this.statusBusy) { this.statusAgain = true; return; }
    const gap = Date.now() - this.statusSentAt; if (gap < (force ? 5000 : 60000)) { if (force) { this.statusAgain = true; setTimeout(() => this.flushStatus(), 5000 - gap); } return; }
    this.statusBusy = true; this.statusSentAt = Date.now();
    const payload = { embeds: [D.statusEmbed(this.discordInfo())] };
    try {
      if (this.s.discordStatusId) {
        try { await D.edit(url, this.s.discordStatusId, payload); }
        catch (e) { if (e.status !== 404 && e.status !== 403) throw e; this.s.discordStatusId = ''; }
      }
      if (!this.s.discordStatusId) { const msg = await D.post(url, { username: `${this.s.name} Status`, ...payload }, true); this.s.discordStatusId = msg && msg.id || ''; save(); }
    } catch (e) { console.log(`Discord status for ${this.s.name} failed: ${e.message}`); }
    finally { this.statusBusy = false; }
    refreshPanel();
  }
  flushStatus() { if (this.statusAgain) { this.statusAgain = false; this.pushStatus(true); } }
  get dir() { return this.s.dir; }
  push(line, kind = 'out') {
    const e = { t: Date.now(), kind, line };
    this.log.push(e); if (this.log.length > 2000) this.log.splice(0, this.log.length - 2000);
    this.send({ type: 'log', ...e });
  }
  send(msg) { const d = `data: ${JSON.stringify(msg)}\n\n`; for (const c of this.clients) c.write(d); }
  status() {
    return { id: this.s.id, name: this.s.name, state: this.state, busy: this.busy, restarting: this.restarting, crash: this.lastCrash && { summary: this.lastCrash.summary, at: this.lastCrash.at, count: this.lastCrash.items.length }, players: [...this.players], maxPlayers: this.maxPlayers, tps: this.tps, mspt: this.mspt, ram: this.ram, cpu: this.cpu, startedAt: this.startedAt, readyAt: this.readyAt, ramMax: readRam(this.dir) || this.s.ramGB || null };
  }
  setState(st) { const was = this.state; this.state = st; if ((st === 'stopped' || st === 'crashed') && was !== 'stopped' && was !== 'crashed') this.downSince = Date.now(); this.send({ type: 'status', status: this.status() }); this.pushStatus(true); }
  info(msg) { this.push(msg, 'info'); }

  launchPlan() {
    const java = javaFor(this.s);
    if (this.s.customCmd) return { cmd: this.s.customCmd, args: [], shell: true, label: this.s.customCmd };
    const a = findArgsFile(this.dir);
    if (a) {
      const args = []; if (exists(path.join(this.dir, 'user_jvm_args.txt'))) args.push('@user_jvm_args.txt'); else args.push(`-Xmx${this.s.ramGB || 8}G`);
      args.push(...this.saverFlags(), '@' + a.rel, 'nogui'); return { cmd: java, args, label: `${a.loader} ${a.version}`, loader: a.loader };
    }
    const jar = findJar(this.dir);
    if (jar) return { cmd: java, args: [`-Xmx${readRam(this.dir) || this.s.ramGB || 4}G`, ...this.saverFlags(), '-jar', jar, 'nogui'], label: jar };
    return null;
  }
  // ---------- in-game chat ----------
  // "<Steve> hi", "[Not Secure] <Steve> hi", "[Server] hi", "Steve joined the game"
  chatLine(l) {
    let m, e = null;
    if ((m = /\]:\s*(?:\[Not Secure\]\s*)?<([A-Za-z0-9_]{2,16})>\s?(.*)$/.exec(l))) e = { kind: 'chat', name: m[1], text: m[2] };
    else if ((m = /\]:\s*\[(?:Server|Rcon)\]\s(.*)$/.exec(l))) e = { kind: 'server', text: m[1] };
    else if ((m = /\]:\s*([A-Za-z0-9_]{2,16}) (joined|left) the game/.exec(l))) e = { kind: m[2] === 'joined' ? 'join' : 'leave', name: m[1] };
    if (e) this.addChat(e);
  }
  addChat(e) {
    e.t = Date.now(); this.chat = this.chat || []; this.chat.push(e); if (this.chat.length > 300) this.chat.shift();
    this.send({ type: 'chat', e });
  }
  // A message from the console page, shown in game as "[Console] text" (or with the sender's name)
  chatSend(text, from = 'Console') {
    text = String(text || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 256);
    if (!text) throw new Error('Type a message first.');
    if (this.state !== 'running') throw new Error('The server is not running.');
    this.write('tellraw @a ' + JSON.stringify(['', { text: `[${from}] `, color: 'gold' }, { text }]));
    this.addChat({ kind: 'me', name: from, text });
  }
  // ---------- CPU priority ----------
  // Tells the operating system to give this server CPU time before other programs (games,
  // browsers) on the same PC. It doesn't add cores; it stops other programs taking time from the tick.
  applyPriority(why = '') {
    const level = ['normal', 'above', 'high'].includes(this.s.priority) ? this.s.priority : 'normal';
    const pid = this.child && this.child.pid; if (!pid || this.child.pending) return;
    if (WIN) {
      const cls = { normal: 'Normal', above: 'AboveNormal', high: 'High' }[level];
      const tree = this.directJava ? '' : `$all=Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId; $i=0; while($i -lt $ids.Count){ $ids += @($all | ?{ $_.ParentProcessId -eq $ids[$i] } | %{ $_.ProcessId }); $i++ }; `;
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `$ids=@(${pid}); ${tree}$n=0; foreach($x in $ids){ try { (Get-Process -Id $x -ErrorAction Stop).PriorityClass = '${cls}'; $n++ } catch {} }; "set $n"`], { windowsHide: true, timeout: 30000 }, (err, out) => {
        if (err || !/set [1-9]/.test(String(out))) { if (level !== 'normal') this.info(`CPU priority: couldn't set it (${err ? String(err.message).split('\n')[0] : 'process not found'}).`); return; }
        if (level !== 'normal' || why === 'changed') this.info(`CPU priority: ${{ normal: 'normal', above: 'above normal', high: 'high' }[level]}${why ? ` (${why})` : ''}.`);
      });
    } else {
      const nice = { normal: 0, above: -5, high: -10 }[level], ids = [pid];
      try { const kids = {}; for (const d of fs.readdirSync('/proc')) { if (!/^\d+$/.test(d)) continue; try { const pp = +fs.readFileSync(`/proc/${d}/stat`, 'utf8').split(') ')[1].split(' ')[1]; (kids[pp] = kids[pp] || []).push(+d); } catch {} } for (let i = 0; i < ids.length; i++) ids.push(...(kids[ids[i]] || [])); } catch {}
      execFile('renice', ['-n', String(nice), '-p', ...ids.map(String)], err => {
        if (err) { if (level !== 'normal') this.info('CPU priority: couldn\'t set it (on Linux the console needs to run as root for a higher priority).'); return; }
        if (level !== 'normal' || why === 'changed') this.info(`CPU priority: ${level === 'normal' ? 'normal' : level === 'above' ? 'above normal' : 'high'}${why ? ` (${why})` : ''}.`);
      });
    }
  }
  // ---------- world pregeneration (Chunky) ----------
  // Generates the land ahead of time, so exploring doesn't lag the server. Pauses by itself while
  // players are online (optional) and carries on after restarts.
  hasChunky() { try { return modsOf(this).some(m => m.enabled && /^chunky$/i.test(m.id || '')); } catch { return false; } }
  pregenStart({ radius = 5000, world = 'minecraft:overworld', pauseForPlayers = true } = {}, who = 'console') {
    if (this.state !== 'running' || !this.child) throw new Error('Start the server first: the world is generated by the running server.');
    const P = this.s.pregen;
    if (P && ['running', 'starting', 'paused'].includes(P.phase)) throw new Error('A pregeneration is already going. Cancel it first to start a new one.');
    radius = Math.round(+radius); if (!(radius >= 250 && radius <= 30000)) throw new Error('Pick a radius between 250 and 30,000 blocks.');
    if (!/^[a-z0-9_.-]+:[a-z0-9_/.-]+$/.test(world)) throw new Error('Unknown world.');
    this.s.pregen = { phase: 'starting', world, radius, pauseForPlayers: !!pauseForPlayers, who, startedAt: Date.now(), percent: 0, chunks: 0, total: Math.pow(Math.ceil(radius * 2 / 16), 2), eta: null, rate: null, last: '', pausedByPlayers: false };
    save(); this.confirmUntil = Date.now() + 15000;
    this.info(`Pregeneration: generating ${radius} blocks around spawn in ${world} with Chunky...`);
    for (const c of [`chunky world ${world}`, 'chunky spawn', 'chunky shape square', `chunky radius ${radius}`, 'chunky start']) this.write(c);
    setTimeout(() => { const p = this.s.pregen; if (p && p.phase === 'starting') this.pregenEnd('failed', "Chunky didn't answer. All the Mods packs include it; for other packs add the Chunky mod (or plugin)."); }, 20000);
    this.pregenNotify();
  }
  pregenLine(l) {
    const P = this.s.pregen, t = l.replace(/\x1b\[[0-9;]*m/g, '').replace(/§./g, ''); if (!P) return;
    let m;
    if ((m = /Task running for (\S+?)\. Processed: ([\d,]+) chunks \(([\d.,]+)%\), ETA: ([\d:]+), Rate: ([\d.,]+) cps/.exec(t))) {
      if (P.phase === 'starting' || P.phase === 'interrupted') P.phase = 'running';
      Object.assign(P, { chunks: +m[2].replace(/,/g, ''), percent: +m[3].replace(',', '.'), eta: m[4], rate: +m[5].replace(',', '.') });
      if (Date.now() - (P.savedAt || 0) > 30000) { P.savedAt = Date.now(); save(); }
      return this.pregenNotify();
    }
    if ((m = /Task finished for (\S+?)\. Processed: ([\d,]+) chunks .*?Total time: ([\d:]+)/.exec(t))) { Object.assign(P, { chunks: +m[2].replace(/,/g, ''), percent: 100, took: m[3] }); return this.pregenEnd('done'); }
    if (/Task started in/.test(t)) { P.phase = 'running'; save(); return this.pregenNotify(); }
    if (/Task paused for/.test(t)) { if (P.phase !== 'interrupted') P.phase = 'paused'; save(); return this.pregenNotify(); }
    if (/Task continuing for/.test(t)) { P.phase = 'running'; P.pausedByPlayers = false; save(); return this.pregenNotify(); }
    if (/Task cancelled for/.test(t)) return this.pregenEnd('cancelled');
    if (/Task stopped for/.test(t)) { P.phase = 'interrupted'; save(); return this.pregenNotify(); }      // the server is stopping; it carries on after the restart
    if (/Task already started for/.test(t)) { P.phase = 'running'; save(); return this.pregenNotify(); }
    if (/World .* not found/.test(t)) return this.pregenEnd('failed', 'That world was not found: ' + t.replace(/^.*?\]:\s*/, '').slice(0, 160));
    if (/limited the maximum pre-generation radius/.test(t)) return this.pregenEnd('failed', t.replace(/^.*?\]:\s*/, '').slice(0, 200));
    // Chunky asks to confirm when an older task exists or disk space looks short: only right after we started one
    if (/type '?\/?chunky confirm/i.test(t) && Date.now() < (this.confirmUntil || 0)) { this.confirmUntil = 0; this.write('chunky confirm'); return; }
    if (P.phase === 'starting' && /Unknown or incomplete command|Unknown command/i.test(t)) return this.pregenEnd('failed', "This server doesn't have the Chunky mod. All the Mods packs include it; for other packs add Chunky from Modrinth or CurseForge.");
  }
  pregenPlayers() {       // pause while people play (it uses a lot of CPU), carry on when they've left
    const P = this.s.pregen; if (!P || !P.pauseForPlayers) return;
    if (P.phase === 'running' && this.players.size) { P.pausedByPlayers = true; this.write('chunky pause'); this.info('Pregeneration paused: players are online.'); P.phase = 'paused'; save(); this.pregenNotify(); }
    else if (P.phase === 'paused' && P.pausedByPlayers && !this.players.size) { this.write('chunky continue'); this.info('Pregeneration continues: nobody is online.'); P.phase = 'running'; P.pausedByPlayers = false; save(); this.pregenNotify(); }
  }
  pregenResume(why) {
    const P = this.s.pregen; if (!P || !['running', 'interrupted'].includes(P.phase) || this.state !== 'running') return;
    if (P.pauseForPlayers && this.players.size) { P.phase = 'paused'; P.pausedByPlayers = true; save(); return this.pregenNotify(); }
    this.info(`Pregeneration continues (${why}).`); this.write('chunky continue'); P.phase = 'running'; save(); this.pregenNotify();
  }
  pregenControl(what, who) {
    const P = this.s.pregen; if (!P) throw new Error('There is no pregeneration to ' + what + '.');
    if (this.state !== 'running') throw new Error('Start the server first.');
    if (what === 'pause') { this.write('chunky pause'); P.pausedByPlayers = false; P.phase = 'paused'; }
    else if (what === 'continue') { this.write('chunky continue'); P.phase = 'running'; P.pausedByPlayers = false; }
    else if (what === 'cancel') { this.confirmUntil = Date.now() + 10000; this.write('chunky cancel'); setTimeout(() => this.write('chunky confirm'), 1500); setTimeout(() => { if (this.s.pregen && this.s.pregen.phase !== 'cancelled' && this.s.pregen.phase !== 'done') this.pregenEnd('cancelled'); }, 6000); }
    else throw new Error('Unknown action.');
    activity.add({ who, action: `${what} pregeneration`, server: this.s.name }); save(); this.pregenNotify();
  }
  pregenEnd(phase, error) {
    const P = this.s.pregen; if (!P) return;
    Object.assign(P, { phase, error: error || null, endedAt: Date.now() }); save(); this.pregenNotify();
    if (phase === 'done') { this.info(`Pregeneration finished: ${P.chunks.toLocaleString()} chunks in ${P.took || '?'}.`); activity.add({ who: P.who, action: 'pregeneration finished', server: this.s.name, detail: `${P.radius} blocks, ${P.chunks} chunks` }); discord('pregen', this.s, `Finished generating **${P.radius.toLocaleString()} blocks** around spawn in \`${P.world}\`: ${P.chunks.toLocaleString()} chunks${P.took ? ` in ${P.took}` : ''}. Exploring that area won't cause generation lag any more.`, `World pregenerated - ${this.s.name}`); }
    else if (phase === 'failed') this.info('Pregeneration failed: ' + error);
  }
  pregenNotify() { this.send({ type: 'pregen', pregen: this.s.pregen }); }
  // ---------- Spark lag profiles ----------
  hasSpark() { try { return modsOf(this).some(m => m.enabled && /^spark$/i.test(m.id || '')); } catch { return false; } }
  async runSpark(seconds = 60, who = 'console') {
    if (this.state !== 'running' || !this.child) throw new Error('Start the server first: Spark profiles a running server.');
    if (this.sparkJob && this.sparkJob.phase === 'running') throw new Error('A lag profile is already running.');
    seconds = Math.min(600, Math.max(10, Math.round(+seconds) || 60));
    const job = this.sparkJob = { phase: 'running', seconds, who, startedAt: Date.now(), url: null, error: null, lines: [] };
    this.info(`Lag profile: Spark is watching the server for ${seconds} seconds...`);
    this.write(`spark profiler start --timeout ${seconds}`);
    // Spark also writes each report link to config/spark/activity.json: check it from when the timer ends
    job.poll = setInterval(() => { if (Date.now() > job.startedAt + seconds * 1000) this.sparkFromActivity(); }, 3000);
    job.timer = setTimeout(() => {
      if (job.phase !== 'running') return;
      if (this.sparkFromActivity()) return;
      const last = job.lines.slice(-4).join(' | ');
      this.sparkDone(null, `Spark didn't send a report link.${last ? ` Its last messages: ${last}` : ' Spark printed nothing at all: is the spark mod installed? Try typing "spark profiler" in the Console tab.'}`);
    }, (seconds + 120) * 1000);
    this.send({ type: 'status', status: this.status() });
    return job;
  }
  sparkLine(l) {
    const job = this.sparkJob, plain = l.replace(/\x1b\[[0-9;]*m/g, '').replace(/§./g, '');
    if (/spark|⚡|profiler/i.test(plain)) { job.lines.push(plain.replace(/^.*?\]:\s*/, '').slice(0, 160)); if (job.lines.length > 20) job.lines.shift(); }
    const m = /https?:\/\/spark\.lucko\.me\/[\w-]{4,}/.exec(plain);
    if (m) return this.sparkDone(m[0]);
    if (/profiler is already running|already a profiler running/i.test(l)) { this.info('Lag profile: one was already running, stopping it to get its report.'); this.write('spark profiler stop'); return; }
    if (Date.now() - job.startedAt < 8000 && /Unknown or incomplete command|Unknown command|Incorrect argument/i.test(l)) this.sparkDone(null, "This server doesn't have the spark mod. All the Mods packs include it; for other packs, add spark from Modrinth or CurseForge.");
    else if (/Failed to upload|upload failed|unable to upload/i.test(l)) this.sparkDone(null, 'Spark could not upload the report: ' + l.replace(/^.*?\]:\s*/, '').slice(0, 200));
  }
  // the newest Profiler link in spark's activity log that is from this profile
  sparkFromActivity() {
    const job = this.sparkJob; if (!job || job.phase !== 'running') return false;
    for (const f of [path.join(this.dir, 'config', 'spark', 'activity.json'), path.join(this.dir, 'spark', 'activity.json')]) {
      let list; try { list = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { continue; }
      const hit = (Array.isArray(list) ? list : []).filter(a => a && a.data && /^https?:\/\//.test(a.data.value || '') && /profiler/i.test(a.type || '') && !/live/i.test(a.type || '') && +a.time >= job.startedAt - 5000)
        .sort((a, b) => b.time - a.time)[0];
      if (hit) { this.sparkDone(hit.data.value); return true; }
    }
    return false;
  }
  sparkDone(url, error) {
    const job = this.sparkJob; if (!job || job.phase !== 'running') return;
    clearTimeout(job.timer); delete job.timer; clearInterval(job.poll); delete job.poll;
    Object.assign(job, { phase: url ? 'done' : 'failed', url, error, doneAt: Date.now() });
    if (url) {
      this.info(`Lag profile ready: ${url}`);
      activity.add({ who: job.who, action: 'lag profile (Spark)', server: this.s.name, detail: url });
      discord('lag', this.s, `**Spark lag report** (${job.seconds} s, ${job.who}):\n${url}\nOpen it and look at the biggest entries at the top: they're what takes the server's time.`, `Lag report ready - ${this.s.name}`);
    } else this.info('Lag profile failed: ' + error);
    this.send({ type: 'status', status: this.status() });
  }
  get idle() { return { ...IDLE_DEFAULTS, ...(this.s.idle || {}) }; }
  // Idle memory saver: let Java give unused memory back to Windows (these come after the
  // pack's own settings, so they win). Java 17+ only for the G1 setting.
  saverFlags() {
    if (!this.idle.memSaver) return [];
    const f = ['-Xms1G', '-XX:-AlwaysPreTouch', '-XX:MinHeapFreeRatio=10', '-XX:MaxHeapFreeRatio=25'];
    if ((javaNeeded(this.dir) || 21) >= 17) f.push('-XX:G1PeriodicGCInterval=300000');
    return f;
  }
  jcmd() {
    if (process.env.MCD_JCMD) return process.env.MCD_JCMD;
    const java = javaFor(this.s); if (!java || java === 'java') return null;      // jcmd sits next to java in a JDK
    const c = path.join(path.dirname(java), WIN ? 'jcmd.exe' : 'jcmd');
    return exists(c) ? c : null;
  }
  // Called every 15 s: notices when nobody is playing, frees memory and puts the server to sleep.
  idleTick(now = Date.now()) {
    const I = this.idle;
    // scheduled wake-up: let farms and machines run for a while, then it falls asleep again
    if (this.state === 'sleeping' && I.sleep && +I.wakeEveryHours > 0 && this.sleptAt && now - this.sleptAt >= I.wakeEveryHours * 60 * IDLE_UNIT && !this.busy) return this.scheduledWake();
    if (this.state === 'running') this.pregenPlayers();
    if (this.state !== 'running' || this.players.size || this.busy || this.restarting || this.updating || !this.child || this.child.pending || (this.s.pregen && ['running', 'starting'].includes(this.s.pregen.phase))) { this.emptySince = null; return; }
    if (!this.emptySince) { this.emptySince = now; return; }
    const empty = now - this.emptySince;
    if (I.memSaver && empty >= I.trimMinutes * IDLE_UNIT && (!this.lastTrim || this.lastTrim < this.emptySince || now - this.lastTrim >= 30 * IDLE_UNIT)) this.trim();
    if (I.sleep && empty >= I.sleepMinutes * IDLE_UNIT) this.goToSleep();
  }
  trim() {
    this.lastTrim = Date.now();
    const jcmd = this.jcmd(), pid = this.child && this.child.pid;
    if (!jcmd || !pid || this.s.customCmd) { if (!this.trimNoted) { this.trimNoted = true; this.info('Memory saver: Java will give back unused memory by itself over time. (Installing a Java JDK from adoptium.net, rather than the JRE, lets the console do it right away.)'); } return; }
    const before = this.ram;
    execFile(jcmd, [String(pid), 'GC.run'], { windowsHide: true, timeout: 60000 }, err => {
      if (err) return this.info('Memory saver: could not ask Java to free memory (' + String(err.message).split('\n')[0] + ').');
      setTimeout(() => { const gb = b => b ? (b / 2 ** 30).toFixed(1) + ' GB' : '?'; this.info(`Memory saver: freed unused memory while nobody is playing${before && this.ram ? ` (${gb(before)} → ${gb(this.ram)})` : ''}.`); }, 15000);
    });
  }
  async goToSleep() {
    if (this.sleepPending) return;
    this.sleepPending = true; this.emptySince = null;
    this.info(`Nobody has played for ${this.idle.sleepMinutes} minutes, so the server is going to sleep. It wakes up when someone tries to join.`);
    await this.stop();
  }
  async enterSleep() {
    const props = readProps(this.dir), port = +(props['server-port'] || 25565), addr = this.s.address || cfg.discord.address;
    const sl = new Sleeper({ port, host: props['server-ip'] || undefined, version: this.mcVersion || '1.21.1', maxPlayers: +(props['max-players'] || 20), icon: serverIcon(this.dir),
      motd: `💤 ${this.s.name} is sleeping - join to wake it up`, wakeText: '⏰ Waking the server up! Try joining again in about 4 minutes.', wakingText: '⏰ The server is already waking up. Try again in a minute or two.',
      allowed: wakePolicy(this.dir, props), onWake: name => this.wake(name) });
    try { await sl.start(); } catch (e) { this.info(`Sleep mode: couldn't listen on port ${port} (${e.code || e.message}), so the server is just off.`); this.s.asleep = false; save(); return this.setState('stopped'); }
    this.sleeper = sl; this.s.asleep = true; this.sleptAt = this.sleptAt || Date.now(); save(); this.setState('sleeping'); this.pushStatus(true);
    this.info(`💤 Sleeping. Anyone who tries to join${addr ? ` ${addr}` : ''} wakes it up.`);
    if (this.quietWake) { this.quietWake = false; return; }      // back to sleep after a scheduled wake-up: no alert
    discord('sleep', this.s, `Nobody played for ${this.idle.sleepMinutes} minutes, so it's sleeping to save power.\nJust join${addr ? ` \`${addr}\`` : ''} to wake it up (takes a few minutes), or use \`/start\`.`, `💤 ${this.s.name} is sleeping`);
  }
  async leaveSleep() { if (!this.sleeper) return; const sl = this.sleeper; this.sleeper = null; this.sleptAt = null; this.s.asleep = false; save(); await sl.close(); }
  scheduledWake() {
    this.quietWake = true;     // no Discord alerts for this wake-up or the sleep after it, unless someone joins
    this.info(`⏰ Scheduled wake-up (every ${this.idle.wakeEveryHours} hours): running until nobody has been on for ${this.idle.sleepMinutes} minutes.`);
    activity.add({ who: 'scheduled wake-up', action: 'wake server', server: this.s.name });
    this.start().catch(e => this.info(e.message));
  }
  wake(name) {
    this.quietWake = false;
    this.info(`⏰ ${name} tried to join, so the server is waking up.`);
    activity.add({ who: `${name} (joined while asleep)`, action: 'wake server', server: this.s.name });
    discord('sleep', this.s, `**${name}** tried to join, so it's starting up. Back in a few minutes!`, `⏰ ${this.s.name} is waking up`);
    this.start().catch(e => this.info(e.message));
  }

  async start() {
    if (this.child || this.busy === 'install') return;
    if (this.sleeper) await this.leaveSleep();         // hand the port back to the real server
    try { fs.writeFileSync(path.join(this.dir, 'eula.txt'), 'eula=true\n'); } catch {}
    const want = this.s.customCmd ? null : wantedNeoForge(this.dir);
    if (want && !exists(path.join(this.dir, 'libraries/net/neoforged/neoforge', want, WIN ? 'win_args.txt' : 'unix_args.txt'))) {
      this.info(`This pack version needs NeoForge ${want}. Installing it first (your memory settings are kept).`);
      if (!await this.install(want)) return;
    }
    const myPort = readProps(this.dir)['server-port'] || '25565';
    const clash = [...procs.values()].find(o => o !== this && (o.child || o.sleeper) && (readProps(o.dir)['server-port'] || '25565') === myPort);
    if (clash) { this.info(`"${clash.s.name}" is already running on port ${myPort}. Stop it first, or give this server a different port in Server settings.`); return this.setState('stopped'); }
    let plan = this.launchPlan();
    if (!plan) { const ok = await this.install(); if (!ok) return; plan = this.launchPlan(); }
    if (!plan) { this.info('Could not find how to start this server. Set a custom start command in Server settings.'); return this.setState('stopped'); }
    this.loader = plan.loader || findArgsFile(this.dir)?.loader || (wantedNeoForge(this.dir) ? 'neoforge' : null) || (/fabric/i.test(plan.label) ? 'fabric' : /paper|purpur/i.test(plan.label) ? 'paper' : 'vanilla');
    this.players.clear(); this.tps = this.mspt = null; this.ram = this.cpu = null; this.lastCpu = null;
    this.info(`Starting (${plan.label})`);
    let child;
    if (USE_HOST) {
      // the server runs inside a small keeper program, so it keeps running when the console restarts
      this.child = { pending: true }; this.setState('starting');
      try { child = await HostChild.launch(this.s.id, plan, this.dir, HOSTS); }
      catch (e) { this.child = null; this.info(`Could not start: ${e.message}. Is Java 21 installed? Set the Java path in Server settings.`); return this.setState('stopped'); }
    } else child = spawn(plan.cmd, plan.args, { cwd: this.dir, shell: !!plan.shell, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    this.child = child; this.startedAt = Date.now(); this.readyAt = null; this.stopping = false; this.setState('starting');
    this.directJava = !plan.shell;
    runState.setChild(this.s.id, child.pid, { hint: plan.label, keeper: !!child.isHost, direct: this.directJava });
    this.wire(child);
    if (this.s.priority && this.s.priority !== 'normal') { this.applyPriority(); setTimeout(() => this.child === child && this.applyPriority(), 15000); }
  }
  wire(child) {
    const onData = kind => { let buf = ''; return d => { buf += d.toString(); let i; while ((i = buf.indexOf('\n')) >= 0) { this.line(buf.slice(0, i).replace(/\r$/, ''), kind); buf = buf.slice(i + 1); } }; };
    child.stdout.on('data', onData('out')); child.stderr.on('data', onData('err'));
    child.stdin.on('error', () => {});
    child.on('error', e => { this.info(`Could not start: ${e.message}. Is Java 21 installed? Set the Java path in Server settings.`); });
    child.on('exit', code => this.exited(code));
  }
  // The console restarted while this server kept running in its keeper: pick it up again.
  adopt(child) {
    this.child = child; this.startedAt = child.startedAt; this.stopping = false;
    for (const [kind, l] of child.backlog.slice(-300)) this.push(l, kind);       // show recent output, without re-announcing it
    this.loader = this.loader || findArgsFile(this.dir)?.loader || (wantedNeoForge(this.dir) ? 'neoforge' : null);
    this.directJava = !this.s.customCmd;
    runState.setChild(this.s.id, child.pid, { keeper: true, direct: this.directJava });
    if (this.s.priority && this.s.priority !== 'normal') setTimeout(() => this.child === child && this.applyPriority('reconnected'), 2000);
    this.wire(child);
    if (child.ready) { this.readyAt = Date.now(); this.setState('running'); setTimeout(() => this.poll(), 1500); } else { this.readyAt = null; this.setState('starting'); }
    this.info('Reconnected to the running server. It kept running while the console restarted.');
  }
  line(l, kind) {
    if (/Saved the game|All dimensions are saved/.test(l)) this.savedAt = Date.now();
    this.chatLine(l);
    if (this.sparkJob && this.sparkJob.phase === 'running') this.sparkLine(l);
    if (this.s.pregen && (/chunky|task (running|finished|started|paused|continuing|cancelled|stopped)|already started/i.test(l) || (this.s.pregen.phase === 'starting' && /Unknown or incomplete command|Unknown command/i.test(l)))) this.pregenLine(l);
    if (/Done \([\d.,]+s\)!/.test(l) && this.s.pregen && ['running', 'interrupted'].includes(this.s.pregen.phase)) setTimeout(() => this.pregenResume('the server started again'), 8000);
    if (Date.now() < this.suppressUntil && POLL_RE.test(l)) return this.parsePoll(l);
    this.push(l, kind); this.parsePoll(l);
    let m;
    if ((m = l.match(/Starting minecraft server version ([\w.\-]+)/))) { this.mcVersion = m[1]; if (this.s.mcVersion !== m[1]) { this.s.mcVersion = m[1]; save(); } }
    if (/Done \([\d.,]+s\)!/.test(l) && this.state === 'starting') {
      this.readyAt = Date.now(); this.lastCrash = null; this.setState('running'); setTimeout(() => this.poll(), 1500);
      const secs = Math.round((this.readyAt - this.startedAt) / 1000), addr = this.s.address || cfg.discord.address;
      if (this.quietWake) {}
      else if (this.restarting) { this.restarting = false; discord('start', this.s, `Daily restart finished. Back online${addr ? ` at \`${addr}\`` : ''}.`, `Server is back - ${this.s.name}`); }
      else discord('start', this.s, `${this.s.name} is online (took ${secs}s).${addr ? ` Join at \`${addr}\`.` : ''}`);
    } else if ((m = l.match(/\]:\s*([A-Za-z0-9_]{2,16}) joined the game/))) {
      this.players.add(m[1]); this.stats.join(m[1]); this.playedSinceBackup = true; this.quietWake = false; this.send({ type: 'status', status: this.status() }); this.pushStatus(true);
      discord('join', this.s, `Players online: ${this.players.size}${this.maxPlayers ? '/' + this.maxPlayers : ''}`, `${m[1]} joined`);
    } else if ((m = l.match(/\]:\s*([A-Za-z0-9_]{2,16}) left the game/))) {
      this.players.delete(m[1]); this.stats.leave(m[1]); this.send({ type: 'status', status: this.status() }); this.pushStatus(true);
      discord('leave', this.s, `Players online: ${this.players.size}${this.maxPlayers ? '/' + this.maxPlayers : ''}`, `${m[1]} left`);
    }
  }
  parsePoll(l) {
    let m;
    if ((m = l.match(/There are (\d+) of a max(?: of)? (\d+) players online:?\s*(.*)$/))) {
      this.maxPlayers = +m[2]; this.players = new Set(m[3].split(/,\s*/).map(x => x.trim()).filter(Boolean));
      if (+m[1] === 0) this.players.clear();
      for (const n of this.players) this.stats.join(n);                                   // keep the day's numbers in step with "list"
      for (const n of Object.keys(this.stats.d.online)) if (!this.players.has(n)) this.stats.leave(n);
      this.send({ type: 'status', status: this.status() });
    } else if (/overall/i.test(l) && /tps/i.test(l)) {
      const t = l.match(/Mean TPS:\s*([\d.]+)/) || l.match(/([\d.]+)\s*TPS/i); const ms = l.match(/Mean tick time:\s*([\d.]+)/) || l.match(/([\d.]+)\s*ms/);
      if (t) { this.tps = Math.min(20, +t[1]); this.stats.tps(this.tps); } if (ms) this.mspt = +ms[1]; this.send({ type: 'status', status: this.status() }); this.checkLag();
    } else if ((m = l.match(/TPS from last 1m, 5m, 15m:\s*\*?([\d.]+)/))) { this.tps = Math.min(20, +m[1]); }
  }
  // three low readings in a row (about a minute) = lagging; one alert per lag spell
  checkLag() {
    if (this.tps == null || this.state !== 'running') return;
    if (this.tps < 15) { if (++this.lagCount >= 3 && !this.lagAlerted) {
      this.lagAlerted = true; this.stats.count('lag');
      const auto = this.s.autoSpark !== false && this.hasSpark() && !(this.sparkJob && this.sparkJob.phase === 'running') && Date.now() - (this.lastAutoSpark || 0) > 3600000;
      discord('lag', this.s, `TPS has been about ${this.tps.toFixed(1)} for a minute (20 is normal). Players will notice lag.${auto ? '\nA 60-second Spark lag profile is running; the link to the report follows here.' : ' Use **Find lag** on the console (Health & problems) to see what causes it.'}`);
      if (auto) { this.lastAutoSpark = Date.now(); this.runSpark(60, 'automatic (lag alert)').catch(() => {}); }
      this.pushStatus(true);
    } }
    else if (this.tps >= 18) { if (this.lagAlerted) discord('lag', this.s, `Back to normal: ${this.tps.toFixed(1)} TPS.`, `Lag is over - ${this.s.name}`); this.lagCount = 0; this.lagAlerted = false; }
  }
  write(cmd) { if (!this.child || this.child.pending) return false; try { this.child.stdin.write(cmd + '\n'); return true; } catch { return false; } }
  command(cmd) { cmd = String(cmd).replace(/^\//, '').trim(); if (!cmd) return; this.push('> ' + cmd, 'cmd'); return this.write(cmd); }
  quiet(cmd) { this.suppressUntil = Date.now() + 4000; this.write(cmd); }
  poll() {
    if (this.state !== 'running' || this.busy === 'backup') return;
    this.quiet('list');
    const tcmd = this.loader === 'neoforge' ? 'neoforge tps' : this.loader === 'forge' ? 'forge tps' : this.loader === 'paper' ? 'tps' : null;
    if (tcmd) setTimeout(() => this.quiet(tcmd), 600);
  }
  async stop(reason) {
    if (this.state === 'sleeping') { await this.leaveSleep(); this.info('Sleep mode ended. The server is off.'); this.setState('stopped'); this.pushStatus(true); return; }
    if (!this.child) return;
    this.stopping = true; this.setState('stopping'); this.autoRestartBlocked = true;
    if (reason) { this.write(`say ${reason}`); await sleep(1000); }
    this.write('stop');
    const child = this.child;
    for (let i = 0; i < 120 && this.child === child; i++) await sleep(1000);
    if (this.child === child) { this.info('Server did not stop in 2 minutes, forcing it to close.'); this.kill(); }
  }
  kill() { if (!this.child || this.child.pending) return; if (this.child.isHost) { this.stopping = true; return this.child.kill(); } const pid = this.child.pid; this.stopping = true; if (WIN) run('taskkill', ['/PID', String(pid), '/T', '/F']); else try { this.child.kill('SIGKILL'); } catch {} }
  // stop, back up while the server is off (the safest time), start again
  async dailyRestart() {
    if (this.state === 'sleeping') {         // nothing to restart; back up if people played since the last backup
      if (this.s.backup?.onDailyRestart !== false && (this.lastBackup || 0) < (this.sleptAt || Date.now())) { try { await this.backup('daily'); } catch (e) { this.info('Daily backup failed: ' + e.message); } }
      return;
    }
    this.info('Daily restart: stopping, backing up, starting again.');
    this.restarting = true; this.stats.count('restarts'); discord('daily', this.s, 'Saving, backing up and restarting. Back in a few minutes!');
    await this.stop('Daily restart. Back in a few minutes!');
    if (this.s.backup?.onDailyRestart !== false) { try { await this.backup('daily'); } catch (e) { this.info('Daily backup failed: ' + e.message); } }
    await sleep(1500); this.autoRestartBlocked = false; await this.start();
  }
  async restart(reason) { await this.stop(reason || 'Server restarting'); await sleep(1500); this.autoRestartBlocked = false; await this.start(); }
  exited(code) {
    runState.clearChild(this.s.id);
    const since = this.startedAt || 0;
    this.stats.everyoneLeft();
    const wasStopping = this.stopping; this.child = null; this.players.clear(); this.ram = this.cpu = this.tps = this.mspt = null; this.lagCount = 0; this.lagAlerted = false;
    const up = this.startedAt ? Math.round((Date.now() - this.startedAt) / 60000) : 0;
    this.startedAt = this.readyAt = null;
    if (this.sleepPending) { this.sleepPending = false; if (wasStopping || code === 0) { this.info(`Server stopped (code ${code}).`); return this.enterSleep(); } }
    if (wasStopping || code === 0) { this.info(`Server stopped (code ${code}).`); this.setState('stopped'); if (!this.restarting) discord('stop', this.s, `Stopped after ${up} min.`); return; }
    this.restarting = false; this.stats.count('crashes');
    let why = null; try { why = crash.explain(this.dir, since - 5000); } catch {}
    this.lastCrash = why ? { ...why, at: Date.now(), code } : { summary: null, items: [], at: Date.now(), code };
    this.info(`Server crashed or closed unexpectedly (code ${code}).`);
    if (why) for (const it of why.items) this.info(`Problem: ${it.title}. ${it.fix}`);
    else this.info('No known problem found in the crash report or log. See the crash-reports folder.');
    this.setState('crashed');
    const top = why && why.items.find(i => i.kind !== 'collateral');
    discord('crash', this.s, (top ? `**Why:** ${top.title}\n**Fix:** ${top.fix}` : `Exit code ${code}. No known cause found; check the crash-reports folder.`) + (this.s.autoRestart ? '\nTrying to restart automatically.' : ''));
    this.crashes = this.crashes.filter(t => Date.now() - t < 10 * 60000); this.crashes.push(Date.now());
    if (this.updating) this.info('Not restarting automatically: this happened during an update.');
    else if (this.s.autoRestart && this.crashes.length <= 3) { this.info('Auto-restart in 10 seconds.'); setTimeout(() => { if (!this.child && this.state === 'crashed') this.start(); }, 10000); }
    else if (this.s.autoRestart) this.info('Crashed 3 times in 10 minutes, so auto-restart is paused.');
  }

  async sample() {
    if (this.sampling) return;            // the last reading is still going: don't pile up
    this.sampling = true;
    try { await this.sampleNow(); } finally { this.sampling = false; }
  }
  async sampleNow() {
    const now = Date.now();
    if (this.child && this.child.pid) {
      const pid = this.child.pid;
      try {
        if (WIN) {
          // java started directly (the usual way): just that process; a start script: it and everything it started
          const [ws, ms] = await winstats.procStats(pid, !this.directJava);
          if (ws) { this.ram = ws; this.cpuFrom(ms, now); }
        } else {
          const kids = {}; for (const d of fs.readdirSync('/proc')) { if (!/^\d+$/.test(d)) continue; try { const pp = +fs.readFileSync(`/proc/${d}/stat`, 'utf8').split(') ')[1].split(' ')[1]; (kids[pp] = kids[pp] || []).push(+d); } catch {} }
          const ids = [pid]; for (let i = 0; i < ids.length; i++) ids.push(...(kids[ids[i]] || []));
          let ms = 0, ram = 0; for (const id of ids) { try { const st = fs.readFileSync(`/proc/${id}/stat`, 'utf8').split(') ')[1].split(' '); ms += (+st[11] + +st[12]) * 10; ram += +fs.readFileSync(`/proc/${id}/statm`, 'utf8').split(' ')[1] * 4096; } catch {} }
          if (ram) { this.ram = ram; this.cpuFrom(ms, now); }
        }
      } catch {}
    }
    const sys = sysNow || sysStats();
    this.stats.tick(this.state === 'running' || this.state === 'sleeping', now - this.lastTick); this.lastTick = now;   // asleep counts as available: joining wakes it
    if (now - this.lastStatsSave > 5 * 60000) { this.lastStatsSave = now; this.stats.save(); }
    this.pushStatus(false);
    const pt = { t: now, players: this.child ? this.players.size : null, tps: this.tps, ram: this.ram, cpu: this.cpu, sysCpu: sys.cpu, sysMem: sys.used };
    this.hist.push(pt); if (this.hist.length > 720) this.hist.shift();
    this.send({ type: 'sample', pt, status: this.status(), sys });
    this.schedules();
  }
  cpuFrom(ms, now) { if (this.lastCpu && ms >= this.lastCpu.ms) this.cpu = Math.min(100, ((ms - this.lastCpu.ms) / (now - this.lastCpu.t)) / os.cpus().length * 100); this.lastCpu = { ms, t: now }; }

  // scheduled backups and daily restart
  // ---- scheduled announcements: only while players are online, one per check so they never pile up ----
  announce(a) {
    const text = String(a.text || '').replace(/[\r\n]+/g, ' ').replace(/§/g, '').trim(); if (!text || this.state !== 'running') return false;
    this.write(`tellraw @a ${JSON.stringify({ text: '[Server] ' + text, color: a.color || 'aqua' })}`);
    this.info('Announcement: ' + text); return true;
  }
  announcements() {
    const list = (this.s.announcements || []).filter(a => a.enabled && a.text);
    if (this.state !== 'running' || !this.players.size || !list.length) { this.annSince = null; return; }
    const now = Date.now(); if (!this.annSince) this.annSince = now;    // the clock starts when someone is online
    this.annLast = this.annLast || {};
    const due = list.filter(a => now - (this.annLast[a.id] || this.annSince) >= a.everyMin * ANNOUNCE_UNIT)
      .sort((x, y) => (this.annLast[x.id] || this.annSince) - (this.annLast[y.id] || this.annSince))[0];
    if (due && this.announce(due)) this.annLast[due.id] = now;
  }
  schedules() {
    this.announcements();
    const b = this.s.backup || {};
    if (b.everyHours > 0 && this.state === 'running' && !this.busy && Date.now() - this.lastBackup > b.everyHours * 3600000) this.backup('scheduled').catch(() => {});
    const r = this.s.dailyRestart;
    if (r && (this.state === 'running' || this.state === 'sleeping') && !this.busy) {
      const [h, m] = r.split(':').map(Number); const d = new Date(); const target = new Date(d); target.setHours(h, m, 0, 0);
      if (target - d < -2 * 60000) target.setDate(target.getDate() + 1);   // e.g. 23:55 now and the restart is at 00:05 tomorrow
      const mins = (target - d) / 60000, key = target.toDateString();
      // one warning per threshold, with the real minutes left (checks run every few seconds, so a narrow window could be missed)
      const due = [10, 5, 1].filter(w => mins <= w && mins > 0 && !this.warned[key + w]);
      if (due.length && this.state === 'running') { due.forEach(w => this.warned[key + w] = 1); const left = Math.ceil(mins); this.write(`say Daily restart in ${left} minute${left > 1 ? 's' : ''}. Find a safe spot!`); }
      if (mins <= 0 && mins > -2 && !this.warned[key]) { this.warned[key] = 1; this.dailyRestart().catch(e => this.info('Daily restart failed: ' + e.message)); }
    }
  }

  // ---------- pack updates ----------
  installedVersion() { return (this.s.pack && this.s.pack.installed) || ftbVersion(this.dir).version || D.packVersion(readProps(this.dir).motd); }
  updLog(msg) { this.upd.log.push({ t: Date.now(), msg }); if (this.upd.log.length > 300) this.upd.log.shift(); this.info('Update: ' + msg); this.send({ type: 'status', status: this.status() }); }
  updBusy() { return ['preparing', 'downloading', 'applying', 'starting', 'rollingback'].includes(this.upd.phase); }
  async prepareUpdate(zip, version) {
    if (this.updBusy()) throw new Error('An update is already in progress.');
    this.upd = { phase: 'preparing', log: [], plan: null, error: null };
    this.updLog(`Unpacking ${path.basename(zip)} and comparing it with the server...`);
    try {
      const plan = await updater.prepare(this.dir, zip, { keepMods: (this.s.pack && this.s.pack.keepMods) || [], worldName: this.worldName() });
      if (version) plan.version = version;
      this.upd.plan = plan; this.upd.phase = 'ready'; updater.cleanup(this.dir, 2, plan.id);
      this.updLog(`Ready: ${plan.mods.added.length} mods added, ${plan.mods.updated.length} updated, ${plan.mods.leftovers.length} not in the new pack.`);
      return plan;
    } catch (e) { this.upd.phase = 'idle'; this.upd.error = e.message; this.updLog('⚠️ ' + e.message); throw e; }
  }
  async downloadUpdate() {
    const info = this.latestInfo; if (!info || !info.canDownload) throw new Error('No downloadable update. Check for updates first (automatic downloads need a CurseForge API key).');
    if (this.updBusy()) throw new Error('An update is already in progress.');
    if (this.s.pack && this.s.pack.source === 'ftb') return this.buildFtbUpdate(info);
    this.upd = { phase: 'downloading', log: [], plan: null, error: null };
    const dir = path.join(this.dir, '.console-update', 'downloads'); fs.mkdirSync(dir, { recursive: true });
    try {
      this.updLog(`Downloading the server files for ${info.version}...`);
      const r = await packs.downloadServerFiles(info, cfg.curseforgeKey, path.join(dir, `server-files-${info.version}.zip`),
        (got, total) => { this.upd.progress = { got, total }; this.send({ type: 'status', status: this.status() }); });
      this.upd.phase = 'idle'; await this.prepareUpdate(r.file, info.version);
    } catch (e) { this.upd.phase = 'idle'; this.upd.error = e.message; this.updLog('⚠️ ' + e.message); throw e; }
  }
  // FTB: build the new version's server files from FTB's file list, reusing files the server already has
  async buildFtbUpdate(info) {
    this.upd = { phase: 'downloading', log: [], plan: null, error: null };
    const { id, dir } = updater.newUpdate(this.dir);
    try {
      this.updLog(`Getting FTB's file list for ${info.version} and building the server files. Files you already have are reused.`);
      const r = await ftb.build(this.dir, info.packId || this.s.pack.project, info.fileId, dir, p => { this.upd.progress = { got: p.done, total: p.total, unit: 'files', downloaded: p.downloaded, reused: p.reused }; this.send({ type: 'status', status: this.status() }); });
      this.updLog(`Built ${r.total} files: ${r.reused} reused, ${r.downloaded} downloaded (${(r.bytes / 1048576).toFixed(0)} MB).${r.neoforge ? ` NeoForge ${r.neoforge}.` : ''}`);
      this.upd.phase = 'preparing';
      const plan = updater.prepareBuilt(this.dir, id, { keepMods: (this.s.pack && this.s.pack.keepMods) || [], worldName: this.worldName(), zip: `FTB ${info.name || info.version}`, version: info.version });
      if (r.neoforge && !plan.neoforge.to) plan.neoforge.to = r.neoforge;
      this.upd.plan = plan; this.upd.phase = 'ready'; updater.cleanup(this.dir, 2, plan.id);
      this.updLog(`Ready: ${plan.mods.added.length} mods added, ${plan.mods.updated.length} updated, ${plan.mods.leftovers.length} not in the new pack.`);
      return plan;
    } catch (e) {
      fs.rmSync(path.join(this.dir, '.console-update', id), { recursive: true, force: true });
      this.upd.phase = 'idle'; this.upd.error = e.message; this.updLog('⚠️ ' + e.message); throw e;
    }
  }
  waitStarted(ms) {
    return new Promise(res => { const end = Date.now() + ms, t = setInterval(() => {
      if (this.state === 'running') { clearInterval(t); res(true); }
      else if (this.state === 'crashed' || (this.state === 'stopped' && !this.child && this.busy !== 'install') || Date.now() > end) { clearInterval(t); res(false); }
    }, 1000); });
  }
  async runUpdate({ keepMods = [], who = 'web page' } = {}) {
    const plan = this.upd.plan; if (!plan || this.upd.phase !== 'ready') throw new Error('Prepare an update first.');
    const from = this.installedVersion() || 'the old version', to = plan.version || 'the new version', name = this.s.packName || this.s.name;
    Object.assign(this.upd, { phase: 'applying', from, to, error: null }); this.updating = true;
    activity.add({ who, action: `update to ${to}`, server: this.s.name });
    try {
      if (this.child) { this.updLog('Stopping the server. Players get a warning.'); await this.stop(`Updating to ${name} ${to}. Back in a few minutes!`); }
      this.updLog('Backing up the world first...');
      this.upd.backup = await this.backup('update');
      if (this.lastBackupCheck && this.lastBackupCheck.state === 'damaged') throw new Error('The backup made before the update is damaged, so nothing was changed. ' + this.lastBackupCheck.detail);
      this.updLog('Swapping in the new pack. The old one is kept for rollback.');
      const res = updater.apply(this.dir, plan.id, { keepMods, version: plan.version });
      fs.writeFileSync(path.join(this.dir, '.console-update', plan.id, 'console.json'), JSON.stringify({ from, to, backup: this.upd.backup }));
      this.s.pack = { ...(this.s.pack || {}), keepMods, installed: plan.version || (this.s.pack && this.s.pack.installed) }; save();
      this.updLog(`Replaced: ${res.replaced.join(', ') || 'nothing'}.${res.merged.length ? ` Merged: ${res.merged.join(', ')}.` : ''}${res.keptMods.length ? ` Kept your mods: ${res.keptMods.join(', ')}.` : ''}`);
      this.upd.phase = 'starting'; this.updLog('Starting on the new version. The first start takes longer than usual.');
      await this.start();
      if (await this.waitStarted(20 * 60000)) {
        this.upd.phase = 'done'; this.updLog(`Updated to ${to}. ✓`); this.stats.update(`Updated from ${from} to ${to}`);
        discord('update', this.s, `Updated from ${from} to **${to}**. Players need ${name} ${to} to join.`, `Updated to ${to} - ${this.s.name}`);
      } else {
        const why = this.lastCrash && this.lastCrash.summary;
        this.upd.phase = 'failed'; this.upd.error = `The server didn't start on ${to}.${why ? ' ' + why : ''}`; this.updLog('⚠️ ' + this.upd.error + ' You can roll back.');
        discord('crash', this.s, `The server didn't start after updating to ${to}.${why ? `\n**Why:** ${why}` : ''}\nUse **Roll back** on the console's Updates tab to go back to ${from}.`, `Update to ${to} failed - ${this.s.name}`);
      }
    } catch (e) { this.upd.phase = 'failed'; this.upd.error = e.message; this.updLog('⚠️ ' + e.message); }
    finally { this.updating = false; this.send({ type: 'status', status: this.status() }); }
  }
  async rollbackUpdate({ id = null, restoreWorld = true, who = 'web page' } = {}) {
    if (this.updBusy()) throw new Error('An update is still in progress.');
    const h = updater.history(this.dir).find(x => (id ? x.id === id : true) && x.state === 'applied'); if (!h) throw new Error('There is no update to roll back.');
    let meta = {}; try { meta = JSON.parse(fs.readFileSync(path.join(this.dir, '.console-update', h.id, 'console.json'), 'utf8')); } catch {}
    this.upd = { ...this.upd, phase: 'rollingback', error: null }; this.updating = true; activity.add({ who, action: `roll back update ${h.version || ''}`.trim(), server: this.s.name });
    try {
      if (this.child) { this.updLog('Stopping the server...'); await this.stop('Rolling back the update. Back in a few minutes!'); }
      this.updLog('Putting the old pack back...'); updater.rollback(this.dir, h.id);
      if (restoreWorld && meta.backup) { this.updLog(`Restoring the world from ${meta.backup} (made just before the update)...`); await this.restore(meta.backup); }
      if (this.s.pack) { this.s.pack.installed = meta.from && /\d/.test(meta.from) ? meta.from : null; save(); }
      this.stats.update(`Rolled back to ${meta.from || 'the previous version'}`);
      this.upd.phase = 'rolledback'; this.updLog(`Rolled back to ${meta.from || 'the old version'}. Starting the server...`);
      discord('update', this.s, `Rolled back to ${meta.from || 'the previous version'}${restoreWorld && meta.backup ? ', with the world from before the update' : ''}.`, `Update rolled back - ${this.s.name}`);
    } catch (e) { this.upd.phase = 'failed'; this.upd.error = e.message; this.updLog('⚠️ ' + e.message); this.updating = false; throw e; }
    this.updating = false; this.start().catch(e => this.info(e.message));
  }
  // backups
  bdir() { const d = path.join(DATA, 'backups', this.s.id); fs.mkdirSync(d, { recursive: true }); return d; }
  worldName() { return readProps(this.dir)['level-name'] || 'world'; }
  async backup(why = 'manual') {
    if (this.busy) throw new Error('Busy: ' + this.busy);
    const B = this.s.backup || {};
    if ((why === 'scheduled' || why === 'daily') && B.skipIfIdle !== false && !this.playedSinceBackup && !this.players.size && this.backups().some(b => !b.check || b.check.state !== 'damaged')) {
      this.lastBackup = Date.now(); this.info(`Backup skipped: nobody has played since the last one, so the world hasn't changed.`);
      return null;
    }
    const world = this.worldName(); if (!exists(path.join(this.dir, world))) throw new Error(`No world folder "${world}" yet. Start the server once first.`);
    this.busy = 'backup'; this.send({ type: 'status', status: this.status() });
    let live = this.state === 'running';
    try {
      if (live) {
        this.info('Backup: pausing auto-save and flushing the world to disk.');
        this.write('save-off'); this.write('save-all flush');
        const t0 = Date.now(); let ok = false;
        for (let i = 0; i < 60 && !ok; i++) { await sleep(500); ok = (this.savedAt || 0) >= t0; }
        if (!ok) this.info('Backup: the server did not confirm the save within 30 seconds; backing up anyway.');
      }
      const ext = WIN ? 'zip' : 'tar.gz', file = `${world}_${stamp()}_${why}.${ext}`, out = path.join(this.bdir(), file);
      this.info(`Backup: writing ${file}`);
      // Leave out lock files: a running server keeps world/session.lock locked, and on Windows the
      // backup tool can't read it; it then skipped the rest of the world folder (an empty backup).
      const r = await run('tar', WIN ? ['-a', '-c', '-f', out, '--exclude', '*.lock', world] : ['-czf', out, '--exclude=*.lock', world], { cwd: this.dir });
      if (r.err && !exists(out)) throw new Error('tar failed: ' + (r.errOut || r.err.message));
      const unread = r.err ? (r.errOut || '').split(/\r?\n/).filter(l => /can't|cannot|denied|failed|error/i.test(l) && !/Error exit delayed/i.test(l)).slice(0, 5) : [];
      if (unread.length) this.info(`Backup: some files couldn't be read: ${unread.join(' | ')}`);
      const size = fs.statSync(out).size, mb = (size / 1048576).toFixed(0); this.lastBackup = Date.now(); this.playedSinceBackup = this.players.size > 0;
      if (live) { this.write('save-on'); live = false; }   // the world can keep saving while the backup is checked
      this.info(`Backup done: ${file} (${mb} MB). Checking it...`);
      const check = await this.checkBackup(file, world);
      this.stats.backup(check.state);
      if (check.state === 'damaged') {
        this.info(`⚠️ Backup check failed: ${check.detail} Older backups are kept.`);
        discord('backupbad', this.s, `\`${file}\`\n${check.detail}\nYour older backups are kept. Try **Back up now** again; if it fails again, check free disk space.`, `Backup is damaged - ${this.s.name}`);
      } else {
        this.info(`Backup checked (${check.secs}s): ${check.detail}`);
        discord('backup', this.s, `\`${file}\` - ${mb} MB\n${check.state === 'ok' ? '✅ Checked' : '⚠️ Check'}: ${check.detail}`);
        if (B.copyTo) await this.copyOff(file);
      }
      this.prune(); return file;
    } finally {
      if (live) this.write('save-on');
      this.busy = null; this.send({ type: 'status', status: this.status() });
    }
  }
  backups() { const d = this.bdir(), checks = this.checks(); return fs.readdirSync(d).filter(f => /\.(zip|tar\.gz)$/.test(f)).map(f => { const s = fs.statSync(path.join(d, f)); return { file: f, size: s.size, time: s.mtimeMs, check: checks[f] || null }; }).sort((a, b) => b.time - a.time); }
  // backup check results, kept next to the backups in checks.json
  checks() { try { return JSON.parse(fs.readFileSync(path.join(this.bdir(), 'checks.json'), 'utf8')); } catch { return {}; } }
  async checkBackup(file, world = this.worldName()) {
    const src = path.join(this.bdir(), path.basename(file)); if (!exists(src)) throw new Error('Backup not found');
    let check; try { check = await bcheck.verify(src, world, path.join(this.dir, world)); } catch (e) { check = { state: 'damaged', detail: 'Could not check it: ' + e.message, at: Date.now() }; }
    const all = this.checks(), names = new Set(fs.readdirSync(this.bdir()));
    for (const k of Object.keys(all)) if (!names.has(k)) delete all[k];   // forget deleted backups
    all[path.basename(file)] = check; fs.writeFileSync(path.join(this.bdir(), 'checks.json'), JSON.stringify(all, null, 1));
    this.lastBackupCheck = check; return check;
  }
  // Keep the newest N good backups. A damaged backup never pushes out a good one,
  // and is deleted once a newer good backup exists.
  // Which backups to delete: routine ones (manual, scheduled, daily) beyond the newest N good ones
  // or older than the set number of days, and "before an update" ones beyond their own count, so
  // routine backups can never push out the one taken before an update. The newest good backup is
  // always kept, and a damaged one never pushes out a good one.
  pruneList(list) {
    const B = this.s.backup || {}, keep = B.keep || 10, days = +B.keepDays || 0, keepUpd = B.keepUpdates || 5, del = [];
    let good = 0, upd = 0;
    for (const b of list) {
      const bad = b.check && b.check.state === 'damaged';
      if (/_(scheduled|manual|daily)\./.test(b.file)) {
        if (bad) { if (good > 0) del.push([b, 'damaged']); continue; }
        good++;
        if (good > keep) del.push([b, `more than ${keep} kept`]);
        else if (days && good > 1 && Date.now() - b.time > days * 86400000) del.push([b, `older than ${days} days`]);
      } else if (/_update\./.test(b.file) && ++upd > keepUpd) del.push([b, `more than ${keepUpd} before-update backups kept`]);
    }
    return del;
  }
  prune() {
    for (const [b, why] of this.pruneList(this.backups())) try { fs.unlinkSync(path.join(this.bdir(), b.file)); this.info(`Deleted old backup ${b.file} (${why}).`); } catch {}
    const B = this.s.backup || {};
    if (B.copyTo) {        // the same rules for the copies
      const d = this.copyDir(); let list = [];
      try { list = fs.readdirSync(d).filter(f => /\.(zip|tar\.gz)$/.test(f)).map(f => ({ file: f, time: fs.statSync(path.join(d, f)).mtimeMs, check: null })).sort((a, b) => b.time - a.time); } catch {}
      for (const [b] of this.pruneList(list)) try { fs.unlinkSync(path.join(d, b.file)); } catch {}
    }
  }
  copyDir() { return path.join((this.s.backup || {}).copyTo, this.s.name.replace(/[<>:"/\\|?*]+/g, '_').trim() || this.s.id); }
  // Copies a backup to a second place (another drive, a NAS, a cloud-synced folder) and checks the copy.
  async copyOff(file) {
    const src = path.join(this.bdir(), file), d = this.copyDir(), dst = path.join(d, file);
    try {
      fs.mkdirSync(d, { recursive: true }); this.info(`Backup: copying to ${d}...`);
      await fs.promises.copyFile(src, dst + '.part'); await fs.promises.rename(dst + '.part', dst);
      if (fs.statSync(dst).size !== fs.statSync(src).size) throw new Error('the copy is a different size');
      const c = await bcheck.verify(dst, this.worldName(), null, { full: false });
      if (c.state === 'damaged') throw new Error(c.detail);
      this.lastCopy = { ok: true, at: Date.now(), file, dir: d }; this.info(`Backup copied to ${d} and checked ✓`);
    } catch (e) {
      try { fs.unlinkSync(dst + '.part'); } catch {}
      this.lastCopy = { ok: false, at: Date.now(), file, dir: d, error: e.message };
      this.info(`⚠️ Couldn't copy the backup to ${d}: ${e.message}`);
      discord('backupbad', this.s, `The backup \`${file}\` is fine on this PC, but copying it to \`${d}\` failed: ${e.message}\nIs that drive or folder connected?`, `Backup copy failed - ${this.s.name}`);
    }
  }
  async restore(file) {
    if (this.child) throw new Error('Stop the server before restoring a backup.');
    const src = path.join(this.bdir(), path.basename(file)); if (!exists(src)) throw new Error('Backup not found');
    const world = this.worldName(), cur = path.join(this.dir, world);
    this.busy = 'restore'; this.send({ type: 'status', status: this.status() });
    try {
      let moved = null;
      if (exists(cur)) { moved = `${world}_before-restore_${stamp()}`; fs.renameSync(cur, path.join(this.dir, moved)); this.info(`Restore: current world moved to ${moved}`); }
      const r = await run('tar', ['-xf', src], { cwd: this.dir });
      if (r.err || !exists(cur)) {
        if (moved) { try { if (exists(cur)) fs.rmSync(cur, { recursive: true, force: true }); fs.renameSync(path.join(this.dir, moved), cur); this.info('Restore failed, so your world was put back as it was.'); } catch (e) { this.info(`Restore failed and the world could not be put back automatically: it is in the ${moved} folder.`); } }
        throw new Error(r.err ? 'Extract failed: ' + r.errOut : `That backup has no "${world}" folder in it.`);
      }
      this.info(`Restore done from ${file}.`);
    } finally { this.busy = null; this.send({ type: 'status', status: this.status() }); }
  }

  // first-time install of NeoForge/Forge if the pack only ships an installer or start script
  async install(want = null) {
    this.setState('starting'); this.busy = 'install';
    try {
      let inst = want ? `neoforge-${want}-installer.jar` : fs.readdirSync(this.dir).find(f => /installer.*\.jar$/i.test(f));
      if (want && !exists(path.join(this.dir, inst))) {
        this.info(`Downloading NeoForge ${want} installer...`);
        await download(`https://maven.neoforged.net/releases/net/neoforged/neoforge/${want}/neoforge-${want}-installer.jar`, path.join(this.dir, inst));
      }
      if (!inst) {
        const script = ['startserver.bat', 'startserver.sh', 'run.bat', 'run.sh'].map(f => path.join(this.dir, f)).find(exists);
        const txt = script ? fs.readFileSync(script, 'utf8') : '';
        const m = txt.match(/NEOFORGE_VERSION\s*=\s*"?([0-9][\w.\-]*)/i);
        if (m) {
          const v = m[1]; inst = `neoforge-${v}-installer.jar`;
          this.info(`Downloading NeoForge ${v} installer...`);
          await download(`https://maven.neoforged.net/releases/net/neoforged/neoforge/${v}/neoforge-${v}-installer.jar`, path.join(this.dir, inst));
        }
      }
      if (!inst) { this.info('No installer found. If this pack has its own start script, set it as a custom start command in Server settings (e.g. startserver.bat).'); this.setState('stopped'); return false; }
      this.info(`Installing server files with ${inst} (takes a minute or two)...`);
      const jvmArgs = path.join(this.dir, 'user_jvm_args.txt'), keep = exists(jvmArgs) ? fs.readFileSync(jvmArgs) : null;
      await new Promise(res => { const c = spawn(javaFor(this.s), ['-jar', inst, '--installServer'], { cwd: this.dir, windowsHide: true });
        const f = d => d.toString().split(/\r?\n/).filter(Boolean).slice(-3).forEach(l => this.push(l, 'out')); c.stdout.on('data', f); c.stderr.on('data', f);
        c.on('error', e => { this.info('Java not found: ' + e.message); res(); }); c.on('exit', res); });
      if (keep) fs.writeFileSync(jvmArgs, keep); // the installer can overwrite memory settings: put them back
      const ok = want ? exists(path.join(this.dir, 'libraries/net/neoforged/neoforge', want, WIN ? 'win_args.txt' : 'unix_args.txt')) : !!findArgsFile(this.dir);
      this.info(ok ? 'Install finished.' : 'Install did not produce the expected files.'); if (!ok) this.setState('stopped');
      return ok;
    } catch (e) { this.info('Install failed: ' + e.message); this.setState('stopped'); return false; }
    finally { this.busy = null; }
  }
}
function download(url, dest, redirects = 5) {
  return new Promise((res, rej) => https.get(url, r => {
    if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location && redirects) { r.resume(); return download(new URL(r.headers.location, url).href, dest, redirects - 1).then(res, rej); }
    if (r.statusCode !== 200) { r.resume(); return rej(new Error('Download failed: HTTP ' + r.statusCode)); }
    const f = fs.createWriteStream(dest); r.pipe(f); f.on('finish', () => f.close(res)); f.on('error', rej);
  }).on('error', rej));
}

let lastSys = null;
function sysStats() {
  const c = os.cpus(); let idle = 0, tot = 0; for (const x of c) { for (const k in x.times) tot += x.times[k]; idle += x.times.idle; }
  let cpu = null; if (lastSys) cpu = 100 * (1 - (idle - lastSys.idle) / Math.max(1, tot - lastSys.tot)); lastSys = { idle, tot };
  return { cpu, used: os.totalmem() - os.freemem(), total: os.totalmem(), cores: c.length };
}
let sysNow = null; setInterval(() => { sysNow = sysStats(); }, 5000);

// ---------- updating the console itself ----------
const RESTART_MARK = path.join(DATA, 'self-update', 'restart.json');
function broadcastReload() { for (const p of procs.values()) p.send({ type: 'reload', v: VERSION }); }
// files that can change without restarting anything (the page is read from disk on every visit)
const SOFT_FILE = /^(public\/|test\/|[^/]+\.md$|LICENSE$|package\.json$|\.git(attributes|ignore)$)/;
const selfUp = new SelfUpdater(ROOT, process.env.MCD_GH_REPO || (require('./package.json').repository) || 'ksuttonpvt-cell/server-console');
const selfJob = { phase: 'idle', log: [], error: null };
const selfLog = m => { selfJob.log.push({ t: Date.now(), msg: m }); console.log('Console update: ' + m); };
async function checkSelf(quiet = true) {
  if (quiet && cfg.selfUpdate.mode === 'off') return null;     // "Never check": don't contact GitHub (Check now still works)
  try {
    const u = await selfUp.check(); selfJob.error = null;
    if (u.available && cfg.selfUpdate.notified !== u.commit && cfg.selfUpdate.mode !== 'off') {
      cfg.selfUpdate.notified = u.commit; save();
      discord('update', null, `A Server Console update is ready${u.latest && u.latest !== VERSION ? `: **${VERSION} → ${u.latest}**` : ''} (${u.changed.length} file${u.changed.length === 1 ? '' : 's'} changed).\n${u.message ? `*${u.message}*\n` : ''}${cfg.selfUpdate.mode === 'auto' ? 'It installs itself in a moment; your Minecraft servers keep running.' : 'Install it in Dashboard settings → Console updates.'}`, 'Console update available');
    }
    return u;
  } catch (e) { selfJob.error = e.message; if (!quiet) throw e; return null; }
}
// stop the servers cleanly, remember which were running, and restart the console into the new files
async function restartConsole(who, undo = false) {
  const all = [...procs.values()].filter(p => p.child);
  const running = all.filter(p => !p.child.isHost);        // only servers started before keepers existed need stopping
  if (all.length > running.length) selfLog(`${all.length - running.length} server${all.length - running.length === 1 ? '' : 's'} keep${all.length - running.length === 1 ? 's' : ''} running through the restart.`);
  const playing = running.filter(p => p.players.size);
  const wait = +(process.env.MCD_SELFUPDATE_WAIT_MS || 60000);
  if (playing.length) { for (const p of playing) p.write(`say The server restarts in ${Math.round(wait / 1000)} seconds for a quick update. Back in a few minutes!`); selfLog(`Players are online, so waiting ${Math.round(wait / 1000)} seconds first.`); await sleep(wait); }
  selfLog(running.length ? `Stopping ${running.map(p => p.s.name).join(', ')}...` : 'Restarting the console...');
  await Promise.all(running.map(p => p.stop('Restarting for a Server Console update. Back soon!')));
  fs.writeFileSync(RESTART_MARK, JSON.stringify({ at: Date.now(), who, from: VERSION, running: all.map(p => p.s.id), undo }));
  for (const p of procs.values()) { p.stats.everyoneLeft(); p.stats.save(); }
  runState.markClean(); setTimeout(() => process.exit(4), 300);   // 4 = "restart me straight away" for Start Server Console.bat
}
async function installSelf(who) {
  if (selfJob.phase === 'working') throw new Error('An update is already being installed.');
  selfJob.phase = 'working'; selfJob.log = []; selfJob.error = null;
  try {
    const fresh = selfUp.last && Date.now() - selfUp.last.checkedAt < 10 * 60000;   // just checked: don't ask GitHub again
    const u = fresh ? selfUp.last : await selfUp.check(); if (!u.available) { selfJob.phase = 'idle'; selfLog('Already up to date.'); return false; }
    await selfUp.apply(u, selfLog);
    activity.add({ who, action: 'install console update', detail: `${u.changed.length} files${u.latest ? `, ${VERSION} → ${u.latest}` : ''}` });
    // only the web page, docs or tests changed: nothing running needs to restart
    const soft = u.changed.every(f => SOFT_FILE.test(f.path)) && u.removed.every(f => SOFT_FILE.test(f));
    if (soft) {
      const from = VERSION; try { VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version; } catch {}
      selfLog('Only the web page changed, so nothing had to restart. Reloading the page.'); selfJob.phase = 'done'; selfJob.reload = Date.now();
      broadcastReload(); discord('update', null, `The Server Console updated itself${from !== VERSION ? ` from **${from}** to **${VERSION}**` : ''}. Only the web page changed: nothing restarted.`, 'Server Console updated');
      return true;
    }
    selfJob.phase = 'restarting'; await restartConsole(who); return true;
  } catch (e) { selfJob.phase = 'failed'; selfJob.error = e.message; selfLog(e.message); throw e; }
}
// Check GitHub a minute after starting and then every 30 minutes (2 requests each: far below
// GitHub's limit of 60 an hour), and install by itself in automatic mode.
const SELF_EVERY = +(process.env.MCD_SELFCHECK_EVERY_MS || 30 * 60000);
// (the test copies turn this off so they never update themselves from the real GitHub mid-test)
const SELF_AUTO = !(process.env.MCD_NO_SELFUPDATE === '1' && !process.env.MCD_GH_API);
if (SELF_AUTO) {
  setTimeout(() => checkSelf().then(autoInstall), +(process.env.MCD_SELFCHECK_DELAY_MS || 60000));
  setInterval(() => checkSelf().then(autoInstall), SELF_EVERY);
}
function autoInstall() {
  const su = cfg.selfUpdate; if (su.mode !== 'auto' || !selfUp.last || !selfUp.last.available || selfJob.phase !== 'idle' && selfJob.phase !== 'failed' && selfJob.phase !== 'done') return;
  if (selfJob.phase === 'failed' && selfJob.failedCommit === selfUp.last.commit) return;   // don't retry the same broken update every half hour
  // Servers in a keeper keep running through the update, so it can go in straight away. A server
  // started the old way would be stopped: then wait for the set time and an empty server.
  const old = [...procs.values()].filter(p => p.child && !p.child.isHost);
  if (old.length) {
    const [h, m] = (su.time || '04:00').split(':').map(Number), now = new Date(), at = new Date(now); at.setHours(h, m, 0, 0);
    const late = now - at; if (late < 0 || late > 3 * 3600000 || old.some(p => p.players.size)) return;
  }
  installSelf('automatic console update').catch(e => { selfJob.failedCommit = selfUp.last && selfUp.last.commit; console.log('Automatic console update failed: ' + e.message); });
}
if (SELF_AUTO) setInterval(autoInstall, 60000);

// ---------- daily summary ----------
function summaryEmbeds(list = [...procs.values()]) {
  return list.slice(0, 10).map(p => {
    const disk = health.disk(p.dir), L = p.latestInfo || {};
    return summaryEmbed(p.s.name, p.stats.snapshot(), { disk, lowDisk: disk && disk.free / 2 ** 30 < cfg.health.minFreeGB, version: p.installedVersion(), packName: p.s.packName, newer: L.newer, latest: L.version });
  });
}
async function sendSummary(who = 'Server Console') {
  const url = cfg.discord.webhook || cfg.discord.statusWebhook, pub = cfg.discord.publicWebhook && cfg.discord.publicEvents?.summary !== false ? cfg.discord.publicWebhook : '';
  if (!url && !pub) throw new Error('Add a Discord webhook first (Dashboard settings → Discord).');
  if (!procs.size) throw new Error('No servers are set up yet.');
  const embeds = summaryEmbeds();
  if (url) await D.post(url, { username: 'Server Console', embeds });
  // players get it without the admin-only parts
  if (pub) await D.post(pub, { username: 'Server Console', embeds: embeds.map(e => ({ ...e, fields: e.fields.filter(f => !['Disk', 'Backups', 'Updates'].includes(f.name)) })) }).catch(e => console.log('Public summary failed: ' + e.message));
  for (const p of procs.values()) p.stats.reset();
  cfg.summary.lastSent = new Date().toDateString(); save(); activity.add({ who, action: 'daily summary posted' });
}
setInterval(() => {
  const sm = cfg.summary; if (!sm.enabled || !/^\d\d:\d\d$/.test(sm.time || '')) return;
  const [h, m] = sm.time.split(':').map(Number), now = new Date(), at = new Date(now); at.setHours(h, m, 0, 0);
  const late = now - at;   // post once a day, at the time or within two hours after (e.g. if the PC was off)
  if (late >= 0 && late < 2 * 3600000 && sm.lastSent !== now.toDateString()) sendSummary().catch(e => { console.log('Daily summary failed: ' + e.message); sm.lastSent = now.toDateString(); save(); });
}, 30000);

// ---------- new pack versions ----------
async function checkUpdates(p, announce = true) {
  const pack = p.s.pack; if (!pack || !pack.source || !pack.project) return null;
  const info = await packs.latest(pack, { cfKey: cfg.curseforgeKey }), inst = p.installedVersion();
  p.latestInfo = { ...info, checkedAt: Date.now(), installed: inst, newer: !!(inst && info.version && packs.cmpVer(info.version, inst) > 0) };
  if (announce && p.latestInfo.newer && pack.announced !== info.version) {
    pack.announced = info.version; save();
    discord('update', p.s, `**${info.name}** is out. This server is on ${inst}.\nUpdate it from the console's **Updates** tab. Players: wait until the server has updated before updating your pack.${info.page ? `\n${info.page}` : ''}`, `New version: ${p.s.packName || p.s.name} ${info.version}`);
  }
  return p.latestInfo;
}
async function checkAllUpdates() { for (const p of procs.values()) { try { await checkUpdates(p); } catch (e) { p.latestInfo = { ...(p.latestInfo || {}), error: e.message, checkedAt: Date.now() }; } } }
setInterval(() => { for (const p of procs.values()) try { p.idleTick(); } catch (e) { console.log('idle check: ' + e.message); } }, Math.min(15000, IDLE_UNIT / 4));
setTimeout(checkAllUpdates, 60000); setInterval(checkAllUpdates, 6 * 3600000);

// ---------- disk space watch ----------
const diskWarned = {};
function checkDisks() {
  const roots = new Map();
  for (const d of [DATA, ...cfg.servers.map(s => s.dir)]) { const r = health.disk(d); if (r) roots.set(r.root, r); }
  for (const [root, r] of roots) {
    const gb = r.free / 2 ** 30;
    if (gb < cfg.health.minFreeGB) {
      if (!diskWarned[root] || Date.now() - diskWarned[root] > 86400000) { diskWarned[root] = Date.now(); discord('disk', null, `Only ${gb.toFixed(1)} GB free on ${root}. A full drive can corrupt a world. Delete old backups or other files.`, `Disk space is low on ${root}`); }
    } else delete diskWarned[root];
  }
}
setTimeout(checkDisks, 20000); setInterval(checkDisks, 10 * 60000);

for (const s of cfg.servers) procs.set(s.id, new Mc(s));
// start servers marked "start when the dashboard opens" (only one per port can actually run)
// After a crash of the console, a Minecraft server may still be running without it: the console
// can't control that copy any more. Stop it (cleanly through RCON if that's on) and start it again.
async function recoverServers() {
  const back = [];
  if (!runState.previousUnclean) return back;
  for (const [id, c] of Object.entries(runState.previous.children || {})) {
    const p = procs.get(id); if (!p || p.child || c.keeper || !(await looksLikeServer(c.pid, c.hint))) continue;
    p.info('This server kept running while the console was down, so the console can\'t control it. Stopping that copy and starting it again.');
    let clean = false; const r = rcon.fromProps(readProps(p.dir));
    if (r) {
      try { await rcon.command(r, 'stop', 20000); for (let i = 0; i < 120 && alive(c.pid); i++) await sleep(1000); clean = !alive(c.pid); }
      catch (e) { p.info('Could not stop it through RCON: ' + e.message); }
    }
    if (alive(c.pid)) await killTree(c.pid);
    p.info(clean ? 'Stopped it cleanly; the world was saved.' : 'Had to force it closed (turn on RCON in server.properties to avoid this), so the last few minutes may not be saved.');
    back.push(p);
  }
  return back;
}
function lastConsoleError() {
  try { const t = fs.readFileSync(CRASH_LOG, 'utf8').trim().split(/\n(?=\[\d{4}-)/).pop(); return t.split('\n').slice(0, 2).join(' ').replace(/^\[[^\]]+\]\s*/, '').slice(0, 300); } catch { return ''; }
}
// Servers that kept running in their keepers while the console was away: reconnect to them.
async function reattachServers() {
  const kept = [], stoppedMeanwhile = [];
  for (const p of procs.values()) {
    let r = null; try { r = await HostChild.attach(p.s.id, HOSTS); } catch {}
    if (!r) continue;
    if (r.child) { p.adopt(r.child); kept.push(p); }
    else if (r.exit) {
      for (const [kind, l] of (r.exit.tail || []).slice(-60)) p.push(l, kind);
      const crashed = r.exit.code !== 0 && r.exit.code !== null;
      p.info(`This server stopped while the console was closed (code ${r.exit.code}).`);
      if (crashed) { p.setState('crashed'); stoppedMeanwhile.push(p); }
    }
  }
  return { kept, stoppedMeanwhile };
}
(async () => {
  let back = [], kept = [];
  try { const r = await reattachServers(); kept = r.kept; back.push(...r.stoppedMeanwhile.filter(p => p.s.autoRestart)); } catch (e) { noteCrash('Reconnect problem', e); }
  try { back.push(...await recoverServers()); } catch (e) { noteCrash('Recovery problem', e); }
  const RESTARTS = path.join(DATA, 'restarts.json');
  let planned = null; try { planned = JSON.parse(fs.readFileSync(RESTART_MARK, 'utf8')); fs.unlinkSync(RESTART_MARK); } catch {}
  if (planned && Date.now() - planned.at < 15 * 60000) {
    back = (planned.running || []).map(id => procs.get(id)).filter(p => p && !p.child);
    activity.add({ who: planned.who || 'Server Console', action: planned.undo ? 'console update undone' : 'console updated', detail: `${planned.from} → ${VERSION}` });
    discord('update', null, planned.undo ? `The last Server Console update was undone (now ${VERSION}).` : `The Server Console updated itself from **${planned.from}** to **${VERSION}**.${kept.length ? `\nKept running: ${kept.map(p => p.s.name).join(', ')} (no downtime).` : ''}${back.length ? `\nStarting again: ${back.map(p => p.s.name).join(', ')}` : ''}`, planned.undo ? 'Console update undone' : 'Server Console updated');
    try { fs.unlinkSync(RESTARTS); } catch {}
  } else if (RESTARTED) {
    let times = []; try { times = JSON.parse(fs.readFileSync(RESTARTS, 'utf8')); } catch {}
    times = times.filter(t => Date.now() - t < 10 * 60000); times.push(Date.now()); fs.writeFileSync(RESTARTS, JSON.stringify(times));
    const err = lastConsoleError(), url = cfg.discord.webhook || cfg.discord.statusWebhook;
    if (times.length >= 4) {
      console.log('\n  The Server Console crashed 4 times in 10 minutes, so it stopped restarting itself.\n  Last error: ' + err + '\n');
      // nothing will be watching the servers now, so stop them cleanly rather than leave them running alone
      await Promise.all(kept.map(p => p.stop('The Server Console has a problem, so the server is stopping safely.')));
      if (url) await D.post(url, { username: 'Server Console', embeds: [D.alertEmbed('crash', 'Server Console keeps crashing', `It crashed 4 times in 10 minutes, so it stopped restarting itself. Your servers are **off** until someone starts it again.${err ? `\n**Last error:** ${err}` : ''}\nSee data\\console-crash.log on the PC.`)] }).catch(() => {});
      runState.markClean(); process.exit(3);
    }
    activity.add({ who: 'Server Console', action: 'restarted itself after a crash', detail: err || undefined });
    discord('crash', null, `The Server Console crashed and started itself again.${kept.length ? `\nKept running: ${kept.map(p => p.s.name).join(', ')}` : ''}${back.length ? `\nServers restarted: ${back.map(p => p.s.name).join(', ')}` : ''}${err ? `\n**Error:** ${err}` : ''}`, 'Server Console restarted after a crash');
  } else { try { fs.unlinkSync(RESTARTS); } catch {} }
  setTimeout(() => {
    for (const p of procs.values()) if (!p.child && p.s.asleep && !back.includes(p)) p.enterSleep();     // was asleep when the console closed
    for (const p of procs.values()) if (!p.child && !p.s.asleep && (back.includes(p) || p.s.autoStart)) {
      p.info(back.includes(p) ? (planned ? 'Starting again after the console update.' : 'Starting again after the console restarted.') : 'Starting automatically because the console just opened.');
      p.start().catch(e => p.info(e.message));
    }
  }, back.length ? 5000 : 3000);
})();
const srv = id => { const p = procs.get(id); if (!p) throw Object.assign(new Error('Server not found'), { code: 404 }); return p; };

// ---------- Discord bot ----------
// ---------- whitelist and sign-ups ----------
const signups = new wl.Signups(path.join(DATA, 'signups.json'));
const runCmd = p => p.state === 'running' ? (c => p.command(c)) : null;
// Adds (or removes) a player on several servers: "Added to ATM10. Already on Evo2."
function whitelistOn(targets, prof, how = 'add') {
  return targets.map(p => {
    const r = how === 'add' ? wl.add(p.dir, prof, runCmd(p)) : wl.remove(p.dir, prof.name, runCmd(p));
    return { server: p.s.name, result: r, off: !wl.enabled(readProps(p.dir)) };
  });
}
const WL_WORDS = { added: 'added to', already: 'already on', removed: 'removed from', 'not-listed': 'not on' };
function describeWl(name, results) {
  const lines = results.map(r => `**${name}** ${WL_WORDS[r.result]} the whitelist of **${r.server}**${r.off ? ' (the whitelist is turned off there, so anyone can join anyway)' : ''}.`);
  return lines.join('\n');
}
function joinAddress() { return cfg.discord.address || (cfg.servers.find(s => s.address) || {}).address || ''; }
async function approveSignup(id, by) {
  const e = signups.decide(id, 'approved', by), results = whitelistOn([...procs.values()], { name: e.mcName, uuid: e.uuid }, 'add');
  activity.add({ who: by, action: 'approve sign-up', detail: `${e.mcName} (Discord: ${e.discordName})` });
  let roleNote = '';
  if (cfg.signup.playerRoleId && bot && e.guildId) {
    const fail = await bot.role('PUT', e.guildId, e.discordId, cfg.signup.playerRoleId);
    roleNote = fail ? `\n⚠️ Couldn't give them the player role: ${fail}.` : `\nGave them the <@&${cfg.signup.playerRoleId}> role.`;
    if (fail) activity.add({ who: 'Server Console', action: 'player role failed', detail: `${e.discordName}: ${fail}` });
  }
  const addr = joinAddress();
  if (bot) bot.dm(e.discordId, { content: `✅ You're approved! **${e.mcName}** can now join${addr ? ` at \`${addr}\`` : ''}.${procs.size > 1 ? `\nServers: ${[...procs.values()].map(p => p.s.name).join(', ')}.` : ''}\nMake sure your modpack version matches the server's (\`/status\` shows it). Have fun!` });
  discord('signup', null, `**${e.mcName}** (Discord: ${e.discordName}) was approved by ${by}.`, 'Sign-up approved');
  return { entry: e, results, roleNote };
}
// When someone is no longer on any server's whitelist, take the player role away again
async function dropPlayerRole(name) {
  if ([...procs.values()].some(p => wl.read(p.dir).some(x => String(x.name).toLowerCase() === String(name).toLowerCase()))) return '';
  const e = signups.unlink(name); if (!e || !cfg.signup.playerRoleId || !bot || !e.guildId) return '';
  const fail = await bot.role('DELETE', e.guildId, e.discordId, cfg.signup.playerRoleId);
  activity.add({ who: 'Server Console', action: fail ? 'player role failed' : 'player role removed', detail: `${e.discordName}${fail ? ': ' + fail : ''}` });
  return fail ? `\n⚠️ Couldn't take away their player role: ${fail}.` : `\nTook away ${e.discordName}'s <@&${cfg.signup.playerRoleId}> role.`;
}
function denySignup(id, by) {
  const e = signups.decide(id, 'denied', by);
  activity.add({ who: by, action: 'deny sign-up', detail: `${e.mcName} (Discord: ${e.discordName})` });
  if (bot) bot.dm(e.discordId, { content: `Your request to play as **${e.mcName}** wasn't approved. Talk to a server admin if you think that's a mistake.` });
  return e;
}
// the "requests" message: one line and two buttons per waiting request (Discord allows 5 rows)
function requestsMessage(note = '') {
  const list = signups.pending();
  const lines = list.length ? list.slice(0, 5).map(e => `• **${e.mcName}** (Discord: ${e.discordName}), asked <t:${Math.floor(e.at / 1000)}:R>`) : ['No sign-up requests are waiting.'];
  if (list.length > 5) lines.push(`…and ${list.length - 5} more on the console's Players tab.`);
  return { content: [note, ...lines].filter(Boolean).join('\n'), flags: 64,
    components: list.slice(0, 5).map(e => ({ type: 1, components: [
      { type: 2, style: 3, label: `Approve ${e.mcName}`.slice(0, 80), custom_id: `su:a:${e.id}` },
      { type: 2, style: 4, label: 'Deny', custom_id: `su:d:${e.id}` }] })) };
}

// ---------- Discord control panel: a status message with buttons, posted by the bot ----------
// Anyone with the panel role (or an admin) can press Start / Wake up; only admins can stop,
// restart or back up. Every press goes in the activity log.
function panelMessage() {
  const list = [...procs.values()].slice(0, 5);
  const btn = (label, style, id, disabled, emoji) => ({ type: 2, style, label, custom_id: id, disabled: !!disabled, ...(emoji ? { emoji: { name: emoji } } : {}) });
  return {
    content: list.length > 1 ? '**Server controls**' : '',
    embeds: list.map(p => D.statusEmbed(p.discordInfo())),
    components: list.map(p => {
      const st = p.state, id = p.s.id, busy = !!p.busy || p.updBusy();
      return { type: 1, components: [
        st === 'sleeping' ? btn('Wake up', 3, `pn:start:${id}`, false, '⏰') : btn(list.length > 1 ? `Start ${p.s.name}`.slice(0, 80) : 'Start', 3, `pn:start:${id}`, st !== 'stopped' && st !== 'crashed', '▶️'),
        btn('Restart', 1, `pn:restart:${id}`, st !== 'running' || busy, '🔄'),
        btn('Stop', 4, `pn:stop:${id}`, !(st === 'running' || st === 'starting' || st === 'sleeping') || busy, '⏹️'),
        btn('Back up', 2, `pn:backup:${id}`, busy, '💾')] };
    }),
  };
}
let panelT = null, panelAt = 0;
function refreshPanel(soon) {
  const P = cfg.bot.panel; if (!P || !P.messageId || !bot || bot.state !== 'online') return;
  const wait = soon ? Math.max(3000, 15000 - (Date.now() - panelAt)) : Math.max(0, 60000 - (Date.now() - panelAt));
  if (panelT) { if (!soon) return; clearTimeout(panelT); }
  panelT = setTimeout(async () => {
    panelT = null; panelAt = Date.now();
    try { await bot.api('PATCH', `/channels/${P.channelId}/messages/${P.messageId}`, panelMessage()); }
    catch (e) { if (e.status === 404) { cfg.bot.panel = null; save(); console.log('The Discord control panel message was deleted.'); } else console.log('Discord control panel: ' + e.message); }
  }, wait);
}
setInterval(() => refreshPanel(false), 60000);
const canStartFromPanel = member => canControl(member) || !!(cfg.bot.panelRoleId && member && (member.roles || []).includes(cfg.bot.panelRoleId));

const CONTROL = new Set(['start', 'stop', 'restart', 'backup', 'say', 'whitelist', 'panel', 'lag']);
function canControl(member) {
  if (!member) return false;
  try { if (BigInt(member.permissions || 0) & 8n) return true; } catch {}   // Discord server administrators
  return !!(cfg.bot.adminRoleId && (member.roles || []).includes(cfg.bot.adminRoleId));
}
function pickServers(opts, needOne) {
  if (opts.server) { const p = procs.get(opts.server); if (!p) throw new Error('That server is not in the console any more.'); return [p]; }
  const all = [...procs.values()]; if (!all.length) throw new Error('No servers are set up in the console yet.');
  if (needOne && all.length > 1) throw new Error('Pick a server with the `server` option.');
  return all;
}
const botHandler = {
  commands() {
    const choices = cfg.servers.slice(0, 25).map(s => ({ name: s.name.slice(0, 100), value: s.id }));
    const srv = required => ({ type: 3, name: 'server', description: 'Which server', required: required && cfg.servers.length > 1, ...(choices.length ? { choices } : {}) });
    return [
      { name: 'status', description: 'Is the server online, who is playing, how is it running', options: [srv(false)] },
      { name: 'players', description: "Who's online right now", options: [srv(false)] },
      { name: 'start', description: 'Start a server (admins only)', options: [srv(true)] },
      { name: 'stop', description: 'Stop a server safely (admins only)', options: [srv(true)] },
      { name: 'restart', description: 'Restart a server (admins only)', options: [srv(true)] },
      { name: 'backup', description: 'Back up the world now (admins only)', options: [srv(true)] },
      { name: 'updates', description: 'Is there a new version of the modpack?', options: [srv(false)] },
      { name: 'lag', description: 'Run a Spark lag profile and get the report link (admins only)', options: [{ type: 4, name: 'seconds', description: 'How long to watch (default 60)', required: false, choices: [{ name: '30 seconds', value: 30 }, { name: '1 minute', value: 60 }, { name: '2 minutes', value: 120 }, { name: '5 minutes', value: 300 }] }, srv(false)] },
      { name: 'panel', description: 'Post a control panel with Start / Stop / Restart / Backup buttons in this channel (admins only)' },
      { name: 'summary', description: "Today's numbers so far: who played, uptime, TPS, backups", options: [srv(false)] },
      { name: 'whitelist', description: 'Manage who can join (admins only)', options: [
        { type: 1, name: 'add', description: 'Let a player join', options: [{ type: 3, name: 'player', description: 'Their Minecraft name', required: true, max_length: 16 }, { ...srv(false), description: 'Which server (all if left out)' }] },
        { type: 1, name: 'remove', description: 'Take a player off the whitelist', options: [{ type: 3, name: 'player', description: 'Their Minecraft name', required: true, max_length: 16 }, { ...srv(false), description: 'Which server (all if left out)' }] },
        { type: 1, name: 'list', description: 'Who is on the whitelist', options: [srv(false)] },
        { type: 1, name: 'requests', description: 'Sign-up requests waiting for approval' }] },
      ...(cfg.signup.mode !== 'off' ? [{ name: 'signup', description: 'Ask to play on the Minecraft server', options: [{ type: 3, name: 'minecraft_name', description: 'Your Minecraft name (Java Edition)', required: true, max_length: 16 }] }] : []),
      { name: 'say', description: 'Send a message to everyone in the game (admins only)', options: [{ type: 3, name: 'message', description: 'What to say', required: true, max_length: 200 }, srv(true)] },
    ].map(c => ({ ...c, type: 1 }));
  },
  plan(name, opts, member) {
    if (CONTROL.has(name) && !canControl(member)) return { deny: `Only server admins can use \`/${name}\`.${cfg.bot.adminRoleId ? ' Ask someone with the admin role.' : ''}` };
    if (name === 'signup') {
      if (cfg.signup.mode === 'off') return { deny: 'Sign-ups are turned off. Ask a server admin to add you.' };
      if (!member) return { deny: 'Use `/signup` in the Discord server, not in a DM.' };
      if (cfg.signup.roleId && !(member.roles || []).includes(cfg.signup.roleId) && !canControl(member)) return { deny: "You need a certain role in this Discord server before you can sign up. Ask an admin." };
      return { ephemeral: true };
    }
    return { ephemeral: name === 'whitelist' };
  },
  async button(id, member, who) {
    const pn = /^pn:(start|restart|stop|backup):(\w+)$/.exec(id || '');
    if (pn) {
      const [, what, sid] = pn, p = procs.get(sid); if (!p) return { reply: { content: 'That server is no longer in the console.', flags: 64 } };
      const ok = what === 'start' ? canStartFromPanel(member) : canControl(member);
      if (!ok) return { reply: { content: what === 'start' ? "You're not allowed to start the server from Discord. Ask an admin." : `Only server admins can ${what === 'backup' ? 'back up' : what} the server.`, flags: 64 } };
      const by = `Discord (${who.name})`; logAct(by, `${what} (control panel)`, p.s);
      const run = { start: () => p.start(), restart: () => p.restart(`Restarted by ${who.name}`), stop: () => p.stop(`Stopped by ${who.name}`), backup: () => p.backup('manual') }[what];
      run().catch(e => p.info(`Control panel ${what} failed: ${e.message}`));
      await sleep(400);
      return { update: panelMessage() };
    }
    const m = /^su:([ad]):(\w+)$/.exec(id || ''); if (!m) return null;
    if (!canControl(member)) return { reply: { content: 'Only server admins can approve sign-ups.', flags: 64 } };
    const by = `Discord (${who.name})`;
    if (m[1] === 'a') { const { entry, results, roleNote } = await approveSignup(m[2], by); return { update: requestsMessage(`✅ Approved **${entry.mcName}**. ${describeWl(entry.mcName, results)}${roleNote}`) }; }
    const e = denySignup(m[2], by); return { update: requestsMessage(`❌ Denied **${e.mcName}**.`) };
  },
  async run(name, opts, who) {
    const via = `Discord (${who.name})`;
    if (name === 'updates') return botHandler.updates(opts);
    if (name === 'lag') {
      const [p] = pickServers(opts, true), j = await p.runSpark(opts.seconds || 60, `Discord (${who.name})`); logAct(via, 'start lag profile', p.s, `${j.seconds} s`);
      for (let i = 0; i < (j.seconds + 130) && j.phase === 'running'; i++) await sleep(1000);      // Discord lets us answer for up to 15 minutes
      return { content: j.url ? `**Spark lag report for ${p.s.name}** (${j.seconds} s):\n${j.url}\nThe biggest entries at the top are what takes the server's time.` : `⚠️ ${j.error || 'The lag profile did not finish.'}` };
    }
    if (name === 'panel') {
      if (!who.channel) throw new Error('Use /panel in a channel of your Discord server.');
      const old = cfg.bot.panel;
      const msg = await bot.api('POST', `/channels/${who.channel}/messages`, panelMessage()).catch(e => { throw new Error(e.status === 403 ? "I can't post in this channel. Give my role View Channel, Send Messages and Embed Links here (channel settings → Permissions)." : e.message); });
      cfg.bot.panel = { channelId: who.channel, messageId: msg.id }; save(); panelAt = Date.now();
      if (old && old.messageId && old.messageId !== msg.id) bot.api('DELETE', `/channels/${old.channelId}/messages/${old.messageId}`).catch(() => {});
      logAct(via, 'post control panel');
      return { content: `✅ Control panel posted. It updates by itself.${cfg.bot.panelRoleId ? ` People with <@&${cfg.bot.panelRoleId}> can press Start / Wake up;` : ' Only admins can press its buttons (set a panel role in Dashboard settings → Discord bot to let players start it);'} Stop, Restart and Back up are for admins.` };
    }
    if (name === 'summary') return { content: 'So far since the last daily summary:', embeds: summaryEmbeds(pickServers(opts)) };
    if (name === 'whitelist') {
      if (opts.sub === 'requests') return requestsMessage();
      const targets = opts.server ? pickServers(opts) : [...procs.values()]; if (!targets.length) throw new Error('No servers are set up in the console yet.');
      if (opts.sub === 'list') return { content: targets.map(p => { const l = wl.read(p.dir).map(e => e.name).sort((a, b) => a.localeCompare(b)); return `**${p.s.name}** (${wl.enabled(readProps(p.dir)) ? 'whitelist on' : 'whitelist off: anyone can join'}): ${l.length ? l.slice(0, 60).join(', ') + (l.length > 60 ? ` …and ${l.length - 60} more` : '') : 'nobody yet'}`; }).join('\n') };
      let prof = opts.sub === 'add' ? await wl.profile(opts.player) : { name: String(opts.player || '').trim() };
      if (!prof) return { content: `There's no Minecraft account called **${opts.player}**. Check the spelling (Java Edition names only).` };
      const results = whitelistOn(targets, prof, opts.sub); logAct(via, `whitelist ${opts.sub}`, null, prof.name);
      const note = opts.sub === 'remove' ? await dropPlayerRole(prof.name) : '';
      return { content: describeWl(prof.name, results) + note, allowed_mentions: { parse: [] } };
    }
    if (name === 'signup') {
      const prof = await wl.profile(opts.minecraft_name);
      if (!prof) return { content: `There's no Minecraft account called **${opts.minecraft_name}**. Check the spelling (Java Edition names only).` };
      const e = signups.request({ discordId: who.id, discordName: who.name, name: prof.name, uuid: prof.uuid, guildId: who.guild });
      activity.add({ who: via, action: 'sign-up request', detail: prof.name });
      if (cfg.signup.mode === 'auto') { await approveSignup(e.id, 'automatic sign-up'); const a = joinAddress(); return { content: `✅ You're in! **${prof.name}** can join now${a ? ` at \`${a}\`` : ''}. Make sure your modpack version matches the server's.` }; }
      discord('signup', null, `**${who.name}** wants to play as **${prof.name}**.\nApprove or deny with \`/whitelist requests\` in Discord, or on the console's Players tab.`, 'New sign-up request');
      return { content: `📝 Request sent for **${prof.name}**. An admin will look at it soon, and you'll get a DM from me when you're approved.` };
    }
    if (name === 'status') return { embeds: pickServers(opts).slice(0, 10).map(p => D.statusEmbed(p.discordInfo())) };
    if (name === 'players') return { content: pickServers(opts).map(p => p.state !== 'running' ? `**${p.s.name}:** offline` : `**${p.s.name}:** ${p.players.size} online${p.players.size ? ' - ' + [...p.players].join(', ') : ''}`).join('\n') };
    const [p] = pickServers(opts, true), n = p.s.name;
    if (name === 'start') {
      if (p.child) return { content: `**${n}** is already ${STATE_WORD[p.state] || p.state}.` };
      logAct(via, 'start', p.s); p.start().catch(e => p.info(e.message));
      return { content: `▶️ Starting **${n}**. The status message turns green when it's ready (usually a few minutes).` };
    }
    if (name === 'stop') {
      if (!p.child) return { content: `**${n}** is already stopped.` };
      logAct(via, 'stop', p.s); p.stop(`Server stopping (asked by ${who.name} on Discord)`).catch(e => p.info(e.message));
      return { content: `⏹️ Stopping **${n}**. The world is saved first.` };
    }
    if (name === 'restart') {
      if (!p.child) { logAct(via, 'start', p.s); p.start().catch(e => p.info(e.message)); return { content: `**${n}** wasn't running, so I'm starting it.` }; }
      logAct(via, 'restart', p.s); p.restart(`Server restarting (asked by ${who.name} on Discord)`).catch(e => p.info(e.message));
      return { content: `🔄 Restarting **${n}**. Back in a few minutes.` };
    }
    if (name === 'backup') {
      logAct(via, 'backup', p.s); const file = await p.backup('manual'), c = p.lastBackupCheck;
      if (c && c.state === 'damaged') return { content: `⚠️ The backup of **${n}** was made but is damaged: ${c.detail} Older backups are kept.` };
      return { content: `💾 Backup of **${n}** saved: \`${file}\`${c ? `\n${c.state === 'ok' ? '✅ Checked' : '⚠️ Check'}: ${c.detail}` : ''}` };
    }
    if (name === 'say') {
      if (p.state !== 'running') return { content: `**${n}** isn't running.` };
      const msg = String(opts.message || '').replace(/[\r\n]+/g, ' ').replace(/§/g, '').slice(0, 200).trim(); if (!msg) return { content: 'Type a message.' };
      logAct(via, 'say', p.s, msg); p.command(`say [${who.name.replace(/[^\w .-]/g, '').slice(0, 32)}] ${msg}`);
      return { content: `💬 Sent to **${n}**: ${msg}` };
    }
    return { content: 'Unknown command.' };
  },
  async updates(opts) {
    const lines = [];
    for (const p of pickServers(opts)) {
      if (!p.s.pack || !p.s.pack.source) { lines.push(`**${p.s.name}:** update checks aren't set up.`); continue; }
      let i; try { i = await checkUpdates(p, false); } catch (e) { lines.push(`**${p.s.name}:** couldn't check (${e.message}).`); continue; }
      lines.push(i.newer ? `🆕 **${p.s.name}:** ${i.version} is out (server is on ${i.installed}). An admin can update it from the console.` : `✅ **${p.s.name}:** up to date (${i.installed || i.version}).`);
    }
    return { content: lines.join('\n') };
  },
};
const STATE_WORD = { running: 'running', starting: 'starting', stopping: 'stopping' };
let bot = null;
function startBot() {
  if (bot) bot.stop(); bot = null;
  if (cfg.bot.token) { bot = new Bot({ token: cfg.bot.token, handler: botHandler, log: m => console.log('  ' + m) }); bot.start(); }
}
const refreshBot = () => bot && bot.refreshCommands();
setTimeout(startBot, 1000);

// ---------- auth ----------
function hashPw(pw, salt = crypto.randomBytes(16).toString('hex')) { return { salt, hash: crypto.scryptSync(String(pw), salt, 32).toString('hex') }; }
function checkPw(pw) { if (!cfg.auth) return false; const h = hashPw(pw, cfg.auth.salt).hash; return crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(cfg.auth.hash, 'hex')); }
function cookies(req) { const o = {}; (req.headers.cookie || '').split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); }); return o; }
function pruneSessions() { const now = Date.now(); let n = 0; for (const [k, v] of Object.entries(cfg.sessions || {})) if (!(v > now)) { delete cfg.sessions[k]; n++; } for (const [ip, t] of tries) if (t.until < now && !t.n) tries.delete(ip); if (n) save(); }
setTimeout(pruneSessions, 5000); setInterval(pruneSessions, 6 * 3600000);
function authed(req) { const sid = cookies(req).mcd; const s = sid && cfg.sessions[sid]; return !!(s && s > Date.now()); }
function newSession(res) { const sid = crypto.randomBytes(24).toString('hex'); cfg.sessions[sid] = Date.now() + 30 * 86400000; save(); res.setHeader('Set-Cookie', `mcd=${sid}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${30 * 86400}`); }
const tries = new Map();

// ---------- http ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };
function json(res, code, obj) { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(obj)); }
function body(req, limit = 2e6) { return new Promise((res, rej) => { const parts = []; let n = 0; req.on('data', d => { n += d.length; if (n > limit) { rej(new Error('Too large')); req.destroy(); return; } parts.push(d); }); req.on('end', () => { const b = Buffer.concat(parts).toString('utf8'); try { res(b ? JSON.parse(b) : {}); } catch { rej(new Error('Bad JSON')); } }); }); }
function serverInfo(s) {
  const p = procs.get(s.id), a = findArgsFile(s.dir), props = readProps(s.dir);
  return { ...s, idle: p.idle, jcmd: !!p.jcmd(), status: p.status(), loader: a ? `${a.loader} ${a.version}` : (findJar(s.dir) || null), eula: /eula\s*=\s*true/i.test((() => { try { return fs.readFileSync(path.join(s.dir, 'eula.txt'), 'utf8'); } catch { return ''; } })()), ram: readRam(s.dir) || s.ramGB || null, props, folderOk: exists(s.dir) };
}
function addServer(name, dir) {
  dir = path.resolve(dir);
  if (!exists(dir) || !fs.statSync(dir).isDirectory()) throw new Error('That folder does not exist: ' + dir);
  // if the folder holds exactly one sub-folder and nothing else useful, step into it (typical of zipped server packs)
  const items = fs.readdirSync(dir).filter(f => !f.startsWith('.') && f !== '__MACOSX');
  if (items.length === 1 && fs.statSync(path.join(dir, items[0])).isDirectory()) dir = path.join(dir, items[0]);
  if (cfg.servers.some(s => path.resolve(s.dir) === dir)) throw new Error('That server is already in the dashboard.');
  const id = crypto.randomBytes(5).toString('hex');
  const s = { id, name: name || path.basename(dir), dir, javaPath: '', customCmd: '', ramGB: readRam(dir) || 8, autoRestart: true, dailyRestart: '', backup: { everyHours: 6, keep: 10 } };
  cfg.servers.push(s); procs.set(id, new Mc(s)); save(); refreshBot(); activity.add({ who: 'web page', action: 'add server', server: s.name }); return s;
}

const routes = [];
const R = (m, re, fn) => routes.push({ m, re: new RegExp('^' + re + '$'), fn });

R('GET', '/api/state', async (req, res) => json(res, 200, { needsPassword: !cfg.auth, authed: authed(req), version: VERSION }));
R('POST', '/api/setup', async (req, res) => {
  if (cfg.auth) return json(res, 400, { error: 'Already set up' });
  const { password } = await body(req); if (!password || password.length < 6) return json(res, 400, { error: 'Use at least 6 characters.' });
  cfg.auth = hashPw(password); newSession(res); save(); json(res, 200, { ok: true });
});
R('POST', '/api/login', async (req, res) => {
  const ip = req.socket.remoteAddress, t = tries.get(ip) || { n: 0, until: 0 };
  if (t.until > Date.now()) return json(res, 429, { error: 'Too many tries. Wait a minute.' });
  const { password } = await body(req);
  if (!checkPw(password || '')) { t.n++; if (t.n >= 5) { t.until = Date.now() + 60000; t.n = 0; } tries.set(ip, t); return json(res, 401, { error: 'Wrong password.' }); }
  tries.delete(ip); newSession(res); json(res, 200, { ok: true });
});
R('POST', '/api/logout', async (req, res) => { delete cfg.sessions[cookies(req).mcd]; save(); res.setHeader('Set-Cookie', 'mcd=; Path=/; Max-Age=0'); json(res, 200, { ok: true }); });

R('GET', '/api/servers', async (req, res) => json(res, 200, { servers: cfg.servers.map(serverInfo), sys: { ...sysStats(), platform: process.platform } }));
R('POST', '/api/servers', async (req, res) => { const { name, dir } = await body(req); json(res, 200, { server: serverInfo(addServer(name, dir)) }); });
R('POST', '/api/import-zip', async (req, res) => {
  const { name, zip } = await body(req); if (!zip || !exists(zip)) throw new Error('Zip file not found: ' + zip);
  json(res, 200, { server: serverInfo(await extractAndAdd(name, zip)) });
});
R('POST', '/api/upload', async (req, res, url) => {
  const name = (url.searchParams.get('name') || 'server').replace(/[^\w\- .]/g, '').slice(0, 40) || 'server';
  const tmp = path.join(DATA, 'uploads', `${Date.now()}.zip`);
  await new Promise((ok, bad) => { const f = fs.createWriteStream(tmp); req.pipe(f); f.on('finish', ok); f.on('error', bad); req.on('error', bad); });
  try { json(res, 200, { server: serverInfo(await extractAndAdd(name, tmp)) }); } finally { fs.unlink(tmp, () => {}); }
});
async function extractAndAdd(name, zip) {
  const safe = (name || path.basename(zip, '.zip')).replace(/[^\w\- .]/g, '').trim() || 'server';
  let dest = path.join(ROOT, 'servers', safe), n = 2; while (exists(dest)) dest = path.join(ROOT, 'servers', `${safe} ${n++}`);
  fs.mkdirSync(dest, { recursive: true });
  const r = WIN ? await run('tar', ['-xf', zip, '-C', dest]) : await run('unzip', ['-q', zip, '-d', dest]);
  if (r.err) throw new Error('Could not unzip: ' + (r.errOut || r.err.message));
  return addServer(name || safe, dest);
}
// Finds Minecraft servers inside a folder (e.g. "E:\MC Servers"), a few levels deep
function findServers(root, depth = 4) {
  const found = [], SKIP = new Set(['mods', 'config', 'libraries', 'logs', 'crash-reports', 'backups', 'kubejs', 'defaultconfigs', 'datapacks', 'local', 'world', 'servers', 'node_modules', '.console-update', 'mods-disabled']);
  const looksLikeServer = d => exists(path.join(d, 'server.properties')) || (exists(path.join(d, 'mods')) && ['startserver.bat', 'startserver.sh', 'run.bat', 'run.sh', 'user_jvm_args.txt'].some(f => exists(path.join(d, f))));
  const walk = (d, n) => {
    if (found.length >= 50) return;
    if (looksLikeServer(d)) { found.push(d); return; }       // don't look inside a server for more servers
    if (n <= 0) return;
    let ents = []; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) if (e.isDirectory() && !e.name.startsWith('.') && !e.name.startsWith('$') && !SKIP.has(e.name.toLowerCase()) && !isWorldDir(path.join(d, e.name))) walk(path.join(d, e.name), n - 1);
  };
  walk(path.resolve(root), depth);
  return found.map(dir => {
    const props = readProps(dir), added = cfg.servers.find(s => path.resolve(s.dir).toLowerCase() === dir.toLowerCase());
    // a name from the folders, skipping generic ones like "server" (E:\MC Servers\ATM 10\ATM 10\server -> "ATM 10")
    const parts = path.relative(path.resolve(root), dir).split(path.sep).filter(x => x && !/^(server|servers|serverfiles.*|files)$/i.test(x));
    return { dir, name: parts[parts.length - 1] || path.basename(dir), motd: (props.motd || '').replace(/§./g, ''), added: added ? added.name : null, pack: packs.guess(parts.join(' '), props.motd) };
  });
}
const isWorldDir = d => exists(path.join(d, 'level.dat'));
R('GET', '/api/scan', async (req, res, url) => {
  const root = url.searchParams.get('path') || ''; if (!root || !exists(root)) throw new Error('That folder does not exist.');
  json(res, 200, { root: path.resolve(root), servers: findServers(root) });
});
R('POST', '/api/servers/many', async (req, res) => {
  const { servers = [] } = await body(req), added = [], errors = [];
  for (const x of servers.slice(0, 50)) { try { added.push(serverInfo(addServer(String(x.name || ''), String(x.dir || '')))); } catch (e) { errors.push(`${x.dir}: ${e.message}`); } }
  activity.add({ who: webWho(req), action: `add ${added.length} server${added.length === 1 ? '' : 's'} from a folder` });
  json(res, 200, { added, errors });
});

R('GET', '/api/browse', async (req, res, url) => {
  let p = url.searchParams.get('path');
  if (!p) { if (WIN) { const drives = []; for (const c of 'CDEFGHIJKLMNOPQRSTUVWXYZ') if (exists(c + ':\\')) drives.push({ name: c + ':\\', path: c + ':\\' }); return json(res, 200, { path: '', parent: null, dirs: [{ name: 'Home folder', path: os.homedir() }, { name: 'Desktop', path: path.join(os.homedir(), 'Desktop') }, { name: 'Downloads', path: path.join(os.homedir(), 'Downloads') }, ...drives], files: [] }); } p = os.homedir(); }
  p = path.resolve(p); const ents = fs.readdirSync(p, { withFileTypes: true }).filter(e => !e.name.startsWith('.') && !e.name.startsWith('$'));
  const parent = path.dirname(p) === p ? '' : path.dirname(p);
  json(res, 200, { path: p, parent, isServer: ['server.properties', 'startserver.bat', 'startserver.sh', 'user_jvm_args.txt', 'eula.txt'].some(f => exists(path.join(p, f))), dirs: ents.filter(e => e.isDirectory()).map(e => ({ name: e.name, path: path.join(p, e.name) })).sort((a, b) => a.name.localeCompare(b.name)), files: ents.filter(e => e.isFile() && /\.zip$/i.test(e.name)).map(e => ({ name: e.name, path: path.join(p, e.name) })) });
});
R('GET', '/api/servers/(\\w+)', async (req, res, url, [id]) => json(res, 200, { server: serverInfo(srv(id).s) }));
R('PUT', '/api/servers/(\\w+)', async (req, res, url, [id]) => {
  const p = srv(id), b = await body(req), s = p.s;
  for (const k of ['name', 'javaPath', 'customCmd', 'dailyRestart', 'address', 'packName']) if (k in b) s[k] = String(b[k] || '').trim();
  if (Array.isArray(b.announcements)) {
    if (b.announcements.length > 20) throw new Error('Up to 20 announcements.');
    s.announcements = b.announcements.map(a => {
      const text = String(a.text || '').replace(/[\r\n]+/g, ' ').replace(/§/g, '').trim().slice(0, 200), everyMin = Math.round(+a.everyMin);
      if (!text) throw new Error('An announcement is empty. Type a message or delete it.');
      if (!(everyMin >= 5 && everyMin <= 1440)) throw new Error('Announcements can repeat every 5 minutes to every 24 hours.');
      return { id: /^[\w-]{1,20}$/.test(a.id || '') ? a.id : crypto.randomBytes(4).toString('hex'), text, everyMin, enabled: a.enabled !== false };
    });
  }
  procs.get(id).pushStatus(true); if ('name' in b) refreshBot(); logAct(webWho(req), 'change settings', s);
  if ('autoRestart' in b) s.autoRestart = !!b.autoRestart;
  if (b.idle && typeof b.idle === 'object') {
    const I = { ...IDLE_DEFAULTS, ...(s.idle || {}) };
    for (const k of ['memSaver', 'sleep']) if (k in b.idle) I[k] = !!b.idle[k];
    for (const k of ['trimMinutes', 'sleepMinutes']) if (k in b.idle) { const n = Math.round(+b.idle[k]); if (!(n >= 1 && n <= 1440)) throw new Error('Pick between 1 and 1440 minutes.'); I[k] = n; }
    if ('wakeEveryHours' in b.idle) { const h = +b.idle.wakeEveryHours || 0; if (h < 0 || h > 48) throw new Error('Wake it up every 1 to 48 hours, or 0 for never.'); I.wakeEveryHours = h; }
    if (!I.sleep && s.asleep) { const p = procs.get(s.id); if (p) p.stop(); }
    s.idle = I;
  }
  if ('autoSpark' in b) s.autoSpark = !!b.autoSpark;
  if ('priority' in b) {
    if (!['normal', 'above', 'high'].includes(b.priority)) throw new Error('Pick normal, above normal or high priority.');
    const was = s.priority || 'normal'; s.priority = b.priority;
    if (was !== b.priority) { const p = procs.get(s.id); if (p && p.child) p.applyPriority('changed'); }
  }
  if ('autoStart' in b) {
    s.autoStart = !!b.autoStart;
    // two servers on the same port can't both start: keep only this one
    if (s.autoStart) { const port = readProps(s.dir)['server-port'] || '25565'; for (const o of cfg.servers) if (o !== s && o.autoStart && (readProps(o.dir)['server-port'] || '25565') === port) o.autoStart = false; }
  }
  if (b.backup) {
    const B = { ...(s.backup || {}) };
    if ('everyHours' in b.backup) B.everyHours = Math.max(0, +b.backup.everyHours || 0);
    if ('keep' in b.backup) B.keep = Math.min(500, Math.max(1, +b.backup.keep || 10));
    if ('keepDays' in b.backup) B.keepDays = Math.min(3650, Math.max(0, +b.backup.keepDays || 0));
    if ('keepUpdates' in b.backup) B.keepUpdates = Math.min(100, Math.max(1, +b.backup.keepUpdates || 5));
    if ('skipIfIdle' in b.backup) B.skipIfIdle = !!b.backup.skipIfIdle;
    if ('copyTo' in b.backup) {
      const c = String(b.backup.copyTo || '').trim();
      if (c) {
        if (!path.isAbsolute(c)) throw new Error('Use a full folder path for the backup copies, like D:\\Minecraft backups or \\\\NAS\\backups.');
        if (path.resolve(c).toLowerCase().startsWith(path.resolve(DATA).toLowerCase())) throw new Error("Pick a folder outside the console's own data folder (ideally another drive).");
        try { fs.mkdirSync(c, { recursive: true }); fs.accessSync(c, fs.constants.W_OK); } catch (e) { throw new Error(`Can't write to ${c}: ${e.code || e.message}. Is the drive connected?`); }
      }
      B.copyTo = c;
    }
    s.backup = B;
  }
  if (b.ramGB) { s.ramGB = Math.max(1, Math.min(64, +b.ramGB)); try { writeRam(s.dir, s.ramGB); } catch {} }
  if (b.eula) fs.writeFileSync(path.join(s.dir, 'eula.txt'), 'eula=true\n');
  if (b.props && typeof b.props === 'object') { const clean = {}; for (const [k, v] of Object.entries(b.props)) if (/^[\w.\-]+$/.test(k)) clean[k] = String(v).replace(/[\r\n]/g, ' '); writeProps(s.dir, clean); }
  save(); json(res, 200, { server: serverInfo(s) });
});
R('DELETE', '/api/servers/(\\w+)', async (req, res, url, [id]) => {
  const p = srv(id); if (p.child) throw new Error('Stop the server first.');
  if (p.sleeper) await p.leaveSleep();
  clearInterval(p.statsT); clearInterval(p.pollT); procs.delete(id); cfg.servers = cfg.servers.filter(s => s.id !== id); save(); refreshBot(); logAct(webWho(req), 'remove server', p.s); json(res, 200, { ok: true });
});
R('GET', '/api/servers/(\\w+)/java', async (req, res, url, [id]) => {
  const p = srv(id), java = javaFor(p.s); const r = await run(java, ['-version']);
  const txt = (r.errOut + r.out).trim(); const m = txt.match(/version "(\d+)(?:\.(\d+))?/);
  json(res, 200, { ok: !r.err || !!m, text: txt.split('\n').find(l => /version/i.test(l)) || txt.split('\n')[0] || (r.err && r.err.message), major: m ? (+m[1] === 1 ? +m[2] : +m[1]) : null, needed: javaNeeded(p.s.dir), path: java });
});
for (const a of ['start', 'stop', 'restart', 'kill']) R('POST', `/api/servers/(\\w+)/${a}`, async (req, res, url, [id]) => { const p = srv(id); logAct(webWho(req), a, p.s); p[a]().catch(e => p.info(e.message)); json(res, 200, { ok: true }); });
R('POST', '/api/servers/(\\w+)/announce', async (req, res, url, [id]) => {
  const p = srv(id), { text } = await body(req);
  if (!p.announce({ text })) throw new Error(p.state === 'running' ? 'Type a message first.' : 'The server is not running.');
  logAct(webWho(req), 'announce', p.s, String(text).slice(0, 200)); json(res, 200, { ok: true });
});
R('POST', '/api/servers/(\\w+)/command', async (req, res, url, [id]) => { const { cmd } = await body(req); const ok = srv(id).command(cmd); if (ok) logAct(webWho(req), 'command', srv(id).s, String(cmd).slice(0, 200)); json(res, ok ? 200 : 400, ok ? { ok } : { error: 'Server is not running.' }); });
R('GET', '/api/servers/(\\w+)/events', async (req, res, url, [id]) => {
  const p = srv(id);
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' });
  res.write(`data: ${JSON.stringify({ type: 'init', v: VERSION, log: p.log.slice(-600), chat: (p.chat || []).slice(-200), hist: p.hist, status: p.status(), sys: sysStats() })}\n\n`);
  p.clients.add(res); const ka = setInterval(() => res.write(': ka\n\n'), 25000);
  req.on('close', () => { clearInterval(ka); p.clients.delete(res); });
});
R('GET', '/api/servers/(\\w+)/backups', async (req, res, url, [id]) => { const p = srv(id); json(res, 200, { backups: p.backups(), lastCopy: p.lastCopy || null, settings: p.s.backup || {} }); });
R('POST', '/api/servers/(\\w+)/backups', async (req, res, url, [id]) => { const p = srv(id); logAct(webWho(req), 'backup', p.s); const file = await p.backup('manual'); json(res, 200, { file, check: p.lastBackupCheck }); });
R('POST', '/api/servers/(\\w+)/backups/check', async (req, res, url, [id]) => {
  const p = srv(id); if (p.busy) throw new Error('Busy: ' + p.busy); const { file } = await body(req);
  p.busy = 'checking backup'; p.send({ type: 'status', status: p.status() });
  try { json(res, 200, { check: await p.checkBackup(file) }); } finally { p.busy = null; p.send({ type: 'status', status: p.status() }); }
});
R('POST', '/api/servers/(\\w+)/restore', async (req, res, url, [id]) => { const { file } = await body(req); logAct(webWho(req), 'restore', srv(id).s, path.basename(String(file))); await srv(id).restore(file); json(res, 200, { ok: true }); });
R('DELETE', '/api/servers/(\\w+)/backups', async (req, res, url, [id]) => { const f = path.join(srv(id).bdir(), path.basename(url.searchParams.get('file') || '')); fs.unlinkSync(f); json(res, 200, { ok: true }); });
R('GET', '/api/servers/(\\w+)/backup-file', async (req, res, url, [id]) => {
  const f = path.join(srv(id).bdir(), path.basename(url.searchParams.get('file') || '')); if (!exists(f)) return json(res, 404, { error: 'Not found' });
  res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': fs.statSync(f).size, 'content-disposition': `attachment; filename="${path.basename(f)}"` }); fs.createReadStream(f).pipe(res);
});
R('GET', '/api/servers/(\\w+)/files', async (req, res, url, [id]) => {
  const base = path.resolve(srv(id).dir), p = within(base, url.searchParams.get('path') || '.'), st = fs.statSync(p);
  if (st.isDirectory()) {
    const items = fs.readdirSync(p, { withFileTypes: true }).map(e => { let size = 0, mtime = 0; try { const s = fs.statSync(path.join(p, e.name)); size = s.size; mtime = s.mtimeMs; } catch {} return { name: e.name, dir: e.isDirectory(), size, mtime }; })
      .sort((a, b) => (b.dir - a.dir) || a.name.localeCompare(b.name));
    return json(res, 200, { path: path.relative(base, p).split(path.sep).join('/'), items });
  }
  if (st.size > 2e6) return json(res, 400, { error: 'File is too big to edit here (over 2 MB).' });
  const buf = fs.readFileSync(p); if (buf.includes(0)) return json(res, 400, { error: 'This is not a text file.' });
  json(res, 200, { path: path.relative(base, p).split(path.sep).join('/'), content: buf.toString('utf8') });
});
R('PUT', '/api/servers/(\\w+)/files', async (req, res, url, [id]) => {
  const base = path.resolve(srv(id).dir), { path: rel, content } = await body(req, 4e6), p = within(base, rel);
  if (exists(p)) fs.copyFileSync(p, p + '.bak'); fs.writeFileSync(p, String(content)); json(res, 200, { ok: true });
});
R('GET', '/api/settings', async (req, res) => {
  const nets = []; for (const [n, list] of Object.entries(os.networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) nets.push({ name: n, ip: a.address, tailscale: /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(a.address) });
  json(res, 200, { version: VERSION, discord: cfg.discord, health: cfg.health, eventKeys: EVENT_KEYS, port: PORT, nets, host: os.hostname(),
    bot: { hasToken: !!cfg.bot.token, adminRoleId: cfg.bot.adminRoleId, panelRoleId: cfg.bot.panelRoleId || '', panel: !!(cfg.bot.panel && cfg.bot.panel.messageId), ...(bot ? bot.info() : { state: 'off' }) }, hasCfKey: !!cfg.curseforgeKey, signup: cfg.signup, summary: cfg.summary, selfUpdate: { mode: cfg.selfUpdate.mode, time: cfg.selfUpdate.time }, art: cfg.art });
});
R('PUT', '/api/settings', async (req, res) => {
  const b = await body(req);
  if (b.discord) {
    const hook = k => { const v = String(b.discord[k] ?? cfg.discord[k] ?? '').trim(); if (v && !D.validUrl(v)) throw new Error('That is not a Discord webhook URL: ' + k); return v; };
    const statusHook = hook('statusWebhook'), changed = statusHook !== cfg.discord.statusWebhook;
    const pub = b.discord.publicEvents || cfg.discord.publicEvents || {};
    cfg.discord = { webhook: hook('webhook'), statusWebhook: statusHook, publicWebhook: hook('publicWebhook'), address: String(b.discord.address ?? cfg.discord.address ?? '').trim(),
      liveStatus: b.discord.liveStatus !== undefined ? !!b.discord.liveStatus : cfg.discord.liveStatus, events: Object.fromEntries(EVENT_KEYS.map(k => [k, b.discord.events ? !!b.discord.events[k] : !!cfg.discord.events?.[k]])),
      publicEvents: Object.fromEntries(PUBLIC_KEYS.map(k => [k, pub[k] !== false])) };
    if (changed) for (const s of cfg.servers) s.discordStatusId = ''; // a new channel gets new status messages
    for (const p of procs.values()) { p.statusSentAt = 0; p.pushStatus(true); }
  }
  if (b.health) cfg.health = { minFreeGB: Math.max(1, +b.health.minFreeGB || 20) };
  if (typeof b.curseforgeKey === 'string' || b.removeCfKey) {
    const k = String(b.curseforgeKey || '').trim();
    if (k && !/^\$2[aby]\$\d\d\$[./\w]{40,}$|^[\w.\-$/]{30,}$/.test(k)) throw new Error("That doesn't look like a CurseForge API key. Copy it from console.curseforge.com → API keys.");
    if (k || b.removeCfKey) { cfg.curseforgeKey = b.removeCfKey ? '' : k; activity.add({ who: webWho(req), action: b.removeCfKey ? 'remove CurseForge key' : 'set CurseForge key' }); }
  }
  if (b.art) {
    const g = String(b.art.gameJar || '').trim();
    if (g && (!/\.jar$/i.test(g) || !exists(g))) throw new Error("That game file wasn't found. It's usually in your CurseForge folder: curseforge\\minecraft\\Install\\versions\\1.21.1\\1.21.1.jar");
    cfg.art = { ...cfg.art, gameJar: g }; vanilla = null; pngCache.clear();
  }
  if (b.selfUpdate) {
    const mode = ['notify', 'auto', 'off'].includes(b.selfUpdate.mode) ? b.selfUpdate.mode : cfg.selfUpdate.mode, time = String(b.selfUpdate.time || cfg.selfUpdate.time);
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('Pick a time for automatic console updates, like 04:00.');
    cfg.selfUpdate = { ...cfg.selfUpdate, mode, time };
  }
  if (b.summary) {
    const time = String(b.summary.time || cfg.summary.time).trim(); if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('Pick a time for the daily summary, like 09:00.');
    cfg.summary = { ...cfg.summary, enabled: b.summary.enabled !== false, time };
  }
  if (b.signup) {
    const mode = ['approve', 'auto', 'off'].includes(b.signup.mode) ? b.signup.mode : cfg.signup.mode, role = String(b.signup.roleId ?? '').trim();
    const prole = String(b.signup.playerRoleId ?? cfg.signup.playerRoleId ?? '').trim();
    if (role && !/^\d{15,25}$/.test(role)) throw new Error('The sign-up role ID should be a long number. In Discord: right-click the role → Copy Role ID.');
    if (prole && !/^\d{15,25}$/.test(prole)) throw new Error('The player role ID should be a long number. In Discord: right-click the role → Copy Role ID.');
    const changed = mode !== cfg.signup.mode; cfg.signup = { mode, roleId: role, playerRoleId: prole };
    if (changed) refreshBot(); activity.add({ who: webWho(req), action: `sign-ups: ${mode}` });
  }
  if (b.bot) {
    const token = typeof b.bot.token === 'string' ? b.bot.token.trim() : '';
    if (token && !/^[\w-]{20,}\.[\w-]{4,}\.[\w-]{20,}$/.test(token)) throw new Error("That doesn't look like a bot token. Copy it from the Developer Portal: Bot → Reset Token.");
    const role = String(b.bot.adminRoleId ?? cfg.bot.adminRoleId ?? '').trim(); if (role && !/^\d{15,25}$/.test(role)) throw new Error('The admin role ID should be a long number. In Discord: Server Settings → Roles → right-click the role → Copy Role ID.');
    const restart = !!token || !!b.bot.remove;
    const prole = String(b.bot.panelRoleId ?? cfg.bot.panelRoleId ?? '').trim(); if (prole && !/^\d{15,25}$/.test(prole)) throw new Error('The control panel role ID should be a long number (right-click the role → Copy Role ID).');
    cfg.bot = { ...cfg.bot, token: b.bot.remove ? '' : token || cfg.bot.token, adminRoleId: role, panelRoleId: prole };
    if (restart) startBot();
    activity.add({ who: webWho(req), action: b.bot.remove ? 'remove Discord bot' : 'change Discord bot settings' });
  }
  if (b.newPassword) { if (!checkPw(b.oldPassword || '')) return json(res, 400, { error: 'Current password is wrong.' }); if (b.newPassword.length < 6) return json(res, 400, { error: 'Use at least 6 characters.' }); cfg.auth = hashPw(b.newPassword); cfg.sessions = {}; newSession(res); }
  save(); json(res, 200, { ok: true });
});
if (process.env.MCD_TEST_HOOKS === '1') R('POST', '/api/servers/(\\w+)/_test/backup', async (req, res, url, [id]) => { const { why } = await body(req); json(res, 200, { file: await srv(id).backup(why || 'scheduled') }); });
if (process.env.MCD_TEST_HOOKS === '1') R('POST', '/api/_test/crash', async (req, res) => { json(res, 200, { ok: true }); setTimeout(() => { throw new Error('Test crash'); }, 100); });
// ---------- pack updates ----------
const updView = p => ({ pack: p.s.pack, packName: p.s.packName, installed: p.installedVersion(), latest: p.latestInfo, hasCfKey: !!cfg.curseforgeKey,
  upd: { phase: p.upd.phase, plan: p.upd.plan, log: p.upd.log.slice(-60), error: p.upd.error, from: p.upd.from, to: p.upd.to, progress: p.upd.progress }, history: updater.history(p.dir), running: !!p.child });
R('GET', '/api/servers/(\\w+)/updates', async (req, res, url, [id]) => json(res, 200, updView(srv(id))));
R('PUT', '/api/servers/(\\w+)/pack', async (req, res, url, [id]) => {
  const p = srv(id), b = await body(req), source = ['curseforge', 'ftb', ''].includes(b.source) ? b.source : '';
  p.s.pack = { ...(p.s.pack || {}), source, project: String(b.project || '').trim().slice(0, 100), announced: null };
  if ('installed' in b) p.s.pack.installed = String(b.installed || '').trim() || null;
  save(); logAct(webWho(req), 'change pack source', p.s); p.latestInfo = null;
  try { await checkUpdates(p, false); } catch (e) { p.latestInfo = { error: e.message, checkedAt: Date.now() }; }
  json(res, 200, updView(p));
});
R('POST', '/api/servers/(\\w+)/updates/check', async (req, res, url, [id]) => { const p = srv(id); try { await checkUpdates(p); } catch (e) { p.latestInfo = { ...(p.latestInfo || {}), error: e.message, checkedAt: Date.now() }; } json(res, 200, updView(p)); });
R('POST', '/api/servers/(\\w+)/updates/prepare', async (req, res, url, [id]) => { const p = srv(id), { zip, version } = await body(req); await p.prepareUpdate(String(zip || ''), version || null); json(res, 200, updView(p)); });
R('POST', '/api/servers/(\\w+)/updates/upload', async (req, res, url, [id]) => {
  const p = srv(id), name = path.basename(url.searchParams.get('name') || 'server-files.zip').replace(/[^\w\- .+]/g, '') || 'server-files.zip';
  const dir = path.join(p.dir, '.console-update', 'uploads'); fs.mkdirSync(dir, { recursive: true }); const dest = path.join(dir, name);
  await new Promise((ok, bad) => { const f = fs.createWriteStream(dest); req.pipe(f); f.on('finish', ok); f.on('error', bad); req.on('error', bad); });
  try { await p.prepareUpdate(dest, null); } finally { fs.rm(dest, () => {}); }
  json(res, 200, updView(p));
});
R('POST', '/api/servers/(\\w+)/updates/download', async (req, res, url, [id]) => { const p = srv(id); logAct(webWho(req), 'download update', p.s); p.downloadUpdate().catch(() => {}); json(res, 200, { ok: true }); });
R('POST', '/api/servers/(\\w+)/updates/apply', async (req, res, url, [id]) => {
  const p = srv(id), { keepMods = [] } = await body(req); if (p.upd.phase !== 'ready') throw new Error('Prepare an update first.');
  p.runUpdate({ keepMods: keepMods.map(f => path.basename(String(f))), who: webWho(req) }).catch(() => {}); json(res, 200, { ok: true });
});
R('POST', '/api/servers/(\\w+)/updates/cancel', async (req, res, url, [id]) => {
  const p = srv(id); if (p.upd.phase !== 'ready') throw new Error('Nothing to cancel.');
  fs.rmSync(path.join(p.dir, '.console-update', p.upd.plan.id), { recursive: true, force: true }); p.upd = { phase: 'idle', log: [], plan: null, error: null }; json(res, 200, updView(p));
});
R('POST', '/api/servers/(\\w+)/updates/rollback', async (req, res, url, [id]) => { const p = srv(id), b = await body(req); p.rollbackUpdate({ id: b.id || null, restoreWorld: b.restoreWorld !== false, who: webWho(req) }).catch(() => {}); json(res, 200, { ok: true }); });

// ---------- whitelist and sign-ups ----------
R('GET', '/api/servers/(\\w+)/whitelist', async (req, res, url, [id]) => { const p = srv(id); json(res, 200, { enabled: wl.enabled(readProps(p.dir)), list: wl.read(p.dir) }); });
R('POST', '/api/servers/(\\w+)/whitelist', async (req, res, url, [id]) => {
  const p = srv(id), { name } = await body(req), prof = await wl.profile(name);
  if (!prof) throw new Error(`There's no Minecraft account called ${name}. Check the spelling.`);
  const [r] = whitelistOn([p], prof, 'add'); logAct(webWho(req), 'whitelist add', p.s, prof.name); json(res, 200, { result: r.result, name: prof.name, enabled: wl.enabled(readProps(p.dir)), list: wl.read(p.dir) });
});
R('DELETE', '/api/servers/(\\w+)/whitelist', async (req, res, url, [id]) => {
  const p = srv(id), name = url.searchParams.get('name') || ''; const [r] = whitelistOn([p], { name }, 'remove');
  logAct(webWho(req), 'whitelist remove', p.s, name); await dropPlayerRole(name); json(res, 200, { result: r.result, list: wl.read(p.dir) });
});
R('GET', '/api/signups', async (req, res) => json(res, 200, { mode: cfg.signup.mode, roleId: cfg.signup.roleId, botOnline: !!(bot && bot.state === 'online'), list: signups.recent(100) }));
R('POST', '/api/signups/(\\w+)/(approve|deny)', async (req, res, url, [id, what]) => {
  if (what === 'approve') await approveSignup(id, webWho(req)); else denySignup(id, webWho(req));
  json(res, 200, { list: signups.recent(100) });
});

R('GET', '/api/console-update', async (req, res) => json(res, 200, { version: VERSION, repo: selfUp.repo, mode: cfg.selfUpdate.mode, time: cfg.selfUpdate.time, last: selfUp.last && { ...selfUp.last, all: undefined }, job: selfJob, canUndo: !!(selfUp.state.undo), updatedAt: selfUp.state.updatedAt || null }));
R('POST', '/api/console-update/check', async (req, res) => { const u = await checkSelf(false); json(res, 200, { last: { ...u, all: undefined } }); });
R('POST', '/api/console-update/install', async (req, res) => {
  if (selfJob.phase === 'working' || selfJob.phase === 'restarting') throw new Error('An update is already being installed.');
  const job = installSelf(webWho(req)); job.catch(() => {});   // the page follows along with GET /api/console-update
  json(res, 200, { ok: true });
});
R('POST', '/api/console-update/undo', async (req, res) => {
  selfUp.undo(); activity.add({ who: webWho(req), action: 'undo console update' }); json(res, 200, { ok: true });
  selfJob.phase = 'restarting'; selfJob.log = []; restartConsole(webWho(req), true);
});
R('POST', '/api/summary/send', async (req, res) => { await sendSummary(webWho(req)); json(res, 200, { ok: true }); });
R('GET', '/api/summary', async (req, res) => json(res, 200, { servers: [...procs.values()].map(p => ({ id: p.s.id, name: p.s.name, ...p.stats.snapshot() })) }));

// ---------- artwork from the game files on this PC ----------
// Vanilla pictures come from the Minecraft game the player has installed; mod pictures from each
// server's mods folder. They're only shown on this page, never copied anywhere else.
let vanilla = null, vanillaTried = 0;
function vanillaArt() {
  const want = cfg.art.gameJar || art.findClientJar([...procs.values()].map(p => p.mcVersion).find(Boolean) || '1.21.1');
  if (vanilla && vanilla.jar === want) return vanilla;
  if (!want) { if (Date.now() - vanillaTried > 60000) vanillaTried = Date.now(); return null; }
  try { vanilla = art.vanillaIndex(want); } catch (e) { vanilla = null; console.log('Game pictures: ' + e.message); }
  return vanilla;
}
const pngCache = new Map();
function sendPng(res, key, make) {
  let b = pngCache.get(key);
  if (b === undefined) { try { b = make(); } catch { b = null; } if (!art.isPng(b)) b = null; pngCache.set(key, b); if (pngCache.size > 3000) pngCache.delete(pngCache.keys().next().value); }
  if (!b) return json(res, 404, { error: 'No picture' });
  res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'private, max-age=86400' }); res.end(b);
}
const modScans = new Map();
function modsOf(p) {
  const c = modScans.get(p.s.id); if (c && Date.now() - c.at < 30000) return c.list;
  const cacheFile = path.join(DATA, 'art', `${p.s.id}-mods.json`);
  const on = art.scanMods(path.join(p.dir, 'mods'), cacheFile).map(m => ({ ...m, enabled: true }));
  const off = art.scanMods(path.join(p.dir, MODS_OFF), cacheFile.replace('.json', '-off.json')).map(m => ({ ...m, enabled: false }));
  const list = [...on, ...off].sort((a, b) => String(a.name).localeCompare(String(b.name)));
  modScans.set(p.s.id, { at: Date.now(), list }); return list;
}
R('GET', '/api/art', async (req, res) => {
  const v = vanillaArt();
  json(res, 200, { game: v ? v.jar : null, gameSetting: cfg.art.gameJar, vanilla: v ? Object.keys(v.have) : [] });
});
R('GET', '/api/art/v/(\\w+)', async (req, res, url, [key]) => { const v = vanillaArt(); if (!v || !v.have[key]) return json(res, 404, { error: 'No picture' }); sendPng(res, 'v:' + v.jar + key, () => art.readEntry(v.zip, v.have[key], 1 << 20)); });
R('GET', '/api/servers/(\\w+)/mods', async (req, res, url, [id]) => {
  const p = srv(id), list = modsOf(p);
  json(res, 200, { running: !!p.child, mods: list.map(m => ({ file: m.file, id: m.id, name: m.name, version: m.version, authors: m.authors, enabled: m.enabled, logo: !!m.logo, pics: [...m.items.slice(0, 8), ...m.blocks.slice(0, 4)].length, counts: m.counts })) });
});
// one picture from inside a mod: its logo (n = -1) or its n-th item/block picture
R('GET', '/api/servers/(\\w+)/mods/pic', async (req, res, url, [id]) => {
  const p = srv(id), f = path.basename(url.searchParams.get('f') || ''), n = +url.searchParams.get('n');
  const m = modsOf(p).find(x => x.file === f); if (!m) return json(res, 404, { error: 'No such mod' });
  const pics = [...m.items.slice(0, 8), ...m.blocks.slice(0, 4)], entry = n === -1 ? m.logo : pics[n];
  if (!entry || !/\.png$/i.test(entry)) return json(res, 404, { error: 'No picture' });
  const jar = path.join(p.dir, m.enabled ? 'mods' : MODS_OFF, f);
  sendPng(res, `m:${jar}:${entry}:${m.counts.items}`, () => art.readEntry(art.openZip(jar), entry, 2 << 20));
});
// player faces, fetched once a day from a public skin service and kept on this PC
R('GET', '/api/head/([A-Za-z0-9_]{2,16})', async (req, res, url, [name]) => {
  const dir = path.join(DATA, 'heads'), f = path.join(dir, name.toLowerCase() + '.png');
  try { const st = fs.statSync(f); if (Date.now() - st.mtimeMs < 86400000) return sendPng(res, 'h:' + f + st.mtimeMs, () => fs.readFileSync(f)); } catch {}
  try {
    const r = await fetch(`${process.env.MCD_HEADS || 'https://mc-heads.net/avatar'}/${name}/64`, { headers: { 'user-agent': 'server-console' }, signal: AbortSignal.timeout(8000) });
    const b = Buffer.from(await r.arrayBuffer());
    if (r.ok && art.isPng(b)) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(f, b); return sendPng(res, 'h:' + f + Date.now(), () => b); }
  } catch {}
  try { return sendPng(res, 'h:old:' + f, () => fs.readFileSync(f)); } catch { json(res, 404, { error: 'No picture' }); }
});

// ---------- share a log for help (mclo.gs) ----------
// IP addresses are blanked out here first (mclo.gs hides them too).
function redactLog(t) {
  return t.replace(/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b/g, '[ip hidden]')
    .replace(/\b(?:[0-9a-f]{1,4}:){3,7}[0-9a-f]{1,4}\b/gi, '[ip hidden]')
    .replace(/(rcon\.password|password|token|secret)(\s*[=:]\s*)\S+/gi, '$1$2[hidden]');
}
R('POST', '/api/servers/(\\w+)/share-log', async (req, res, url, [id]) => {
  const p = srv(id), { what = 'latest' } = await body(req);
  let file;
  if (what === 'crash') { const d = path.join(p.dir, 'crash-reports'); try { file = fs.readdirSync(d).filter(f => f.endsWith('.txt')).map(f => path.join(d, f)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0]; } catch {} if (!file) throw new Error('There are no crash reports for this server.'); }
  else file = path.join(p.dir, 'logs', 'latest.log');
  if (!exists(file)) throw new Error("This server doesn't have a log yet. Start it once first.");
  let text = fs.readFileSync(file, 'utf8'); const lines = text.split('\n');
  if (lines.length > 25000) text = lines.slice(-25000).join('\n');          // mclo.gs takes up to 25,000 lines
  if (text.length > 9.5e6) text = text.slice(-9.5e6);
  const r = await fetch(process.env.MCD_MCLOGS || 'https://api.mclo.gs/1/log', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'server-console' }, body: new URLSearchParams({ content: redactLog(text) }), signal: AbortSignal.timeout(30000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.success || !j.url) throw new Error(`mclo.gs didn't accept the log${j.error ? `: ${j.error}` : ''}. Try again in a minute.`);
  logAct(webWho(req), `share ${what === 'crash' ? 'crash report' : 'log'}`, p.s, j.url);
  json(res, 200, { url: j.url, file: path.basename(file) });
});

R('GET', '/api/servers/(\\w+)/spark', async (req, res, url, [id]) => { const p = srv(id), j = p.sparkJob; json(res, 200, { hasSpark: p.hasSpark(), running: p.state === 'running', autoSpark: p.s.autoSpark !== false, job: j ? { phase: j.phase, seconds: j.seconds, who: j.who, startedAt: j.startedAt, url: j.url, error: j.error, last: (j.lines || []).slice(-3) } : null }); });
R('POST', '/api/servers/(\\w+)/spark', async (req, res, url, [id]) => { const p = srv(id), { seconds } = await body(req); const j = await p.runSpark(seconds, webWho(req)); logAct(webWho(req), 'start lag profile', p.s, `${j.seconds} s`); json(res, 200, { ok: true, seconds: j.seconds }); });

R('POST', '/api/servers/(\\w+)/chat', async (req, res, url, [id]) => { const p = srv(id), { text } = await body(req); p.chatSend(text); logAct(webWho(req), 'chat', p.s, String(text).slice(0, 120)); json(res, 200, { ok: true }); });

R('GET', '/api/servers/(\\w+)/pregen', async (req, res, url, [id]) => { const p = srv(id); json(res, 200, { hasChunky: p.hasChunky(), running: p.state === 'running', pregen: p.s.pregen || null }); });
R('POST', '/api/servers/(\\w+)/pregen', async (req, res, url, [id]) => {
  const p = srv(id), b = await body(req);
  if (b.action) p.pregenControl(b.action, webWho(req)); else { p.pregenStart(b, webWho(req)); logAct(webWho(req), 'start pregeneration', p.s, `${b.radius} blocks`); }
  json(res, 200, { pregen: p.s.pregen });
});

// ---------- install a helper mod (Chunky, spark) from Modrinth ----------
// Only these two, server-side only (players don't need them). The right build for the server's
// loader and Minecraft version, checked against Modrinth's SHA-1, saved into the mods folder.
const HELPER_MODS = { chunky: { slug: 'chunky', id: 'chunky', name: 'Chunky' }, spark: { slug: 'spark', id: 'spark', name: 'spark' } };
function mcVersionOf(p) {
  if (p.mcVersion || p.s.mcVersion) return p.mcVersion || p.s.mcVersion;      // remembered from the server's last start
  const neo = wantedNeoForge(p.dir) || (findArgsFile(p.dir) || {}).version;      // NeoForge 21.1.268 is Minecraft 1.21.1; 26.1.2.x is 26.1.2
  if (neo) { const v = String(neo).split('.'); return +v[0] >= 26 ? v.slice(0, 3).join('.').replace(/\.0$/, '') : `1.${v[0]}${v[1] && v[1] !== '0' ? '.' + v[1] : ''}`; }
  return null;
}
R('POST', '/api/servers/(\\w+)/install-mod', async (req, res, url, [id]) => {
  const p = srv(id), { mod } = await body(req), M = HELPER_MODS[mod]; if (!M) throw new Error('Only Chunky and spark can be installed this way.');
  if (modsOf(p).some(m => m.enabled && String(m.id).toLowerCase() === M.id)) throw new Error(`${M.name} is already installed.`);
  const loader = (p.loader || (wantedNeoForge(p.dir) ? 'neoforge' : '') || '').toLowerCase(), mc = mcVersionOf(p);
  if (!['neoforge', 'forge', 'fabric', 'quilt'].includes(loader) || !mc) throw new Error(`Couldn't tell which loader and Minecraft version this server uses. Start it once, then try again.`);
  const API = process.env.MCD_MODRINTH || 'https://api.modrinth.com/v2', UA = { 'user-agent': 'server-console' };
  const q = `${API}/project/${M.slug}/version?loaders=${encodeURIComponent(JSON.stringify([loader]))}&game_versions=${encodeURIComponent(JSON.stringify([mc]))}`;
  const r = await fetch(q, { headers: UA, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(`Modrinth answered ${r.status}. Try again in a minute.`);
  const list = await r.json(), v = list.find(x => x.version_type === 'release') || list[0];
  if (!v) throw new Error(`${M.name} has no ${loader} build for Minecraft ${mc} yet.`);
  const f = v.files.find(x => x.primary) || v.files[0];
  if (!f || !/\.jar$/i.test(f.filename) || !/^[\w.+-]+$/.test(f.filename)) throw new Error('Modrinth sent an unexpected file.');
  const d = await fetch(f.url, { headers: UA, signal: AbortSignal.timeout(120000) }); if (!d.ok) throw new Error(`The download failed (${d.status}).`);
  const buf = Buffer.from(await d.arrayBuffer());
  if (crypto.createHash('sha1').update(buf).digest('hex') !== String(f.hashes && f.hashes.sha1)) throw new Error(`${f.filename} didn't download correctly (its check didn't match). Nothing was installed.`);
  fs.mkdirSync(path.join(p.dir, 'mods'), { recursive: true }); fs.writeFileSync(path.join(p.dir, 'mods', f.filename), buf);
  modScans.delete(p.s.id); p.info(`Installed ${M.name} ${v.version_number} (${f.filename}). Restart the server to load it.`);
  logAct(webWho(req), `install ${M.name}`, p.s, `${v.version_number} for ${loader} ${mc}`);
  json(res, 200, { ok: true, file: f.filename, version: v.version_number, mc, loader, needsRestart: p.state !== 'stopped' && p.state !== 'crashed' });
});

R('GET', '/api/activity', async (req, res) => json(res, 200, { items: activity.recent(300) }));
R('POST', '/api/discord-test', async (req, res) => { const { webhook } = await body(req); await D.post(webhook || cfg.discord.webhook || cfg.discord.statusWebhook, { username: 'Server Console', embeds: [D.alertEmbed('info', 'Test message', 'Your Server Console can post to this channel.')] }); json(res, 200, { ok: true }); });

// ---------- problems (crash explanations) and mods ----------
const MODS_OFF = 'mods-disabled';
const listJars = d => { try { return fs.readdirSync(d).filter(f => /\.jar$/i.test(f)).sort(); } catch { return []; } };
R('GET', '/api/servers/(\\w+)/problems', async (req, res, url, [id]) => {
  const p = srv(id); let latest = null; try { latest = crash.explain(p.dir, 0); } catch {}
  json(res, 200, { lastCrash: p.lastCrash, latest, disabled: listJars(path.join(p.dir, MODS_OFF)) });
});
R('POST', '/api/servers/(\\w+)/disable-mod', async (req, res, url, [id]) => {
  const p = srv(id); if (p.child) throw new Error('Stop the server first.');
  const f = path.basename(String((await body(req)).file || '')); if (!/\.jar$/i.test(f)) throw new Error('Not a mod file.');
  const from = path.join(p.dir, 'mods', f); if (!exists(from)) throw new Error(`${f} is not in the mods folder.`);
  fs.mkdirSync(path.join(p.dir, MODS_OFF), { recursive: true }); fs.renameSync(from, path.join(p.dir, MODS_OFF, f)); modScans.delete(p.s.id);
  p.info(`Disabled ${f} (moved to ${MODS_OFF}).`); logAct(webWho(req), 'disable mod', p.s, f); json(res, 200, { ok: true });
});
R('POST', '/api/servers/(\\w+)/enable-mod', async (req, res, url, [id]) => {
  const p = srv(id); if (p.child) throw new Error('Stop the server first.');
  const f = path.basename(String((await body(req)).file || '')); const from = path.join(p.dir, MODS_OFF, f); if (!/\.jar$/i.test(f) || !exists(from)) throw new Error('Not found.');
  fs.renameSync(from, path.join(p.dir, 'mods', f)); modScans.delete(p.s.id); p.info(`Enabled ${f} again.`); logAct(webWho(req), 'enable mod', p.s, f); json(res, 200, { ok: true });
});

// ---------- health ----------
R('GET', '/api/health', async (req, res) => {
  const servers = cfg.servers.map(s => ({ id: s.id, name: s.name, dir: s.dir, disk: health.disk(s.dir), javaNeeded: javaNeeded(s.dir), java: javaFor(s), backups: health.folderSize(path.join(DATA, 'backups', s.id)) }));
  json(res, 200, { servers, dataDisk: health.disk(DATA), javas: health.javas(), playit: await health.playitRunning(), minFreeGB: cfg.health.minFreeGB, platform: process.platform });
});

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('x-frame-options', 'DENY');
  try {
    if (url.pathname.startsWith('/api/')) {
      if (req.method !== 'GET' && req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) return json(res, 403, { error: 'Bad origin' });
      const open = ['/api/state', '/api/login', '/api/setup'].includes(url.pathname);
      if (!open && !authed(req)) return json(res, 401, { error: 'Please log in.' });
      for (const r of routes) { if (r.m !== req.method) continue; const m = url.pathname.match(r.re); if (m) return await r.fn(req, res, url, m.slice(1)); }
      return json(res, 404, { error: 'Not found' });
    }
    let f = path.join(PUB, path.normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '')); if (!f.startsWith(PUB)) f = PUB;
    if (!exists(f) || fs.statSync(f).isDirectory()) f = path.join(PUB, 'index.html');
    res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache' }); fs.createReadStream(f).pipe(res);
  } catch (e) { if (!res.headersSent) json(res, e.code === 404 ? 404 : 400, { error: e.message }); }
});
// Another program (usually an older copy of the console still running) has the port: say so
// plainly instead of crashing over and over.
server.on('error', e => {
  if (e.code !== 'EADDRINUSE') throw e;
  console.log(`\n  ⚠️  Port ${PORT} is already in use, so this Server Console ${VERSION} can't start.\n  Most likely another copy of the Server Console (maybe an older version) is still running.\n  Close its window, or end "node.exe" in Task Manager → Details, then start this one again.\n  Folder of this copy: ${ROOT}\n  (If the window then says it "crashed 4 times", ignore that line: it's only this.)\n`);
  runState.markClean(); process.exit(3);       // 3 = Start Server Console.bat stops trying and waits
});
server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n  Server Console ${VERSION} is running.\n  On this PC:   http://localhost:${PORT}`);
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) console.log(`  On your Wi-Fi/Tailscale: http://${a.address}:${PORT}`);
  console.log('\n  Keep this window open. Close it to stop the dashboard (it stops running servers too).\n');
});
let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return; shuttingDown = true;
  console.log('Stopping servers...'); for (const p of procs.values()) if (p.child && p.state === 'running') p.write('say Server Console closing, stopping the server.');
  await Promise.all([...procs.values()].filter(p => p.child).map(p => p.stop()));
  for (const p of procs.values()) { p.stats.everyoneLeft(); p.stats.save(); }
  winstats.close(); runState.markClean(); process.exit(0);
}
process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown); process.on('SIGHUP', shutdown);   // SIGHUP: the window was closed
