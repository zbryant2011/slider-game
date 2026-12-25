import { execSync } from 'node:child_process';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const isSingleFile = process.env.SINGLEFILE === '1';

function resolveShortSha(): string {
  const envSha = process.env.GITHUB_SHA?.trim();
  if (envSha) return envSha.slice(0, 7);
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim()
      .slice(0, 7);
  } catch {
    return 'local';
  }
}

interface BuildInfo {
  buildId: string;
  shortSha: string;
  builtAt: string;
}

const shortSha = resolveShortSha();
const builtAt = new Date().toISOString();
const buildInfo: BuildInfo = {
  buildId: `${shortSha}-${Date.now().toString(36)}`,
  shortSha,
  builtAt,
};

function versionManifestPlugin(info: BuildInfo): Plugin {
  const payload = JSON.stringify(info, null, 2) + '\n';

  return {
    name: 'loot-lane-version-manifest',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const pathOnly = req.url?.split('?')[0];
        if (pathOnly === '/version.json' || pathOnly?.endsWith('/version.json')) {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(payload);
          return;
        }
        next();
      });
    },
    generateBundle() {
      if (isSingleFile) return;
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: payload,
      });
    },
  };
}

export default defineConfig({
  base: './',
  define: {
    __APP_BUILD_ID__: JSON.stringify(buildInfo.buildId),
    __APP_SHORT_SHA__: JSON.stringify(buildInfo.shortSha),
    __APP_BUILT_AT__: JSON.stringify(buildInfo.builtAt),
  },
  plugins: [
    versionManifestPlugin(buildInfo),
    ...(isSingleFile ? [viteSingleFile()] : []),
  ],
  server: {
    host: true,
    port: 5173,
  },
  build: {
    target: 'es2020',
    assetsInlineLimit: isSingleFile ? 100000000 : 4096,
  },
});
