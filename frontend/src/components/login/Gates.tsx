import { useEffect, type ReactNode } from 'react';
import { api } from '../../api';
import { useGame } from '../../context/GameContext';
import { ParentScope } from '../../context/ParentScope';
import { LoginScreen } from './LoginScreen';
import { PinPad } from './PinPad';

// The gates of the two pages (#181). What a device shows is decided by kidView.ts (`view`); these only put the
// right screen up. Until the first STATE and DEVICE nothing shows but the background, so neither the login nor
// the other kid's things flash. With no parent PIN both gates are open, as before.
const BACKDROP = 'linear-gradient(135deg, #0f0c29, #302b63, #24243e)';

const Blank = () => <div style={{ height: '100dvh', background: BACKDROP }} />;

// The PIN was typed on this very page. The server's unlock can outlive the page it was for (a browser killed before it
// could lock), so a page that loads later asks again, whatever STATE says.
let typedHere = false;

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
    const { view, pins, device, adoptDevice } = useGame();
    // Whether /parent is open on a kid's or shared device is the server's word (STATE's `unlocked`), so a parent's
    // log-out of this device, or the end of the 15 minutes, asks for the PIN again at once
    const unlocked = typedHere && !!device?.unlocked;
    // Leaving the page locks it again
    useEffect(() => {
        if (!unlocked) return;
        const leave = () => { typedHere = false; void api.deviceLock(); };
        window.addEventListener('pagehide', leave);
        return () => { window.removeEventListener('pagehide', leave); leave(); };
    }, [unlocked]);

    if (view.mode === 'wait') return <Blank />;
    const open = !pins.parent || (view.mode === 'all' && view.device?.kind === 'parent') || (view.mode !== 'login' && unlocked);
    if (open) return <ParentScope>{children}</ParentScope>;
    const loggedIn = view.mode === 'kid' || (view.mode === 'all' && !!view.device);
    return (
        <div style={{ height: '100dvh', background: BACKDROP, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <PinPad title="PIN γονιού" hint="Για τη σελίδα των γονιών."
                onPin={async pin => {
                    if (loggedIn) { typedHere = true; await api.deviceUnlock(pin); }
                    else adoptDevice((await api.deviceLogin({ as: 'parent', pin })).id);
                }} />
        </div>
    );
}
