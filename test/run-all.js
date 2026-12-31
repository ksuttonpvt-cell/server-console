// Runs every test file one after another. Usage: npm test   (or node test/run-all.js)
'use strict';
const { spawnSync } = require('child_process'), path = require('path');
const files = ['integration', 'bot', 'backupcheck', 'selfrestart', 'selfrestart-legacy', 'rcon', 'updates', 'announce', 'ftb', 'whitelist', 'summary', 'scan', 'selfupdate', 'sleep', 'publicalerts', 'fixes', 'art', 'v21', 'spark', 'autoupdate', 'chat', 'wake', 'pregen', 'priority', 'installmod'];
let failed = 0;
for (const f of files) {
  process.stdout.write(`\n=== ${f} ===\n`);
  const r = spawnSync(process.execPath, [path.join(__dirname, f + '.js')], { stdio: 'inherit' });
  if (r.status !== 0) failed++;
}
console.log(failed ? `\n${failed} test file(s) failed.` : '\nAll test files passed.');
process.exit(failed ? 1 : 0);
