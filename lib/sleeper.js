// Sleep mode: while a server is asleep, this answers on its Minecraft port in its place.
// - In the server list, players see it with a "Sleeping" message.
// - When someone tries to join, they get "Waking up, try again in a few minutes" and the real
//   server is started (only for people on the whitelist, when the whitelist is on, so internet
//   scanners can't wake it).
// Speaks just enough of the Minecraft protocol: handshake, status + ping, and login start.
'use strict';
const net = require('net'), fs = require('fs'), path = require('path');

// ---- tiny Minecraft protocol helpers
function readVarInt(buf, pos) {
  let n = 0, shift = 0, b;
  do { if (pos >= buf.length) return null; b = buf[pos++]; n |= (b & 0x7f) << shift; shift += 7; if (shift > 35) throw new Error('bad varint'); } while (b & 0x80);
  return [n, pos];
}
function varInt(n) { const out = []; n >>>= 0; do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; out.push(b); } while (n); return Buffer.from(out); }
const str = s => { const b = Buffer.from(s, 'utf8'); return Buffer.concat([varInt(b.length), b]); };
function readStr(buf, pos) { const r = readVarInt(buf, pos); if (!r) return null; const [len, p] = r; if (p + len > buf.length) return null; return [buf.toString('utf8', p, p + len), p + len]; }
const packet = (id, ...parts) => { const body = Buffer.concat([varInt(id), ...parts]); return Buffer.concat([varInt(body.length), body]); };

class Sleeper {
  // opts: { port, host, motd, version, maxPlayers, icon (base64 png), allowed(name) -> 'ok' | 'denied text', onWake(name) }
  constructor(opts) { this.o = opts; this.server = null; this.woken = false; }
  start() {
    return new Promise((ok, fail) => {
      const srv = net.createServer(sock => this.handle(sock));
      srv.once('error', fail);
      srv.listen(this.o.port, this.o.host || undefined, () => { srv.removeListener('error', fail); srv.on('error', () => {}); this.server = srv; ok(); });
    });
  }
  close() {
    return new Promise(res => { if (!this.server) return res(); const s = this.server; this.server = null; for (const c of this.socks || []) c.destroy(); s.close(() => res()); setTimeout(res, 2000); });
  }
  handle(sock) {
    (this.socks = this.socks || new Set()).add(sock); sock.on('close', () => this.socks.delete(sock));
    sock.setTimeout(10000, () => sock.destroy()); sock.on('error', () => {});
    let buf = Buffer.alloc(0), state = 0, protocol = 767;
    sock.on('data', d => {
      buf = Buffer.concat([buf, d]); if (buf.length > 65536) return sock.destroy();
      if (state === 0 && buf[0] === 0xfe) return sock.destroy();     // very old clients' ping: ignore
      try {
        for (;;) {
          const L = readVarInt(buf, 0); if (!L) return; const [len, p0] = L; if (buf.length < p0 + len) return;
          const pk = buf.subarray(p0, p0 + len); buf = buf.subarray(p0 + len);
          const I = readVarInt(pk, 0); if (!I) return sock.destroy(); const [id, p] = I;
          if (state === 0 && id === 0) {                                   // handshake
            const v = readVarInt(pk, p); protocol = v[0]; const a = readStr(pk, v[1]); const next = readVarInt(pk, a[1] + 2);
            state = next[0] === 1 ? 1 : 2;
          } else if (state === 1 && id === 0) {                            // status request
            sock.write(packet(0, str(JSON.stringify(this.status(protocol)))));
          } else if (state === 1 && id === 1) {                            // ping
            sock.end(packet(1, pk.subarray(p, p + 8)));
          } else if (state === 2 && id === 0) {                            // login start: someone wants to play
            const n = readStr(pk, p), name = n ? n[0] : '';
            const verdict = this.o.allowed ? this.o.allowed(name) : 'ok';
            const text = verdict === 'ok' ? (this.woken ? this.o.wakingText : this.o.wakeText) : verdict;
            sock.end(packet(0, str(JSON.stringify({ text }))));
            if (verdict === 'ok' && !this.woken) { this.woken = true; setImmediate(() => this.o.onWake(name)); }
            return;
          } else return sock.destroy();
        }
      } catch { sock.destroy(); }
    });
  }
  status(protocol) {
    const s = { version: { name: this.o.version || '1.21.1', protocol }, players: { max: this.o.maxPlayers || 20, online: 0, sample: [] },
      description: { text: this.woken ? '⏰ Waking up... try again in a few minutes' : (this.o.motd || '💤 Sleeping - join to wake it up') }, enforcesSecureChat: false };
    if (this.o.icon) s.favicon = 'data:image/png;base64,' + this.o.icon;
    return s;
  }
}

// Is this player allowed to wake the server? (the whitelist decides, if it's on)
function wakePolicy(dir, props) {
  const on = /^true$/i.test(props['white-list'] || props['enforce-whitelist'] || '');
  return name => {
    if (!/^[A-Za-z0-9_]{2,16}$/.test(name)) return 'Invalid name.';
    if (!on) return 'ok';
    let list = []; try { list = JSON.parse(fs.readFileSync(path.join(dir, 'whitelist.json'), 'utf8')); } catch {}
    let ops = []; try { ops = JSON.parse(fs.readFileSync(path.join(dir, 'ops.json'), 'utf8')); } catch {}
    return [...list, ...ops].some(e => String(e.name).toLowerCase() === name.toLowerCase()) ? 'ok' : "You're not on this server's whitelist. Ask for access in our Discord (/signup).";
  };
}
function serverIcon(dir) { try { return fs.readFileSync(path.join(dir, 'server-icon.png')).toString('base64'); } catch { return null; } }

module.exports = { Sleeper, wakePolicy, serverIcon, _proto: { varInt, readVarInt, str, readStr, packet } };
