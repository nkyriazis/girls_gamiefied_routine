import { useRef, useState, type ReactNode } from 'react';
import { ApiError } from '../../api';
import { help } from '../../help/anchors';
import { sfx } from '../../sound/sfx';

// A four-digit PIN's keypad (#181): four dots, digits and ⌫. The fourth digit sends the PIN to `onPin`, which
// throws when it is refused (an ApiError with the reason in Greek, a wrong PIN or a wait): the dots shake, «nope»
// sounds, the reason is said under them, and she tries again. Keys are at least 56 px, whatever the screen.
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0'] as const;
const WRONG = 'Κάτι πήγε στραβά. Δοκίμασε ξανά.';

export function PinPad({ title, hint, onPin, anchor = false }: {
    title: ReactNode; hint?: string; onPin: (pin: string) => Promise<void>; anchor?: boolean;
}) {
    const [pin, setPin] = useState('');
    const [said, setSaid] = useState('');
    const [shake, setShake] = useState(0);
    const busy = useRef(false);

    const press = async (key: string) => {
        if (busy.current) return;
        if (key === '⌫') { setPin(p => p.slice(0, -1)); setSaid(''); return; }
        if (pin.length >= 4) return;
        const next = pin + key;
        setPin(next);
        setSaid('');
        if (next.length < 4) return;
        busy.current = true;
        try {
            await onPin(next);
            // Accepted: the screen is replaced by the next STATE; the dots stay full until then
        } catch (e) {
            sfx('nope');
            setSaid(e instanceof ApiError ? e.message : WRONG);
            setShake(n => n + 1);
            setPin('');
            busy.current = false;
        }
    };

    return (
        <div className="pinpad" {...(anchor ? help('login.keypad') : {})}>
            <h2 className="pinpad-title">{title}</h2>
            {hint && <p className="pinpad-hint">{hint}</p>}
            <div key={shake} className={`pinpad-dots${shake ? ' shake' : ''}`} aria-label="PIN">
                {[0, 1, 2, 3].map(i => <span key={i} className={i < pin.length ? 'dot on' : 'dot'} />)}
            </div>
            <p className="pinpad-said" role="alert">{said}</p>
            <div className="pinpad-keys">
                {KEYS.slice(0, 9).map(k => <button key={k} type="button" className="pinpad-key" onClick={() => press(k)}>{k}</button>)}
                <button type="button" className="pinpad-key back" aria-label="Σβήσιμο" onClick={() => press('⌫')}>⌫</button>
                <button type="button" className="pinpad-key" onClick={() => press('0')}>0</button>
            </div>
            <style>{`
                .pinpad { display: flex; flex-direction: column; align-items: center; gap: 0.5rem; color: var(--color-text-main); }
                .pinpad-title { margin: 0; font-size: clamp(1.25rem, 4dvh, 2rem); display: flex; align-items: center; gap: 0.75rem; }
                .pinpad-hint { margin: 0; color: var(--color-text-muted); font-size: var(--font-size-sm); }
                .pinpad-dots { display: flex; gap: 1rem; padding: 0.5rem 0; }
                .pinpad-dots .dot { width: 18px; height: 18px; border-radius: 50%; border: 2px solid var(--color-primary); }
                .pinpad-dots .dot.on { background: var(--color-primary); }
                .pinpad-dots.shake { animation: pinpad-shake 0.4s; }
                @keyframes pinpad-shake { 20%, 60% { translate: -10px 0; } 40%, 80% { translate: 10px 0; } }
                .pinpad-said { margin: 0; min-height: 1.4em; color: var(--color-warning); font-size: var(--font-size-md); text-align: center; }
                .pinpad-keys { --key: max(56px, min(76px, 10.5dvh)); display: grid; grid-template-columns: repeat(3, var(--key)); gap: clamp(0.4rem, 1.4dvh, 0.75rem); }
                .pinpad-keys .pinpad-key:last-child { grid-column: 2; }
                .pinpad-key { width: var(--key); height: var(--key); border-radius: 50%; border: 1px solid var(--glass-border); background: var(--glass-bg);
                    color: var(--color-text-main); font: inherit; font-size: clamp(1.4rem, 4.5dvh, 2rem); cursor: pointer; touch-action: manipulation;
                    padding: 0; display: flex; align-items: center; justify-content: center; }
                .pinpad-key:active { background: rgba(255,255,255,0.25); }
                .pinpad-key.back { grid-column: 1; }
            `}</style>
        </div>
    );
}
