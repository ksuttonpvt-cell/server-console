// RCON client test against a pretend Minecraft RCON server.
'use strict';
process.env.MCD_NO_SELFUPDATE = process.env.MCD_NO_SELFUPDATE || '1';   // test copies never update themselves from the real GitHub
const net = require('net'), rcon = require('../lib/rcon');
let ok = 0, bad = 0; const check = (n, c, x = '') => { c ? ok++ : bad++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${c ? '' : '  ' + x}`); };
const pkt = (id, type, body) => { const b = Buffer.from(body), p = Buffer.alloc(14 + b.length); p.writeInt32LE(10 + b.length, 0); p.writeInt32LE(id, 4); p.writeInt32LE(type, 8); b.copy(p, 12); return p; };
const srv = net.createServer(s => {
  let buf = Buffer.alloc(0);
  s.on('data', d => { buf = Buffer.concat([buf, d]);
    while (buf.length >= 4) { const len = buf.readInt32LE(0); if (buf.length < 4 + len) return;
      const id = buf.readInt32LE(4), type = buf.readInt32LE(8), body = buf.toString('utf8', 12, 4 + len - 2); buf = buf.subarray(4 + len);
      if (type === 3) s.write(pkt(body === 'pw' ? id : -1, 2, ''));
      else if (body === 'stop') s.destroy();            // a real server closes the connection as it stops
      else s.write(pkt(id, 0, `ran ${body}`));
    } });
}).listen(0, async () => {
  const port = srv.address().port;
  check('runs a command', await rcon.command({ port, password: 'pw' }, 'list') === 'ran list');
  check('"stop" counts as done when the server closes the connection', await rcon.command({ port, password: 'pw' }, 'stop').then(() => true, () => false));
  check('wrong password is reported', await rcon.command({ port, password: 'nope' }, 'list').then(() => false, e => /password is wrong/.test(e.message)));
  check('RCON off is reported', await rcon.command({ port: 1, password: 'pw' }, 'list').then(() => false, e => /not reachable/.test(e.message)));
  check('settings read from server.properties', JSON.stringify(rcon.fromProps({ 'enable-rcon': 'true', 'rcon.password': 'pw', 'rcon.port': '25599' })) === JSON.stringify({ host: '127.0.0.1', port: 25599, password: 'pw' }) && rcon.fromProps({ 'enable-rcon': 'false' }) === null);
  srv.close(); console.log(`\n${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
});
