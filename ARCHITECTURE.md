# Kiến trúc Hệ thống — Kỳ Đạo

Kỳ Đạo được thiết kế theo kiến trúc tách lớp nghiêm ngặt để đảm bảo **luật chơi**, **AI**, **đồng hồ**, **render 3D** và **UI** độc lập, dễ kiểm thử và đạt hiệu năng cao trên trình duyệt tĩnh (GitHub Pages).

## 1. Cấu trúc Module (`src/`)

| Thư mục | Trách nhiệm | Phụ thuộc DOM / UI |
| --- | --- | --- |
| `src/rules/` | Luật Cờ Tướng (`xiangqi/`) và Cờ Úp (`banqi/`), Zobrist hashing 64-bit | Không |
| `src/engine/` | Quản lý Pikafish WASM (`pikafish-js`), Fallback Xiangqi Worker, Banqi Belief AI Worker | Không (chạy trong Worker) |
| `src/timer/` | `GameClock` đếm ngược kép (15p tổng + 1p/lượt) theo timestamp thực | Không |
| `src/audio/` | `SoundManager` tổng hợp âm thanh gỗ và cảnh báo bằng Web Audio API | Chỉ `AudioContext` |
| `src/persistence/` | Lưu cài đặt người dùng vào `localStorage` | `localStorage` |
| `src/renderer/` | `BoardRenderer3D`, `MenuPreview3D`, `AnimationController`, procedural textures & sculpted `LatheGeometry` | Three.js / WebGL Canvas |
| `src/state/` | `gameStore.ts` (Zustand) điều phối toàn bộ vòng đời ván đấu và đồng bộ logic–animation | Không render trực tiếp |
| `src/ui/` | Các thành phần React (`ModeSelectScreen`, `GameScreen`, `ClockDisplay`, `MoveHistory`, `Modals`) | React DOM |
| `src/config/` | Cấu hình 5 cấp độ AI, các chế độ thời gian và đường dẫn tài nguyên WASM/NNUE | Không |

## 2. Luồng Dữ Liệu & Tách Biệt Trách Nhiệm

```text
Pointer Input (Click / Drag trên Canvas 3D)
   │
   ▼
BoardRenderer3D ──► gameStore.handleMoveAttempt(move)
                        │
                        ├──► XiangqiGame / BanqiGame (kiểm tra & ghi nhận trạng thái chuẩn)
                        ├──► GameClock.switchTurn()
                        ├──► SoundManager.playMove/Capture/Flip/Check()
                        ├──► BoardRenderer3D.animateMove() (arc 3D + flip + ripple)
                        └──► EngineManager (Web Worker không chặn Main Thread)
                                   │
                                   └──► AI Move ──► commitMoveAndProceed()
```

- **Luật độc lập UI:** `XiangqiGame` và `BanqiGame` chạy hoàn toàn trong Node/Vitest mà không cần DOM.
- **Rào cản thông tin ẩn trong Cờ Úp:** `BanqiGame.getPublicView()` trả về `PublicBanqiView` trong đó mọi quân chưa lật có `actualType: null`. Cả `BanqiEngineManager` lẫn `BoardRenderer3D` chỉ nhận thông tin công khai này.
- **Render 3D không gây re-render React:** Three.js vận hành bằng vòng lặp `requestAnimationFrame` độc lập bên trong `BoardRenderer3D` với cơ chế render theo nhu cầu (chỉ vẽ lại khi có animation, hover/kéo quân, cảnh báo chiếu hoặc resize). Zustand chỉ cập nhật UI khi có nước đi mới hoặc đồng hồ đổi giây.
- **Tài nguyên hoàn toàn cục bộ:** Toàn bộ vân gỗ bàn cờ, chữ Hán trên quân cờ và hiệu ứng âm thanh được tạo bằng procedural Canvas2D / Web Audio API tại runtime để tương thích tuyệt đối với chính sách `Cross-Origin-Embedder-Policy: require-corp`.
