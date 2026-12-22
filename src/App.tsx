import { useEffect } from 'react';
import { useOnlineStore } from './online/onlineStore';
import { useGameStore } from './state/gameStore';
import { GameScreen } from './ui/GameScreen';
import { MatchSetupScreen } from './ui/MatchSetupScreen';
import { Modals } from './ui/Modals';
import { ModeSelectScreen } from './ui/ModeSelectScreen';
import { OnlineGameScreen } from './ui/OnlineGameScreen';
import { OnlineLobbyScreen } from './ui/OnlineLobbyScreen';
import { RulesModal } from './ui/RulesModal';

export function App() {
  const screen = useGameStore((s) => s.screen);
  const onlineActive = useOnlineStore((s) => s.active);
  const onlinePhase = useOnlineStore((s) => s.phase);
  const bootstrapFromUrlOrSession = useOnlineStore((s) => s.bootstrapFromUrlOrSession);

  useEffect(() => {
    bootstrapFromUrlOrSession();
  }, [bootstrapFromUrlOrSession]);

  return (
    <>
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
