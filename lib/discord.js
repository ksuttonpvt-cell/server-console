// Discord through webhooks: alert messages and one live status message per
// server that edits itself. No packages needed.
'use strict';
const https = require('https');

const COLOR = { green: 0x57f287, yellow: 0xfee75c, red: 0xed4245, grey: 0x95a5a6, blue: 0x5865f2 };
const HOSTS = /^(discord|discordapp|canary\.discord|ptb\.discord)\.com$/;

// Tests replace this to capture requests instead of calling Discord.
let transport = process.env.MCD_DISCORD_MOCK ? mockTransport : defaultTransport;
function setTransport(fn) { transport = fn || defaultTransport; }
// Test mode: send to a local stand-in instead of Discord (set MCD_DISCORD_MOCK=http://127.0.0.1:port)
function mockTransport(method, url, body) {
  return new Promise((res, rej) => {
    const data = JSON.stringify({ method, url, body });
    const r = require('http').request(process.env.MCD_DISCORD_MOCK, { method: 'POST', headers: { 'content-type': 'application/json' } }, resp => { let t = ''; resp.on('data', d => t += d); resp.on('end', () => res(JSON.parse(t))); });
    r.on('error', rej); r.end(data);
  });
}

function validUrl(url) {
  try { const u = new URL(url); return u.protocol === 'https:' && HOSTS.test(u.hostname) && /\/api\/webhooks\/\d+\/[\w-]+/.test(u.pathname); } catch { return false; }
}
const base = url => String(url).split('?')[0].replace(/\/+$/, '');

function defaultTransport(method, url, body) {
  return new Promise((res, rej) => {
    const data = body ? JSON.stringify(body) : '';
    const r = https.request(url, { method, headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } }, resp => {
      let txt = ''; resp.on('data', d => txt += d); resp.on('end', () => {
        let json = null; try { json = txt ? JSON.parse(txt) : null; } catch {}
        res({ status: resp.statusCode, json, retryAfter: Number(resp.headers['retry-after']) || (json && json.retry_after) || 0 });
      });
    });
    r.on('error', rej); r.setTimeout(15000, () => r.destroy(new Error('Discord did not answer'))); r.end(data);
  });
}

// Names in messages come from players and Discord members: show @everyone, @here and <@...>
// as text, never as pings.
const noPings = b => (b && typeof b === 'object' && !Array.isArray(b) && !b.allowed_mentions && (b.content || b.embeds)) ? { ...b, allowed_mentions: { parse: [] } } : b;
async function call(method, url, body) {
  if (!validUrl(url)) throw new Error('That is not a Discord webhook URL.');
  body = noPings(body);
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await transport(method, url, body);
    if (r.status === 429) { await new Promise(ok => setTimeout(ok, Math.min(10, r.retryAfter || 2) * 1000)); continue; }
    if (r.status >= 300) { const e = new Error(`Discord answered ${r.status}`); e.status = r.status; throw e; }
    return r.json;
  }
  throw new Error('Discord kept asking to slow down');
}

// Posts a message. With wait=true Discord returns it, including its id.
const post = (url, payload, wait = false) => call('POST', base(url) + (wait ? '?wait=true' : ''), payload);
const edit = (url, id, payload) => call('PATCH', `${base(url)}/messages/${id}`, payload);

// ---------- message builders ----------
const unix = t => Math.floor(t / 1000);
const clip = (s, n = 1024) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n - 4) + ' ...' : s || '-'; };
const field = (name, value, inline = true) => ({ name, value: clip(value), inline });

// Pack version from the MOTD, e.g. "All The Mods 10 - 8.8" -> "8.8"
function packVersion(motd) { const m = String(motd || '').replace(/§./g, '').match(/\d+(?:\.\d+)+/g); return m ? m[m.length - 1] : null; }

function tpsLabel(tps) { return tps >= 19.5 ? 'Smooth' : tps >= 15 ? 'A bit laggy' : 'Laggy'; }

// info: { name, state, address, players[], maxPlayers, tps, mspt, readyAt, motd, mcVersion, ram, ramMax, cpu, sys, restarting, crash, intervalSec }
function statusEmbed(info) {
  const e = { fields: [], timestamp: new Date().toISOString(), footer: { text: `Updates every ${info.intervalSec || 60} seconds  |  Last checked` } };
  const join = info.address ? `**Join:** \`${info.address}\`` : '';
  const pack = packVersion(info.motd);
  if (info.state === 'sleeping') {
    e.title = `💤 ${info.name} is SLEEPING`; e.color = COLOR.blue;
    e.description = ['Nobody was playing, so it went to sleep to save power.', info.address ? `**Join \`${info.address}\` to wake it up** (it takes a few minutes to start).` : '**Join to wake it up** (it takes a few minutes to start).'].join('\n');
    if (pack) e.fields.push(field('Modpack', pack));
    return e;
  }
  if (info.state === 'running') {
    const laggy = info.tps != null && info.tps < 15;
    e.title = `${laggy ? '🟡' : '🟢'} ${info.name} is ONLINE${laggy ? ' (laggy)' : ''}`;
    e.color = laggy ? COLOR.yellow : COLOR.green;
    e.description = [join, info.motd ? `*${String(info.motd).replace(/§./g, '')}*` : ''].filter(Boolean).join('\n') || null;
    const n = info.players.length;
    e.fields.push(field('Players', `${n}${info.maxPlayers ? ' / ' + info.maxPlayers : ''}`));
    if (info.readyAt) e.fields.push(field('Online since', `<t:${unix(info.readyAt)}:R>`));
    if (info.tps != null) e.fields.push(field('Performance', `${info.tps.toFixed(1)} TPS - ${tpsLabel(info.tps)}${info.mspt != null ? `\n${info.mspt.toFixed(1)} ms/tick` : ''}`));
    if (pack) e.fields.push(field('Modpack', `${info.packName || ''} ${pack}`.trim()));
    if (info.mcVersion) e.fields.push(field('Minecraft', info.mcVersion));
    e.fields.push(field("Who's online", n ? info.players.map(p => `- ${p}`).join('\n') : 'Nobody right now. Be the first!', false));
  } else if (info.state === 'starting' || info.state === 'stopping' || info.restarting) {
    const word = info.restarting ? 'RESTARTING' : info.state === 'starting' ? 'STARTING' : 'STOPPING';
    e.title = `🟡 ${info.name} is ${word}`; e.color = COLOR.yellow;
    e.description = info.restarting ? 'Daily restart and backup in progress. Back in a few minutes!'
      : info.state === 'starting' ? 'The server is booting up. This usually takes a few minutes. Hang tight!' : 'The server is shutting down.';
  } else {
    const crashed = info.state === 'crashed';
    e.title = `🔴 ${info.name} is ${crashed ? 'DOWN (crashed)' : 'OFFLINE'}`; e.color = COLOR.red;
    e.description = crashed ? `The server crashed.${info.crash ? `\n**Why:** ${clip(info.crash, 300)}` : ''}` : "The server isn't running right now. Check back soon!";
    if (info.downSince) e.fields.push(field('Down since', `<t:${unix(info.downSince)}:R>`));
  }
  if (info.ram || info.sys) {
    const parts = [];
    if (info.sys && info.sys.cpu != null) parts.push(`CPU ${Math.round(info.sys.cpu)}%`);
    if (info.sys) parts.push(`RAM ${(info.sys.used / 2 ** 30).toFixed(1)} / ${(info.sys.total / 2 ** 30).toFixed(1)} GB`);
    if (info.ram) parts.push(`Minecraft ${(info.ram / 2 ** 30).toFixed(1)} GB`);
    if (parts.length) e.fields.push(field('Server PC', parts.join('  |  '), false));
  }
  if (info.icon) e.thumbnail = { url: info.icon };
  return e;
}

const ALERT = {
  start: ['🟢', COLOR.green], stop: ['⚪', COLOR.grey], crash: ['🔴', COLOR.red], join: ['📥', COLOR.green], leave: ['📤', COLOR.grey],
  backup: ['💾', COLOR.green], backupbad: ['⚠️', COLOR.red], daily: ['🔄', COLOR.yellow], lag: ['🐢', COLOR.yellow], disk: ['⚠️', COLOR.yellow], update: ['🆕', COLOR.blue], signup: ['📝', COLOR.blue], sleep: ['💤', COLOR.blue], pregen: ['🗺️', COLOR.green], info: ['ℹ️', COLOR.blue],
};
function alertEmbed(kind, title, text) {
  const [icon, color] = ALERT[kind] || ALERT.info;
  return { title: `${icon} ${title}`, description: clip(text, 2000), color, timestamp: new Date().toISOString() };
}

module.exports = { noPings, setTransport, validUrl, post, edit, statusEmbed, alertEmbed, packVersion, COLOR };
