import { useGameStore } from './state/gameStore';
import { GameScreen } from './ui/GameScreen';
import { MatchSetupScreen } from './ui/MatchSetupScreen';
import { Modals } from './ui/Modals';
import { ModeSelectScreen } from './ui/ModeSelectScreen';
import { RulesModal } from './ui/RulesModal';

export function App() {
  const screen = useGameStore((s) => s.screen);

  return (
    <>
      {screen === 'menu' ? (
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
