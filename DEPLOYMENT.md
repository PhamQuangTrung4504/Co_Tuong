# Hướng dẫn Triển khai GitHub Pages — Kỳ Đạo

Dự án là website tĩnh 100%, không cần backend, được cấu hình sẵn để deploy lên GitHub Pages tại đường dẫn `/Co_Tuong/`.

## 1. Thách thức Cross-Origin Isolation & Giải pháp

Pikafish WebAssembly sử dụng `pthread` (`SharedArrayBuffer`), yêu cầu trang web phải chạy trong ngữ cảnh **Cross-Origin Isolated** (`crossOriginIsolated === true`) với hai HTTP header:

- `Cross-Origin-Opener-Policy: same-origin`
- `Cross-Origin-Embedder-Policy: require-corp`

Vì GitHub Pages không cho phép cấu hình custom HTTP response header, dự án áp dụng giải pháp hai lớp:

1. **`public/coi-serviceworker.js` + `src/engine/isolation.ts`:** Service Worker cùng origin chặn các request GET nội bộ và chèn COOP/COEP/CORP header, sau đó tự tải lại trang đúng **1 lần** (bảo vệ bằng `sessionStorage` để không lặp vô hạn).
2. **Fallback tự động (`fallback.worker.ts`):** Trong trường hợp trình duyệt chặn Service Worker (ví dụ chế độ ẩn danh đặc biệt) hoặc chưa kịp bật isolation, `XiangqiEngineManager` tự động chuyển sang chạy engine Alpha-Beta/PVS/TT/Quiescence nội bộ trong Web Worker chuẩn — đảm bảo người chơi luôn có AI mạnh để đấu ngay lập tức.

## 2. Cấu hình Subpath & Tài nguyên WASM/NNUE

- **`vite.config.ts`:** Sử dụng `base: command === 'serve' ? '/' : (process.env.VITE_BASE ?? '/Co_Tuong/')` và thiết lập header COOP/COEP cho `vite dev` và `vite preview`.
- **Tải tài nguyên WASM/NNUE (`scripts/fetch-engine-assets.mjs`):**
  - Các file nhị phân nặng (`.wasm`, `.nnue`) được đưa vào `.gitignore` để giữ repository sạch gọn.
  - Khi chạy local hoặc trong GitHub Actions CI, lệnh `npm run fetch:engine` tải các bản build `w256` (`threads-simd`, `single-simd`, `single-nosimd`) và `pikafish-w256.nnue` (12.6 MB), đồng thời **kiểm tra toàn vẹn SHA-256** trước khi build Vite.

## 3. Tự động Deploy với GitHub Actions

File `.github/workflows/deploy.yml` tự động chạy khi push lên nhánh `main`:

1. Cài đặt Node 22 & `npm ci`.
2. Tải và kiểm tra SHA-256 cho Pikafish WASM + NNUE (`npm run fetch:engine`).
3. Kiểm tra kiểu TypeScript (`npm run typecheck`) và chạy toàn bộ Vitest (`npm test`).
4. Build production với `VITE_BASE=/Co_Tuong/`.
5. Upload artifact thư mục `dist/` và deploy bằng `actions/deploy-pages@v4`.

## 4. Kích hoạt GitHub Pages lần đầu

Trong repository GitHub của bạn:
1. Vào **Settings → Pages**.
2. Ở mục **Build and deployment → Source**, chọn **GitHub Actions**.
3. Sau khi workflow **Deploy to GitHub Pages** hoàn tất, website sẽ truy cập được tại `https://phamquangtrung4504.github.io/Co_Tuong/`.
