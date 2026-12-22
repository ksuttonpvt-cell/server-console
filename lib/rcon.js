// Minimal RCON client (Minecraft's remote console). Used to stop a server cleanly
// when the console no longer has its window, e.g. after the console itself restarted.
'use strict';
const net = require('net');

function packet(id, type, body) {
  const b = Buffer.from(body, 'utf8'), p = Buffer.alloc(14 + b.length);
  p.writeInt32LE(10 + b.length, 0); p.writeInt32LE(id, 4); p.writeInt32LE(type, 8); b.copy(p, 12); return p;
}

// Runs one command. Resolves with the reply text; rejects if RCON is off or the password is wrong.
function command({ host = '127.0.0.1', port = 25575, password }, cmd, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const s = net.connect(port, host); let buf = Buffer.alloc(0), authed = false, done = false;
    const finish = (err, val) => { if (done) return; done = true; clearTimeout(t); s.destroy(); err ? reject(err) : resolve(val); };
    const t = setTimeout(() => finish(cmd === 'stop' && authed ? null : new Error('RCON did not answer in time.'), ''), timeoutMs);
    s.on('connect', () => s.write(packet(1, 3, password || '')));
    s.on('error', e => finish(cmd === 'stop' && authed ? null : new Error('RCON is not reachable: ' + e.message), ''));
    s.on('close', () => finish(authed && cmd === 'stop' ? null : new Error('RCON closed the connection.'), ''));   // "stop" closes it: that's success
    s.on('data', d => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 4) {
        const len = buf.readInt32LE(0); if (buf.length < 4 + len) return;
        const id = buf.readInt32LE(4), body = buf.toString('utf8', 12, 4 + len - 2); buf = buf.subarray(4 + len);
        if (!authed) { if (id === -1) return finish(new Error('The RCON password is wrong.')); authed = true; s.write(packet(2, 2, cmd)); }
        else return finish(null, body);
      }
    });
  });
}

// RCON settings from server.properties, or null if RCON is off
function fromProps(props) {
  if (String(props['enable-rcon']).trim() !== 'true' || !props['rcon.password']) return null;
  return { host: '127.0.0.1', port: +props['rcon.port'] || 25575, password: String(props['rcon.password']).trim() };
}

module.exports = { command, fromProps };
