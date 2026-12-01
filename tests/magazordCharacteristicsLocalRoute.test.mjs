import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const output = await build({ entryPoints: ['vite.config.ts'], bundle: true, write: false,
  platform: 'node', format: 'esm', packages: 'external', define: { __dirname: JSON.stringify(process.cwd()) } });
const code = output.outputFiles[0].text.replace(/from "(@tailwindcss\/vite|@vitejs\/plugin-react|vite)"/g,
  (_, name) => 'from ' + JSON.stringify(import.meta.resolve(name)));
const { default: config } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
test('actual Vite middleware dispatches exact characteristic query, leaves price fallback intact, no network', async () => {
  const settings = config({ mode: 'development' });
  const routes = new Map();
  const plugins = settings.plugins.flat(Infinity);
  const local = plugins.find(p => p?.name === 'google-books-local-api');
  local.configureServer({ middlewares: { use(path, handler) { routes.set(path, handler); } } });
  async function invoke(url) {
    const req = { method: 'GET', originalUrl: url, headers: { host: 'localhost:3000' },
      async *[Symbol.asyncIterator]() {} };
    const res = { statusCode: 0, setHeader() {}, end(value) { this.body = JSON.parse(value); } };
    await routes.get('/api/magazord/price')(req, res);
    return res;
  }
  assert.equal((await invoke('/api/magazord/price?characteristic=1')).body.code, 'invalid_characteristic_request');
  assert.equal((await invoke('/api/magazord/price')).statusCode, 405);
  assert.equal((await invoke('/api/magazord/price?characteristic=1&other=1')).statusCode, 405);
});
