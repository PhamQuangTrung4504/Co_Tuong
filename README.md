# KỲ ĐẠO — Cờ Tướng & Cờ Úp 2.5D

**Kỳ Đạo** là ứng dụng web game **Cờ Tướng (Xiangqi)** và **Cờ Úp Việt Nam (Banqi)** với bàn cờ gỗ sáng 2.5D, quân cờ mặt 2D sắc nét điêu khắc nổi bằng Three.js, hiệu ứng chuyển động mượt mà và đối thủ AI chiến thuật chạy hoàn toàn trên trình duyệt (static site, triển khai trên GitHub Pages).

---

## Tính năng Chính

- **2 Chế độ chơi độc lập & Thiết lập trước trận:**
  - **Cờ Tướng (Xiangqi):** Đầy đủ 32 quân, kiểm tra thống nhất mọi nước đi sai (cản chân Mã, cản mắt Tượng, Tượng qua sông, Pháo sai ngòi, lộ mặt Tướng, tự chiếu và không giải thoát chiếu) kèm popup cảnh báo rõ ràng; hỗ trợ chiếu bí, hết nước đi xử thua, cầu hòa, lặp nước 3 lần, luật 60 nước và không đủ quân công sát.
  - **Cờ Úp (Biến thể Việt Nam):** 30 quân úp ngẫu nhiên theo vị trí chuẩn, nước đi đầu tuân theo luật vị trí, lật ngửa sau khi đi; Sĩ mở tự do khắp bàn cờ, Tượng mở được phép qua sông (còn cản mắt Tượng); khóa Undo xuyên qua nước lật quân để đảm bảo công bằng thông tin ẩn.
- **Hệ thống AI mạnh & không chặn giao diện:**
  - **Cờ Tướng:** Tích hợp **Pikafish NNUE WebAssembly** (`pikafish-w256.nnue`) chạy trong Web Worker với 5 cấp độ (*Dễ, Trung bình, Khó, Chuyên gia, Thách đấu* — mặc định *Thách đấu*), kèm engine Alpha-Beta/PVS/TT/Quiescence dự phòng tự động.
  - **Cờ Úp:** AI thông tin ẩn riêng biệt (**Determinized Information-Set Alpha-Beta** với phân phối xác suất `PublicBanqiView` và hàm hữu dụng điều chỉnh rủi ro), tuyệt đối không đọc trước quân úp.
- **Đồ họa 2.5D Sáng & Trải nghiệm Chơi cờ:**
  - Giao diện sáng kem ngà thanh lịch, bàn cờ gỗ thích sáng đường kẻ sắc nét, quân cờ mặt sáng chữ Hán độ tương phản cao kèm tooltip tiếng Việt khi di chuột.
  - Đánh dấu cả **Tướng bị chiếu** lẫn **quân đang tạo đòn chiếu**, hỗ trợ click hoặc kéo-thả (tự trả quân về ô cũ nếu thả sai luật), đổi góc nhìn 2.5D / Phẳng, bảng hướng dẫn **12 mục luật chơi** và tự động lưu ván Cờ Tướng để tiếp tục sau khi tải lại trang.
- **Hệ thống Đồng hồ & Âm thanh:**
  - Đồng hồ kép mặc định **15 phút tổng thời gian + 1 phút mỗi lượt**, tính bằng timestamp thực (chính xác ngay cả khi chuyển tab nền), cảnh báo tại 30s / 10s / 5s.
  - Âm thanh gỗ và cảnh báo giờ tổng hợp trực tiếp bằng Web Audio API (bật/tắt tùy ý, không phụ thuộc file âm thanh ngoài).

---

## Công nghệ Sử dụng

- **Frontend:** React 19, TypeScript 5.8, Vite 6, Zustand 5, CSS Modules
- **Đồ họa 3D:** Three.js (procedural textures & WebGL shadow caching)
- **AI & Runtime:** `pikafish-js` (`w256` WASM + NNUE), Web Workers, `coi-serviceworker.js`
- **Kiểm thử:** Vitest (unit, rules, non-cheating & self-play AI, timer), Playwright (E2E Chromium + Pikafish WASM + FPS)

---

## Cài đặt & Chạy Local

Yêu cầu **Node.js >= 20**.

```bash
# 1. Cài đặt dependencies
npm install

# 2. Tải và kiểm tra SHA-256 cho Pikafish WASM & pikafish-w256.nnue (12.6 MB)
npm run fetch:engine

# 3. Chạy dev server (đã cấu hình sẵn COOP/COEP headers)
npm run dev
```

## Kiểm thử & Build Production

```bash
# Kiểm tra TypeScript
npm run typecheck

# Chạy toàn bộ unit test (Luật Cờ Tướng, Luật Cờ Úp, AI, Đồng hồ)
npm test

# Build bản production cho GitHub Pages subpath (/Co_Tuong/)
npm run build

# Chạy kiểm thử E2E trên Chromium với bản build production
npm run test:e2e
```

---

## Tài liệu Chi tiết

- [ARCHITECTURE.md](./ARCHITECTURE.md) — Kiến trúc module, luồng dữ liệu và tối ưu render 3D
- [ENGINE_INTEGRATION.md](./ENGINE_INTEGRATION.md) — Chi tiết Pikafish WASM, Fallback Engine, Banqi Belief AI và số liệu benchmark thực tế
- [GAME_RULES.md](./GAME_RULES.md) — Bộ luật Cờ Tướng và Cờ Úp Việt Nam áp dụng trong dự án
- [DEPLOYMENT.md](./DEPLOYMENT.md) — Hướng dẫn triển khai GitHub Pages & cơ chế Cross-Origin Isolation
- [THIRD_PARTY_LICENSES.md](./THIRD_PARTY_LICENSES.md) — Danh sách thư viện và giấy phép bên thứ ba

---

## Giấy phép (License)

Dự án được phát hành theo giấy phép **AGPL-3.0-or-later** (xem [LICENSE](./LICENSE)) để tuân thủ đầy đủ nghĩa vụ mã nguồn mở của `pikafish-js` (AGPL-3.0-or-later) và engine thượng nguồn [Pikafish](https://github.com/official-pikafish/Pikafish) (GPL-3.0).
