export const PIKAFISH_NET_SHA256 =
  '316da3939d66edacc730a313a1bdddb0619ad1b8158b1dc5bd8244af335c552b';

export function getEngineAssetPaths() {
  const base = import.meta.env.BASE_URL.endsWith('/')
    ? import.meta.env.BASE_URL
    : `${import.meta.env.BASE_URL}/`;
  const prefix = `${base}engine/`;
  return {
    workerUrl: `${prefix}engine.worker.js`,
    netUrl: `${prefix}pikafish-w256.nnue`,
    netSha256: PIKAFISH_NET_SHA256,
    builds: {
      'threads-simd': {
        js: `${prefix}w256-threads-simd.pikafish.js`,
        wasm: `${prefix}w256-threads-simd.pikafish.wasm`,
      },
      'single-simd': {
        js: `${prefix}w256-single-simd.pikafish.js`,
        wasm: `${prefix}w256-single-simd.pikafish.wasm`,
      },
      'single-nosimd': {
        js: `${prefix}w256-single-nosimd.pikafish.js`,
        wasm: `${prefix}w256-single-nosimd.pikafish.wasm`,
      },
    },
  };
}
