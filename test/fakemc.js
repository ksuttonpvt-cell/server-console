// A pretend Minecraft server for tests: prints log lines the console reacts to.
'use strict';
const fs = require('fs'), path = require('path');
const say = l => process.stdout.write(`[12:00:00] [Server thread/INFO] [minecraft/DedicatedServer]: ${l}\n`);
const players = new Set(); let tps = 20;
setInterval(() => {}, 1 << 30); // keep running when the console's pipe closes, like a real server
say('Starting minecraft server version 1.21.1');
// a mod named crashme.jar makes the pretend server fail to start, like a broken update would
if (fs.existsSync(path.join('mods', 'crashme.jar'))) {
  fs.mkdirSync('crash-reports', { recursive: true });
  fs.writeFileSync(path.join('crash-reports', `crash-${Date.now()}-fml.txt`), 'Description: Mod loading failures have occurred\nMod crashme requires neoforge 99.0 or above\n\tCurrently, neoforge is 21.1.268\n');
  process.exit(1);
}
setTimeout(() => say('Done (1.234s)! For help, type "help"'), 800);
let buf = '';
process.stdin.on('data', d => {
  buf += d; let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const cmd = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
    if (cmd === 'list') say(`There are ${players.size} of a max of 20 players online: ${[...players].join(', ')}`);
    else if (cmd === 'neoforge tps') say(`Overall: Mean tick time: ${(1000 / tps).toFixed(3)} ms. Mean TPS: ${tps.toFixed(3)}`);
    else if (cmd.startsWith('join ')) { const n = cmd.slice(5); players.add(n); say(`${n} joined the game`); }
    else if (cmd.startsWith('leave ')) { const n = cmd.slice(6); players.delete(n); say(`${n} left the game`); }
    else if (cmd.startsWith('lag ')) tps = +cmd.slice(4);
    else if (cmd.startsWith('spark profiler')) {
      if (fs.existsSync('mods/nospark')) say('Unknown or incomplete command, see below for error');
      else if (cmd.includes('start')) { const n = +(/--timeout (\d+)/.exec(cmd) || [0, 60])[1]; say('[⚡] Initializing a new profiler, please wait...'); say('[⚡] Profiler is now running!'); setTimeout(() => { say('[⚡] Stopping the profiler & uploading results, please wait...'); say('[⚡] Profiler results:'); say('https://spark.lucko.me/Test' + n); }, Math.min(n, 3) * 1000); }
      else say('https://spark.lucko.me/Stopped1');
    }
    else if (cmd.startsWith('save-all')) say('Saved the game');
    else if (cmd === 'stop') { say('Stopping the server'); process.exit(0); }
    else if (cmd === 'crash') {
      fs.mkdirSync('crash-reports', { recursive: true });
      fs.copyFileSync(process.env.FAKE_CRASH, path.join('crash-reports', 'crash-test-fml.txt'));
      process.exit(1);
    } else if (cmd.startsWith('say ')) say(`[Server] ${cmd.slice(4)}`);
    else if (cmd.startsWith('tellraw @a ')) { try { say(JSON.parse(cmd.slice(11)).text); } catch { say('bad tellraw'); } }
  }
});
