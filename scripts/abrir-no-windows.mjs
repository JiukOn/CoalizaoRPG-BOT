import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const pasta = mkdtempSync(join(tmpdir(), 'vtt-'));
const vtt = spawn(process.execPath, ['src/server/start.ts'], {
  cwd: 'vtt',
  stdio: 'inherit',
  env: { ...process.env, PORT: '5199', VTT_DATA_DIR: pasta },
});
let pronto = false;
for (let n = 0; n < 60 && !pronto; n++) {
  await new Promise((r) => setTimeout(r, 1000));
  pronto = await fetch('http://localhost:5199/api/status').then((r) => r.ok, () => false);
}
const pagina = pronto ? await (await fetch('http://localhost:5199/')).text() : '';
console.log({ pronto, pagina: pagina.includes('<div id="root"'), pasta: readdirSync(pasta) });
vtt.kill();
process.exit(pronto && pagina.includes('id="root"') ? 0 : 1);
