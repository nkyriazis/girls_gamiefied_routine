import { useContext, type ReactNode } from 'react';
import { FullGameContext, GameContext } from './GameContext';

// The parents' page shows every kid, whatever the device (#181): on a kid's device a parent unlocked, GameProvider's
// lists are hers, so /parent reads the page's whole state instead (the same `useGame()` for everything inside).
export function ParentScope({ children }: { children: ReactNode }) {
    const full = useContext(FullGameContext);
    return <GameContext.Provider value={full}>{children}</GameContext.Provider>;
}
