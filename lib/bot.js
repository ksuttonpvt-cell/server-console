// Discord bot: slash commands to see and control servers from Discord.
// Uses Node's built-in WebSocket (Node 22 or newer), so no packages are needed.
'use strict';

const API = process.env.MCD_DISCORD_API || 'https://discord.com/api/v10';
const GATEWAY = process.env.MCD_DISCORD_GATEWAY || 'wss://gateway.discord.gg/?v=10&encoding=json';
const INTENTS = 1; // GUILDS only: slash commands need nothing more, and no privileged intents
const EPHEMERAL = 64;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const NOPING = { parse: [] };
function quiet(b) {   // no pings from anything the bot says (names come from players and members)
  if (!b || typeof b !== 'object' || Array.isArray(b)) return b;
  if (b.data && typeof b.data === 'object' && !b.data.allowed_mentions && (b.data.content || b.data.embeds)) return { ...b, data: { ...b.data, allowed_mentions: NOPING } };
  if (!b.allowed_mentions && (b.content || b.embeds)) return { ...b, allowed_mentions: NOPING };
  return b;
}
async function rest(token, method, route, body) {
  body = quiet(body);
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch(API + route, { method, headers: { authorization: `Bot ${token}`, 'content-type': 'application/json', 'user-agent': 'DiscordBot (server-console, 1.0)' }, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 429) { const j = await r.json().catch(() => ({})); await sleep(Math.min(10, j.retry_after || 2) * 1000); continue; }
    if (!r.ok) { const e = new Error(`Discord answered ${r.status} for ${method} ${route.split('/').slice(0, 3).join('/')}`); e.status = r.status; e.body = await r.text().catch(() => ''); throw e; }
    return r.status === 204 ? null : r.json().catch(() => null);
  }
  throw new Error('Discord kept asking to slow down');
}

// handler: { commands() -> [command definitions], plan(name, opts, member) -> { deny?, ephemeral? },
//            run(name, opts, who) -> message body }
class Bot {
  constructor({ token, handler, log = () => {} }) {
    this.token = token; this.handler = handler; this.log = log;
    this.state = 'off'; this.error = null; this.user = null; this.appId = null; this.guilds = new Set();
    this.ws = null; this.hb = null; this.seq = null; this.acked = true; this.attempts = 0; this.stopped = true; this.regT = null;
  }
  info() { return { state: this.state, error: this.error, user: this.user && (this.user.global_name || this.user.username), appId: this.appId, guilds: this.guilds.size,
    invite: this.appId ? `https://discord.com/oauth2/authorize?client_id=${this.appId}&scope=bot%20applications.commands&permissions=268454912` : null }; }   // Manage Roles (player role) + View Channel, Send Messages, Embed Links (control panel)

  start() {
    if (typeof WebSocket === 'undefined') { this.state = 'error'; this.error = 'The Discord bot needs Node.js 22 or newer. Install the latest LTS from nodejs.org.'; return; }
    if (!this.token) { this.state = 'off'; return; }
    this.stopped = false; this.connect();
  }
  stop() { this.stopped = true; clearInterval(this.hb); clearTimeout(this.regT); try { this.ws && this.ws.close(1000); } catch {} this.ws = null; this.state = 'off'; }

  connect() {
    if (this.stopped) return;
    this.state = 'connecting'; this.error = null;
    let ws; try { ws = new WebSocket(GATEWAY); } catch (e) { return this.retry('Could not reach Discord: ' + e.message); }
    this.ws = ws;
    ws.onmessage = ev => { let p; try { p = JSON.parse(ev.data); } catch { return; } this.onPacket(p).catch(e => this.log('Bot error: ' + e.message)); };
    ws.onerror = () => {};
    ws.onclose = ev => {
      clearInterval(this.hb); if (this.ws !== ws || this.stopped) return;
      if (ev.code === 4004) { this.state = 'error'; this.error = 'Discord says the bot token is wrong. Copy a new one from the Developer Portal (Bot → Reset Token).'; this.stopped = true; return; }
      if (ev.code === 4013 || ev.code === 4014) { this.state = 'error'; this.error = 'Discord refused the connection settings (code ' + ev.code + ').'; this.stopped = true; return; }
      this.retry(`Disconnected from Discord (code ${ev.code}). Reconnecting...`);
    };
  }
  retry(msg) {
    if (this.stopped) return;
    this.state = 'connecting'; this.error = msg; this.attempts++;
    setTimeout(() => this.connect(), Math.min(60, 5 * this.attempts) * 1000);
  }
  send(op, d) { try { this.ws && this.ws.readyState === 1 && this.ws.send(JSON.stringify({ op, d })); } catch {} }

  async onPacket(p) {
    if (p.s != null) this.seq = p.s;
    if (p.op === 10) {                       // hello: start heartbeats, then identify
      clearInterval(this.hb); this.acked = true;
      this.hb = setInterval(() => {
        if (!this.acked) { try { this.ws.close(4000); } catch {} return; } // no answer to the last heartbeat: reconnect
        this.acked = false; this.send(1, this.seq);
      }, p.d.heartbeat_interval);
      this.send(2, { token: this.token, intents: INTENTS, properties: { os: process.platform, browser: 'server-console', device: 'server-console' } });
    } else if (p.op === 11) this.acked = true;
    else if (p.op === 1) this.send(1, this.seq);
    else if (p.op === 7 || p.op === 9) { try { this.ws.close(4000); } catch {} }
    else if (p.op === 0) {
      if (p.t === 'READY') {
        this.user = p.d.user; this.appId = p.d.application && p.d.application.id; this.state = 'online'; this.error = null; this.attempts = 0;
        this.guilds = new Set((p.d.guilds || []).map(g => g.id));
        this.log(`Discord bot online as ${this.user.username}.`); this.refreshCommands(0);
      } else if (p.t === 'GUILD_CREATE') { if (!this.guilds.has(p.d.id)) { this.guilds.add(p.d.id); } this.refreshCommands(1000); }
      else if (p.t === 'GUILD_DELETE') this.guilds.delete(p.d.id);
      else if (p.t === 'INTERACTION_CREATE') await this.onInteraction(p.d);
    }
  }

  // Server commands per Discord server ("guild"): they show up right away, unlike global ones.
  refreshCommands(delay = 2000) {
    clearTimeout(this.regT);
    this.regT = setTimeout(async () => {
      if (this.state !== 'online' || !this.appId) return;
      const cmds = this.handler.commands();
      for (const g of this.guilds) {
        try { await rest(this.token, 'PUT', `/applications/${this.appId}/guilds/${g}/commands`, cmds); }
        catch (e) { this.log(`Could not set up commands in a Discord server: ${e.message}`); }
      }
    }, delay);
  }

  // any other Discord request (posting and editing the control panel)
  api(method, route, body) { return rest(this.token, method, route, body); }
  // give (PUT) or take away (DELETE) a role
  async role(method, guildId, userId, roleId) {
    try { await rest(this.token, method, `/guilds/${guildId}/members/${userId}/roles/${roleId}`); return null; }
    catch (e) {
      const why = e.status === 403 ? "the bot isn't allowed to: give it the Manage Roles permission and drag its role above that role in Server Settings → Roles"
        : e.status === 404 ? "that member or role wasn't found (did they leave the Discord, or was the role deleted?)" : e.message;
      this.log(`Could not ${method === 'PUT' ? 'give' : 'remove'} a role: ${why}`); return why;
    }
  }
  // Sends someone a direct message. Fails quietly if they don't accept DMs.
  async dm(userId, body) {
    try { const ch = await rest(this.token, 'POST', '/users/@me/channels', { recipient_id: userId }); await rest(this.token, 'POST', `/channels/${ch.id}/messages`, body); return true; }
    catch (e) { this.log(`Could not send a Discord DM: ${e.message}`); return false; }
  }

  async onInteraction(i) {
    if (!i.data) return;
    const u = (i.member && i.member.user) || i.user || {};
    const who = { id: u.id, name: u.global_name || u.username || 'someone', guild: i.guild_id || null, channel: i.channel_id || null };
    const reply = data => rest(this.token, 'POST', `/interactions/${i.id}/${i.token}/callback`, data);
    if (i.type === 3) {                       // a button was clicked
      let out; try { out = await this.handler.button(i.data.custom_id, i.member || null, who); } catch (e) { out = { reply: { content: '⚠️ ' + e.message, flags: EPHEMERAL } }; }
      if (out && out.update) return reply({ type: 7, data: out.update }).catch(e => this.log('Could not answer a button: ' + e.message));
      if (out && out.reply) return reply({ type: 4, data: out.reply }).catch(() => {});
      return;
    }
    if (i.type !== 2) return;                 // otherwise only slash commands
    // options, including a subcommand like "/whitelist add": { sub: 'add', player: ... }
    const top = i.data.options || [], sub = top[0] && (top[0].type === 1 || top[0].type === 2) ? top[0] : null;
    const opts = Object.fromEntries(((sub ? sub.options : top) || []).map(o => [o.name, o.value]));
    if (sub) opts.sub = sub.name;
    const name = i.data.name;
    let plan;
    try { plan = this.handler.plan(name, opts, i.member || null); } catch (e) { plan = { deny: e.message }; }
    if (plan.deny) return reply({ type: 4, data: { content: plan.deny, flags: EPHEMERAL } }).catch(() => {});
    await reply({ type: 5, data: { flags: plan.ephemeral ? EPHEMERAL : 0 } });   // "thinking...", answer follows
    let out;
    try { out = await this.handler.run(name, opts, who); } catch (e) { out = { content: '⚠️ ' + e.message }; }
    await rest(this.token, 'PATCH', `/webhooks/${this.appId}/${i.token}/messages/@original`, out).catch(e => this.log('Could not answer in Discord: ' + e.message));
  }
}

module.exports = { Bot, rest };
