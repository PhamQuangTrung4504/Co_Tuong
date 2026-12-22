import { useEffect, useRef, useState } from 'react';
import {
  CHAT_COOLDOWN_MS,
  CHAT_MAX_LENGTH,
  QUICK_CHAT_PHRASES,
  type ChatMessage,
} from '../online/types';
import { IconClose, IconSend } from './Icons';
import styles from './OnlineChatPanel.module.css';

interface OnlineChatPanelProps {
  messages: ChatMessage[];
  myUid: string | null;
  disabled?: boolean;
  lastSentAt: number;
  onSend: (text: string) => void;
  onCloseMobile?: () => void;
}

function formatTime(ms: number): string {
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function OnlineChatPanel({
  messages,
  myUid,
  disabled = false,
  lastSentAt,
  onSend,
  onCloseMobile,
}: OnlineChatPanelProps) {
  const [draft, setDraft] = useState('');
  const [cooldown, setCooldown] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length]);

  useEffect(() => {
    if (!lastSentAt) return;
    const remaining = CHAT_COOLDOWN_MS - (Date.now() - lastSentAt);
    if (remaining <= 0) {
      setCooldown(false);
      return;
    }
    setCooldown(true);
    const id = setTimeout(() => setCooldown(false), remaining);
    return () => clearTimeout(id);
  }, [lastSentAt]);

  const sendText = (text: string) => {
    const cleaned = text.trim();
    if (!cleaned || disabled || cooldown) return;
    onSend(cleaned);
    setDraft('');
  };

  return (
    <div className={styles.panel} data-testid="online-chat-panel">
      <div className={styles.header}>
        <span>Trò chuyện 1vs1</span>
        {onCloseMobile ? (
          <button
            type="button"
            className={styles.closeMobile}
            onClick={onCloseMobile}
            aria-label="Đóng chat"
          >
            <IconClose size={15} />
          </button>
        ) : null}
      </div>

      <div className={styles.messages} ref={listRef} data-testid="online-chat-messages">
        {messages.length === 0 ? (
          <div className={styles.empty}>Chưa có tin nhắn nào. Hãy gửi lời chào!</div>
        ) : (
          messages.map((msg) => {
            const isMine = myUid !== null && msg.senderUid === myUid;
            return (
              <div
                key={msg.id}
                className={`${styles.bubbleWrap} ${isMine ? styles.mine : styles.theirs}`}
              >
                <span className={styles.senderMeta}>
                  {isMine ? 'Bạn' : msg.senderName} · {formatTime(msg.createdAt)}
                </span>
                <div className={styles.bubble}>{msg.text}</div>
              </div>
            );
          })
        )}
      </div>

      <div className={styles.quickRow}>
        {QUICK_CHAT_PHRASES.map((phrase) => (
          <button
            key={phrase}
            type="button"
            className={styles.quickBtn}
            disabled={disabled || cooldown}
            onClick={() => sendText(phrase)}
            data-testid="online-chat-quick-btn"
          >
            {phrase}
          </button>
        ))}
      </div>

      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          sendText(draft);
        }}
      >
        <input
          type="text"
          maxLength={CHAT_MAX_LENGTH}
          className={styles.input}
          placeholder="Nhập tin nhắn…"
          value={draft}
          disabled={disabled}
          onChange={(e) => setDraft(e.target.value)}
          data-testid="online-chat-input"
        />
        <button
          type="submit"
          className={styles.sendBtn}
          disabled={disabled || cooldown || !draft.trim()}
          aria-label="Gửi tin nhắn"
          data-testid="online-chat-send-btn"
        >
          <IconSend size={15} />
        </button>
      </form>
    </div>
  );
}
