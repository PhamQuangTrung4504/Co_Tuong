import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const ENGINE_DIR = join(ROOT, 'public', 'engine');

const ASSETS = [
  {
    name: 'w256-threads-simd.pikafish.js',
    url: 'https://github.com/Maicarons/pikafish-js/releases/download/v1.0.0/w256-threads-simd.pikafish.js',
    sha256: 'f7bed4bee1f167271122f523781c7495097a19cc5c5924f42c68c62ae7709cda',
  },
  {
    name: 'w256-threads-simd.pikafish.wasm',
    url: 'https://github.com/Maicarons/pikafish-js/releases/download/v1.0.0/w256-threads-simd.pikafish.wasm',
    sha256: '475717a478f7d4f9b979f2351d79449819b11ea0e442933031d59e9010cbe367',
  },
  {
    name: 'w256-single-simd.pikafish.js',
    url: 'https://github.com/Maicarons/pikafish-js/releases/download/v1.0.0/w256-single-simd.pikafish.js',
    sha256: 'f12b9f63b068a0b36f1c8274138f76d1ed09faecdd8b44b4edd17eecb4d321f7',
  },
  {
    name: 'w256-single-simd.pikafish.wasm',
    url: 'https://github.com/Maicarons/pikafish-js/releases/download/v1.0.0/w256-single-simd.pikafish.wasm',
    sha256: '447f74b6257bf6d148956844044969a74d30a094221391e5cd5304e43a61bc62',
  },
  {
    name: 'w256-single-nosimd.pikafish.js',
    url: 'https://github.com/Maicarons/pikafish-js/releases/download/v1.0.0/w256-single-nosimd.pikafish.js',
    sha256: 'f12b9f63b068a0b36f1c8274138f76d1ed09faecdd8b44b4edd17eecb4d321f7',
  },
  {
    name: 'w256-single-nosimd.pikafish.wasm',
    url: 'https://github.com/Maicarons/pikafish-js/releases/download/v1.0.0/w256-single-nosimd.pikafish.wasm',
    sha256: '8143e1f3087ceb082099d18ebc7800dd65cfd9e571333042c087e73369d26825',
  },
  {
    name: 'pikafish-w256.nnue',
    url: 'https://github.com/Maicarons/pikafish-js/releases/download/networks/pikafish-w256.nnue',
    sha256: '316da3939d66edacc730a313a1bdddb0619ad1b8158b1dc5bd8244af335c552b',
  },
  {
    name: 'COPYING.txt',
    url: 'https://github.com/Maicarons/pikafish-js/releases/download/v1.0.0/COPYING.txt',
    sha256: null,
  },
];

function sha256Hex(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

async function fileMatchesHash(filePath, expectedHash) {
  try {
    await stat(filePath);
    if (!expectedHash) return true;
    const data = await readFile(filePath);
    return sha256Hex(data) === expectedHash;
  } catch {
    return false;
  }
}

async function downloadAsset(asset) {
  const target = join(ENGINE_DIR, asset.name);
  if (await fileMatchesHash(target, asset.sha256)) {
    console.log(`[fetch-engine] ok (cached): ${asset.name}`);
    return;
  }

  console.log(`[fetch-engine] downloading: ${asset.name}`);
  const response = await fetch(asset.url, {
    headers: { 'User-Agent': 'KyDao-Build/1.0' },
  });
  if (!response.ok) {
    throw new Error(`Failed to fetch ${asset.url}: ${response.status} ${response.statusText}`);
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (asset.sha256) {
    const actual = sha256Hex(buffer);
    if (actual !== asset.sha256) {
      throw new Error(`SHA-256 mismatch for ${asset.name}: expected ${asset.sha256}, got ${actual}`);
    }
  }
  const tempTarget = `${target}.tmp`;
  await writeFile(tempTarget, buffer);
  await rename(tempTarget, target);
  console.log(`[fetch-engine] verified: ${asset.name} (${buffer.byteLength} bytes)`);
}

async function copyWorkerScript() {
  const source = join(ROOT, 'node_modules', 'pikafish-js', 'dist', 'engine.worker.js');
  const target = join(ENGINE_DIR, 'engine.worker.js');
  await copyFile(source, target);
  console.log('[fetch-engine] copied: engine.worker.js');
}

async function main() {
  await mkdir(ENGINE_DIR, { recursive: true });
  for (const asset of ASSETS) {
    await downloadAsset(asset);
  }
  await copyWorkerScript();
  console.log('[fetch-engine] all Pikafish WASM + NNUE assets ready.');
}

main().catch((error) => {
  console.error('[fetch-engine] error:', error);
  process.exitCode = 1;
});
