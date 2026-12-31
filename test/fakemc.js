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
    else if (cmd.startsWith('chunky')) {
      if (fs.existsSync('mods/nochunky')) say('Unknown or incomplete command, see below for error');
      else if (cmd.startsWith('chunky radius')) { global.cr = +cmd.split(' ')[2]; say(`[Chunky] Radius changed to ${global.cr}.`); }
      else if (cmd === 'chunky start') {
        const total = Math.pow(Math.ceil(global.cr * 2 / 16), 2); let done = 0; global.cpaused = false;
        say(`[Chunky] Task started in minecraft:overworld for the square region centered at 0, 0 with radius ${global.cr}.`);
        clearInterval(global.ct); global.ct = setInterval(() => {
          if (global.cpaused) return; done = Math.min(total, done + Math.ceil(total / 6));
          if (done >= total) { clearInterval(global.ct); say(`[Chunky] Task finished for minecraft:overworld. Processed: ${total} chunks (100.00%), Total time: 0:00:03`); }
          else say(`[Chunky] Task running for minecraft:overworld. Processed: ${done} chunks (${(done / total * 100).toFixed(2)}%), ETA: 0:00:0${Math.max(1, 6 - Math.round(done / total * 6))}, Rate: 1234.5 cps, Current: 3, -4`);
        }, 700);
      }
      else if (cmd === 'chunky pause') { global.cpaused = true; say('[Chunky] Task paused for minecraft:overworld.'); }
      else if (cmd === 'chunky continue') { global.cpaused = false; say('[Chunky] Task continuing for minecraft:overworld.'); }
      else if (cmd === 'chunky cancel') say("[Chunky] Cancelled tasks cannot be continued. If you are sure you want to cancel, type 'chunky confirm'.");
      else if (cmd === 'chunky confirm') { clearInterval(global.ct); say('[Chunky] Task cancelled for minecraft:overworld.'); }
      else say('[Chunky] ok');
    }
    else if (cmd.startsWith('chat ')) { const [n, ...w] = cmd.slice(5).split(' '); say(`<${n}> ${w.join(' ')}`); }
    else if (cmd.startsWith('spark profiler')) {
      if (fs.existsSync('mods/nospark')) say('Unknown or incomplete command, see below for error');
      else if (cmd.includes('start')) {
        const n = +(/--timeout (\d+)/.exec(cmd) || [0, 60])[1], quiet = fs.existsSync('mods/sparkquiet');
        say('[⚡] Starting a new profiler, please wait...'); say('[⚡] Profiler is now running! (async)');
        setTimeout(() => {
          say('[⚡] The active profiler has completed! Uploading results...');
          if (quiet) { fs.mkdirSync('config/spark', { recursive: true }); fs.writeFileSync('config/spark/activity.json', JSON.stringify([{ user: { type: 'other', name: 'Console' }, time: Date.now(), type: 'Profiler', data: { type: 'url', value: 'https://spark.lucko.me/Quiet' + n } }])); say('[⚡] Profiler stopped & upload complete!'); }
          else { say('[⚡] Profiler stopped & upload complete!'); say('\u001b[0;36mhttps://spark.lucko.me/Test' + n + '\u001b[m'); }
        }, Math.min(n, 3) * 1000);
      }
      else say('https://spark.lucko.me/Stopped1');
    }
    else if (cmd.startsWith('save-all')) say('Saved the game');
    else if (cmd === 'stop') { say('Stopping the server'); process.exit(0); }
    else if (cmd === 'crash') {
      fs.mkdirSync('crash-reports', { recursive: true });
      fs.copyFileSync(process.env.FAKE_CRASH, path.join('crash-reports', 'crash-test-fml.txt'));
      process.exit(1);
    } else if (cmd.startsWith('say ')) say(`[Server] ${cmd.slice(4)}`);
    else if (cmd.startsWith('tellraw @a ')) { try { const j = JSON.parse(cmd.slice(11)); say(Array.isArray(j) ? j.map(x => typeof x === 'string' ? x : x.text).join('') : j.text); } catch { say('bad tellraw'); } }
  }
});
