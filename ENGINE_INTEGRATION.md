# Tích hợp Engine AI — Kỳ Đạo

Kỳ Đạo vận hành **hai hệ thống AI chuyên biệt** chạy hoàn toàn trên trình duyệt bên trong các Web Worker riêng biệt để không làm treo giao diện người dùng.

---

## 1. Engine Cờ Tướng (Xiangqi) — Kiến trúc 2 Tầng

### Tầng 1 (Chính): Pikafish NNUE WebAssembly (`pikafish-js`)
- **Upstream:** [official-pikafish/Pikafish](https://github.com/official-pikafish/Pikafish) (GPL-3.0) đóng gói qua [Maicarons/pikafish-js](https://github.com/Maicarons/pikafish-js) `v1.0.0` (AGPL-3.0-or-later).
- **Trọng số NNUE:** `pikafish-w256.nnue` (`L1 = 256`, 12,646,031 bytes, kiểm tra toàn vẹn bằng SHA-256 `316da3939d66edacc730a313a1bdddb0619ad1b8158b1dc5bd8244af335c552b`) và lưu vào Cache Storage của trình duyệt để không phải tải lại ở các lần sau.
- **Biến thể WASM được đóng gói:** `w256-threads-simd`, `w256-single-simd`, `w256-single-nosimd` — tự động chọn theo khả năng SIMD/COOP-COEP của trình duyệt.
- **Giao thức:** Standard UCCI/UCI trong Web Worker (`engine.worker.js`), hỗ trợ `go depth/movetime/nodes`, `stop`, hủy tìm kiếm tức thì bằng `AbortSignal`, và theo dõi `info` (depth, cp/mate score, nodes, nps).

### Tầng 2 (Dự phòng tự động): Tactical Engine Nội bộ (`src/engine/xiangqi/`)
Khi trình duyệt chưa kích hoạt `crossOriginIsolated` (ví dụ chặn Service Worker hoặc truy cập lần đầu khi offline), `XiangqiEngineManager` tự động định tuyến sang Web Worker TypeScript thuần (`fallback.worker.ts`) với đầy đủ kỹ thuật tìm kiếm chuẩn mực:
- Bảng băm **Zobrist 64-bit** (tách hai `Uint32` không cấp phát BigInt trong lúc tìm kiếm)
- **Iterative Deepening** + **Aspiration Windows**
- **Principal Variation Search (PVS Alpha-Beta)**
- **Transposition Table** (65,536 mục với Exact / Lower / Upper bounds)
- **Quiescence Search** (xét đòn ăn quân + MVV-LVA + Delta Pruning)
- **Null Move Pruning** + **Late Move Reductions (LMR)**
- **Move Ordering** (TT move, MVV-LVA, 2 Killer moves/ply, History Heuristic)
- **Repetition Detection** theo chuỗi nước đi thực tế
- **Đánh giá thế cờ (Tapered Evaluation):** Bảng vị trí quân khai/tàn cuộc, an toàn Tướng (Sĩ Tượng toàn), Xe thông lộ, Pháo đầu, chân Mã và cụm Tốt qua sông.

### 5 Cấp độ AI Cờ Tướng (`src/config/aiLevels.ts`)

| Cấp độ | Pikafish Depth / Movetime / Nodes | Fallback Depth / Movetime |
| --- | --- | --- |
| Dễ (`easy`) | depth 3 / 250 ms / 1,800 nodes | depth 2 / 250 ms |
| Trung bình (`medium`) | depth 6 / 600 ms / 14,000 nodes | depth 4 / 650 ms |
| Khó (`hard`) | depth 10 / 1,200 ms / 80,000 nodes | depth 5 / 1,300 ms |
| Chuyên gia (`expert`) | depth 14 / 2,200 ms | depth 6 / 2,400 ms |
| Thách đấu (`master`) | depth 18 / 3,500 ms | depth 7 / 3,600 ms |

---

## 2. Engine Cờ Úp (Banqi) — AI Thông Tin Ẩn (`src/engine/banqi/`)

Cờ Úp không thể dùng máy móc engine Cờ Tướng thông thường vì danh tính các quân đang úp là **thông tin ẩn** và quân Sĩ/Tượng khi mở được phép qua sông.

- **Rào cản thông tin cứng (`PublicBanqiView`):** Worker AI (`banqi.worker.ts`) chỉ nhận cấu trúc `PublicBanqiView`, trong đó mọi quân chưa lật có `actualType: null` ở mức kiểu TypeScript. AI chỉ biết vị trí xuất phát (`slotType`), các quân đã lật công khai và số lượng từng loại quân còn lại trong kho ẩn.
- **Thuật toán Determinized Information-Set Alpha-Beta + Risk-Adjusted Utility:**
  1. Từ kho quân ẩn còn lại (`hiddenPool`), AI sinh ra `K` thế giới nhất quán (*Belief State Determinizations*, `K = 3..18` tùy cấp độ) bằng Fisher-Yates.
  2. Trên mỗi thế giới mẫu, AI chạy tìm kiếm Alpha-Beta + Quiescence có xét đầy đủ luật Sĩ/Tượng mở qua sông và thưởng lật quân chiến thuật ở các ô Tốt/Sĩ/Tượng.
  3. Điểm của từng nước đi ứng viên được tổng hợp theo công thức giảm thiểu rủi ro:
     $$\text{Utility}(m) = \mu(m) - \lambda \cdot \sigma_{\text{downside}}(m)$$
     giúp AI vừa tận dụng xác suất lật quân có lợi, vừa tránh liều lĩnh vô căn cứ khi quân chủ lực của đối phương còn ẩn.
- **Kiểm chứng chống gian lận:** Test tự động `tests/banqi-engine.test.ts` xác minh hai ván cờ úp có bố trí quân ẩn bên dưới hoàn toàn khác nhau nhưng trạng thái công khai giống nhau sẽ cho ra **cùng một nước đi và điểm số hệt nhau** khi dùng cùng seed.

---

## 3. Số liệu Đo kiểm Thực tế (Playwright Chromium · D3D11 ANGLE)

Đo trực tiếp trên bản build production (`vite preview`, `1440×900`, `tests/e2e/game.spec.ts`):

- **Thời gian nạp Pikafish WASM + `pikafish-w256.nnue` (12.6 MB):** `1,530 ms` (từ lúc mở trang đến trạng thái `pikafish-wasm` sẵn sàng)
- **Tốc độ khung hình khi di chuyển quân 2.5D + AI tính toán (35 frames đo liên tiếp):**
  - `avgFrameMs`: `19.05 ms`
  - `p95FrameMs`: `16.67 ms` (đạt chuẩn 60 Hz trong khung hình ổn định)
  - `avgFps`: `52.5 FPS`
- **Tự đấu kiểm thử logic & thời gian tìm kiếm (`Vitest`):**
  - Fallback Xiangqi AI (30 nước tự đấu, depth 2–3): `320 ms` cho toàn bộ bộ test (4 test cases)
  - Banqi Belief AI (24 nước tự đấu, depth 2): `6,263 ms` toàn bộ 24 nước, 100% hợp lệ.
