{
'use strict';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const app = $('#app');
const S = { servers: [], sys: null, cur: null, tab: 'overview', log: [], chat: [], hist: [], status: null, es: null, filter: 'all', hist2: [], cmdHist: [], cmdPos: -1, files: '.', wiz: null };
try { const saved = JSON.parse(localStorage.getItem('mcd-ui') || '{}'); S.cur = saved.cur || null; S.tab = saved.tab || 'overview'; } catch {}
const remember = () => { try { localStorage.setItem('mcd-ui', JSON.stringify({ cur: S.cur, tab: S.tab })); } catch {} };

async function api(method, url, data) {
  const r = await fetch(url, { method, headers: data ? { 'content-type': 'application/json' } : {}, body: data ? JSON.stringify(data) : undefined });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && !url.includes('/login')) { boot(); throw new Error('Please log in.'); }
  if (!r.ok) throw new Error(j.error || 'Request failed');
  return j;
}
let toastT;
function toast(msg, bad) { const t = $('#toast'); t.textContent = msg; t.className = 'on' + (bad ? ' bad' : ''); clearTimeout(toastT); toastT = setTimeout(() => t.className = '', 3200); }
const tryIt = fn => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message, true); } };

const fmtB = b => b == null ? '–' : b >= 1073741824 ? (b / 1073741824).toFixed(1) + ' GB' : (b / 1048576).toFixed(0) + ' MB';
const fmtDur = ms => { if (!ms || ms < 0) return '–'; const m = Math.floor(ms / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24); return d ? `${d}d ${h % 24}h` : h ? `${h}h ${m % 60}m` : `${m}m`; };
const fmtTime = t => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const fmtDate = t => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const cur = () => S.servers.find(s => s.id === S.cur);
const STATE_TXT = { running: 'Online', starting: 'Starting', stopping: 'Stopping', stopped: 'Offline', crashed: 'Crashed', sleeping: '💤 Sleeping' };
const PROBLEM_ICON = { loader: '🧩', dependency: '🔗', 'mod-load': '📦', collateral: '↪️', duplicate: '👯', ticking: '💥', memory: '🧠', java: '☕', port: '🔌', watchdog: '⏱️', unknown: '❓' };

// ---------------- boot & auth ----------------
async function boot() {
  if (S.es) { S.es.close(); S.es = null; }
  const st = await api('GET', '/api/state');
  if (!st.authed) return renderAuth(st.needsPassword);
  await Promise.all([loadServers(), loadArt()]);
  if (!S.servers.length) return renderWizard();
  if (!cur()) S.cur = S.servers[0].id;
  openServer(S.cur);
}
// ---------------- artwork ----------------
// Real game pictures when the console can find them (Minecraft's own files and the mods), else emoji.
async function loadArt() {
  try { S.art = await api('GET', '/api/art'); } catch { S.art = null; } S.artV = new Set((S.art && S.art.vanilla) || []);
  // block textures for the backgrounds (top bar, side bar, banner)
  for (const k of ['dirt', 'grass_side', 'grass_top', 'deepslate', 'planks', 'stone', 'cobble', 'bricks', 'obsidian', 'bookshelf'])
    document.documentElement.style.setProperty('--t-' + k, S.artV.has(k) ? `url(/api/art/v/${k})` : 'none');
  document.body.classList.toggle('has-art', S.artV.size > 0);
}
const ic = (key, emo, cls = '') => S.artV && S.artV.has(key) ? `<img class="px ${cls}" src="/api/art/v/${key}" alt="" aria-hidden="true" draggable="false">` : `<span class="emo ${cls}" aria-hidden="true">${emo}</span>`;
const headImg = (name, cls = '') => `<span class="head ${cls}" style="background:${hue(name)}" aria-hidden="true">${esc(String(name)[0].toUpperCase())}<img src="/api/head/${encodeURIComponent(name)}" alt="" loading="lazy" onerror="this.remove()"></span>`;
const artUrl = key => S.artV && S.artV.has(key) ? `/api/art/v/${key}` : null;
async function loadServers() { const j = await api('GET', '/api/servers'); S.servers = j.servers; S.sys = j.sys; }

function renderAuth(first) {
  app.innerHTML = `<div class="center"><form class="authbox stack" id="auth">
    <h1>${first ? 'Set up your Server Console' : 'Server Console'}</h1>
    <p class="mute">${first ? 'Choose a password. You will use it to open the dashboard from your phone or another computer.' : 'Enter your dashboard password.'}</p>
    <label>Password<input type="password" id="pw" autocomplete="${first ? 'new-password' : 'current-password'}" required minlength="6"></label>
    ${first ? '<label>Type it again<input type="password" id="pw2" autocomplete="new-password" required></label>' : ''}
    <button class="go" style="width:100%">${first ? 'Create password' : 'Log in'}</button>
  </form></div>`;
  $('#pw').focus();
  $('#auth').onsubmit = tryIt(async e => {
    e.preventDefault();
    if (first && $('#pw').value !== $('#pw2').value) throw new Error('The passwords do not match.');
    await api('POST', first ? '/api/setup' : '/api/login', { password: $('#pw').value }); boot();
  });
}

// ---------------- shell ----------------
const TABS = [['overview', 'Overview', 'compass', '🧭'], ['console', 'Console', 'written', '📜'], ['players', 'Players', 'name_tag', '🏷️'], ['chat', 'Chat', 'feather', '💬'], ['mods', 'Mods', 'star', '🧩'], ['backups', 'Backups', 'chest_minecart', '📦'],
  ['updates', 'Updates', 'experience', '✨'], ['health', 'Health & problems', 'totem', '❤️'], ['files', 'Files', 'bookshelf', '📚'], ['settings', 'Server settings', 'crafting', '⚙️']];
// the console's version, shown next to its name, with a badge when an update is ready
function verBadge() {
  const v = S.cv; if (!v) return '<span class="ver" id="ver"></span>';
  const up = v.available ? `<button class="sm upd" id="verup" title="See what's new and install it">🆕 ${esc(v.latest && v.latest !== v.version ? v.latest : 'Update')} ready</button>` : '';
  return `<span class="ver" id="ver" title="Server Console version">v${esc(v.version)}</span>${up}`;
}
async function loadVersion() {
  try { const c = await api('GET', '/api/console-update'); S.cv = { version: c.version, available: !!(c.last && c.last.available), latest: c.last && c.last.latest }; } catch { return; }
  const b = $('#verbox'); if (b) { b.innerHTML = verBadge(); $('#verup') && ($('#verup').onclick = () => renderGlobal()); }
}
function topBar() {
  return `<div class="top"><div class="logo"><i></i>Server Console<span id="verbox">${verBadge()}</span></div>
    ${S.servers.length ? `<label class="sr" style="display:contents"><select id="pick" aria-label="Choose server">${S.servers.map(s => `<option value="${esc(s.id)}" ${s.id === S.cur ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>` : ''}
    <button class="sm" id="addSrv">+ Add server</button><button class="sm" id="gset">Dashboard settings</button><button class="sm" id="logout">Log out</button></div>`;
}
function bindTop() {
  $('#pick') && ($('#pick').onchange = e => openServer(e.target.value));
  $('#addSrv').onclick = () => renderWizard();
  $('#gset').onclick = () => renderGlobal();
  $('#verup') && ($('#verup').onclick = () => renderGlobal());
  if (!S.cvAt || Date.now() - S.cvAt > 60000) { S.cvAt = Date.now(); loadVersion(); }
  $('#logout').onclick = tryIt(async () => { await api('POST', '/api/logout'); boot(); });
}
function openServer(id) {
  S.cur = id; remember(); S.log = []; S.chat = []; S.hist = []; S.status = null;
  if (S.es) S.es.close();
  renderShell();
  const es = new EventSource(`/api/servers/${id}/events`); S.es = es;
  es.onmessage = ev => {
    const m = JSON.parse(ev.data);
    // after a console update the page reloads itself so it matches the new version
    if ((m.type === 'init' || m.type === 'reload') && m.v) { if (S.pageVersion && S.pageVersion !== m.v) { toast(`Server Console updated to ${m.v}. Reloading…`); setTimeout(() => location.reload(), 1200); return; } S.pageVersion = m.v; }
    if (m.type === 'reload') { toast('The page was updated. Reloading…'); setTimeout(() => location.reload(), 1200); return; }
    if (m.type === 'pregen') { drawPregen(m.pregen); return; }
    if (m.type === 'chat') { S.chat.push(m.e); if (S.chat.length > 300) S.chat.shift(); appendChat(m.e); return; }
    if (m.type === 'init') { S.chat = m.chat || []; S.log = m.log; S.hist = m.hist; S.status = m.status; S.sys = m.sys; refresh(true); }
    else if (m.type === 'log') { S.log.push(m); if (S.log.length > 2000) S.log.shift(); appendLog(m); }
    else if (m.type === 'status') { S.status = m.status; refresh(); }
    else if (m.type === 'sample') { S.hist.push(m.pt); if (S.hist.length > 720) S.hist.shift(); S.status = m.status; S.sys = m.sys; refresh(); }
  };
  es.onerror = () => { if (es.readyState === 2) setTimeout(() => S.es === es && openServer(id), 3000); };
}
function renderShell() {
  const s = cur();
  app.innerHTML = `${topBar()}<div class="layout">
    <nav class="side" aria-label="Server sections">
      <div class="srvcard"><span class="srvicon">${ic('grass_side', '🟩')}</span><div class="grow"><b id="sname">${esc(s.name)}</b><div class="sub" id="ssub" title="${esc(s.dir)}">${esc(s.loader || 'Unknown loader')}</div></div></div>
      <div class="nav" role="tablist" aria-orientation="vertical">${TABS.map(([k, n, key, emo]) => `<button role="tab" data-tab="${k}" aria-selected="${S.tab === k}">${ic(key, emo)}<span>${n}</span></button>`).join('')}</div>
    </nav>
    <main id="main"></main>
    <aside class="panel" aria-label="Server controls">
      <div class="pcard status"><div class="pstate"><span id="stateic"></span><span class="pill" id="pill"><b></b><span>…</span></span></div><div id="ctl" class="ctl"></div></div>
      <div class="pcard"><h3>${ic('name_tag', '🏷️', 'h')}Online now</h3><div id="pplayers" class="pplayers"></div></div>
      <div class="pcard"><h3>${ic('redstone', '📈', 'h')}Performance</h3><div id="pstats"></div><button class="sm ghost" id="plag" style="margin-top:10px;width:100%">${ic('spyglass', '🔍')}Find lag</button></div>
      <div class="pcard"><h3>${ic('bell', '⚡', 'h')}Quick actions</h3><div class="qa">${QUICK.map((q, i) => `<button class="sm" data-q="${i}">${ic(q[2], q[3])}${q[0]}</button>`).join('')}</div>
        <form class="row" id="sayf" style="margin-top:10px"><input id="say" placeholder="Message to everyone" style="flex:1 1 120px"><button class="sm go">Say</button></form></div>
    </aside></div>`;
  $$('[data-q]').forEach(b => b.onclick = () => send(QUICK[b.dataset.q][1]));
  $('#plag').onclick = () => { S.tab = 'health'; remember(); $$('[data-tab]').forEach(x => x.setAttribute('aria-selected', x.dataset.tab === 'health')); renderTab(); setTimeout(() => $('#lagcard') && $('#lagcard').scrollIntoView({ behavior: 'smooth' }), 400); };
  $('#sayf').onsubmit = e => { e.preventDefault(); const v = $('#say').value.trim(); if (v) { send('say ' + v); $('#say').value = ''; } };
  bindTop();
  $$('[data-tab]').forEach(b => b.onclick = () => { S.tab = b.dataset.tab; remember(); $$('[data-tab]').forEach(x => x.setAttribute('aria-selected', x === b)); renderTab(); });
  renderTab();
}
function controls() {
  const st = S.status?.state || 'stopped', busy = S.status?.busy;
  const on = st === 'running' || st === 'starting';
  $('#pill').className = 'pill ' + st;
  $('#pill span').textContent = (STATE_TXT[st] || st) + (busy ? ` · ${busy}…` : '') + (st === 'running' && S.status.readyAt ? ` · up ${fmtDur(Date.now() - S.status.readyAt)}` : '');
  const html = st === 'sleeping'
    ? `<button class="go" data-act="start">${ic('bell', '⏰')}Wake up</button><button class="ghost" data-act="stop">${ic('barrier', '⏹')}Turn off</button>`
    : !on && st !== 'stopping'
    ? `<button class="go big" data-act="start">${ic('emerald', '▶')}Start server</button>`
    : `<button class="yel" data-act="restart" ${st !== 'running' ? 'disabled' : ''}>${ic('clock', '🔄')}Restart</button><button class="stop" data-act="stop" ${st === 'stopping' ? 'disabled' : ''}>${ic('redstone', '⏹')}Stop</button>${st === 'stopping' || st === 'starting' ? `<button class="ghost sm" data-act="kill">${ic('barrier', '✖')}Force close</button>` : ''}`;
  if ($('#ctl').dataset.h !== html) { $('#ctl').innerHTML = html; $('#ctl').dataset.h = html; $$('#ctl [data-act]').forEach(b => b.onclick = () => act(b.dataset.act)); }
  const sic = { running: ['emerald', '🟢'], starting: ['clock', '⏳'], stopping: ['clock', '⏳'], sleeping: ['bed', '💤'], crashed: ['tnt', '💥'] }[st] || ['redstone', '⭘'];
  const si = $('#stateic'); if (si && si.dataset.k !== st) { si.dataset.k = st; si.innerHTML = st === 'sleeping' ? '<span class="emo big">💤</span>' : ic(sic[0], sic[1], 'big'); }
  document.body.dataset.state = st;
  drawPanel();
}
// the right-hand column: who's online (with their faces) and the server's numbers
function drawPanel() {
  const st = S.status || {}, on = st.state === 'running', pp = $('#pplayers'), ps = $('#pstats'); if (!pp || !ps) return;
  const players = st.players || [];
  const ph = !on ? `<p class="empty">${st.state === 'sleeping' ? 'Sleeping. Joining wakes it up.' : 'Server is offline.'}</p>` : players.length ? players.map(n => `<div class="pl">${headImg(n)}<span>${esc(n)}</span></div>`).join('') : '<p class="empty">Nobody yet.</p>';
  if (pp.dataset.h !== ph) { pp.innerHTML = ph; pp.dataset.h = ph; }
  const tps = st.tps, max = st.ramMax ? st.ramMax * 1073741824 : null;
  const bar = (label, val, pct, cls) => `<div class="pst"><div class="row" style="justify-content:space-between"><span>${label}</span><b class="${cls || ''}">${val}</b></div><div class="meter"><i class="${cls || ''}" style="width:${Math.max(0, Math.min(100, pct || 0)).toFixed(0)}%"></i></div></div>`;
  const sh = (on ? [
    bar('Speed (TPS)', tps != null ? tps.toFixed(1) + ' / 20' : '…', tps != null ? tps * 5 : 0, tps == null ? '' : tps >= 18 ? 'ok' : tps >= 14 ? 'warnc' : 'badc'),
    bar('Memory', st.ram ? fmtB(st.ram) + (st.ramMax ? ` / ${st.ramMax} GB` : '') : '…', max && st.ram ? st.ram / max * 100 : 0, max && st.ram / max > .92 ? 'warnc' : ''),
    bar('CPU', st.cpu != null ? st.cpu.toFixed(0) + '%' : '…', st.cpu || 0)].join('') : '')
    + (S.sys ? bar('This PC: memory', `${fmtB(S.sys.used)} / ${fmtB(S.sys.total)}`, S.sys.used / S.sys.total * 100) : '');
  if (ps.dataset.h !== sh) { ps.innerHTML = sh; ps.dataset.h = sh; }
}
const act = tryIt(async a => {
  if (a === 'kill' && !await confirmDlg('Force close the server?', 'This closes it immediately without saving. Only use it if the server is stuck.', 'Force close', 'stop')) return;
  if (a === 'stop' && (S.status?.players || []).length && !await confirmDlg('Stop the server?', `${S.status.players.length} player(s) are online. They will be disconnected.`, 'Stop server', 'stop')) return;
  await api('POST', `/api/servers/${S.cur}/${a}`); toast({ start: 'Starting…', stop: 'Stopping…', restart: 'Restarting…', kill: 'Force closing…' }[a]);
});
let lastFull = 0;
function refresh(full) {
  if (!$('#pill')) return; controls();
  if (S.tab === 'overview') { updateTiles(); if (full) { const o = $('#mini'); if (o) fillLog(o); } }
  if (S.tab === 'players' && (full || Date.now() - lastFull > 1500)) { lastFull = Date.now(); renderOnline(); }
  if (S.tab === 'console' && full) fillLog($('#logbig'));
  if (S.tab === 'chat' && full) fillChat();
}
function renderTab() {
  const m = $('#main'); if (!m) return; document.body.classList.remove('fit');
  ({ overview: tabOverview, console: tabConsole, players: tabPlayers, chat: tabChat, mods: tabMods, backups: tabBackups, updates: tabUpdates, health: tabHealth, files: tabFiles, settings: tabSettings })[S.tab || 'overview'](m);
  controls();
}

// Upload the log (or the newest crash report) to mclo.gs and show the link to send
const shareLog = tryIt(async what => {
  if (!await confirmDlg(what === 'crash' ? 'Share the crash report?' : 'Share the server log?', 'It is uploaded to mclo.gs, the site the Minecraft community uses for help requests, and anyone with the link can read it. IP addresses and passwords are blanked out first.', 'Upload and get a link', 'go')) return;
  toast('Uploading…');
  const j = await api('POST', `/api/servers/${S.cur}/share-log`, { what });
  try { await navigator.clipboard.writeText(j.url); } catch {}
  prompt('Here is the link (already copied). Paste it in Discord or a help forum:', j.url);
});

// "This server doesn't have X: Install it" (Chunky, spark), from Modrinth
function installBox(mod, name) {
  return `<div class="callout" style="margin-top:4px"><b>${esc(name)} isn't installed on this server.</b><div class="mute" style="font-size:14px">The console can download the right version from Modrinth into the mods folder. It's server-side only: players don't need it.</div>
    <div class="row" style="margin-top:8px"><button class="sm go" data-install="${mod}">${ic('chest_minecart', '⬇️')}Install ${esc(name)}</button><span class="mute" style="font-size:13px" data-installst="${mod}"></span></div></div>`;
}
function bindInstall() {
  $$('[data-install]').forEach(b => b.onclick = tryIt(async () => {
    const mod = b.dataset.install, st = $(`[data-installst="${mod}"]`); b.disabled = true; st.textContent = 'Downloading…';
    try {
      const r = await api('POST', `/api/servers/${S.cur}/install-mod`, { mod });
      st.innerHTML = `✅ Installed ${esc(r.version)} for Minecraft ${esc(r.mc)}.${r.needsRestart ? ' <b>Restart the server</b> to load it.' : ' It loads the next time the server starts.'}`;
      if (r.needsRestart) st.insertAdjacentHTML('beforeend', ` <button class="sm yel" id="instrestart">Restart now</button>`);
      $('#instrestart') && ($('#instrestart').onclick = tryIt(async () => { if (!await confirmDlg('Restart the server?', 'Players get a warning, then the server restarts with the new mod.', 'Restart', 'go')) return; await api('POST', `/api/servers/${S.cur}/restart`); toast('Restarting…'); }));
    } catch (e) { b.disabled = false; st.textContent = ''; throw e; }
  }));
}

// ---------------- world pregeneration ----------------
const PG_SIZES = [[1000, '1,000 blocks (quick test)'], [2500, '2,500 blocks'], [5000, '5,000 blocks (recommended)'], [10000, '10,000 blocks'], [20000, '20,000 blocks (huge)']];
const pgChunks = r => Math.pow(Math.ceil(r * 2 / 16), 2);
async function drawPregen(live) {
  const o = $('#pgcard'); if (!o) return;
  let j = { pregen: live };
  if (live === undefined) { try { j = await api('GET', `/api/servers/${S.cur}/pregen`); } catch { return; } S.pgInfo = j; } else j = { ...(S.pgInfo || {}), pregen: live };
  const P = j.pregen, on = S.status?.state === 'running', active = P && ['starting', 'running', 'paused', 'interrupted'].includes(P.phase);
  let h = `<h3>${ic('map', '🗺️', 'h')}Pregenerate the world</h3>
    <p class="mute" style="margin:0">Generates the land around spawn ahead of time with <b>Chunky</b>, so exploring new areas doesn't lag the server. It uses a lot of CPU, so by default it pauses while anyone is playing and carries on when they've left, and after restarts.</p>`;
  if (active) {
    const pct = P.percent || 0, label = { starting: 'Starting…', running: 'Generating', paused: P.pausedByPlayers ? 'Paused: players are online' : 'Paused', interrupted: 'Waiting for the server to start' }[P.phase];
    h += `<div><div class="row" style="justify-content:space-between"><b>${esc(label)}</b><span class="mute">${pct.toFixed(1)}% · ${(P.chunks || 0).toLocaleString()} / ${P.total.toLocaleString()} chunks${P.eta && P.phase === 'running' ? ` · about ${esc(P.eta)} left` : ''}${P.rate && P.phase === 'running' ? ` · ${Math.round(P.rate)} chunks/s` : ''}</span></div>
      <div class="meter" style="height:12px;margin-top:6px"><i style="width:${Math.min(100, pct).toFixed(1)}%"></i></div>
      <p class="mute" style="font-size:13px;margin:6px 0 0">${P.radius.toLocaleString()} blocks around spawn in <code>${esc(P.world)}</code> · started ${esc(fmtDate(P.startedAt))} by ${esc(P.who)}</p></div>
      <div class="row">${P.phase === 'paused' ? `<button class="sm go" data-pg="continue">Continue now</button>` : `<button class="sm" data-pg="pause" ${P.phase !== 'running' ? 'disabled' : ''}>Pause</button>`}<button class="sm ghost" data-pg="cancel">Cancel</button></div>`;
  } else {
    if (P && P.phase === 'done') h += `<p style="margin:0">✅ <b>Done:</b> ${P.radius.toLocaleString()} blocks around spawn (${(P.chunks || 0).toLocaleString()} chunks${P.took ? `, ${esc(P.took)}` : ''}), ${esc(fmtDate(P.endedAt))}.</p>`;
    if (P && P.phase === 'failed') h += `<p class="badc" style="margin:0">⚠️ ${esc(P.error)}</p>`;
    if (P && P.phase === 'cancelled') h += `<p class="mute" style="margin:0">The last one was cancelled ${esc(fmtDate(P.endedAt))}.</p>`;
    h += `<div class="grid"><label>How far around spawn<select id="pgr">${PG_SIZES.map(([v, n]) => `<option value="${v}" ${v === 5000 ? 'selected' : ''}>${n}</option>`).join('')}</select><span class="hint" id="pghint"></span></label>
      <label>World<select id="pgw"><option value="minecraft:overworld">Overworld</option><option value="minecraft:the_nether">Nether</option><option value="minecraft:the_end">The End</option></select></label></div>
      <label class="chk"><input type="checkbox" id="pgp" checked>Pause while players are online (recommended)</label>
      <div class="row"><button class="go" id="pggo" ${on ? '' : 'disabled title="Start the server first"'}>${ic('map', '🗺️')}Start pregenerating</button>${on ? '' : '<span class="mute" style="font-size:13px">Start the server first.</span>'}</div>${j.hasChunky === false ? installBox('chunky', 'Chunky') : ''}`;
  }
  o.innerHTML = h;
  // modded servers generate about 20-60 chunks a second; a generated chunk takes about 8 KB on disk
  const dur = sec => sec < 3600 ? `${Math.max(1, Math.round(sec / 60))} min` : `${(sec / 3600).toFixed(sec < 36000 ? 1 : 0)} h`;
  const hint = () => { const r = +$('#pgr').value, c = pgChunks(r); $('#pghint').textContent = `About ${c.toLocaleString()} chunks: roughly ${dur(c / 60)}–${dur(c / 20)} of generating, and about ${(c * 8 / 1048576).toFixed(1)} GB of disk space.`; };
  if ($('#pgr')) { $('#pgr').onchange = hint; hint(); }
  $('#pggo') && ($('#pggo').onclick = tryIt(async () => {
    const r = +$('#pgr').value;
    if (!await confirmDlg(`Pregenerate ${r.toLocaleString()} blocks?`, `About ${pgChunks(r).toLocaleString()} chunks. The server stays up and can be played on; generating uses a lot of CPU while it runs.`, 'Start', 'go')) return;
    S.pgInfo = { ...(S.pgInfo || {}), ...(await api('POST', `/api/servers/${S.cur}/pregen`, { radius: r, world: $('#pgw').value, pauseForPlayers: $('#pgp').checked })) };
    toast('Pregeneration started'); drawPregen(S.pgInfo.pregen);
  }));
  bindInstall();
  $$('[data-pg]').forEach(b => b.onclick = tryIt(async () => {
    const a = b.dataset.pg; if (a === 'cancel' && !await confirmDlg('Cancel the pregeneration?', 'What is generated so far is kept; the rest is not generated. A cancelled run cannot be continued later, but you can start a new one.', 'Cancel it', 'stop')) return;
    drawPregen((await api('POST', `/api/servers/${S.cur}/pregen`, { action: a })).pregen);
  }));
}

// the lag profile's progress and result
async function drawSpark() {
  const o = $('#sparkst'); if (!o) return;
  let j; try { j = await api('GET', `/api/servers/${S.cur}/spark`); } catch { return; }
  const job = j.job, go = $('#sparkgo');
  if (go) go.disabled = !j.running || (job && job.phase === 'running');
  let h = '';
  if (!j.running) h = '<p class="mute" style="margin:0">Start the server to profile it.</p>';
  else if (!j.hasSpark && !(job && job.phase === 'done')) h = installBox('spark', 'spark');
  if (job && job.phase === 'running') { const left = Math.max(0, Math.ceil((job.startedAt + job.seconds * 1000 - Date.now()) / 1000)); h = `<p style="margin:0"><b>⏳ Watching the server…</b> ${left ? `${left} s left` : 'uploading the report'} <span class="mute">(started by ${esc(job.who)})</span></p><div class="meter"><i style="width:${Math.min(100, (Date.now() - job.startedAt) / (job.seconds * 10)).toFixed(0)}%"></i></div>`; clearTimeout(drawSpark.t); drawSpark.t = setTimeout(drawSpark, 2000); }
  else if (job && job.phase === 'done') h += `<p style="margin:0">✅ <b>Report ready</b> <span class="mute">(${esc(fmtDate(job.startedAt))}, ${job.seconds} s, ${esc(job.who)})</span>: <a href="${esc(job.url)}" target="_blank" rel="noopener">${esc(job.url)}</a></p><p class="mute" style="font-size:13px;margin:4px 0 0">Open it and look at the biggest entries at the top. Also posted in your Discord alerts.</p>`;
  else if (job && job.phase === 'failed') h += `<p class="badc" style="margin:0">⚠️ ${esc(job.error)}</p>`;
  o.innerHTML = h; bindInstall();
}

// ---------------- chat ----------------
// What players say in game, with their faces; messages typed here show in game as [Console].
function chatHtml(e) {
  const t = `<span class="ct">${esc(fmtTime(e.t))}</span>`;
  if (e.kind === 'join' || e.kind === 'leave') return `<div class="cm sys">${t}${headImg(e.name)}<span><b>${esc(e.name)}</b> ${e.kind === 'join' ? 'joined the game' : 'left the game'}</span></div>`;
  if (e.kind === 'server') return `<div class="cm srv">${t}<span class="cn">[Server]</span><span>${esc(e.text)}</span></div>`;
  if (e.kind === 'me') return `<div class="cm me">${t}<span class="cn">[${esc(e.name)}]</span><span>${esc(e.text)}</span></div>`;
  return `<div class="cm">${t}${headImg(e.name)}<span><b class="cn">${esc(e.name)}</b> ${esc(e.text)}</span></div>`;
}
function fillChat() {
  const o = $('#chatlog'); if (!o) return;
  o.innerHTML = (S.chat || []).map(chatHtml).join('') || '<p class="empty">No chat yet. Messages players type in game show up here.</p>';
  o.scrollTop = o.scrollHeight;
}
function appendChat(e) {
  const o = $('#chatlog'); if (!o) return;
  const stick = o.scrollHeight - o.scrollTop - o.clientHeight < 60;
  if (o.querySelector('.empty')) o.innerHTML = '';
  o.insertAdjacentHTML('beforeend', chatHtml(e)); while (o.childElementCount > 300) o.firstChild.remove();
  if (stick) o.scrollTop = o.scrollHeight;
}
function tabChat(m) {
  m.innerHTML = `<div class="head2"><h2>${ic('feather', '💬', 'h')}In-game chat</h2><span class="mute" style="font-size:13px">Since the console started</span></div>
    <div class="card chatbox"><div id="chatlog" class="chatlog" aria-live="polite"></div>
    <form class="row" id="chatf"><input id="chatin" placeholder="Message everyone in the game" maxlength="256" autocomplete="off" style="flex:1 1 200px"><button class="go">Send</button></form></div>
    <p class="mute" style="font-size:13px;margin-top:8px">Your messages show in game as <b style="color:#c9952b">[Console]</b>. Players' chat also stays in the Console tab.</p>`;
  fillChat(); fitChat();
  $('#chatf').onsubmit = tryIt(async e => { e.preventDefault(); const v = $('#chatin').value.trim(); if (!v) return; await api('POST', `/api/servers/${S.cur}/chat`, { text: v }); $('#chatin').value = ''; $('#chatin').focus(); });
}
// the chat fills the window like the console does
function fitChat() {
  const o = $('#chatlog'); if (!o) return; o.style.height = '300px';
  const main = o.closest('main') || document.body, extra = main.getBoundingClientRect().bottom + window.scrollY - window.innerHeight;
  o.style.height = Math.max(240, 300 - extra - 8) + 'px'; o.scrollTop = o.scrollHeight;
}
addEventListener('resize', () => { if (S.tab === 'chat') fitChat(); });

// ---------------- mods ----------------
// Every mod with its own logo and a few of its items, read from the mod files. Switch mods off/on.
async function tabMods(m) {
  m.innerHTML = `<div class="head2"><h2>${ic('star', '🧩', 'h')}Mods</h2><span class="mute" id="mcount">Loading…</span></div>
    <div class="row" style="margin:6px 0 14px"><input id="mfind" placeholder="Search mods" style="flex:1 1 220px"><label class="chk" style="margin:0"><input type="checkbox" id="moff">Only switched off</label></div>
    <div class="modgrid" id="mgrid"><p class="empty">Reading your mod files…</p></div>`;
  let j; try { j = await api('GET', `/api/servers/${S.cur}/mods`); } catch (e) { $('#mgrid').innerHTML = `<p class="empty">${esc(e.message)}</p>`; return; }
  if (S.tab !== 'mods') return;
  const pic = (f, n) => `/api/servers/${S.cur}/mods/pic?f=${encodeURIComponent(f)}&n=${n}`;
  const draw = () => {
    const q = $('#mfind').value.trim().toLowerCase(), only = $('#moff').checked;
    const list = j.mods.filter(x => (!q || `${x.name} ${x.id} ${x.file}`.toLowerCase().includes(q)) && (!only || !x.enabled));
    const off = j.mods.filter(x => !x.enabled).length;
    $('#mcount').textContent = `${j.mods.length} mod${j.mods.length === 1 ? '' : 's'}${off ? ` · ${off} switched off` : ''}${q || only ? ` · showing ${list.length}` : ''}`;
    $('#mgrid').innerHTML = list.slice(0, 400).map(x => `<div class="mod ${x.enabled ? '' : 'off'}">
      <div class="mlogo">${x.logo ? `<img src="${pic(x.file, -1)}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'mfall',textContent:'${esc(x.name[0] || '?').replace(/'/g, '')}'}))">` : x.pics ? `<img class="px" src="${pic(x.file, 0)}" alt="" loading="lazy">` : `<span class="mfall">${esc((x.name || '?')[0])}</span>`}</div>
      <div class="mbody"><b title="${esc(x.file)}">${esc(x.name)}</b><div class="mute" style="font-size:12px">${esc(x.version || '')}${x.authors ? ` · ${esc(String(x.authors).slice(0, 40))}` : ''}</div>
        <div class="mpics">${Array.from({ length: Math.min(x.pics, 6) }, (_, i) => `<img class="px" src="${pic(x.file, i)}" alt="" loading="lazy" onerror="this.remove()">`).join('')}</div></div>
      <button class="sm ${x.enabled ? 'ghost' : 'go'}" data-mod="${esc(x.file)}" data-on="${x.enabled ? 1 : 0}" ${j.running ? 'disabled title="Stop the server to switch mods on or off"' : ''}>${x.enabled ? 'Switch off' : 'Switch on'}</button></div>`).join('') || '<p class="empty">No mods match.</p>';
    $$('[data-mod]').forEach(b => b.onclick = tryIt(async () => {
      const on = b.dataset.on === '1';
      if (on && !await confirmDlg(`Switch off ${b.dataset.mod}?`, 'It is moved to the mods-disabled folder, so you can switch it back on any time. Other mods that need it may stop the server from starting.', 'Switch off', 'stop')) return;
      await api('POST', `/api/servers/${S.cur}/${on ? 'disable' : 'enable'}-mod`, { file: b.dataset.mod });
      toast(on ? 'Switched off' : 'Switched on'); tabMods(m);
    }));
  };
  $('#mfind').oninput = draw; $('#moff').onchange = draw; draw();
  if (j.running) $('#mcount').insertAdjacentHTML('afterend', '<span class="mute" style="font-size:13px">Stop the server to switch mods on or off.</span>');
}

// ---------------- overview ----------------
function tabOverview(m) {
  m.innerHTML = `${bannerHtml()}<div id="crashban"></div><div class="tiles" id="tiles">${['players', 'tps', 'ram', 'cpu'].map(k => `<div class="tile" data-k="${k}"><div class="k"></div><div class="v"></div><div class="d"></div><svg aria-hidden="true"></svg><div class="tip"></div></div>`).join('')}</div>
  <p class="mute" style="font-size:13px;margin:6px 2px 18px">Charts show the last hour. Hover or tap a chart to read a value.</p>
  <div class="two"><div><div class="head2"><h2>Live console</h2><button class="sm ghost" data-goto="console">Full console</button></div>${termHtml('mini', 'small')}</div>
  <div class="stack"><div class="card"><h3>${ic('furnace', '🖥️', 'h')}This computer</h3><div id="sys"></div></div>
    <div class="card"><h3>${ic('map', '🗺️', 'h')}Join</h3><p style="margin:0">${esc(cur().address || S.joinAddr || 'Set the join address in Dashboard settings → Discord.')}</p></div></div></div>`;
  fillBanner();
  bindTerm('mini'); fillLog($('#mini')); crashBanner();
  $$('[data-goto]').forEach(b => b.onclick = () => $(`[data-tab=${b.dataset.goto}]`).click());
  $$('.tile svg').forEach(svg => { svg.onpointermove = e => tipAt(svg, e); svg.onpointerleave = () => svg.nextElementSibling.style.display = 'none'; });
  updateTiles();
}
const QUICK = [['Save world', 'save-all', 'book', '💾'], ['Make it day', 'time set day', 'clock', '☀️'], ['Clear weather', 'weather clear', 'water', '🌤️'], ['Who is online', 'list', 'spyglass', '🔭'], ['Clear dropped items', 'kill @e[type=item]', 'lava', '🧹']];
const SERIES = { players: 'players', tps: 'tps', ram: 'ram', cpu: 'cpu' };
// The overview banner: the server's name over a strip of grass and dirt, with items from its mods
function bannerHtml() {
  const s = cur();
  return `<div class="banner-mc"><div class="bn-items" id="bnitems"></div><div class="bn-text"><h1>${esc(s.name)}</h1><div>${esc(s.loader || '')}</div></div></div>`;
}
async function fillBanner() {
  const box = $('#bnitems'); if (!box) return;
  let pics = [];
  try { const j = await api('GET', `/api/servers/${S.cur}/mods`); for (const m of j.mods) for (let i = 0; i < Math.min(m.pics, 2); i++) pics.push(`/api/servers/${S.cur}/mods/pic?f=${encodeURIComponent(m.file)}&n=${i}`); S.modsCache = j; } catch {}
  for (const k of ['diamond', 'emerald', 'pickaxe', 'apple', 'pearl', 'redstone', 'gold', 'star', 'torch', 'bread', 'sword', 'clock']) { const u = artUrl(k); if (u) pics.push(u); }
  pics = pics.sort(() => Math.random() - .5).slice(0, 14); if (!$('#bnitems')) return;
  box.innerHTML = pics.map((u, i) => `<img class="px" src="${u}" alt="" aria-hidden="true" onerror="this.remove()" style="left:${(30 + i * 4.8 + Math.random() * 2).toFixed(1)}%;top:${(6 + Math.random() * 30).toFixed(0)}%;--r:${(Math.random() * 30 - 15).toFixed(0)}deg;--d:${(i * 0.37).toFixed(2)}s">`).join('');
}
function crashBanner() {
  const b = $('#crashban'); if (!b) return; const c = S.status?.crash;
  const html = c ? `<div class="card banner bad"><div class="grow"><b>The server crashed ${esc(fmtDate(c.at))}</b><div>${esc(c.summary || 'No known cause found. See Health & problems.')}</div></div><button class="sm" data-goto="health">See why and fix</button></div>` : '';
  if (b.dataset.h !== html) { b.innerHTML = html; b.dataset.h = html; $$('#crashban [data-goto]').forEach(x => x.onclick = () => $(`[data-tab=${x.dataset.goto}]`).click()); }
}
function updateTiles() { crashBanner();
  const st = S.status || {}, on = st.state === 'running', H = S.hist;
  const set = (k, label, v, d, cls = '') => { const t = $(`.tile[data-k=${k}]`); if (!t) return; t.querySelector('.k').textContent = label; t.querySelector('.v').innerHTML = v; t.querySelector('.v').className = 'v ' + cls; t.querySelector('.d').textContent = d; draw(t.querySelector('svg'), k); };
  const p = st.players || [];
  set('players', 'Players online', on ? `${p.length}${st.maxPlayers ? `<small> / ${st.maxPlayers}</small>` : ''}` : '–', on ? (p.slice(0, 4).join(', ') + (p.length > 4 ? ` +${p.length - 4}` : '') || 'Nobody yet') : 'Server is offline');
  const tps = st.tps;
  set('tps', 'Server speed (TPS)', tps != null ? `${tps.toFixed(1)}<small> / 20</small>` : '–', tps == null ? (on ? 'Measuring…' : 'Server is offline') : tps >= 18 ? `Smooth${st.mspt ? ` · ${st.mspt.toFixed(0)} ms per tick` : ''}` : tps >= 14 ? 'Some lag' : 'Heavy lag', tps == null ? '' : tps >= 18 ? 'ok' : tps >= 14 ? 'warnc' : 'badc');
  const max = st.ramMax ? st.ramMax * 1073741824 : null;
  set('ram', 'Server memory', st.ram ? (st.ram < 1073741824 ? `${Math.round(st.ram / 1048576)}<small> MB${max ? ` / ${st.ramMax} GB` : ''}</small>` : `${(st.ram / 1073741824).toFixed(1)}<small> GB${max ? ` / ${st.ramMax} GB` : ''}</small>`) : '–', st.ram ? (max ? `${Math.round(st.ram / max * 100)}% of what it is allowed` : '') : (on || st.state === 'starting' ? 'Measuring…' : 'Server is offline'), max && st.ram / max > .92 ? 'warnc' : '');
  set('cpu', 'Server CPU', st.cpu != null ? `${st.cpu < 10 ? st.cpu.toFixed(1) : st.cpu.toFixed(0)}<small>%</small>` : '–', st.cpu != null ? `of all ${S.sys?.cores || ''} cores` : (on ? 'Measuring…' : 'Server is offline'));
  const sys = $('#sys'); if (sys && S.sys) {
    const mem = S.sys.used / S.sys.total;
    sys.innerHTML = `<div class="row" style="justify-content:space-between"><span>Memory in use</span><b>${fmtB(S.sys.used)} of ${fmtB(S.sys.total)}</b></div><div class="meter"><i style="width:${(mem * 100).toFixed(0)}%"></i></div>
      <div class="row" style="justify-content:space-between;margin-top:12px"><span>CPU in use</span><b>${S.sys.cpu != null ? S.sys.cpu.toFixed(0) + '%' : '–'}</b></div><div class="meter"><i style="width:${(S.sys.cpu || 0).toFixed(0)}%"></i></div>
      ${mem > .9 ? '<p class="warnc" style="margin-top:10px">This computer is almost out of memory. Close other programs or lower the server memory.</p>' : ''}`;
  }
}
function series(k) {
  const now = Date.now(); return S.hist.filter(p => now - p.t < 3600000).map(p => ({ t: p.t, v: k === 'ram' ? (p.ram != null ? p.ram / 1073741824 : null) : p[k] }));
}
function draw(svg, k) {
  const pts = series(k), W = svg.clientWidth || 240, H = 64; svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const vals = pts.filter(p => p.v != null);
  if (vals.length < 2) { svg.innerHTML = `<line x1="0" x2="${W}" y1="${H - 1}" y2="${H - 1}" stroke="var(--line)" stroke-width="1"/>`; svg._pts = null; return; }
  const t0 = Date.now() - 3600000, x = t => (t - t0) / 3600000 * W;
  const maxV = k === 'tps' ? 20 : k === 'cpu' ? 100 : k === 'ram' ? Math.max(S.status?.ramMax || 0, ...vals.map(p => p.v)) || 1 : Math.max(4, ...vals.map(p => p.v));
  const y = v => H - 3 - (v / maxV) * (H - 8);
  let d = '', pen = false; for (const p of pts) { if (p.v == null) { pen = false; continue; } d += (pen ? 'L' : 'M') + x(p.t).toFixed(1) + ',' + y(p.v).toFixed(1); pen = true; }
  const first = vals[0], last = vals[vals.length - 1];
  const area = `M${x(first.t).toFixed(1)},${H} ` + d.replace(/^M/, 'L') + ` L${x(last.t).toFixed(1)},${H}Z`;
  svg.innerHTML = `<line x1="0" x2="${W}" y1="${H - 1}" y2="${H - 1}" stroke="var(--line)" stroke-width="1"/>
    ${k === 'tps' ? `<line x1="0" x2="${W}" y1="${y(18)}" y2="${y(18)}" stroke="var(--line)" stroke-dasharray="3 4"/>` : ''}
    <path d="${area}" fill="var(--series)" opacity=".12"/><path d="${d}" fill="none" stroke="var(--series)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${x(last.t)}" cy="${y(last.v)}" r="4" fill="var(--series)" stroke="var(--card)" stroke-width="2"/><g class="hov"></g>`;
  svg._pts = { vals, x, y, k };
}
function tipAt(svg, e) {
  const d = svg._pts, tip = svg.nextElementSibling; if (!d) return;
  const r = svg.getBoundingClientRect(), mx = e.clientX - r.left;
  let best = d.vals[0]; for (const p of d.vals) if (Math.abs(d.x(p.t) - mx) < Math.abs(d.x(best.t) - mx)) best = p;
  const fmt = { players: v => `${v} player${v === 1 ? '' : 's'}`, tps: v => `${v.toFixed(1)} TPS`, ram: v => `${v.toFixed(1)} GB`, cpu: v => `${v.toFixed(0)}% CPU` }[d.k];
  svg.querySelector('.hov').innerHTML = `<line x1="${d.x(best.t)}" x2="${d.x(best.t)}" y1="0" y2="64" stroke="var(--mute)" stroke-width="1"/><circle cx="${d.x(best.t)}" cy="${d.y(best.v)}" r="5" fill="var(--series)" stroke="var(--card)" stroke-width="2"/>`;
  tip.style.display = 'block'; tip.textContent = `${fmtTime(best.t)} · ${fmt(best.v)}`;
  tip.style.left = Math.max(50, Math.min(r.width - 50, d.x(best.t)) + 16) + 'px'; tip.style.top = (svg.offsetTop + d.y(best.v)) + 'px';
}

// ---------------- console ----------------
const termHtml = (id, size) => `<div class="term ${size}"><div class="out" id="${id}" role="log" aria-live="off"></div><form data-term="${id}"><input placeholder="Type a command, e.g. op YourName" autocomplete="off" spellcheck="false" aria-label="Command"><button class="go sm">Send</button></form></div>`;
function lineClass(e) {
  if (e.kind === 'cmd') return 'cmd'; if (e.kind === 'info') return 'info';
  if (e.kind === 'err' || /\/(ERROR|FATAL)\]|Exception|\bERROR\b/.test(e.line)) return 'err';
  if (/\/WARN\]/.test(e.line)) return 'warn';
  if (/\]: <[^>]+>|joined the game|left the game/.test(e.line)) return 'chat';
  return '';
}
const passes = e => { const c = lineClass(e); return S.filter === 'all' || (S.filter === 'chat' && (c === 'chat' || c === 'cmd')) || (S.filter === 'problems' && (c === 'err' || c === 'warn')) || (S.filter === 'dash' && c === 'info'); };
const lineHtml = e => `<div class="${lineClass(e)}">${esc(e.line)}</div>`;
function fillLog(o) { if (!o) return; const items = S.log.filter(passes).slice(o.id === 'mini' ? -120 : -1500); o.innerHTML = items.map(lineHtml).join('') || '<div class="info">No output yet. Start the server to see its console here.</div>'; o.scrollTop = o.scrollHeight; }
function appendLog(e) {
  for (const id of ['mini', 'logbig']) {
    const o = document.getElementById(id); if (!o || !passes(e)) continue;
    const stick = o.scrollHeight - o.scrollTop - o.clientHeight < 60;
    if (o.firstChild && o.firstChild.textContent.startsWith('No output yet')) o.innerHTML = '';
    o.insertAdjacentHTML('beforeend', lineHtml(e)); while (o.childElementCount > (id === 'mini' ? 150 : 1600)) o.firstChild.remove();
    if (stick) o.scrollTop = o.scrollHeight;
  }
}
const send = tryIt(async cmd => { await api('POST', `/api/servers/${S.cur}/command`, { cmd }); });
function bindTerm(id) {
  const f = $(`[data-term=${id}]`), inp = f.querySelector('input');
  f.onsubmit = e => { e.preventDefault(); const v = inp.value.trim(); if (!v) return; S.cmdHist.push(v); S.cmdPos = S.cmdHist.length; inp.value = ''; send(v); };
  inp.onkeydown = e => { if (e.key === 'ArrowUp' && S.cmdPos > 0) { inp.value = S.cmdHist[--S.cmdPos]; e.preventDefault(); } else if (e.key === 'ArrowDown') { S.cmdPos = Math.min(S.cmdHist.length, S.cmdPos + 1); inp.value = S.cmdHist[S.cmdPos] || ''; } };
}
// Make the big console fill the rest of the window, so the page itself doesn't scroll
function fitTerm() {
  const out = $('#logbig'); if (!out) return;
  document.body.classList.add('fit');                       // trims the space under the page on this tab
  out.style.height = '300px';
  const main = out.closest('main') || document.body;
  const extra = main.getBoundingClientRect().bottom + window.scrollY - window.innerHeight;   // how much too tall (or short) the page is
  out.style.height = Math.max(220, 300 - extra) + 'px';
}
addEventListener('resize', () => { if (S.tab === 'console') fitTerm(); else document.body.classList.remove('fit'); });
function tabConsole(m) {
  const F = [['all', 'Everything'], ['chat', 'Chat & commands'], ['problems', 'Warnings & errors'], ['dash', 'Dashboard messages']];
  m.innerHTML = `<div class="head2"><div class="filters">${F.map(([k, n]) => `<button class="sm ${S.filter === k ? 'go' : 'ghost'}" data-f="${k}">${n}</button>`).join('')}</div><div class="row"><button class="sm ghost" id="shareLog" title="Upload the log to mclo.gs and get a link to send for help">${ic('paper', '🔗')}Share log</button><button class="sm ghost" id="copyLog">Copy log</button></div></div>${termHtml('logbig', 'big')}
  <div class="row" style="margin-top:8px;justify-content:space-between;flex-wrap:nowrap"><p class="mute" style="font-size:13px;margin:0">Scroll the log with your mouse wheel; it stays put while you read and follows new lines again when you scroll back to the bottom. Up and down arrows bring back earlier commands.</p><button class="sm ghost" id="toEnd" hidden>↓ Jump to newest</button></div>`;
  bindTerm('logbig'); fillLog($('#logbig'));
  window.scrollTo(0, 0); fitTerm();
  const out = $('#logbig'), toEnd = $('#toEnd'); out.scrollTop = out.scrollHeight;
  const showEnd = on => { toEnd.style.visibility = on ? 'visible' : 'hidden'; };
  showEnd(false); toEnd.hidden = false;
  out.onscroll = () => showEnd(out.scrollHeight - out.scrollTop - out.clientHeight >= 60);
  toEnd.onclick = () => { out.scrollTop = out.scrollHeight; showEnd(false); };
  $$('[data-f]').forEach(b => b.onclick = () => { S.filter = b.dataset.f; tabConsole(m); });
  $('#shareLog').onclick = () => shareLog('latest');
  $('#copyLog').onclick = tryIt(async () => { await navigator.clipboard.writeText(S.log.filter(passes).map(e => e.line).join('\n')); toast('Log copied'); });
}

// ---------------- players ----------------
const hue = n => { let h = 0; for (const c of n) h = (h * 31 + c.charCodeAt(0)) % 360; return `hsl(${h} 45% 38%)`; };
function tabPlayers(m) {
  m.innerHTML = `<div class="two"><div class="card"><div class="head2"><h2>Online now</h2><span class="mute" id="pcount"></span></div><div class="list" id="online"></div></div>
  <div class="stack"><div class="card"><h3>Manage a player</h3><label>Minecraft username<input id="pname" autocomplete="off" placeholder="Username"></label>
    <div class="row" style="margin-top:10px">${PACT.map((a, i) => `<button class="sm ${a[2] || ''}" data-pa="${i}">${a[0]}</button>`).join('')}</div>
    <p class="mute" style="font-size:13px;margin-top:8px">Whitelist changes only matter if the whitelist is turned on in Server settings.</p></div>
    <div class="card"><h3>Lists</h3><div class="row"><button class="sm" data-cmd="banlist">Show bans</button><button class="sm" data-cmd="whitelist on">Whitelist on</button><button class="sm" data-cmd="whitelist off">Whitelist off</button></div><p class="mute" style="font-size:13px;margin-top:8px">Results show in the Console tab.</p></div></div></div>
  <div class="two" style="margin-top:18px"><div class="card"><div class="head2"><h2>Sign-up requests</h2><span class="mute" id="sucount"></span></div><div id="sumode" class="mute" style="font-size:14px"></div><div class="list" id="sulist"><p class="empty">Loading…</p></div></div>
    <div class="card"><div class="head2"><h2>Whitelist</h2><span id="wlstate"></span></div>
      <form class="row" id="wladd"><input id="wlname" placeholder="Minecraft name" autocomplete="off" style="flex:1 1 180px"><button class="sm go">Add</button></form>
      <div class="list" id="wllist" style="margin-top:8px"><p class="empty">Loading…</p></div></div></div>`;
  loadSignups(); loadWhitelist();
  $('#wladd').onsubmit = tryIt(async e => { e.preventDefault(); const n = $('#wlname').value.trim(); if (!n) return; const r = await api('POST', `/api/servers/${S.cur}/whitelist`, { name: n }); $('#wlname').value = ''; toast(r.result === 'already' ? `${r.name} is already on the whitelist` : `Added ${r.name}`); drawWl(r); });
  $$('[data-pa]').forEach(b => b.onclick = () => { const n = $('#pname').value.trim(); if (!/^\w{2,16}$/.test(n)) return toast('Type a valid username first.', true); playerAct(PACT[b.dataset.pa], n); });
  $$('[data-cmd]').forEach(b => b.onclick = () => send(b.dataset.cmd));
  renderOnline();
}
const loadWhitelist = tryIt(async () => drawWl(await api('GET', `/api/servers/${S.cur}/whitelist`)));
function drawWl(w) {
  const o = $('#wllist'); if (!o) return;
  $('#wlstate').innerHTML = w.enabled ? '<span class="ok" style="font-size:14px;font-weight:700">On</span>' : '<span class="warnc" style="font-size:14px;font-weight:700">Off: anyone can join</span>';
  const l = [...w.list].sort((a, b) => a.name.localeCompare(b.name));
  o.innerHTML = l.length ? l.map(e => `<div>${headImg(e.name, 'lg')}<b class="grow">${esc(e.name)}</b><button class="sm ghost" data-wlrm="${esc(e.name)}">Remove</button></div>`).join('') : '<p class="empty">Nobody on the whitelist yet.</p>';
  $$('[data-wlrm]').forEach(b => b.onclick = tryIt(async () => { if (!await confirmDlg(`Remove ${b.dataset.wlrm}?`, `${b.dataset.wlrm} won't be able to join this server while the whitelist is on.`, 'Remove', 'stop')) return; drawWl({ ...w, ...(await api('DELETE', `/api/servers/${S.cur}/whitelist?name=${encodeURIComponent(b.dataset.wlrm)}`)) }); toast('Removed'); }));
}
const loadSignups = tryIt(async () => drawSignups(await api('GET', '/api/signups')));
function drawSignups(j) {
  const o = $('#sulist'); if (!o) return;
  const pend = j.list.filter(x => x.status === 'pending'), done = j.list.filter(x => x.status !== 'pending').slice(0, 15);
  $('#sucount').textContent = pend.length ? `${pend.length} waiting` : '';
  $('#sumode').innerHTML = j.mode === 'off' ? 'Sign-ups are <b>off</b>. Turn them on in Dashboard settings → Discord bot.' : `Players type <code>/signup their-minecraft-name</code> in Discord. ${j.mode === 'auto' ? 'They get in <b>automatically</b>.' : 'You approve each one here or with <code>/whitelist requests</code>.'}${j.botOnline ? '' : ' <span class="warnc">The Discord bot is not online.</span>'}`;
  const row = (x, act) => `<div>${headImg(x.mcName, 'lg')}<span class="grow"><b>${esc(x.mcName)}</b><div class="mute" style="font-size:13px">Discord: ${esc(x.discordName)} · ${esc(fmtDate(x.at))}${x.decidedBy ? ` · ${esc(x.status)} by ${esc(x.decidedBy)}` : ''}</div></span>${act}</div>`;
  o.innerHTML = (pend.length ? pend.map(x => row(x, `<button class="sm go" data-su="approve:${esc(x.id)}">Approve</button><button class="sm ghost" data-su="deny:${esc(x.id)}">Deny</button>`)).join('') : '<p class="empty">No requests waiting.</p>')
    + (done.length ? `<h3 style="margin-top:14px">Recent</h3>${done.map(x => row(x, `<span class="${x.status === 'approved' ? 'ok' : 'badc'}" style="font-size:13px;font-weight:700">${esc(x.status)}</span>`)).join('')}` : '');
  $$('[data-su]').forEach(b => b.onclick = tryIt(async () => { const [what, id] = b.dataset.su.split(':'); b.disabled = true; drawSignups({ ...j, list: (await api('POST', `/api/signups/${id}/${what}`)).list }); toast(what === 'approve' ? 'Approved. They were added to the whitelist and sent a DM.' : 'Denied'); loadWhitelist(); }));
}
const PACT = [['Make admin (op)', 'op %'], ['Remove admin', 'deop %'], ['Add to whitelist', 'whitelist add %'], ['Remove from whitelist', 'whitelist remove %'], ['Kick', 'kick %', 'yel', true], ['Ban', 'ban %', 'stop', true], ['Unban', 'pardon %']];
const playerAct = tryIt(async (a, n) => {
  if (a[3] && !await confirmDlg(`${a[0]} ${n}?`, a[0] === 'Ban' ? `${n} won't be able to join until you unban them.` : `${n} will be disconnected.`, a[0], a[2])) return;
  await send(a[1].replace('%', n)); toast(`${a[0]}: ${n}`);
});
function renderOnline() {
  const o = $('#online'); if (!o) return; const st = S.status || {}, p = st.players || [];
  $('#pcount').textContent = st.state === 'running' ? `${p.length}${st.maxPlayers ? ' of ' + st.maxPlayers : ''}` : 'Server offline';
  o.innerHTML = p.length ? p.map(n => `<div>${headImg(n, 'lg')}<b class="grow">${esc(n)}</b>
    <button class="sm" data-pl="${esc(n)}" data-i="0">Op</button><button class="sm" data-pl="${esc(n)}" data-i="4">Kick</button><button class="sm" data-pl="${esc(n)}" data-i="5">Ban</button></div>`).join('')
    : `<p class="empty">${st.state === 'running' ? 'Nobody is online right now.' : 'Start the server to see who is playing.'}</p>`;
  $$('[data-pl]').forEach(b => b.onclick = () => playerAct(PACT[b.dataset.i], b.dataset.pl));
}

// ---------------- backups ----------------
async function tabBackups(m) {
  const s = cur(); m.innerHTML = `<div class="two"><div class="card"><div class="head2"><h2>Backups</h2><button class="go" id="mkb">Back up now</button></div><div class="list" id="blist"><p class="empty">Loading…</p></div></div>
  <form class="card stack" id="bset"><h3>Automatic backups</h3>
    <label>Back up every<select id="bev">${[[0, 'Never (manual only)'], [1, '1 hour'], [2, '2 hours'], [3, '3 hours'], [6, '6 hours'], [12, '12 hours'], [24, '24 hours']].map(([v, n]) => `<option value="${v}" ${(s.backup?.everyHours ?? 6) == v ? 'selected' : ''}>${n}</option>`).join('')}</select><span class="hint">Only while the server is running. The world keeps running during a backup.</span></label>
    <label class="chk"><input type="checkbox" id="bskip" ${s.backup?.skipIfIdle !== false ? 'checked' : ''}>Skip automatic backups when nobody has played since the last one</label>
    <div class="grid"><label>Keep the newest<input id="bkeep" type="number" min="1" max="500" value="${s.backup?.keep ?? 10}"><span class="hint">Normal backups (manual, automatic, daily).</span></label>
      <label>…and delete them after (days)<input id="bdays" type="number" min="0" max="3650" value="${s.backup?.keepDays ?? 0}"><span class="hint">0 = no age limit. The newest is always kept.</span></label>
      <label>Before-update backups to keep<input id="bupd" type="number" min="1" max="100" value="${s.backup?.keepUpdates ?? 5}"><span class="hint">Kept separately, so normal backups never push them out.</span></label></div>
    <label>Also copy each backup to (optional)<input id="bcopy" value="${esc(s.backup?.copyTo || '')}" placeholder="e.g. D:\\Minecraft backups, \\\\NAS\\backups, or a Google Drive / OneDrive folder"><span class="hint">A second copy somewhere else, in case this drive fails. Each copy is checked, and you're told in Discord if copying fails. <span id="bcopystat"></span></span></label>
    <button class="go">Save</button><p class="mute" style="font-size:13px">Backups are saved in the dashboard's <code>data\\backups</code> folder.</p></form></div>`;
  $('#mkb').onclick = tryIt(async () => { $('#mkb').disabled = true; toast('Backing up and checking… this can take a few minutes for big worlds.'); try { const j = await api('POST', `/api/servers/${S.cur}/backups`); toast(j.check && j.check.state === 'damaged' ? 'The backup is damaged: ' + j.check.detail : 'Backup saved and checked ✓', j.check && j.check.state === 'damaged'); } finally { if ($('#mkb')) $('#mkb').disabled = false; } loadBackups(); });
  $('#bset').onsubmit = tryIt(async e => { e.preventDefault(); await saveServer({ backup: { everyHours: +$('#bev').value, keep: +$('#bkeep').value, keepDays: +$('#bdays').value, keepUpdates: +$('#bupd').value, skipIfIdle: $('#bskip').checked, copyTo: $('#bcopy').value } }); toast('Backup settings saved'); });
  loadBackups();
}
function checkBadge(b) {
  const c = b.check; if (!c) return `<button class="sm ghost" data-chk="${esc(b.file)}" title="Not checked yet">Check</button>`;
  const [cls, txt] = c.state === 'ok' ? ['ok', '✅ Checked'] : c.state === 'warning' ? ['warnc', '⚠️ Check'] : ['badc', '⛔ Damaged'];
  return `<span class="${cls}" style="font-size:13px;font-weight:700" title="${esc(c.detail)}">${txt}</span>`;
}
const loadBackups = tryIt(async () => {
  const j = await api('GET', `/api/servers/${S.cur}/backups`), o = $('#blist'); if (!o) return;
  const cs = $('#bcopystat'), lc = j.lastCopy; if (cs) cs.innerHTML = lc ? (lc.ok ? `<span class="ok">Last copy ✓ ${esc(fmtDate(lc.at))}</span>` : `<span class="badc">Last copy failed ${esc(fmtDate(lc.at))}: ${esc(lc.error)}</span>`) : '';
  o.innerHTML = j.backups.length ? j.backups.map(b => `<div><div class="grow"><b>${fmtDate(b.time)}</b><div class="mute" style="font-size:13px">${esc(fmtB(b.size))} · ${/_scheduled/.test(b.file) ? 'automatic' : /_daily/.test(b.file) ? 'daily restart' : 'manual'}</div></div>
    ${checkBadge(b)}<a class="btn sm" href="/api/servers/${esc(S.cur)}/backup-file?file=${encodeURIComponent(b.file)}">Download</a><button class="sm yel" data-res="${esc(b.file)}">Restore</button><button class="sm ghost" data-del="${esc(b.file)}" aria-label="Delete backup">Delete</button></div>`).join('')
    : '<p class="empty">No backups yet. Click "Back up now" to make the first one.</p>';
  $$('[data-chk]').forEach(b => b.onclick = tryIt(async () => { b.disabled = true; b.textContent = 'Checking…'; const r = await api('POST', `/api/servers/${S.cur}/backups/check`, { file: b.dataset.chk }); toast(r.check.state === 'damaged' ? 'Damaged: ' + r.check.detail : 'Checked: ' + r.check.detail, r.check.state === 'damaged'); loadBackups(); }));
  $$('[data-res]').forEach(b => b.onclick = tryIt(async () => {
    if (S.status?.state !== 'stopped' && S.status?.state !== 'crashed') return toast('Stop the server first, then restore.', true);
    const bk = j.backups.find(x => x.file === b.dataset.res), dmg = bk.check && bk.check.state === 'damaged';
    if (!await confirmDlg(dmg ? 'Restore a DAMAGED backup?' : 'Restore this backup?', `${dmg ? `This backup failed its check (${bk.check.detail}). Restoring it may give you a broken world. ` : ''}The world goes back to how it was on ${fmtDate(bk.time)}. Your current world is kept in a separate folder, just in case.`, 'Restore', dmg ? 'stop' : 'yel')) return;
    await api('POST', `/api/servers/${S.cur}/restore`, { file: b.dataset.res }); toast('World restored. Start the server when ready.');
  }));
  $$('[data-del]').forEach(b => b.onclick = tryIt(async () => { if (!await confirmDlg('Delete this backup?', 'This cannot be undone.', 'Delete', 'stop')) return; await api('DELETE', `/api/servers/${S.cur}/backups?file=${encodeURIComponent(b.dataset.del)}`); loadBackups(); }));
});

// ---------------- pack updates ----------------
const UPD_BUSY = ['preparing', 'downloading', 'applying', 'starting', 'rollingback'];
let updTimer = null;
async function tabUpdates(m) {
  clearTimeout(updTimer);
  const v = await api('GET', `/api/servers/${S.cur}/updates`); if (S.tab !== 'updates' || !$('#main')) return;
  renderUpdates(m, v);
  if (UPD_BUSY.includes(v.upd.phase)) updTimer = setTimeout(() => S.tab === 'updates' && tabUpdates(m), 2000);
}
function renderUpdates(m, v) {
  const L = v.latest || {}, u = v.upd, pk = v.pack || {}, busy = UPD_BUSY.includes(u.phase), plan = u.plan;
  const src = `<form class="card stack" id="packf"><h2>This pack</h2><div class="grid">
      <label>Where it comes from<select id="psrc">${[['', 'Not set (no update checks)'], ['curseforge', 'CurseForge'], ['ftb', 'FTB (Feed the Beast)']].map(([k, n]) => `<option value="${k}" ${pk.source === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label>Pack<input id="pproj" value="${esc(pk.project || '')}" placeholder="all-the-mods-10"><span class="hint">CurseForge: the name in the pack's web address (all-the-mods-10) or its project number. FTB: the pack number (FTB Evolution 2 is 135).</span></label>
      <label>Installed version<input id="pinst" value="${esc(pk.installed || '')}" placeholder="${esc(v.installed || 'read from the MOTD')}"><span class="hint">Leave blank to read it from the MOTD, e.g. "All The Mods 10 - 8.8".</span></label></div>
      <div class="row"><button class="go">Save</button><button type="button" class="ghost" id="ucheck" ${pk.source ? '' : 'disabled'}>Check for updates now</button></div></form>`;
  const status = pk.source ? `<div class="card"><h2>Version</h2><div class="list">
      <div><span class="grow"><b>On this server</b></span><b>${esc(v.installed || 'unknown')}</b></div>
      <div><span class="grow"><b>Newest</b>${L.checkedAt ? `<div class="mute" style="font-size:13px">Checked ${esc(fmtDate(L.checkedAt))}</div>` : ''}</span>${L.version ? `<b class="${L.newer ? 'warnc' : 'ok'}">${esc(L.version)}${L.newer ? ' · new!' : ' ✓'}</b>` : '<span class="mute">not checked yet</span>'}</div></div>
      ${L.error ? `<p class="badc" style="margin-top:8px">${esc(L.error)}</p>` : ''}${L.page ? `<p style="margin-top:8px"><a href="${esc(L.page)}" target="_blank" rel="noopener">Open the pack's page</a></p>` : ''}</div>` : '';
  let main = '';
  if (busy || (u.log.length && ['failed', 'done', 'rolledback'].includes(u.phase))) {
    const title = { preparing: 'Preparing the update…', downloading: 'Downloading…', applying: 'Updating…', starting: 'Starting on the new version…', rollingback: 'Rolling back…', done: '✅ Update finished', failed: '⚠️ Update problem', rolledback: '↩️ Rolled back' }[u.phase];
    const pr = u.progress && u.phase === 'downloading' && u.progress.total ? `<div class="progress" style="margin:8px 0"><i style="width:${(u.progress.got / u.progress.total * 100).toFixed(0)}%"></i></div><p class="mute">${u.progress.unit === 'files' ? `${u.progress.got} of ${u.progress.total} files (${u.progress.reused} reused, ${u.progress.downloaded} downloaded)` : `${fmtB(u.progress.got)} of ${fmtB(u.progress.total)}`}</p>` : '';
    main += `<div class="card stack"><h2>${title}</h2>${pr}${u.error ? `<p class="badc"><b>${esc(u.error)}</b></p>` : ''}
      <div class="term small"><div class="out">${u.log.map(e => `<div class="info">${esc(fmtTime(e.t))}  ${esc(e.msg)}</div>`).join('')}</div></div>
      ${['failed', 'done'].includes(u.phase) && v.history.some(h => h.state === 'applied') ? `<div class="row"><label class="chk"><input type="checkbox" id="rbworld" ${u.phase === 'failed' ? 'checked' : ''}>Also put the world back to how it was before the update</label><button class="${u.phase === 'failed' ? 'yel' : 'ghost'}" id="rb">Roll back to ${esc(u.from || 'the old version')}</button></div>` : ''}</div>`;
  }
  if (u.phase === 'ready' && plan) {
    const mods = plan.mods, nf = plan.neoforge || {};
    main += `<form class="card stack" id="applyf"><h2>Ready: ${esc(v.installed || '?')} → ${esc(plan.version || 'new version')}</h2>
      <p class="mute">From <code>${esc(plan.zip)}</code>. Nothing on the server has changed yet.</p>
      <div class="list">
        <div><span class="grow">Folders replaced (the old ones are kept for rollback)</span><b>${esc(plan.replace.join(', ') || '–')}</b></div>
        ${plan.merge.length ? `<div><span class="grow">Merged (your own files kept)</span><b>${esc(plan.merge.join(', '))}</b></div>` : ''}
        <div><span class="grow">Your settings kept</span><b>server.properties, user_jvm_args.txt, whitelist, ops</b></div>
        <div><span class="grow">Mods</span><b>${mods.added.length} new · ${mods.updated.length} updated · ${mods.unchanged} unchanged</b></div>
        ${nf.to && nf.to !== nf.from ? `<div><span class="grow">NeoForge</span><b>${esc(nf.from || '?')} → ${esc(nf.to)} (installed on the first start)</b></div>` : ''}
        <div><span class="grow">MOTD version</span><b>${esc(plan.version || 'unchanged')}</b></div></div>
      ${mods.leftovers.length ? `<div><h3>Mods that aren't in the new pack</h3><p class="mute" style="font-size:14px">These will be removed. Tick the ones <b>you added yourself</b> (for example Chunky) to keep them. Your choice is remembered next time.</p>
        <div class="list">${mods.leftovers.map(l => `<div><label class="chk"><input type="checkbox" data-keep="${esc(l.file)}" ${l.keep ? 'checked' : ''}><span class="mono" style="font-size:14px">${esc(l.file)}</span></label></div>`).join('')}</div></div>` : ''}
      <details><summary style="cursor:pointer;font-weight:600;min-height:32px">Mod details</summary><div class="mono" style="font-size:13px;margin-top:8px;overflow-wrap:anywhere">${mods.added.map(f => `<div class="ok">+ ${esc(f)}</div>`).join('')}${mods.updated.map(x => `<div>~ ${esc(x.from)} → ${esc(x.to)}</div>`).join('')}</div></details>
      <p><b>When you click Update now:</b> ${v.running ? 'players get a warning and the server stops, then ' : ''}the world is backed up and checked, the new pack is swapped in, and the server starts on the new version. If it doesn't start, you can roll back with one click.</p>
      <div class="row"><button class="go">Update now</button><button type="button" class="ghost" id="ucancel">Cancel</button></div></form>`;
  }
  if (!busy && u.phase !== 'ready') {
    const ftb = pk.source === 'ftb';
    main += `<div class="card stack"><h2>${L.newer ? `Update to ${esc(L.version)}` : 'Update from server files'}</h2>
      ${L.newer && L.canDownload ? `<div><button class="go" id="udl">Download and prepare ${esc(L.version)}</button></div><p class="mute" style="font-size:13px">${ftb ? "Builds the new version's server files from FTB's file list, reusing files the server already has, then shows what will change." : 'Downloads the server files from CurseForge, then shows what will change.'} Nothing changes until you confirm.</p>` : ''}
      ${ftb && !L.newer ? `<p class="mute">When a new version of this FTB pack is out, a <b>Download and prepare</b> button appears here. The console builds the server files itself, no installer needed.</p>` : ''}
      ${!ftb ? `${L.newer && !L.canDownload ? `<ol style="margin:0;padding-left:20px;line-height:1.7"><li>Download the <b>server files</b> for ${esc(L.version)} from <a href="${esc(L.page)}" target="_blank" rel="noopener">CurseForge</a>: open <b>Additional Files</b> and download the one called <b>ServerFiles-${esc(L.version)}.zip</b>.</li><li>Choose it below. The console shows what will change before anything happens.</li></ol>${!v.hasCfKey ? '<p class="mute" style="font-size:13px">Tip: add a free CurseForge API key in Dashboard settings and the console downloads them for you.</p>' : ''}` : `<p class="mute">Have a server files zip (for example <code>ServerFiles-8.9.zip</code>)? Choose it to see what would change.</p>`}
        <div class="row"><button type="button" id="upick">Choose the zip on this PC…</button><label class="btn" style="cursor:pointer">Upload a zip<input type="file" id="uup" accept=".zip" hidden></label></div><div class="progress" hidden id="uprog"><i></i></div>` : ''}</div>`;
  }
  const hist = v.history.filter(h => h.state !== 'prepared');
  const histHtml = hist.length ? `<div class="card"><h2>Past updates</h2><div class="list">${hist.map(h => `<div><span class="grow"><b>${esc(h.version || h.zip)}</b><div class="mute" style="font-size:13px">${esc(fmtDate(h.at || h.createdAt))} · ${esc(h.state)}</div></span></div>`).join('')}</div><p class="mute" style="font-size:13px;margin-top:8px">Rollback data is kept for the last 2 updates, in the <code>.console-update</code> folder.</p></div>` : '';
  m.innerHTML = `<div class="two"><div class="stack">${main || '<div class="card"><p class="empty">Nothing to update right now.</p></div>'}</div><div class="stack">${status}${src}${histHtml}</div></div>`;

  $('#packf').onsubmit = tryIt(async e => { e.preventDefault(); const r = await api('PUT', `/api/servers/${S.cur}/pack`, { source: $('#psrc').value, project: $('#pproj').value, installed: $('#pinst').value }); toast('Saved'); renderUpdates(m, r); });
  $('#ucheck') && ($('#ucheck').onclick = tryIt(async () => { $('#ucheck').disabled = true; const r = await api('POST', `/api/servers/${S.cur}/updates/check`); toast(r.latest && r.latest.newer ? `${r.latest.version} is out!` : 'Up to date'); renderUpdates(m, r); }));
  $('#udl') && ($('#udl').onclick = tryIt(async () => { await api('POST', `/api/servers/${S.cur}/updates/download`); tabUpdates(m); }));
  $('#upick') && ($('#upick').onclick = () => browse(true, tryIt(async zip => { toast('Unpacking and comparing… this can take a minute.'); const r = await api('POST', `/api/servers/${S.cur}/updates/prepare`, { zip }); renderUpdates(m, r); })));
  $('#uup') && ($('#uup').onchange = e => { const f = e.target.files[0]; if (!f) return; const xhr = new XMLHttpRequest(); $('#uprog').hidden = false;
    xhr.upload.onprogress = ev => { if (ev.lengthComputable) $('#uprog i').style.width = (ev.loaded / ev.total * 100) + '%'; };
    xhr.upload.onload = () => toast('Unpacking and comparing… this can take a minute.');
    xhr.onload = () => { let j = {}; try { j = JSON.parse(xhr.responseText); } catch {} if (xhr.status === 200) renderUpdates(m, j); else toast(j.error || 'Upload failed', true); };
    xhr.onerror = () => toast('Upload failed', true); xhr.open('POST', `/api/servers/${S.cur}/updates/upload?name=${encodeURIComponent(f.name)}`); xhr.send(f); });
  $('#ucancel') && ($('#ucancel').onclick = tryIt(async () => { const r = await api('POST', `/api/servers/${S.cur}/updates/cancel`); renderUpdates(m, r); }));
  $('#applyf') && ($('#applyf').onsubmit = tryIt(async e => { e.preventDefault();
    const keepMods = $$('[data-keep]').filter(c => c.checked).map(c => c.dataset.keep);
    if (!await confirmDlg(`Update to ${plan.version || 'the new version'}?`, `${v.running ? 'Players get a warning and the server stops. ' : ''}The world is backed up first, then the new pack goes in and the server starts. You can roll back if it doesn't work.`, 'Update now', 'go')) return;
    await api('POST', `/api/servers/${S.cur}/updates/apply`, { keepMods }); tabUpdates(m); }));
  $('#rb') && ($('#rb').onclick = tryIt(async () => {
    const world = $('#rbworld').checked;
    if (!await confirmDlg(`Roll back to ${u.from || 'the old version'}?`, `The old mods, configs and scripts go back in${world ? ' and the world is restored from the backup made just before the update (anything built since is lost)' : '; the world stays as it is'}. Then the server starts again.`, 'Roll back', 'yel')) return;
    await api('POST', `/api/servers/${S.cur}/updates/rollback`, { restoreWorld: world }); tabUpdates(m); }));
}

// ---------------- health & problems ----------------
async function tabHealth(m) {
  m.innerHTML = '<p class="empty">Checking…</p>';
  const [pr, h] = await Promise.all([api('GET', `/api/servers/${S.cur}/problems`), api('GET', '/api/health')]);
  const me = h.servers.find(x => x.id === S.cur) || {}, an = pr.lastCrash && pr.lastCrash.items.length ? pr.lastCrash : pr.latest;
  const running = ['running', 'starting', 'stopping'].includes(S.status?.state);
  const prob = an && an.items.length ? an.items.map((it, i) => `<div class="problem ${it.kind === 'collateral' ? 'minor' : ''}"><div class="grow"><b>${PROBLEM_ICON[it.kind] || '❓'} ${esc(it.title)}</b>
      ${it.detail ? `<div class="mute" style="font-size:14px">${esc(it.detail)}</div>` : ''}<div style="margin-top:4px"><b>Fix:</b> ${esc(it.fix)}</div></div>
      ${it.action ? `<button class="sm yel" data-act2="${i}" ${running ? 'disabled title="Stop the server first"' : ''}>${esc(it.action.label)}</button>` : ''}</div>`).join('')
    : '<p class="empty">No problems found in the newest crash report or log. 🎉</p>';
  const lagCard = `<div class="card stack" id="lagcard" style="margin-top:16px"><h3>${ic('spyglass', '🔍', 'h')}Find what's causing lag</h3>
    <p class="mute" style="margin:0">Runs the <b>spark</b> profiler on the server for a while, then gives you a link to its report: which mods, machines or entities take the server's time. Best done while it's actually lagging.</p>
    <div class="row"><select id="sparksec" style="width:auto">${[[30, '30 seconds'], [60, '1 minute'], [120, '2 minutes'], [300, '5 minutes']].map(([v, n]) => `<option value="${v}" ${v === 60 ? 'selected' : ''}>${n}</option>`).join('')}</select><button class="go" id="sparkgo">${ic('spyglass', '🔍')}Find lag</button></div>
    <div id="sparkst"></div></div>`;
  const share = `<div class="row" style="margin:10px 0 0"><button class="sm ghost" data-share="crash">${ic('paper', '🔗')}Share crash report</button><button class="sm ghost" data-share="latest">${ic('paper', '🔗')}Share log</button><span class="mute" style="font-size:13px">Get a link to send when asking for help.</span></div>`;
  const gb = b => b == null ? '–' : (b / 1073741824).toFixed(1) + ' GB';
  const disk = d => d ? `<div class="row" style="justify-content:space-between"><span>${esc(d.root)}</span><b class="${d.free / 1073741824 < h.minFreeGB ? 'badc' : ''}">${gb(d.free)} free of ${gb(d.total)}</b></div><div class="meter"><i style="width:${(100 - d.free / d.total * 100).toFixed(0)}%"></i></div>` : '<p class="mute">Unknown</p>';
  const javaOk = me.javaNeeded ? h.javas.some(j => j.major === me.javaNeeded) || h.platform !== 'win32' : true;
  m.innerHTML = `<div class="two"><div class="card"><div class="head2"><h2>Problems</h2><span class="mute" style="font-size:13px">${an ? 'From ' + esc(an.source) + (an.time ? ' · ' + esc(fmtDate(an.time)) : '') : ''}</span></div>
      <div class="list">${prob}${share}${lagCard}<div class="card stack" id="pgcard" style="margin-top:16px"></div></div>
      ${running && an && an.items.some(i => i.action) ? '<p class="mute" style="font-size:13px">Stop the server to use the fix buttons.</p>' : ''}
      ${pr.disabled.length ? `<h3 style="margin-top:18px">Disabled mods</h3><p class="mute" style="font-size:13px">Moved to the <code>mods-disabled</code> folder. Enable one to move it back.</p><div class="list">${pr.disabled.map(f => `<div><span class="grow mono" style="font-size:14px">${esc(f)}</span><button class="sm" data-en="${esc(f)}" ${running ? 'disabled' : ''}>Enable</button></div>`).join('')}</div>` : ''}</div>
    <div class="stack"><div class="card"><h3>Disk space</h3>${disk(me.disk)}<p class="mute" style="font-size:13px;margin-top:8px">Backups for this server: ${gb(me.backups)}. Discord warns you below ${h.minFreeGB} GB free.</p></div>
      <div class="card"><h3>Java</h3><p>${me.javaNeeded ? `This pack needs <b>Java ${me.javaNeeded}</b>.` : "Couldn't tell which Java this pack needs (it isn't a NeoForge or Forge server, or isn't installed yet)."} ${!me.javaNeeded ? '' : javaOk ? '<span class="ok">Installed ✓</span>' : `<span class="badc">Not found.</span> <a href="https://adoptium.net/temurin/releases/?version=${me.javaNeeded}" target="_blank" rel="noopener">Get Java ${me.javaNeeded}</a>`}</p>
        <p class="mute" style="font-size:13px;overflow-wrap:anywhere">Uses: ${esc(me.java)}</p>${h.javas.length ? `<p class="mute" style="font-size:13px">Installed: ${h.javas.map(j => 'Java ' + j.major).join(', ')}</p>` : ''}</div>
      <div class="card"><h3>playit (player connections)</h3>${h.playit == null ? '<p class="mute">Can only check on Windows.</p>' : h.playit ? '<p class="ok"><b>Running ✓</b></p>' : '<p class="badc"><b>Not running.</b> Players can\'t connect. Start the playit program.</p>'}</div></div></div>`;
  $$('[data-act2]').forEach(b => b.onclick = tryIt(async () => {
    const it = an.items[+b.dataset.act2]; if (!await confirmDlg(`${it.action.label}?`, `Moves ${it.action.file} out of the mods folder into mods-disabled. You can enable it again here.`, it.action.label, 'yel')) return;
    await api('POST', `/api/servers/${S.cur}/disable-mod`, { file: it.action.file }); toast(`Disabled ${it.action.file}. Start the server to try again.`); tabHealth(m);
  }));
  $$('[data-en]').forEach(b => b.onclick = tryIt(async () => { await api('POST', `/api/servers/${S.cur}/enable-mod`, { file: b.dataset.en }); toast('Enabled ' + b.dataset.en); tabHealth(m); }));
  $$('[data-share]').forEach(b => b.onclick = () => shareLog(b.dataset.share));
  $('#sparkgo').onclick = tryIt(async () => { await api('POST', `/api/servers/${S.cur}/spark`, { seconds: +$('#sparksec').value }); toast('Spark is watching the server…'); drawSpark(); });
  drawSpark(); drawPregen();
}

// ---------------- files ----------------
async function tabFiles(m, rel = S.files) {
  S.files = rel;
  let j; try { j = await api('GET', `/api/servers/${S.cur}/files?path=${encodeURIComponent(rel)}`); } catch (e) { toast(e.message, true); if (rel !== '.') return tabFiles(m, parentOf(rel)); return; }
  const parts = j.path ? j.path.split('/') : [];
  const crumbs = `<div class="crumbs"><button class="sm ghost" data-p=".">Server folder</button>${parts.map((p, i) => `<span class="mute">/</span><button class="sm ghost" data-p="${esc(parts.slice(0, i + 1).join('/'))}">${esc(p)}</button>`).join('')}</div>`;
  if (j.items) {
    m.innerHTML = `<div class="card">${crumbs}<p class="mute" style="font-size:13px">Click a file to edit it. Useful places: <code>config</code> for mod settings, <code>mods</code> for mod files, <code>server.properties</code>, <code>logs/latest.log</code>, <code>crash-reports</code>.</p>
      <div class="list">${j.items.map(it => `<div><span class="grow">${it.dir ? '📁 ' : ''}<button class="sm ghost" style="border:0" data-open="${esc((j.path ? j.path + '/' : '') + it.name)}" data-dir="${it.dir}">${esc(it.name)}</button></span><span class="mute" style="font-size:13px">${it.dir ? '' : esc(fmtB(it.size))}</span><span class="mute" style="font-size:13px">${it.mtime ? esc(fmtDate(it.mtime)) : ''}</span></div>`).join('') || '<p class="empty">Empty folder</p>'}</div></div>`;
  } else {
    m.innerHTML = `<div class="card">${crumbs}<textarea id="fedit" rows="24" spellcheck="false">${esc(j.content)}</textarea>
      <div class="row" style="margin-top:10px"><button class="go" id="fsave">Save file</button><button class="ghost" data-p="${esc(parentOf(j.path))}">Back</button><span class="mute" style="font-size:13px">The old version is kept as <code>${esc(parts[parts.length - 1])}.bak</code>. Most changes need a server restart.</span></div></div>`;
    $('#fsave').onclick = tryIt(async () => { await api('PUT', `/api/servers/${S.cur}/files`, { path: j.path, content: $('#fedit').value }); toast('Saved'); });
  }
  $$('[data-p]').forEach(b => b.onclick = () => tabFiles(m, b.dataset.p));
  $$('[data-open]').forEach(b => b.onclick = () => tabFiles(m, b.dataset.open));
}
const parentOf = p => { const a = (p || '').split('/'); a.pop(); return a.join('/') || '.'; };

// ---------------- server settings ----------------
const PROPS = [
  ['motd', 'Server name shown in the server list', 'text'], ['max-players', 'Max players', 'number'], ['difficulty', 'Difficulty', ['peaceful', 'easy', 'normal', 'hard']],
  ['gamemode', 'Game mode', ['survival', 'creative', 'adventure', 'spectator']], ['view-distance', 'View distance (chunks)', 'number'], ['simulation-distance', 'Simulation distance (chunks)', 'number'],
  ['pvp', 'Players can hurt each other (PvP)', 'bool'], ['white-list', 'Only whitelisted players can join', 'bool'], ['online-mode', 'Check player accounts (online mode)', 'bool'],
  ['allow-flight', 'Allow flight (recommended for modpacks)', 'bool'], ['spawn-protection', 'Spawn protection radius', 'number'], ['server-port', 'Port', 'number']];
function propField([k, label, type], v) {
  const id = 'p_' + k;
  if (type === 'bool') return `<label class="chk"><input type="checkbox" id="${id}" data-prop="${k}" ${v === 'true' ? 'checked' : ''}>${label}</label>`;
  if (Array.isArray(type)) return `<label>${label}<select id="${id}" data-prop="${k}">${type.map(o => `<option ${o === v ? 'selected' : ''}>${o}</option>`).join('')}</select></label>`;
  return `<label>${label}<input id="${id}" data-prop="${k}" type="${type}" value="${esc(v ?? '')}"></label>`;
}
const readPropFields = root => { const o = {}; root.querySelectorAll('[data-prop]').forEach(i => o[i.dataset.prop] = i.type === 'checkbox' ? String(i.checked) : i.value); return o; };
async function saveServer(b) { const j = await api('PUT', `/api/servers/${S.cur}`, b); const i = S.servers.findIndex(s => s.id === S.cur); S.servers[i] = j.server; return j.server; }
async function tabSettings(m) {
  const j = await api('GET', `/api/servers/${S.cur}`), s = j.server; S.servers[S.servers.findIndex(x => x.id === s.id)] = s;
  const total = S.sys ? Math.floor(S.sys.total / 1073741824) : 32;
  m.innerHTML = `<form id="sf" class="stack">
  <div class="card stack"><h2>Game settings</h2><div class="grid">${PROPS.filter(p => p[2] !== 'bool').map(p => propField(p, s.props[p[0]])).join('')}</div>
    <div class="grid">${PROPS.filter(p => p[2] === 'bool').map(p => propField(p, s.props[p[0]])).join('')}</div>
    <details><summary style="cursor:pointer;font-weight:600;min-height:32px">All server.properties values (${Object.keys(s.props).length})</summary><div class="scroll" style="margin-top:8px"><table><tbody>${Object.entries(s.props).filter(([k]) => !PROPS.some(p => p[0] === k)).map(([k, v]) => `<tr><td><code>${esc(k)}</code></td><td><input data-prop="${esc(k)}" value="${esc(v)}" style="min-height:36px;padding:5px 8px"></td></tr>`).join('')}</tbody></table></div></details>
  </div>
  <div class="card stack"><h2>Running the server</h2><div class="grid">
    <label>Dashboard name<input id="s_name" value="${esc(s.name)}"><span class="hint">Also used in Discord messages.</span></label>
    <label>Join address shown in Discord<input id="s_addr" value="${esc(s.address || '')}" placeholder="Uses the one in Dashboard settings"><span class="hint">e.g. bloom.playit.plus</span></label>
    <label>Short pack name<input id="s_pack" value="${esc(s.packName || '')}" placeholder="ATM10"><span class="hint">Shown with the version from the MOTD, e.g. "ATM10 8.8".</span></label>
    <label>Memory for the server: <b id="ramv">${s.ram || 8} GB</b><input type="range" id="s_ram" min="2" max="${Math.max(4, total - 2)}" value="${s.ram || 8}" style="padding:0;border:0"><span class="hint">All the Mods 10 runs well with 8–12 GB. This PC has ${total} GB; leave at least 3 GB for Windows.</span></label>
    <label>Daily restart time<input type="time" id="s_daily" value="${esc(s.dailyRestart || '')}"><span class="hint">Optional. Players get warnings 10, 5 and 1 minute before, and the world is backed up while the server is off. Clear it to turn off.</span></label></div>
    <label class="chk"><input type="checkbox" id="s_auto" ${s.autoRestart ? 'checked' : ''}>Restart automatically if the server crashes (up to 3 times in 10 minutes)</label>
    <label class="chk"><input type="checkbox" id="s_autostart" ${s.autoStart ? 'checked' : ''}>Start this server when the dashboard opens, for example after Windows restarts (one server per port)</label>
    <label>CPU priority<select id="s_prio">${[['normal', 'Normal'], ['above', 'Above normal (recommended for big builds)'], ['high', 'High']].map(([k, n]) => `<option value="${k}" ${(s.priority || 'normal') === k ? 'selected' : ''}>${n}</option>`).join('')}</select><span class="hint">Gives this server CPU time before other programs on the PC, like games or browsers. It doesn't add cores, but stops other programs slowing the server's tick. Applies straight away. "High" can make the rest of the PC feel slow while the server is busy.</span></label>
    <label class="chk"><input type="checkbox" id="s_autospark" ${s.autoSpark !== false ? 'checked' : ''}>When it lags, run a Spark lag profile automatically and post the report in Discord (at most once an hour)</label>
    <fieldset class="idle"><legend>When nobody is playing</legend>
      <label class="chk"><input type="checkbox" id="i_mem" ${s.idle.memSaver ? 'checked' : ''}><span><b>Idle memory saver</b>: give unused memory back to Windows after <input type="number" id="i_trim" min="1" max="1440" value="${s.idle.trimMinutes}" style="width:76px;display:inline-block;padding:4px 8px"> minutes with nobody online. Goes back to normal the moment someone joins.</span></label>
      <p class="hint" style="margin:0 0 8px 34px">Takes effect the next time the server starts. ${s.jcmd ? 'Your Java can free memory right away. ✓' : 'Tip: install the Java <b>JDK</b> (not just the JRE) from adoptium.net so the console can free memory right away; otherwise Java does it slowly by itself.'}</p>
      <label class="chk"><input type="checkbox" id="i_sleep" ${s.idle.sleep ? 'checked' : ''}><span><b>Sleep mode</b>: stop the server after <input type="number" id="i_sleepm" min="1" max="1440" value="${s.idle.sleepMinutes}" style="width:76px;display:inline-block;padding:4px 8px"> minutes with nobody online. It still shows in players' server lists as "Sleeping", and <b>joining wakes it up</b> (it takes a few minutes to start).</span></label>
      <p class="hint" style="margin:0 0 0 34px">Uses almost no memory or power while asleep. If the whitelist is on, only whitelisted players can wake it. Machines and farms stop while it sleeps.</p>
      <label style="margin:10px 0 0 34px;font-weight:400">While asleep, wake it up every <input type="number" id="i_wake" min="0" max="48" step="1" value="${s.idle.wakeEveryHours || 0}" style="width:76px;display:inline-block;padding:4px 8px"> hours (0 = never) and let it run until it falls asleep again<span class="hint">Keeps farms, machines and crops going now and then. These wake-ups don't post in Discord.</span></label>
    </fieldset>
    <details><summary style="cursor:pointer;font-weight:600;min-height:32px">Advanced</summary><div class="grid" style="margin-top:10px">
      <label>Java path<input id="s_java" value="${esc(s.javaPath || '')}" placeholder="Automatic"><span class="hint">Leave blank to pick the right Java automatically: Java 21 for All the Mods 10, Java 25 for Minecraft 26 packs like FTB Evolution 2. Click Check Java to see which one it uses.</span></label>
      <label>Custom start command<input id="s_cmd" value="${esc(s.customCmd || '')}" placeholder="Leave blank to start automatically"><span class="hint">Only if auto-start doesn't work, e.g. <code>startserver.bat</code>. Stop is less reliable this way.</span></label>
    </div><div class="row" style="margin-top:10px"><button type="button" class="sm" id="jcheck">Check Java</button><span id="jres" class="mute" style="font-size:14px"></span></div></details>
  </div>
  <div class="row"><button class="go">Save settings</button><span class="mute" style="font-size:14px">Game settings take effect the next time the server starts.</span></div>
  <div class="card stack" id="annc"><div class="head2"><h2>Announcements</h2><button type="button" class="sm" id="annadd">+ Add a message</button></div>
    <p class="mute">Messages posted in game chat on a timer, only while someone is online. Good for your Discord link, the restart time or how to claim land.</p>
    <div class="list" id="annl"></div>
    <div class="row"><button type="button" class="go" id="annsave">Save announcements</button><span class="mute" style="font-size:13px" id="anninfo"></span></div></div>
  <div class="card"><h3>Remove from dashboard</h3><p class="mute">Removes this server from the list. Its files and world stay where they are.</p><button type="button" class="ghost" id="rm">Remove ${esc(s.name)}</button></div></form>`;
  $('#s_ram').oninput = e => $('#ramv').textContent = e.target.value + ' GB';
  $('#jcheck').onclick = tryIt(async () => { await saveServer({ javaPath: $('#s_java').value }); const r = await api('GET', `/api/servers/${S.cur}/java`), need = r.needed || 21; $('#jres').textContent = r.major ? `Uses Java ${r.major} (${r.path})${r.major !== need ? ` — this pack needs Java ${need}. Install it from adoptium.net or set the path.` : ' ✓'}` : `Java not found. Install Java ${need} (Adoptium Temurin) or set the path.`; });
  // announcements editor
  const EVERY = [5, 10, 15, 30, 45, 60, 90, 120, 180, 240, 360, 720, 1440];
  const everyName = n => n < 60 ? `${n} minutes` : n === 60 ? '1 hour' : n % 60 ? `${(n / 60).toFixed(1)} hours` : `${n / 60} hours`;
  const EXAMPLES = ['Join our Discord for help and server news!', 'The server restarts every day at 2:00 AM. You get a warning first.', 'Claim your land on the map (press M) so nobody can grief it.'];
  let ann = (s.announcements || []).map(a => ({ ...a }));
  const drawAnn = () => {
    $('#annl').innerHTML = ann.length ? ann.map((a, i) => `<div class="annrow"><label class="chk" title="On/off"><input type="checkbox" data-aon="${i}" ${a.enabled !== false ? 'checked' : ''}><span class="vh">On</span></label>
      <input data-atext="${i}" value="${esc(a.text)}" maxlength="200" placeholder="${esc(EXAMPLES[i % EXAMPLES.length])}" aria-label="Message">
      <select data-aevery="${i}" aria-label="How often">${EVERY.map(n => `<option value="${n}" ${+a.everyMin === n ? 'selected' : ''}>every ${everyName(n)}</option>`).join('')}</select>
      <button type="button" class="sm ghost" data-asend="${i}">Send now</button><button type="button" class="sm ghost" data-adel="${i}" aria-label="Delete">Delete</button></div>`).join('')
      : `<p class="empty">No announcements yet. Add one, for example: "${esc(EXAMPLES[0])}"</p>`;
    $$('[data-atext]').forEach(x => x.oninput = () => ann[x.dataset.atext].text = x.value);
    $$('[data-aevery]').forEach(x => x.onchange = () => ann[x.dataset.aevery].everyMin = +x.value);
    $$('[data-aon]').forEach(x => x.onchange = () => ann[x.dataset.aon].enabled = x.checked);
    $$('[data-adel]').forEach(x => x.onclick = () => { ann.splice(+x.dataset.adel, 1); drawAnn(); $('#anninfo').textContent = 'Not saved yet.'; });
    $$('[data-asend]').forEach(x => x.onclick = tryIt(async () => { const t = ann[x.dataset.asend].text.trim(); if (!t) throw new Error('Type a message first.'); await api('POST', `/api/servers/${S.cur}/announce`, { text: t }); toast('Sent to the game'); }));
  };
  drawAnn();
  $('#annadd').onclick = () => { if (ann.length >= 20) return toast('Up to 20 announcements.', true); ann.push({ text: ann.length < EXAMPLES.length ? EXAMPLES[ann.length] : '', everyMin: 60, enabled: true }); drawAnn(); $('#anninfo').textContent = 'Not saved yet.'; const last = $$('[data-atext]').pop(); last && last.focus(); };
  $('#annsave').onclick = tryIt(async () => { const sv = await saveServer({ announcements: ann.map(a => ({ id: a.id, text: a.text, everyMin: +a.everyMin, enabled: a.enabled !== false })) }); ann = (sv.announcements || []).map(a => ({ ...a })); drawAnn(); $('#anninfo').textContent = ''; toast('Announcements saved'); });
  $('#rm').onclick = tryIt(async () => { if (!await confirmDlg(`Remove ${s.name}?`, 'The files and world are not deleted.', 'Remove', 'stop')) return; await api('DELETE', `/api/servers/${S.cur}`); S.cur = null; boot(); });
  $('#sf').onsubmit = tryIt(async e => {
    e.preventDefault();
    const sv = await saveServer({ address: $('#s_addr').value, packName: $('#s_pack').value, name: $('#s_name').value, ramGB: +$('#s_ram').value, dailyRestart: $('#s_daily').value, autoRestart: $('#s_auto').checked, autoStart: $('#s_autostart').checked, autoSpark: $('#s_autospark').checked, priority: $('#s_prio').value, idle: { memSaver: $('#i_mem').checked, trimMinutes: +$('#i_trim').value, sleep: $('#i_sleep').checked, sleepMinutes: +$('#i_sleepm').value, wakeEveryHours: +$('#i_wake').value }, javaPath: $('#s_java').value, customCmd: $('#s_cmd').value, props: readPropFields($('#sf')) });
    $('#sname').textContent = sv.name; const o = $(`#pick option[value="${sv.id}"]`); if (o) o.textContent = sv.name; toast('Settings saved');
  });
}

// ---------------- global settings ----------------
const EVENTS = [['start', 'Server came online'], ['stop', 'Server stopped'], ['crash', 'Server crashed (with the reason)'], ['join', 'Player joined'], ['leave', 'Player left'], ['backup', 'Backup finished'], ['daily', 'Daily restart started'], ['lag', 'Server is lagging'], ['disk', 'Disk space is low'], ['update', 'New pack version / update done'], ['signup', 'Sign-up requests'], ['sleep', 'Sleep mode: going to sleep and waking up'], ['pregen', 'World pregeneration finished']];
// the "Console updates" card: what's new, Update now, Undo, and progress while it installs
function drawCU(c) {
  const o = $('#custate'); if (!o) return; $('#cuver').textContent = 'Version ' + c.version;
  const L = c.last, J = c.job, when = t => t ? fmtDate(t) : '';
  if (J.phase === 'working' || J.phase === 'restarting') {
    o.innerHTML = `<b>${J.phase === 'restarting' ? 'Restarting the console…' : 'Installing the update…'}</b><div class="term small" style="margin-top:6px"><div class="out">${J.log.map(e => `<div class="info">${esc(e.msg)}</div>`).join('')}</div></div>`;
    clearTimeout(drawCU.t); drawCU.t = setTimeout(() => api('GET', '/api/console-update').then(x => { if (x.version !== c.version) { toast(`Updated to ${x.version}. Reloading…`); setTimeout(() => location.reload(), 1500); } else drawCU(x); }).catch(() => drawCU(c)), 2000);
    return;
  }
  let h = '';
  if (J.error) h += `<p class="badc">${esc(J.error)}</p>`;
  if (!L) h += `<p>Not checked yet. Click <b>Check now</b>.</p>`;
  else if (!L.available) h += `<p class="ok"><b>✓ Up to date.</b> <span class="mute">Checked ${esc(when(L.checkedAt))}.</span></p>${L.skipped.length ? `<p class="warnc" style="font-size:14px">The start script changed too. To get it, download the console again and run Install Server Console.bat once.</p>` : ''}`;
  else h += `<div class="callout"><b>🆕 Update ready${L.latest && L.latest !== c.version ? `: ${esc(c.version)} → ${esc(L.latest)}` : ''}</b><div class="mute" style="font-size:14px">${L.changed.length} file${L.changed.length === 1 ? '' : 's'} changed${L.removed.length ? `, ${L.removed.length} removed` : ''}${L.message ? ` · “${esc(L.message)}”` : ''}${L.date ? ` · ${esc(when(L.date))}` : ''}</div>${L.notes ? `<pre class="notes">${esc(L.notes)}</pre>` : ''}<div class="row" style="margin-top:8px"><button type="button" class="go" id="cuinstall">Update now</button><span class="mute" style="font-size:13px">Running servers are stopped cleanly and started again; players get a 1-minute warning.</span></div></div>`;
  if (c.canUndo) h += `<p style="margin-top:8px"><button type="button" class="sm ghost" id="cuundo">Undo the last console update</button> <span class="mute" style="font-size:13px">Installed ${esc(when(c.updatedAt))}</span></p>`;
  o.innerHTML = h;
  $('#cuinstall') && ($('#cuinstall').onclick = tryIt(async () => { if (!await confirmDlg('Update the Server Console now?', 'Running servers will be stopped cleanly and started again after the update. Players get a 1-minute warning.', 'Update now', 'go')) return; await api('POST', '/api/console-update/install'); drawCU({ ...c, job: { phase: 'working', log: [] } }); }));
  $('#cuundo') && ($('#cuundo').onclick = tryIt(async () => { if (!await confirmDlg('Undo the last console update?', 'The files from before the update are put back and the console restarts. Running servers are stopped and started again.', 'Undo', 'stop')) return; await api('POST', '/api/console-update/undo'); drawCU({ ...c, job: { phase: 'restarting', log: [] } }); }));
}
// the settings page's section list on the left, made from the cards' headings
function settingsNav() {
  const ICON = { 'Open it from your phone': ['compass', '📱'], 'Discord': ['bell', '💬'], 'Discord bot': ['name_tag', '🤖'], 'Discord bot (commands)': ['name_tag', '🤖'], 'Public alerts': ['bell', '📣'], 'Game pictures': ['map', '🖼️'], 'Console updates': ['experience', '✨'], 'Daily summary': ['clock', '📊'], 'CurseForge downloads (optional)': ['emerald', '⬇️'], 'Activity': ['book', '📜'], 'Change password': ['iron', '🔒'] };
  const links = $$('main .card > h2, main .card > .head2 > h2').map((h, i) => { const card = h.closest('.card'); card.id = card.id || 'sec' + i; const t = h.textContent.trim(), k = ICON[t] || ['paper', '•']; return `<a href="#${card.id}">${ic(k[0], k[1])}<span>${esc(t.replace(' (optional)', ''))}</span></a>`; });
  $('#setlinks').innerHTML = links.join('');
  $$('#setlinks a').forEach(a => a.onclick = e => { e.preventDefault(); document.getElementById(a.getAttribute('href').slice(1)).scrollIntoView({ behavior: 'smooth', block: 'start' }); });
}
async function renderGlobal() {
  if (S.es) { S.es.close(); S.es = null; }
  const j = await api('GET', '/api/settings'), ts = j.nets.find(n => n.tailscale), lan = j.nets.filter(n => !n.tailscale);
  app.innerHTML = `${topBar()}<div class="setwrap"><nav class="side setnav" aria-label="Settings sections"><div class="srvcard"><span class="srvicon">${ic('crafting', '⚙️')}</span><div class="grow"><b>Dashboard settings</b><div class="sub">For the whole console</div></div></div><div id="setlinks" class="nav"></div><button class="ghost sm" id="back" style="margin-top:10px;color:#fff;border-color:#ffffff40;width:100%">← Back to server</button></nav><main class="stack"><h1>Dashboard settings</h1>
  <div class="card stack"><h2>Open it from your phone</h2>
    <div class="list">${lan.map(n => `<div><span class="grow"><b>At home (same Wi-Fi)</b><div class="mute" style="font-size:13px">${esc(n.name)}</div></span><code>http://${esc(n.ip)}:${j.port}</code></div>`).join('')}
    <div><span class="grow"><b>From anywhere (Tailscale)</b><div class="mute" style="font-size:13px">${ts ? 'Tailscale is running on this PC.' : 'Not set up yet.'}</div></span>${ts ? `<code>http://${esc(ts.ip)}:${j.port}</code>` : ''}</div></div>
    ${ts ? '<p>Install Tailscale on your phone, sign in with the same account, then open the address above. Add it to your home screen for an app-like icon.</p>'
      : `<p><b>To reach it away from home:</b> install Tailscale (free) from <a href="https://tailscale.com/download" target="_blank" rel="noopener">tailscale.com/download</a> on this PC and on your phone, sign in to both with the same account, then come back here; the address will appear.</p>`}
    <p class="mute" style="font-size:14px">Tailscale keeps the dashboard private: only your own devices can reach it. Don't port-forward the dashboard on your router.</p></div>
  <form class="card stack" id="dset"><h2>Discord</h2>
    <p class="mute">Make a webhook in each channel: Discord → Edit Channel → Integrations → Webhooks → New Webhook → Copy Webhook URL. Keep these URLs private.</p>
    <label>Live status channel webhook<input id="swh" value="${esc(j.discord.statusWebhook || '')}" placeholder="https://discord.com/api/webhooks/… (#server-status)" autocomplete="off"><span class="hint">One message per server that updates itself every minute: online/offline, players, TPS, version.</span></label>
    <label class="chk"><input type="checkbox" id="live" ${j.discord.liveStatus ? 'checked' : ''}>Keep a live status message</label>
    <label>Alerts channel webhook<input id="wh" value="${esc(j.discord.webhook)}" placeholder="https://discord.com/api/webhooks/… (#server-alerts)" autocomplete="off"><span class="hint">Separate messages for the events ticked below. Can be the same channel.</span></label>
    <label>Public alerts channel webhook (optional)<input id="pwh" value="${esc(j.discord.publicWebhook || '')}" placeholder="https://discord.com/api/webhooks/… (a channel players can see)" autocomplete="off"><span class="hint">A player-friendly feed: no crash details, backups, disk space or sign-ups. Use it if your alerts channel is admin-only.</span></label>
    <div class="grid">${[['start', 'Server is up'], ['stop', 'Server stopped'], ['crash', 'Server went down (no details)'], ['daily', 'Daily restart'], ['sleep', 'Sleeping and waking up'], ['summary', 'Daily summary']].map(([k, n]) => `<label class="chk"><input type="checkbox" data-pev="${k}" ${(j.discord.publicEvents || {})[k] !== false ? 'checked' : ''}>Public: ${n}</label>`).join('')}</div>
    <label>Join address<input id="addr" value="${esc(j.discord.address || '')}" placeholder="bloom.playit.plus"><span class="hint">Shown in Discord so players know where to connect.</span></label>
    <label>Warn me when free disk space drops below (GB)<input id="minfree" type="number" min="1" value="${esc(j.health?.minFreeGB ?? 20)}"></label>
    <div class="grid">${EVENTS.map(([k, n]) => `<label class="chk"><input type="checkbox" data-ev="${k}" ${j.discord.events?.[k] ? 'checked' : ''}>${n}</label>`).join('')}</div>
    <div class="row"><button class="go">Save</button><button type="button" id="wtest">Send test message</button></div></form>
  <form class="card stack" id="artf"><h2>Game pictures</h2>
    <p class="mute">The icons and textures on this page come from the Minecraft game installed on this PC and from your servers' mod files. They're only shown here, never copied anywhere.</p>
    <p>${j.art && S.art && S.art.game ? `✅ Using <code>${esc(S.art.game)}</code>` : '⚠️ The Minecraft game file wasn\'t found, so simple icons are used instead.'}</p>
    <label>Minecraft game file (optional)<input id="gamejar" value="${esc((j.art || {}).gameJar || '')}" placeholder="Found automatically. Or e.g. C:\\Users\\you\\curseforge\\minecraft\\Install\\versions\\1.21.1\\1.21.1.jar"><span class="hint">Only needed if it isn't found. CurseForge keeps it in <code>curseforge\\minecraft\\Install\\versions\\1.21.1</code>; the normal launcher in <code>%APPDATA%\\.minecraft\\versions\\1.21.1</code>.</span></label>
    <div class="row"><button class="go">Save</button></div></form>
  <form class="card stack" id="cuf"><div class="head2"><h2>Console updates</h2><span class="mute" style="font-size:14px" id="cuver"></span></div>
    <p class="mute">Gets new versions of the Server Console from GitHub, downloading only the files that changed. Your settings, servers and backups are never touched.</p>
    <div id="custate" class="mute">Checking…</div>
    <div class="grid"><label>When there's an update<select id="cumode">${[['auto', 'Install it automatically (recommended)'], ['notify', 'Tell me (Discord + here), I click Update'], ['off', 'Never check']].map(([k, n]) => `<option value="${k}" ${(j.selfUpdate || {}).mode === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label>Fallback time<input type="time" id="cutime" value="${esc((j.selfUpdate || {}).time || '04:00')}"><span class="hint">Updates normally install within 30 minutes and your Minecraft servers keep running. Only a server started by a very old version would need a restart: then it waits for this time and an empty server.</span></label></div>
    <div class="row"><button class="go">Save</button><button type="button" class="ghost" id="cucheck">Check now</button></div></form>
  <form class="card stack" id="sumf"><h2>Daily summary</h2>
    <p class="mute">Once a day, a post in your alerts channel for each server: who played and for how long, the peak, new players, uptime and crashes, TPS, backups, disk space and pack version.</p>
    <div class="grid"><label class="chk"><input type="checkbox" id="sumon" ${(j.summary || {}).enabled !== false ? 'checked' : ''}>Post a daily summary</label>
      <label>At<input type="time" id="sumtime" value="${esc((j.summary || {}).time || '09:00')}"><span class="hint">This PC's time. It covers everything since the last summary.</span></label></div>
    <div class="row"><button class="go">Save</button><button type="button" class="ghost" id="sumnow">Post one now</button><span class="mute" style="font-size:13px">${(j.summary || {}).lastSent ? 'Last posted ' + esc((j.summary || {}).lastSent) : ''}</span></div></form>
  <form class="card stack" id="cff"><h2>CurseForge downloads (optional)</h2>
    <p class="mute">With a free CurseForge API key the console downloads new server files by itself. Without one, you download the zip and choose it on the Updates tab.</p>
    <p>${j.hasCfKey ? '<b class="ok">Key saved ✓</b>' : '<b>No key saved</b>'}</p>
    <label>CurseForge API key<input id="cfk" type="password" autocomplete="off" placeholder="${j.hasCfKey ? 'Saved. Paste a new one only to replace it.' : 'Paste your key'}"><span class="hint">Get one at <a href="https://console.curseforge.com" target="_blank" rel="noopener">console.curseforge.com</a> → sign in → API keys. Kept on this PC only.</span></label>
    <div class="row"><button class="go">Save key</button>${j.hasCfKey ? '<button type="button" class="ghost" id="cfrm">Remove key</button>' : ''}</div></form>
  <form class="card stack" id="botf"><h2>Discord bot (commands)</h2>
    <p class="mute">Adds <code>/status</code>, <code>/players</code>, <code>/summary</code>, <code>/updates</code> and <code>/signup</code> for everyone, and <code>/start</code>, <code>/stop</code>, <code>/restart</code>, <code>/backup</code>, <code>/say</code> and <code>/whitelist</code> for admins.</p>
    <p><b>${{ online: '🟢 Online', connecting: '🟡 Connecting…', error: '🔴 Needs attention', off: '⚪ Off' }[j.bot.state] || j.bot.state}</b>${j.bot.user ? ` as <b>${esc(j.bot.user)}</b>` : ''}${j.bot.state === 'online' ? ` · in ${j.bot.guilds} Discord server${j.bot.guilds === 1 ? '' : 's'}` : ''}</p>
    ${j.bot.error ? `<p class="${j.bot.state === 'error' ? 'badc' : 'warnc'}">${esc(j.bot.error)}</p>` : ''}
    ${j.bot.invite ? `<p><a class="btn sm go" href="${esc(j.bot.invite)}" target="_blank" rel="noopener">Add the bot to your Discord server</a></p>` : ''}
    <label>Bot token<input id="btok" type="password" autocomplete="off" placeholder="${j.bot.hasToken ? 'Saved. Paste a new one only to replace it.' : 'Paste the token from the Developer Portal'}"><span class="hint">Kept on this PC only. Treat it like a password.</span></label>
    <label>Admin role ID<input id="brole" value="${esc(j.bot.adminRoleId || '')}" placeholder="e.g. 112233445566778899" inputmode="numeric"><span class="hint">People with this role can use the control commands. Discord server admins always can.</span></label>
    <label>Sign-ups (<code>/signup</code>)<select id="sumodeset">${[['approve', 'On: an admin approves each request'], ['auto', 'On: let anyone in automatically'], ['off', 'Off']].map(([k, n]) => `<option value="${k}" ${(j.signup || {}).mode === k ? 'selected' : ''}>${n}</option>`).join('')}</select><span class="hint">Players type /signup with their Minecraft name; once approved they're added to the whitelist of every server here and get a DM with the join address.</span></label>
    <label>Only people with this role can sign up (optional)<input id="surole" value="${esc((j.signup || {}).roleId || '')}" placeholder="Role ID, or leave blank for everyone" inputmode="numeric"></label>
    <label>Who can press Start / Wake up on the Discord control panel (optional)<input id="pnrole" value="${esc(j.bot.panelRoleId || '')}" placeholder="Role ID, e.g. your Minecraft role. Blank: admins only" inputmode="numeric"><span class="hint">Type <code>/panel</code> in a channel to post a status message with Start / Stop / Restart / Back up buttons. ${j.bot.panel ? '✅ A panel is posted.' : ''} Stop, Restart and Back up are always for admins only.</span></label>
    <label>Give approved players this role (optional)<input id="suprole" value="${esc((j.signup || {}).playerRoleId || '')}" placeholder="Role ID, e.g. your Minecraft or Player role" inputmode="numeric"><span class="hint">Given when a sign-up is approved, and taken away when they're removed from every server's whitelist. The bot needs the Manage Roles permission, and its role must be above this one in Server Settings → Roles.</span></label>
    <div class="row"><button class="go">Save bot settings</button>${j.bot.hasToken ? '<button type="button" class="ghost" id="brm">Remove bot</button>' : ''}</div>
    <details><summary style="cursor:pointer;font-weight:600;min-height:32px">How to set up the bot (about 5 minutes)</summary><ol style="margin:8px 0 0;padding-left:20px;line-height:1.7">
      <li>Go to <a href="https://discord.com/developers/applications" target="_blank" rel="noopener">discord.com/developers/applications</a> and click <b>New Application</b>. Name it, e.g. "Server Console".</li>
      <li>Open <b>Bot</b> on the left, click <b>Reset Token</b>, and copy the token. Paste it above and click Save. (No "Privileged Gateway Intents" are needed.)</li>
      <li>When the status above says Online, click <b>Add the bot to your Discord server</b> and pick your server.</li>
      <li>For the admin role: in Discord, turn on <b>User Settings → Advanced → Developer Mode</b>, then <b>Server Settings → Roles</b>, right-click your role (e.g. "Server Admin") → <b>Copy Role ID</b>, paste it above, Save.</li>
      <li>Type <code>/status</code> in any channel. The commands can take a minute to appear the first time.</li></ol></details>
  </form>
  <div class="card"><div class="head2"><h2>Activity</h2><button class="sm ghost" id="actr">Refresh</button></div><p class="mute" style="font-size:13px">Who started, stopped, backed up or changed things, from this page or Discord.</p><div class="list" id="actl"><p class="empty">Loading…</p></div></div>
  <form class="card stack" id="pwf"><h2>Change password</h2><div class="grid"><label>Current password<input type="password" id="op" autocomplete="current-password" required></label><label>New password<input type="password" id="np" autocomplete="new-password" minlength="6" required></label></div><div><button class="go">Change password</button></div><p class="mute" style="font-size:13px">This logs out every other device.</p></form>
  <p class="mute" style="text-align:center;font-size:13px">Server Console ${esc(j.version || '')}</p></main></div>`;
  bindTop();
  $('#back').onclick = () => S.servers.length ? openServer(S.cur || S.servers[0].id) : renderWizard();
  $('#dset').onsubmit = tryIt(async e => { e.preventDefault(); const events = {}, publicEvents = {}; $$('[data-ev]').forEach(c => events[c.dataset.ev] = c.checked); $$('[data-pev]').forEach(c => publicEvents[c.dataset.pev] = c.checked);
    await api('PUT', '/api/settings', { discord: { webhook: $('#wh').value, statusWebhook: $('#swh').value, publicWebhook: $('#pwh').value, publicEvents, address: $('#addr').value, liveStatus: $('#live').checked, events }, health: { minFreeGB: +$('#minfree').value } }); toast('Discord settings saved'); });
  $('#wtest').onclick = tryIt(async () => { const w = $('#wh').value || $('#swh').value; if (!w) throw new Error('Paste a webhook URL first.'); await api('POST', '/api/discord-test', { webhook: w }); toast('Test message sent. Check your Discord channel.'); });
  $('#artf').onsubmit = tryIt(async e => { e.preventDefault(); await api('PUT', '/api/settings', { art: { gameJar: $('#gamejar').value } }); await loadArt(); toast(S.artV.size ? 'Game pictures found' : 'Saved'); renderGlobal(); });
  settingsNav();
  $('#cuf').onsubmit = tryIt(async e => { e.preventDefault(); await api('PUT', '/api/settings', { selfUpdate: { mode: $('#cumode').value, time: $('#cutime').value } }); toast('Saved'); });
  $('#cucheck').onclick = tryIt(async () => { $('#custate').textContent = 'Checking GitHub…'; await api('POST', '/api/console-update/check'); drawCU(await api('GET', '/api/console-update')); });
  api('GET', '/api/console-update').then(drawCU).catch(e => { $('#custate').textContent = e.message; });
  $('#sumf').onsubmit = tryIt(async e => { e.preventDefault(); await api('PUT', '/api/settings', { summary: { enabled: $('#sumon').checked, time: $('#sumtime').value } }); toast('Daily summary saved'); });
  $('#sumnow').onclick = tryIt(async () => { if (!await confirmDlg('Post a summary now?', 'It goes to your alerts channel and starts a new day of numbers, so tomorrow\'s summary covers the time from now.', 'Post now', 'go')) return; await api('POST', '/api/summary/send'); toast('Summary posted in Discord'); renderGlobal(); });
  $('#cff').onsubmit = tryIt(async e => { e.preventDefault(); if (!$('#cfk').value.trim()) throw new Error('Paste the key first.'); await api('PUT', '/api/settings', { curseforgeKey: $('#cfk').value }); toast('CurseForge key saved'); renderGlobal(); });
  $('#cfrm') && ($('#cfrm').onclick = tryIt(async () => { await api('PUT', '/api/settings', { removeCfKey: true }); toast('Key removed'); renderGlobal(); }));
  $('#botf').onsubmit = tryIt(async e => { e.preventDefault(); await api('PUT', '/api/settings', { bot: { token: $('#btok').value, adminRoleId: $('#brole').value, panelRoleId: $('#pnrole').value }, signup: { mode: $('#sumodeset').value, roleId: $('#surole').value, playerRoleId: $('#suprole').value } }); toast('Bot settings saved'); setTimeout(() => $('#botf') && renderGlobal(), 3000); });
  $('#brm') && ($('#brm').onclick = tryIt(async () => { if (!await confirmDlg('Remove the Discord bot?', 'The bot goes offline and its token is deleted from this PC. You can add it again later.', 'Remove bot', 'stop')) return; await api('PUT', '/api/settings', { bot: { remove: true } }); toast('Bot removed'); renderGlobal(); }));
  const loadAct = tryIt(async () => { const a = await api('GET', '/api/activity'), o = $('#actl'); if (!o) return;
    o.innerHTML = a.items.length ? a.items.slice(0, 100).map(x => `<div><span class="mute" style="font-size:13px;min-width:120px">${esc(fmtDate(x.t))}</span><span class="grow"><b>${esc(x.action)}</b>${x.server ? ' · ' + esc(x.server) : ''}${x.detail ? ` <span class="mute">(${esc(x.detail)})</span>` : ''}</span><span class="mute" style="font-size:13px">${esc(x.who)}</span></div>`).join('') : '<p class="empty">Nothing yet.</p>'; });
  $('#actr').onclick = loadAct; loadAct();
  $('#pwf').onsubmit = tryIt(async e => { e.preventDefault(); await api('PUT', '/api/settings', { oldPassword: $('#op').value, newPassword: $('#np').value }); toast('Password changed'); e.target.reset(); });
}

// ---------------- import wizard ----------------
function renderWizard(step = 1) {
  if (S.es) { S.es.close(); S.es = null; }
  S.wiz = S.wiz && step > 1 ? S.wiz : { src: 'scan' };
  const W = S.wiz;
  const stepsBar = `<div class="steps">${['Find the server', 'Set it up', 'Done'].map((n, i) => `<span class="${i + 1 === step ? 'on' : ''}">${i + 1}. ${n}</span>`).join('')}</div>`;
  let body = '';
  if (step === 1) body = `<h1>Add a server</h1>${stepsBar}
    <div class="choices">${[['scan', 'Find servers in a folder', 'Point to the folder where you keep your servers, like "E:\\MC Servers". The console finds every server inside and adds the ones you pick.'], ['folder', 'Server already on this PC', 'Point to the folder of a server you already run, like your All the Mods 10 server. Nothing is moved or changed.'], ['upload', 'Upload a server pack zip', 'Downloaded "Server Files" zip from CurseForge or Modrinth. The dashboard unzips it into its servers folder.'], ['zip', 'Zip already on this PC', 'Same as upload, but pick the zip from this computer (faster for big files).']].map(([k, n, d]) => `<button type="button" class="choice" data-src="${k}" aria-pressed="${W.src === k}"><b>${n}</b><span>${d}</span></button>`).join('')}</div>
    <div class="card stack" style="margin-top:16px" id="srcbox"></div>`;
  else if (step === 2) body = `<h1>Set up ${esc(W.server.name)}</h1>${stepsBar}<div id="setup"><p class="empty">Checking the server folder…</p></div>`;
  app.innerHTML = `${S.servers.length ? topBar() : `<div class="top"><div class="logo"><i></i>Server Console<span id="verbox">${verBadge()}</span></div></div>`}<main class="stack">${S.servers.length && step === 1 ? '<div><button class="ghost sm" id="back">← Back</button></div>' : ''}${body}</main>`;
  if (S.servers.length) bindTop();
  $('#back') && ($('#back').onclick = () => openServer(S.cur || S.servers[0].id));
  if (step === 1) { $$('[data-src]').forEach(b => b.onclick = () => { W.src = b.dataset.src; $$('[data-src]').forEach(x => x.setAttribute('aria-pressed', x === b)); srcBox(); }); srcBox(); }
  if (step === 2) setupStep();
}
function srcBox() {
  const W = S.wiz, box = $('#srcbox');
  if (W.src === 'scan') {
    box.innerHTML = `<label>Folder with your servers<div class="row" style="margin-top:4px"><input id="spath" value="${esc(W.scan || '')}" placeholder="E:\\MC Servers" style="flex:1 1 260px"><button type="button" id="sbrowse">Browse…</button><button type="button" class="go" id="sgo">Find servers</button></div></label><div id="sres"></div>`;
    $('#sbrowse').onclick = () => browse(false, p => { $('#spath').value = p; $('#sgo').click(); });
    $('#sgo').onclick = tryIt(async () => {
      const root = $('#spath').value.trim(); if (!root) throw new Error('Choose the folder first.'); W.scan = root;
      $('#sres').innerHTML = '<p class="empty">Looking…</p>'; const j = await api('GET', `/api/scan?path=${encodeURIComponent(root)}`);
      $('#sres').innerHTML = j.servers.length ? `<p class="mute">Found ${j.servers.length} server${j.servers.length === 1 ? '' : 's'} in ${esc(j.root)}:</p><div class="list">${j.servers.map((x, i) => `<div><label class="chk" style="flex:1 1 300px"><input type="checkbox" data-scan="${i}" ${x.added ? 'disabled' : 'checked'}><span><b>${esc(x.name)}</b>${x.added ? ` <span class="mute">(already added as ${esc(x.added)})</span>` : ''}<div class="mute mono" style="font-size:12px;overflow-wrap:anywhere">${esc(x.dir)}</div>${x.motd ? `<div class="mute" style="font-size:13px">${esc(x.motd)}</div>` : ''}</span></label><input data-sname="${i}" value="${esc(x.name)}" aria-label="Name" style="width:auto;flex:0 1 200px" ${x.added ? 'disabled' : ''}></div>`).join('')}</div>
        <div class="row" style="margin-top:10px"><button type="button" class="go" id="sadd">Add selected servers</button></div>` : '<p class="empty">No servers found in that folder. Pick the folder that has your server folders in it.</p>';
      $('#sadd') && ($('#sadd').onclick = tryIt(async () => {
        const pick = $$('[data-scan]').filter(c => c.checked && !c.disabled).map(c => ({ dir: j.servers[c.dataset.scan].dir, name: $(`[data-sname="${c.dataset.scan}"]`).value.trim() }));
        if (!pick.length) throw new Error('Tick at least one server.');
        const r = await api('POST', '/api/servers/many', { servers: pick }); if (r.errors.length) toast(r.errors[0], true); else toast(`Added ${r.added.length} server${r.added.length === 1 ? '' : 's'}. Check each one's Server settings.`);
        await loadServers(); S.wiz = null; if (r.added[0]) { S.cur = r.added[0].id; S.tab = 'settings'; remember(); } openServer(S.cur || S.servers[0].id);
      }));
    });
    if (W.scan) $('#sgo').click();
  } else if (W.src === 'upload') {
    box.innerHTML = `<label>Name<input id="wn" placeholder="All the Mods 10"></label><label>Server pack zip<input type="file" id="wf" accept=".zip"></label>
      <div class="progress" hidden id="wp"><i></i></div><p class="mute" id="wpt"></p><div><button class="go" id="wgo">Upload and unzip</button></div>`;
    $('#wgo').onclick = () => { const f = $('#wf').files[0]; if (!f) return toast('Choose a zip file first.', true); upload(f, $('#wn').value.trim() || f.name.replace(/\.zip$/i, '')); };
  } else {
    const isZip = W.src === 'zip';
    box.innerHTML = `<label>Name<input id="wn" placeholder="All the Mods 10" value="${esc(W.name || '')}"></label>
      <label>${isZip ? 'Zip file' : 'Server folder'}<span class="hint">${isZip ? 'Browse to the .zip you downloaded.' : 'The folder that has startserver.bat, the mods folder and server.properties in it.'}</span><div class="row" style="margin-top:4px"><input id="wpath" value="${esc(W.path || '')}" placeholder="${isZip ? 'C:\\Users\\you\\Downloads\\ServerFiles.zip' : 'C:\\Users\\you\\Desktop\\ATM10 Server'}" style="flex:1 1 260px"><button type="button" id="wbrowse">Browse…</button></div></label>
      <div><button class="go" id="wgo">${isZip ? 'Unzip and continue' : 'Add this server'}</button></div>`;
    $('#wbrowse').onclick = () => browse(isZip, p => { $('#wpath').value = p; if (!$('#wn').value) $('#wn').value = p.split(/[\\/]/).filter(Boolean).pop().replace(/\.zip$/i, ''); });
    $('#wgo').onclick = tryIt(async () => {
      const p = $('#wpath').value.trim(), name = $('#wn').value.trim(); if (!p) throw new Error(isZip ? 'Choose a zip file.' : 'Choose the server folder.');
      $('#wgo').disabled = true; $('#wgo').textContent = isZip ? 'Unzipping…' : 'Adding…';
      try { const j = await api('POST', isZip ? '/api/import-zip' : '/api/servers', isZip ? { name, zip: p } : { name, dir: p }); added(j.server); }
      finally { if ($('#wgo')) { $('#wgo').disabled = false; $('#wgo').textContent = isZip ? 'Unzip and continue' : 'Add this server'; } }
    });
  }
}
function upload(file, name) {
  const xhr = new XMLHttpRequest(); $('#wp').hidden = false; $('#wgo').disabled = true;
  xhr.upload.onprogress = e => { if (e.lengthComputable) { $('#wp i').style.width = (e.loaded / e.total * 100) + '%'; $('#wpt').textContent = `${fmtB(e.loaded)} of ${fmtB(e.total)} uploaded`; } };
  xhr.upload.onload = () => $('#wpt').textContent = 'Unzipping… this can take a minute.';
  xhr.onload = () => { let j = {}; try { j = JSON.parse(xhr.responseText); } catch {} if (xhr.status === 200) added(j.server); else { toast(j.error || 'Upload failed', true); $('#wgo').disabled = false; } };
  xhr.onerror = () => { toast('Upload failed', true); $('#wgo').disabled = false; };
  xhr.open('POST', '/api/upload?name=' + encodeURIComponent(name)); xhr.send(file);
}
function added(server) { S.servers.push(server); S.cur = server.id; remember(); S.wiz.server = server; renderWizard(2); }
async function setupStep() {
  const W = S.wiz, s = (await api('GET', `/api/servers/${W.server.id}`)).server, java = await api('GET', `/api/servers/${s.id}/java`).catch(() => ({}));
  const total = S.sys ? Math.floor(S.sys.total / 1073741824) : 16, rec = Math.max(4, Math.min(12, total - 4));
  const need = java.needed || 21, javaOk = java.major === need || (!java.needed && java.major >= 21);
  $('#setup').innerHTML = `<form class="stack" id="wset">
    <div class="card stack"><h2>Checks</h2><div class="list">
      <div><span class="grow"><b>Server folder</b><div class="mute" style="font-size:13px">${esc(s.dir)}</div></span><span class="ok">Found</span></div>
      <div><span class="grow"><b>Loader</b><div class="mute" style="font-size:13px">${s.loader ? esc(s.loader) : 'Not installed yet. The dashboard installs it on first start.'}</div></span><span class="${s.loader ? 'ok' : 'warnc'}">${s.loader ? 'Ready' : 'On first start'}</span></div>
      <div><span class="grow"><b>Java</b><div class="mute" style="font-size:13px">${java.major ? 'Java ' + java.major : 'Not found'}${javaOk ? '' : ` — this pack needs Java ${need}. Get it free from adoptium.net, then click Check again.`}</div></span><span class="${javaOk ? 'ok' : 'badc'}">${javaOk ? 'Ready' : 'Needed'}</span></div>
    </div>${javaOk ? '' : '<div class="row"><button type="button" class="sm" id="recheck">Check again</button><a class="btn sm" href="https://adoptium.net/temurin/releases/?version=${need}" target="_blank" rel="noopener">Download Java ${need}</a></div>'}</div>
    <div class="card stack"><h2>Basics</h2><div class="grid">
      <label>Memory for the server: <b id="ramv">${s.ram || rec} GB</b><input type="range" id="w_ram" min="2" max="${Math.max(4, total - 2)}" value="${s.ram || rec}" style="padding:0;border:0"><span class="hint">This PC has ${total} GB. All the Mods 10: 8–12 GB.</span></label>
      ${PROPS.slice(0, 4).map(p => propField(p, s.props[p[0]] ?? { motd: s.name, 'max-players': '10', difficulty: 'normal', gamemode: 'survival' }[p[0]])).join('')}</div>
      <div class="grid">${propField(PROPS[7], s.props['white-list'] ?? 'false')}${propField(PROPS[9], s.props['allow-flight'] ?? 'true')}</div>
      <label class="chk"><input type="checkbox" id="w_eula" ${s.eula ? 'checked' : ''} required>I agree to the <a href="https://aka.ms/MinecraftEULA" target="_blank" rel="noopener">Minecraft EULA</a> (required to run a server)</label></div>
    <div class="row"><button class="go">Save and open dashboard</button>${s.eula ? '<span class="mute" style="font-size:14px">Your existing settings were loaded. Nothing changes until you save.</span>' : ''}</div></form>`;
  $('#w_ram').oninput = e => $('#ramv').textContent = e.target.value + ' GB';
  $('#recheck') && ($('#recheck').onclick = () => setupStep());
  $('#wset').onsubmit = tryIt(async e => {
    e.preventDefault(); S.cur = s.id;
    await saveServer({ ramGB: +$('#w_ram').value, eula: $('#w_eula').checked, props: readPropFields($('#wset')) });
    S.wiz = null; S.tab = 'overview'; await loadServers(); toast('All set. Click Start server when you\'re ready.'); openServer(s.id);
  });
}
async function browse(wantZip, done) {
  const dlg = $('#dlg'); let curPath = '';
  const load = tryIt(async p => {
    const j = await api('GET', '/api/browse' + (p ? '?path=' + encodeURIComponent(p) : '')); curPath = j.path;
    dlg.innerHTML = `<div class="dh"><b style="overflow-wrap:anywhere">${esc(j.path || 'Choose a place')}</b><button class="sm ghost" data-x>Close</button></div>
      <div class="db">${j.isServer && !wantZip ? '<p class="ok"><b>This looks like a Minecraft server folder.</b></p>' : ''}<div class="list">
      ${j.parent != null && j.path ? `<div><button class="sm ghost" data-go="${esc(j.parent)}">⬆ Up one folder</button></div>` : ''}
      ${j.dirs.map(d => `<div><button class="sm ghost" style="border:0;justify-content:flex-start" data-go="${esc(d.path)}">📁 ${esc(d.name)}</button></div>`).join('')}
      ${wantZip ? j.files.map(f => `<div><button class="sm ghost" style="border:0" data-pick="${esc(f.path)}">🗜 ${esc(f.name)}</button></div>`).join('') : ''}</div></div>
      <div class="df">${!wantZip && j.path ? '<button class="go" data-use>Use this folder</button>' : ''}<button data-x class="ghost">Cancel</button></div>`;
    dlg.querySelectorAll('[data-go]').forEach(b => b.onclick = () => load(b.dataset.go));
    dlg.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => { dlg.close(); done(b.dataset.pick); });
    dlg.querySelectorAll('[data-x]').forEach(b => b.onclick = () => dlg.close());
    const u = dlg.querySelector('[data-use]'); if (u) u.onclick = () => { dlg.close(); done(curPath); };
  });
  await load(''); if (!dlg.open) dlg.showModal();
}
function confirmDlg(title, text, okText, cls = 'go') {
  return new Promise(res => {
    const dlg = $('#dlg');
    dlg.innerHTML = `<div class="dh"><b>${esc(title)}</b></div><div class="db"><p>${esc(text)}</p></div><div class="df"><button class="ghost" data-n>Cancel</button><button class="${cls}" data-y>${esc(okText)}</button></div>`;
    const end = v => { dlg.close(); res(v); };
    dlg.querySelector('[data-y]').onclick = () => end(true); dlg.querySelector('[data-n]').onclick = () => end(false);
    dlg.oncancel = () => res(false); dlg.showModal(); dlg.querySelector('[data-y]').focus();
  });
}

setInterval(() => { if ($('#pill')) controls(); }, 30000);
boot().catch(e => { app.innerHTML = `<p class="loading">Could not reach the dashboard: ${esc(e.message)}</p>`; });
}
