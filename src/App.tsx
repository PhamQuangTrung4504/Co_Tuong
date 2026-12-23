import { useEffect } from 'react';
import { useOnlineStore } from './online/onlineStore';
import { useGameStore } from './state/gameStore';
import { GameScreen } from './ui/GameScreen';
import { IconClose, IconInfo } from './ui/Icons';
import { MatchSetupScreen } from './ui/MatchSetupScreen';
import { Modals } from './ui/Modals';
import { ModeSelectScreen } from './ui/ModeSelectScreen';
import { OnlineGameScreen } from './ui/OnlineGameScreen';
import { OnlineLobbyScreen } from './ui/OnlineLobbyScreen';
import { RulesModal } from './ui/RulesModal';
import { SceneryBackdrop } from './ui/SceneryBackdrop';

export function App() {
  const screen = useGameStore((s) => s.screen);
  const onlineActive = useOnlineStore((s) => s.active);
  const onlinePhase = useOnlineStore((s) => s.phase);
  const noticeToast = useOnlineStore((s) => s.noticeToast);
  const dismissNoticeToast = useOnlineStore((s) => s.dismissNoticeToast);
  const bootstrapFromUrlOrSession = useOnlineStore((s) => s.bootstrapFromUrlOrSession);

  useEffect(() => {
    bootstrapFromUrlOrSession();
  }, [bootstrapFromUrlOrSession]);

  return (
    <>
      <SceneryBackdrop />

      {noticeToast ? (
        <div
          role="alert"
          data-testid="global-notice-toast"
          style={{
            position: 'fixed',
            top: '0.85rem',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 80,
            display: 'flex',
            alignItems: 'center',
            gap: '0.6rem',
            maxWidth: 'min(92vw, 480px)',
            padding: '0.62rem 0.9rem',
            borderRadius: '10px',
            background: 'rgba(28, 19, 12, 0.96)',
            border: '1.5px solid rgba(235, 194, 118, 0.72)',
            boxShadow: '0 10px 28px rgba(0, 0, 0, 0.42)',
            color: '#fff5e0',
            fontSize: '0.88rem',
            fontWeight: 600,
          }}
        >
          <IconInfo size={16} />
          <span>{noticeToast}</span>
          <button
            type="button"
            onClick={dismissNoticeToast}
            aria-label="Đóng thông báo"
            style={{
              background: 'transparent',
              border: 'none',
              color: '#f2dfb8',
              cursor: 'pointer',
              display: 'inline-flex',
              padding: '0.1rem',
            }}
          >
            <IconClose size={15} />
          </button>
        </div>
      ) : null}

      {onlineActive ? (
        onlinePhase === 'playing' || onlinePhase === 'finished' ? (
          <OnlineGameScreen />
        ) : (
          <OnlineLobbyScreen />
        )
      ) : screen === 'menu' ? (
        <ModeSelectScreen />
      ) : screen === 'setup' ? (
        <MatchSetupScreen />
      ) : (
        <GameScreen />
      )}
      <Modals />
      <RulesModal />
    </>
  );
}
