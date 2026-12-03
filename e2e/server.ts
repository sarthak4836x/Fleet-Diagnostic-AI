import fs from 'fs';
import os from 'os';
import path from 'path';

for (const name of ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'KV_REST_API_URL', 'KV_REST_API_TOKEN', 'VERCEL']) {
  process.env[name] = '';
}

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fleetdiag-e2e-'));
process.env.FLEETDIAG_DATA_DIR = dataDir;

function removeDataDir() {
  try {
    fs.rmSync(dataDir, { recursive: true, force: true });
  } catch {
  }
}
process.on('exit', removeDataDir);
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => process.exit(0));
}

const { kv } = await import('../server/kvStore.ts');
if (kv.kind !== 'file') {
  throw new Error(`[e2e] refusing to run: account store is "${kv.kind}", expected the throwaway file store`);
}
console.log(`[e2e] file store in ${dataDir}`);
await import('../server.ts');
