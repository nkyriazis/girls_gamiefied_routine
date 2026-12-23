import { useEffect, useState, type ReactNode } from 'react';
import { api } from '../../api';
import { useGame } from '../../context/GameContext';
import { ParentScope } from '../../context/ParentScope';
import { LoginScreen } from './LoginScreen';
import { PinPad } from './PinPad';

// The gates of the two pages (#181). What a device shows is decided by kidView.ts (`view`); these only put the
// right screen up. Until the first STATE and DEVICE nothing shows but the background, so neither the login nor
// the other kid's things flash. With no parent PIN both gates are open, as before.
const BACKDROP = 'linear-gradient(135deg, #0f0c29, #302b63, #24243e)';
const UNLOCK_MS = 15 * 60_000; // as the server's (devices.ts)

const Blank = () => <div style={{ height: '100dvh', background: BACKDROP }} />;

/** The kids' page `/`: the login screen on a device not logged in. */
export function KidsGate({ children }: { children: ReactNode }) {
    const { view } = useGame();
    if (view.mode === 'wait') return <Blank />;
    if (view.mode === 'login') return <LoginScreen />;
    return <>{children}</>;
}

/**
 * The parents' page `/parent`: open while no parent PIN exists and on a parent's device. On a device not logged in the
 * parents' PIN makes it a parent's for good; on a kid's or shared one it opens /parent for 15 minutes or until the
 * page is left, and the device stays hers.
 */
export function ParentGate({ children }: { children: ReactNode }) {
    const { view, pins, adoptDevice } = useGame();
    const [until, setUntil] = useState(0);
    const unlocked = until > 0;
    // Leaving the page locks it again, and so does the 15 minutes' end
    useEffect(() => {
        if (!unlocked) return;
        const timer = setTimeout(() => setUntil(0), Math.max(0, until - Date.now()));
        const leave = () => { void api.deviceLock(); };
        window.addEventListener('pagehide', leave);
        return () => { clearTimeout(timer); window.removeEventListener('pagehide', leave); leave(); };
    }, [unlocked, until]);

    if (view.mode === 'wait') return <Blank />;
    const open = !pins.parent || (view.mode === 'all' && view.device?.kind === 'parent') || unlocked;
    if (open) return <ParentScope>{children}</ParentScope>;
    const loggedIn = view.mode === 'kid' || (view.mode === 'all' && !!view.device);
    return (
        <div style={{ height: '100dvh', background: BACKDROP, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <PinPad title="PIN γονιού" hint="Για τη σελίδα των γονιών."
                onPin={async pin => {
                    if (loggedIn) { await api.deviceUnlock(pin); setUntil(Date.now() + UNLOCK_MS); }
                    else adoptDevice((await api.deviceLogin({ as: 'parent', pin })).id);
                }} />
        </div>
    );
}
