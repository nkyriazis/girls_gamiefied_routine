import { createContext, useContext } from 'react';
import type { AppState, Deed, Device, Flow, Reward, ServerEvent, User } from '@shared/types';
import type { View } from './kidView';

// What every screen reads with useGame(): the server's AppState, kept by <GameProvider>
// (GameProvider.tsx). The hook lives apart from the component so Fast Refresh can
// reload the provider (react-refresh/only-export-components).

export type EventListener = (event: ServerEvent) => void;

export interface GameState extends AppState {
    flows: Flow[];
    rewards: Reward[];
    deeds: Deed[];
    isConnected: boolean;
    // The first STATE has arrived. Until then the state is EMPTY_STATE, which no
    // screen may save back: a config editor or form must wait for this.
    hasState: boolean;
    subscribe: (listener: EventListener) => () => void; // returns unsubscribe
    // What this device shows (#181, kidView.ts). `users` is every kid (names, gifts, the group game's setup);
    // `kids` is whom this screen shows: every kid, or hers alone on her device, where the lists above
    // (routineRuns, flowRuns, exerciseAssignments, deedInstances, groupGames...) are narrowed to hers too.
    kids: User[];
    view: View;
    device: Device | null; // this device, when the server knows it
    // A login's answer carries the device's id: adopt it at once (STATE follows with the device in its list)
    adoptDevice: (id: string) => void;
}

// The page's whole state, whatever the device shows: /parent reads this one (ParentScope.tsx)
export const FullGameContext = createContext<GameState | undefined>(undefined);

export const GameContext = createContext<GameState | undefined>(undefined);

export const useGame = () => {
    const context = useContext(GameContext);
    if (!context) {
        throw new Error('useGame must be used within a GameProvider');
    }
    return context;
};
