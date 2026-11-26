import { defineConfig } from 'vite';
import { watchFile, unwatchFile } from 'node:fs';
import { resolve } from 'node:path';

export default defineConfig({
  base: './',
  plugins: [{
    name: 'reload-blender-exports',
    configureServer(server) {
      // level.json is committed last by the exporter; reload only after both GLBs exist.
      const manifest = resolve(server.config.publicDir, 'models/level.json');
      watchFile(manifest, { interval: 500 }, (current, previous) => {
        if (current.mtimeMs !== previous.mtimeMs) {
          server.ws.send({ type: 'full-reload' });
        }
      });
      server.httpServer?.once('close', () => unwatchFile(manifest));
    },
  }],
});
