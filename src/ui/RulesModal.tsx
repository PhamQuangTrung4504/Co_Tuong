import { useEffect, useState } from 'react';
import { useGameStore } from '../state/gameStore';
import btn from './GameButton.module.css';
import { IconBook, IconClose } from './Icons';
import styles from './RulesModal.module.css';

interface RuleSection {
  id: string;
  title: string;
  content: React.ReactNode;
}

const RULE_SECTIONS: ReadonlyArray<RuleSection> = [
  {
    id: 'start',
    title: '1. Cách bắt đầu',
    content: (
      <>
        <p>
          Từ màn hình chính, chọn <strong>Cờ Tướng</strong> hoặc <strong>Cờ Úp</strong>, sau đó thiết
          lập phe (Đỏ đi trước / Đen đi sau), độ khó AI (mặc định <strong>Thách đấu</strong>) và
          thời gian thi đấu (mặc định <strong>15 phút tổng + 1 phút/lượt</strong>).
        </p>
        <p>
          Trong <strong>Cờ Tướng</strong>, 32 quân được xếp ngửa theo vị trí chuẩn. Trong{' '}
          <strong>Cờ Úp (luật Việt Nam)</strong>, chỉ hai Tướng được mở từ đầu, 30 quân còn lại được
          xáo trộn ngẫu nhiên và úp xuống tại 15 vị trí truyền thống mỗi bên.
        </p>
      </>
    ),
  },
  {
    id: 'pieces',
    title: '2. Di chuyển từng quân',
    content: (
      <ul>
        <li>
          <strong>Tướng (帥 / 將):</strong> Đi ngang hoặc dọc 1 ô trong phạm vi Cửu cung (3×3).
        </li>
        <li>
          <strong>Sĩ (仕 / 士):</strong> Đi chéo 1 ô trong Cửu cung. Riêng <strong>Cờ Úp</strong> khi
          đã mở, Sĩ được đi chéo 1 ô tự do khắp bàn cờ và qua sông.
        </li>
        <li>
          <strong>Tượng (相 / 象):</strong> Đi chéo 2 ô (hình chữ điền), không được qua sông và bị
          chặn nếu có quân ở ô giữa (<em>mắt Tượng</em>). Riêng <strong>Cờ Úp</strong> khi đã mở,
          Tượng được phép qua sông (vẫn tuân thủ cản mắt Tượng).
        </li>
        <li>
          <strong>Xe (俥 / 車):</strong> Đi ngang hoặc dọc không giới hạn ô trống, không được đi xuyên
          qua quân khác.
        </li>
        <li>
          <strong>Mã (傌 / 馬):</strong> Đi hình chữ L (2×1), bị chặn nếu có quân đứng sát ở ô kế
          cận theo chiều dài (<em>cản chân Mã</em>).
        </li>
        <li>
          <strong>Pháo (炮 / 砲):</strong> Đi thẳng như Xe khi không ăn quân; khi ăn quân phải nhảy
          qua <strong>đúng một quân</strong> làm ngòi.
        </li>
        <li>
          <strong>Tốt (兵 / 卒):</strong> Đi thẳng 1 ô; sau khi qua sông được phép đi thẳng hoặc sang
          ngang 1 ô (kể cả khi đã tới hàng cuối), tuyệt đối không đi lùi.
        </li>
      </ul>
    ),
  },
  {
    id: 'capture',
    title: '3. Quy tắc ăn quân',
    content: (
      <p>
        Khi quân di chuyển hợp lệ tới ô có quân đối phương (trừ Pháo cần đúng 1 ngòi), quân đối
        phương bị bắt khỏi bàn cờ. Không được ăn quân cùng phe. Trong <strong>Cờ Úp</strong>, nếu
        quân bị bắt đang úp thì danh tính thật của quân đó sẽ được công khai ngay ở khay quân bị ăn.
      </p>
    ),
  },
  {
    id: 'check',
    title: '4. Chiếu tướng',
    content: (
      <p>
        Khi Tướng bị một hoặc nhiều quân đối phương khống chế, hệ thống sẽ báo{' '}
        <strong>CHIẾU TƯỚNG</strong>, đánh dấu đỏ vị trí Tướng bị chiếu và đánh dấu cam quân đang
        tạo ra đòn chiếu. Bên bị chiếu bắt buộc phải chọn nước đi giải thoát Tướng (chạy Tướng, bắt
        quân chiếu, che chắn, chặn chân Mã hoặc đổi ngòi Pháo). Mọi nước đi không giải được chiếu đều
        bị chặn kèm popup cảnh báo cụ thể.
      </p>
    ),
  },
  {
    id: 'checkmate',
    title: '5. Chiếu bí & Hết nước đi',
    content: (
      <p>
        Nếu một bên bị chiếu và không còn nước đi hợp lệ nào để cứu Tướng thì bị{' '}
        <strong>Chiếu bí — Thua</strong>. Theo luật Cờ Tướng chuẩn, nếu một bên{' '}
        <strong>không bị chiếu nhưng hết sạch nước đi hợp lệ</strong> (Stalemate / Hết cờ) cũng bị xử{' '}
        <strong>Thua</strong>, không xử hòa như Cờ Vua.
      </p>
    ),
  },
  {
    id: 'forbidden',
    title: '6. Các nước đi bị cấm',
    content: (
      <ul>
        <li>Đưa Tướng hoặc Sĩ ra ngoài Cửu cung (trừ Sĩ đã lật ngửa trong Cờ Úp).</li>
        <li>Để hai Tướng đối mặt trực tiếp trên cùng một cột không có quân chắn (<em>Lộ mặt Tướng</em>).</li>
        <li>Tự mở đường khiến Tướng của mình bị chiếu (<em>Chiếu phát hiện / Tự chiếu</em>).</li>
        <li>Đi Mã bị cản chân, Tượng bị cản mắt, Pháo ăn thiếu hoặc thừa ngòi, Pháo nhảy không ăn.</li>
        <li>Tốt đi lùi hoặc đi ngang khi chưa qua sông.</li>
      </ul>
    ),
  },
  {
    id: 'repetition',
    title: '7. Luật lặp nước',
    content: (
      <>
        <p>
          Khi cùng một thế cờ và cùng lượt đi lặp lại <strong>3 lần</strong>, game áp dụng chính sách
          phân xử lặp nước trực tuyến (<em>Luật Á Châu</em> mặc định):
        </p>
        <ul>
          <li>
            <strong>Chiếu dai:</strong> Một bên chiếu liên hoàn toàn bộ chu kỳ lặp sẽ bị xử{' '}
            <strong>Thua</strong>.
          </li>
          <li>
            <strong>Đuổi dai:</strong> Một bên liên tục truy đuổi một quân không được bảo vệ hoặc quân
            có giá trị cao hơn mà đối phương không phạm lỗi tương tự sẽ bị xử <strong>Thua</strong>.
          </li>
          <li>
            Nếu cả hai bên đều phạm hoặc lặp trung lập thì xử <strong>Hòa</strong>. Bạn có thể chuyển
            sang chế độ <em>Lặp 3 lần xử hòa</em> trong Cài đặt.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'draw',
    title: '8. Các trường hợp hòa',
    content: (
      <ul>
        <li>
          <strong>Cầu hòa:</strong> Người chơi nhấn <em>Cầu hòa</em> (sau tối thiểu 16 nửa nước); AI
          chấp nhận nếu thế cờ cân bằng hoặc AI không còn ưu thế thắng.
        </li>
        <li>
          <strong>Luật 60 nước:</strong> 120 nửa nước liên tiếp hai bên không ăn quân nào.
        </li>
        <li>
          <strong>Không đủ quân công sát:</strong> Cả hai bên chỉ còn Tướng, Sĩ, Tượng.
        </li>
        <li>
          <strong>Lặp nước trung lập:</strong> Lặp vị trí 3 lần không bên nào vi phạm chiếu/đuổi dai.
        </li>
      </ul>
    ),
  },
  {
    id: 'timeout',
    title: '9. Hết giờ (Timeout)',
    content: (
      <p>
        Mỗi bên có <strong>15 phút tổng thời gian</strong> và tối đa <strong>1 phút (60 giây)</strong>{' '}
        cho mỗi lượt. Đồng hồ chỉ chạy cho bên đang có lượt và tự động đồng bộ theo thời gian thực khi
        bạn chuyển tab. Khi còn 30s, 10s và 5s sẽ có cảnh báo. Hết tổng giờ hoặc hết giờ lượt đều bị
        xử thua.
      </p>
    ),
  },
  {
    id: 'resign',
    title: '10. Đầu hàng',
    content: (
      <p>
        Bạn có thể nhấn nút <strong>Đầu hàng</strong> bất kỳ lúc nào trong lượt ván đấu. Hệ thống sẽ
        hiện hộp thoại xác nhận trước khi kết thúc ván và dừng đồng hồ.
      </p>
    ),
  },
  {
    id: 'undo',
    title: '11. Đi lại (Undo)',
    content: (
      <p>
        Trong <strong>Cờ Tướng</strong>, nhấn <strong>Đi lại</strong> khi đang đến lượt bạn sẽ hoàn
        tác cả nước của AI lẫn nước trước đó của bạn để quay về đúng thời điểm bạn suy nghĩ. Trong{' '}
        <strong>Cờ Úp</strong>, để bảo vệ công bằng thông tin ẩn, hệ thống không cho phép đi lại qua
        nước vừa lật hoặc ăn quân úp. Không thể Undo khi animation hoặc AI đang chạy.
      </p>
    ),
  },
  {
    id: 'controls',
    title: '12. Điều khiển & Bản quyền',
    content: (
      <>
        <p>
          <strong>Thao tác bàn cờ:</strong> Nhấp vào quân cờ để xem các điểm đi hợp lệ (chấm xanh ngọc)
          và quân có thể ăn (vòng đỏ son), rồi nhấp ô đích hoặc kéo-thả trực tiếp quân cờ. Di chuột
          lên quân cờ để xem tên tiếng Việt. Dùng nút <strong>Góc nhìn</strong> để chuyển nhanh giữa
          2.5D và Nhìn thẳng từ trên xuống.
        </p>
        <p>
          <strong>Mã nguồn mở:</strong> Dự án phát hành theo giấy phép{' '}
          <strong>AGPL-3.0-or-later</strong>, tích hợp engine{' '}
          <a href="https://github.com/official-pikafish/Pikafish" target="_blank" rel="noreferrer">
            Pikafish
          </a>{' '}
          (GPL-3.0) qua{' '}
          <a href="https://github.com/Maicarons/pikafish-js" target="_blank" rel="noreferrer">
            pikafish-js
          </a>
          . Source tại{' '}
          <a
            href="https://github.com/PhamQuangTrung4504/Co_Tuong"
            target="_blank"
            rel="noreferrer"
          >
            github.com/PhamQuangTrung4504/Co_Tuong
          </a>
          .
        </p>
      </>
    ),
  },
  {
    id: 'banqi',
    title: '13. Luật Cờ Úp (Việt Nam)',
    content: (
      <>
        <p>
          <strong>Bố trí ban đầu:</strong> Chỉ hai quân <strong>Tướng</strong> được lật ngửa tại
          Cửu cung. 30 quân còn lại của hai bên được xáo trộn ngẫu nhiên bằng thuật toán Fisher-Yates
          và úp mặt (<code>隱</code>) tại 15 vị trí truyền thống mỗi bên.
        </p>
        <ul>
          <li>
            <strong>Nước đi đầu tiên của quân úp:</strong> Bắt buộc đi theo đúng luật của{' '}
            <em>vị trí xuất phát</em> (ví dụ quân nằm ở ô Mã đi như Mã và chịu cản chân Mã). Ngay
            sau khi hoàn thành nước đi, quân đó sẽ lật ngửa để lộ danh tính thật.
          </li>
          <li>
            <strong>Sau khi đã mở:</strong> Quân di chuyển theo đúng danh tính thật. Đặc biệt theo
            luật Việt Nam, <strong>Sĩ và Tượng đã mở được phép qua sông</strong> (Tượng vẫn tuân thủ
            cản mắt Tượng).
          </li>
          <li>
            <strong>Ăn quân úp:</strong> Được phép ăn quân úp đối phương; danh tính thật của quân
            bị bắt sẽ được công khai ngay ở khay quân đã bắt và trong lịch sử nước đi.
          </li>
          <li>
            <strong>Bảo mật &amp; Công bằng Online:</strong> Danh tính các quân chưa lật tuyệt đối
            không hiển thị trên giao diện hay tooltip. Khi <strong>Chơi tiếp (Tái đấu)</strong>, hệ
            thống đổi màu quân và xáo trộn một bàn Cờ Úp mới hoàn toàn.
          </li>
        </ul>
      </>
    ),
  },
];

export function RulesModal() {
  const rulesOpen = useGameStore((s) => s.rulesOpen);
  const rulesSection = useGameStore((s) => s.rulesSection);
  const setRulesOpen = useGameStore((s) => s.setRulesOpen);
  const [activeId, setActiveId] = useState<string>('start');

  useEffect(() => {
    if (rulesOpen) {
      setActiveId(rulesSection ?? 'start');
    }
  }, [rulesOpen, rulesSection]);

  if (!rulesOpen) return null;

  const activeSection =
    RULE_SECTIONS.find((s) => s.id === activeId) ?? RULE_SECTIONS[0]!;

  return (
    <div
      className={styles.backdrop}
      role="dialog"
      aria-modal="true"
      data-testid="rules-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) setRulesOpen(false);
      }}
    >
      <div className={styles.modal}>
        <header className={styles.header}>
          <div className={styles.headerTitle}>
            <span className={styles.headerIcon}>
              <IconBook size={18} />
            </span>
            <h3 className={styles.title}>Hướng dẫn &amp; Bộ Luật Kỳ Đạo</h3>
          </div>
          <button
            type="button"
            className={styles.closeIcon}
            onClick={() => setRulesOpen(false)}
            aria-label="Đóng"
          >
            <IconClose size={16} />
          </button>
        </header>

        <div className={styles.body}>
          <nav className={styles.nav} aria-label="Danh mục luật chơi">
            {RULE_SECTIONS.map((sec) => (
              <button
                key={sec.id}
                type="button"
                className={`${styles.navItem} ${
                  sec.id === activeSection.id ? styles.navActive : ''
                }`}
                onClick={() => setActiveId(sec.id)}
              >
                {sec.title}
              </button>
            ))}
          </nav>

          <article className={styles.article}>
            <h4 className={styles.sectionTitle}>{activeSection.title}</h4>
            <div className={styles.articleBody}>{activeSection.content}</div>
          </article>
        </div>

        <footer className={styles.footer}>
          <button
            type="button"
            className={`${btn.btn} ${btn.primary}`}
            onClick={() => setRulesOpen(false)}
            data-testid="rules-close-btn"
          >
            Đóng hướng dẫn
          </button>
        </footer>
      </div>
    </div>
  );
}
