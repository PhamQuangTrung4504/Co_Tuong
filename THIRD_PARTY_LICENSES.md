# Third-Party Licenses & Attribution

**Kỳ Đạo** integrates and depends on the following open-source projects and assets:

## 1. Pikafish (Upstream Xiangqi Engine)
- **Repository:** https://github.com/official-pikafish/Pikafish
- **License:** GNU General Public License v3.0 (GPL-3.0)
- **Notes:** Pikafish is a strong open-source Xiangqi engine derived from Stockfish.

## 2. Pikafish NNUE Networks
- **Source:** https://github.com/official-pikafish/Networks (and distilled `pikafish-w256.nnue` from `Maicarons/pikafish-js` `networks` release)
- **Notes:** Distilled neural network evaluation weights (`L1 = 256`, ~12.6 MB) loaded dynamically into the browser WebAssembly runtime and cached locally with SHA-256 verification.

## 3. pikafish-js (WebAssembly & Web Worker Wrapper)
- **Repository:** https://github.com/Maicarons/pikafish-js
- **License:** GNU Affero General Public License v3.0 or later (AGPL-3.0-or-later)
- **Components Used:** `pikafish-js@1.0.0` npm package, `engine.worker.js`, and prebuilt `w256` WASM/JS binaries (`threads-simd`, `single-simd`, `single-nosimd`).
- **Source Availability:** Full corresponding source code for this application is hosted at https://github.com/PhamQuangTrung4504/Co_Tuong.

## 4. Frontend & Runtime Dependencies
- **Three.js** — MIT License (https://github.com/mrdoob/three.js)
- **React & ReactDOM** — MIT License (https://github.com/facebook/react)
- **Zustand** — MIT License (https://github.com/pmndrs/zustand)
- **Vite** — MIT License (https://github.com/vitejs/vite)
- **Vitest** — MIT License (https://github.com/vitest-dev/vitest)
- **Playwright** — Apache-2.0 License (https://github.com/microsoft/playwright)
