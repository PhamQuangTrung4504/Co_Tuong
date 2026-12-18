# Bộ Luật Chính Thức — Kỳ Đạo

Tài liệu này mô tả chính xác hai bộ luật được thực thi độc lập trong `src/rules/`. Mọi luật chơi được kiểm chứng tự động bằng unit test và hoàn toàn tách biệt khỏi UI và hệ thống animation.

---

## 1. Chế độ 1 — Cờ Tướng (Xiangqi)

Tuân thủ luật thi đấu Cờ Tướng tiêu chuẩn và quy tắc Á Châu:

- **Bàn cờ & Quân cờ:** 9 cột (`a`–`i`), 10 hàng (`0`–`9`), chia cắt bởi sông giữa hàng `4` và `5`. Đầy đủ 32 quân (16 Đỏ, 16 Đen); Đỏ luôn đi trước.
- **Quy tắc di chuyển từng quân:**
  - **Tướng (K):** Đi ngang hoặc dọc 1 ô, luôn nằm trong Cửu cung (`cột d–f`, `hàng 0–2` cho Đỏ, `7–9` cho Đen).
  - **Sĩ (A):** Đi chéo 1 ô trong phạm vi Cửu cung.
  - **Tượng (B):** Đi chéo 2 ô (hình chữ điền), không được qua sông, bị chặn nếu có quân đứng ở ô giữa đường chéo (*cản mắt Tượng*).
  - **Mã (N):** Đi chữ nhật `2×1` (Mã nhật), bị chặn nếu có quân đứng sát theo hướng 2 ô (*cản chân Mã*).
  - **Xe (R):** Đi ngang hoặc dọc không giới hạn ô trống, ăn quân cản đầu tiên của đối phương.
  - **Pháo (C):** Đi ngang hoặc dọc như Xe khi không ăn quân; khi ăn quân phải nhảy qua **đúng 1 quân** bất kỳ (*ngòi Pháo*).
  - **Tốt (P):** Trước khi qua sông chỉ đi thẳng 1 ô; sau khi qua sông được đi thẳng hoặc sang ngang 1 ô (không đi lùi).
- **Lộ mặt Tướng (Đối mặt Tướng):** Nghiêm cấm nước đi khiến hai Tướng đứng cùng một cột dọc mà không có quân nào nằm giữa.
- **Chiếu tướng & Tự chiếu:** Mọi nước đi khiến Tướng của chính mình bị chiếu sau nước đi đều là bất hợp lệ.
- **Kết thúc ván đấu:**
  - **Chiếu bí:** Bị chiếu và không còn nước đi hợp lệ → **Thua**.
  - **Hết nước đi (Stalemate):** Không bị chiếu nhưng không còn nước đi hợp lệ → **Thua** (theo luật Cờ Tướng, khác với Cờ Vua).
  - **Cầu hòa (`agreed-draw`):** Người chơi có thể đề nghị hòa sau tối thiểu 16 nửa nước; AI chấp thuận khi thế cờ cân bằng hoặc AI không có ưu thế thắng.
  - **Lặp nước (Repetition — chính sách xử lý trực tuyến):** Khi cùng một thế cờ và lượt đi lặp lại **3 lần**:
    - Theo chế độ mặc định **Luật Á Châu trực tuyến (`asian-rules`)**: bên **chiếu dai** liên hoàn toàn bộ chu kỳ bị xử **thua**; bên **đuổi quân** liên hoàn một quân không được bảo vệ (hoặc quân có giá trị cao hơn) mà đối phương không phạm lỗi tương tự bị xử **thua**. Các trường hợp hai bên cùng vi phạm hoặc lặp trung lập xử **hòa**. (Lưu ý: đây là bộ quy tắc tự động phổ biến của nền tảng cờ tướng trực tuyến, không tuyên bố thay thế toàn bộ trọng tài thủ công WXF 2018 cho các tình huống đổi quân đa phức tạp).
    - Theo chế độ tùy chọn **Lặp 3 lần xử hòa (`draw-on-repetition`)**: mọi thế lặp 3 lần xử **hòa**.
  - **Luật 60 nước (`sixty-move`):** 120 nửa nước liên tiếp không có quân nào bị ăn → **Hòa**.
  - **Không đủ quân công sát (`insufficient`):** Cả hai bên chỉ còn Tướng, Sĩ, Tượng → **Hòa**.

---

## 2. Chế độ 2 — Cờ Úp (Biến thể Việt Nam)

Áp dụng bộ luật Cờ Úp phổ biến tại Việt Nam:

- **Thiết lập ban đầu:**
  - Hai quân **Tướng** được đặt **ngửa** ở đúng vị trí xuất phát (`e0` cho Đỏ, `e9` cho Đen).
  - 15 quân còn lại của mỗi phe (`2 Xe, 2 Mã, 2 Pháo, 2 Sĩ, 2 Tượng, 5 Tốt`) được xáo trộn ngẫu nhiên đồng đều bằng thuật toán Fisher-Yates và đặt **úp** lên 15 vị trí truyền thống của phe đó.
- **Nước đi đầu tiên (Quân đang úp):**
  - Quân còn úp di chuyển theo **đúng luật của vị trí xuất phát (`slotType`)** mà nó đang đứng. Ví dụ: quân úp ở ô Xe đi như Xe; quân úp ở ô Pháo đi/ăn như Pháo; quân úp ở ô Sĩ đi chéo 1 ô trong cung.
  - Ngay sau khi thực hiện nước đi đầu tiên, quân đó được **lật ngửa** và công khai danh tính thật (`actualType`).
- **Quân đã mở (Đặc thù luật Việt Nam):**
  - **Sĩ mở (`a`):** Không bị giới hạn trong cung; được phép **đi chéo 1 ô tự do khắp bàn cờ** và qua sông tham gia tấn công, phòng thủ hoặc chiếu Tướng.
  - **Tượng mở (`b`):** Được phép **qua sông** sang phần sân đối phương, đi chéo 2 ô khắp bàn cờ (vẫn tuân thủ luật *cản mắt Tượng*).
  - Các quân Xe, Pháo, Mã, Tốt mở di chuyển theo luật chuẩn Cờ Tướng (Tốt qua sông tại hàng `5–9` của Đỏ hoặc `0–4` của Đen được đi ngang).
  - **Tướng** luôn phải ở trong Cửu cung và áp dụng luật *đối mặt Tướng*.
- **Ăn quân đang úp:** Khi một quân úp bị ăn, danh tính thật của quân bị bắt được công khai ở khay quân bị ăn (cập nhật vào nhóm quân còn ẩn).
- **Bảo vệ công bằng thông tin ẩn (Chống gian lận):**
  - AI Cờ Úp chỉ nhận đối tượng `PublicBanqiView`, trong đó mọi quân chưa lật có `actualType = null`.
  - Hệ thống không cho phép **Đi lại (Undo)** xuyên qua nước vừa lật hoặc ăn quân úp để tránh người chơi xem lén quân ẩn rồi quay lại.

---

## 3. Hệ thống Đồng hồ & Thời gian

- **Thiết lập mặc định:** Mỗi người chơi có **15 phút** tổng thời gian cho cả ván và tối đa **1 phút (60 giây)** suy nghĩ cho mỗi lượt đi.
- **Quy tắc tính giờ:** Tính theo mốc thời gian thực (`Date.now()`), tự động đồng bộ khi quay lại tab trình duyệt (`visibilitychange`).
- **Cảnh báo:** Cảnh báo thị giác và âm thanh (khi bật âm thanh) tại các mốc **30 giây**, **10 giây** và **5 giây**.
- **Hết giờ:** Hết 60 giây lượt đi hoặc hết 15 phút tổng thời gian sẽ xử thua cho bên hết giờ.
