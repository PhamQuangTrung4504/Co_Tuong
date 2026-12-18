import { useGameStore } from './state/gameStore';
import { GameScreen } from './ui/GameScreen';
import { Modals } from './ui/Modals';
import { ModeSelectScreen } from './ui/ModeSelectScreen';

export function App() {
  const screen = useGameStore((s) => s.screen);

  return (
    <>
      {screen === 'menu' ? <ModeSelectScreen /> : <GameScreen />}
      <Modals />
    </>
  );
}
