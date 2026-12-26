// A small stand-in for Discord: the bot gateway (WebSocket) and the REST calls the bot makes.
// No packages: the WebSocket server side is written by hand (enough for tests).
'use strict';
const http = require('http'), crypto = require('crypto');

function frame(text) {
  const p = Buffer.from(text); let head;
  if (p.length < 126) head = Buffer.from([0x81, p.length]);
  else if (p.length < 65536) { head = Buffer.alloc(4); head[0] = 0x81; head[1] = 126; head.writeUInt16BE(p.length, 2); }
  else { head = Buffer.alloc(10); head[0] = 0x81; head[1] = 127; head.writeBigUInt64BE(BigInt(p.length), 2); }
  return Buffer.concat([head, p]);
}
function* readFrames(state, chunk) {
  state.buf = Buffer.concat([state.buf, chunk]);
  for (;;) {
    const b = state.buf; if (b.length < 2) return;
    const op = b[0] & 15, masked = b[1] & 128; let len = b[1] & 127, off = 2;
    if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); off = 4; } else if (len === 127) { if (b.length < 10) return; len = Number(b.readBigUInt64BE(2)); off = 10; }
    const need = off + (masked ? 4 : 0) + len; if (b.length < need) return;
    let data = b.subarray(off + (masked ? 4 : 0), need);
    if (masked) { const k = b.subarray(off, off + 4); data = Buffer.from(data.map((x, i) => x ^ k[i % 4])); }
    state.buf = b.subarray(need); yield { op, text: data.toString() };
  }
}

function start({ appId = '999', guildId = '777', token = 'test-token' } = {}) {
  const log = [], sockets = new Set(); let seq = 0;
  const ctl = {}; let msgN = 0;   // ctl.failRoles = true: role changes are refused like a bot without Manage Roles
  const server = http.createServer((req, res) => {
    let t = ''; req.on('data', d => t += d); req.on('end', () => {
      const entry = { method: req.method, url: req.url, auth: req.headers.authorization, body: t ? JSON.parse(t) : null }; log.push(entry);
      if (ctl.failRoles && /\/roles\/\d+$/.test(req.url)) { res.writeHead(403, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ message: 'Missing Permissions', code: 50013 })); }
      if (/\/roles\/\d+$/.test(req.url)) { res.writeHead(204); return res.end(); }
      res.writeHead(entry.method === 'POST' && /\/callback$/.test(req.url) ? 204 : 200, { 'content-type': 'application/json' });
      if (/\/users\/@me\/channels$/.test(req.url)) return res.end(JSON.stringify({ id: 'dm-' + (entry.body && entry.body.recipient_id) }));   // opening a DM
      if (entry.method === 'POST' && /\/channels\/[^/]+\/messages$/.test(req.url)) return res.end(JSON.stringify({ id: 'msg' + (++msgN), ...(entry.body || {}) }));   // a new message gets an id
      res.end(/\/callback$/.test(req.url) ? '' : JSON.stringify(entry.body || {}));
    });
  });
  server.on('upgrade', (req, sock) => {
    const accept = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    sockets.add(sock); const st = { buf: Buffer.alloc(0) };
    const send = obj => sock.write(frame(JSON.stringify(obj)));
    send({ op: 10, d: { heartbeat_interval: 2000 } });
    sock.on('data', chunk => { for (const f of readFrames(st, chunk)) {
      if (f.op === 8) { sock.end(); return; }
      const p = JSON.parse(f.text); log.push({ gateway: p.op, d: p.d });
      if (p.op === 1) send({ op: 11 });
      if (p.op === 2) {
        if (p.d.token !== token) { sock.write(Buffer.from([0x88, 2, 0x0f, 0xa4])); sock.end(); return; } // close 4004
        send({ op: 0, t: 'READY', s: ++seq, d: { user: { id: '1', username: 'Server Console' }, application: { id: appId }, guilds: [{ id: guildId, unavailable: true }] } });
        send({ op: 0, t: 'GUILD_CREATE', s: ++seq, d: { id: guildId } });
      }
    } });
    sock.on('close', () => sockets.delete(sock)); sock.on('error', () => {});
  });
  // send a slash command as if a Discord user typed it
  let iid = 1000;
  function command(name, options = {}, member = { user: { id: '42', username: 'Steve' }, roles: [], permissions: '0' }) {
    const id = String(iid++), tok = 'itok' + id;
    const d = { id, token: tok, type: 2, guild_id: guildId, channel_id: 'chan1', member, data: { name, options: Object.entries(options).map(([n, v]) => ({ name: n, type: 3, value: v })) } };
    for (const s of sockets) s.write(frame(JSON.stringify({ op: 0, t: 'INTERACTION_CREATE', s: ++seq, d })));
    return tok;
  }
  // "/name sub option:value", e.g. /whitelist add player:Steve
  function subcommand(name, sub, options = {}, member) {
    const id = String(iid++), tok = 'itok' + id, m = member || { user: { id: '42', username: 'Steve' }, roles: [], permissions: '0' };
    const d = { id, token: tok, type: 2, guild_id: guildId, member: m, data: { name, options: [{ type: 1, name: sub, options: Object.entries(options).map(([n, v]) => ({ name: n, type: 3, value: v })) }] } };
    for (const s of sockets) s.write(frame(JSON.stringify({ op: 0, t: 'INTERACTION_CREATE', s: ++seq, d })));
    return tok;
  }
  // a click on a button with this custom_id
  function click(customId, member) {
    const id = String(iid++), tok = 'itok' + id, m = member || { user: { id: '42', username: 'Steve' }, roles: [], permissions: '0' };
    const d = { id, token: tok, type: 3, guild_id: guildId, channel_id: 'chan1', member: m, data: { custom_id: customId, component_type: 2 } };
    for (const s of sockets) s.write(frame(JSON.stringify({ op: 0, t: 'INTERACTION_CREATE', s: ++seq, d })));
    return tok;
  }
  return new Promise(ok => server.listen(0, '127.0.0.1', () => {
    const port = server.address().port;
    ok(Object.assign(ctl, { api: `http://127.0.0.1:${port}/api/v10`, gateway: `ws://127.0.0.1:${port}/?v=10&encoding=json`, log, command, subcommand, click, close: () => { for (const s of sockets) s.destroy(); server.close(); } }));
  }));
}
module.exports = { start };
