import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, watchFile, unwatchFile } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const mode = process.argv[2] ?? 'export';
if (!['generate', 'export', 'watch', 'zfight'].includes(mode)) {
  console.error('Usage: node scripts/scene.mjs generate|export|watch|zfight');
  process.exit(1);
}
const blender = process.env.BLENDER_BIN || (existsSync('/Applications/Blender.app/Contents/MacOS/Blender')
  ? '/Applications/Blender.app/Contents/MacOS/Blender' : 'blender');
const blend = resolve(root, 'scenes/nether-fortress.blend');
const config = resolve(tmpdir(), 'nether-fortress-blender');
mkdirSync(config, { recursive: true });
let child;
async function run(action) {
  if (action !== 'generate' && !existsSync(blend)) throw new Error('No Blender scene yet. Run npm run scene:generate first.');
  const args = ['--background', '--factory-startup'];
  if (action !== 'generate') args.push(blend);
  const script = { generate: 'generate_scene', export: 'export_scene', zfight: 'find_zfighting' }[action];
  args.push('--python-exit-code', '1', '--python', resolve(root, `scripts/blender/${script}.py`), '--', '--project-root', root);
  await new Promise((ok, fail) => {
    child = spawn(blender, args, { cwd: root, stdio: 'inherit', env: { ...process.env, BLENDER_USER_CONFIG: config } });
    child.on('error', fail);
    child.on('exit', (code) => code === 0 ? ok() : fail(new Error(`Blender exited with code ${code}`)));
  });
}
process.on('SIGINT', () => { unwatchFile(blend); child?.kill('SIGTERM'); process.exit(0); });
try {
  if (mode !== 'watch') await run(mode);
  else {
    await run('export');
    console.log('\nWatching scenes/nether-fortress.blend. Save in Blender to update the browser.');
    let timer, busy = false, pending = false;
    const flush = async () => {
      if (busy) { pending = true; return; }
      busy = true;
      do {
        pending = false;
        try { await run('export'); } catch (error) { console.error(error.message); }
      } while (pending);
      busy = false;
    };
    // Polling also handles Blender's atomic save/rename without requiring an OS watcher.
    watchFile(blend, { interval: 750 }, (current, previous) => {
      if (current.mtimeMs === previous.mtimeMs && current.size === previous.size) return;
      clearTimeout(timer);
      timer = setTimeout(flush, 700);
    });
  }
} catch (error) { console.error(error.message); process.exitCode = 1; }
