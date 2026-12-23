import { useState } from 'react';
import type { User } from '@shared/types';
import { ApiError, api } from '../../api';
import { useGame } from '../../context/GameContext';
import { help } from '../../help/anchors';
import { HelpScreen } from '../../help/HelpProvider';
import { SmartIcon } from '../SmartIcon';
import { sound } from '../../sound/sfx';
import { loginTour } from './Login.help';
import { PinPad } from './PinPad';

// A device not logged in, with the PINs on (#181): «Ποιο παιδί είσαι;» (the kids who have a PIN), then her keypad; and a
// small «Όλα τα παιδιά» that asks for a parent's PIN and makes this a shared screen. A parent logs the device out
// later (Ρυθμίσεις → Συσκευές & PIN); nothing here does.
type Who = { kind: 'kid'; user: User } | { kind: 'all' } | null;

export function LoginScreen() {
    const { users, pins, adoptDevice } = useGame();
    const [who, setWho] = useState<Who>(null);
    // 409: this device was logged in from another tab; ask who it is and take it
    const login = async (body: Parameters<typeof api.deviceLogin>[0]) => {
        try { adoptDevice((await api.deviceLogin(body)).id); }
        catch (e) {
            if (e instanceof ApiError && e.status === 409) { const r = await api.touchDevice(); if (r.id) adoptDevice(r.id); }
            throw e;
        }
    };
    const withPin = users.filter(u => pins.kids.includes(u.id));

    return (
        <HelpScreen tour={loginTour()}>
            <div className="login">
                {who === null && (
                    <>
                        <h1 className="login-title">Ποιο παιδί είσαι;</h1>
                        <div className="login-kids" {...help('login.kids')}>
                            {withPin.map(user => (
                                <button key={user.id} type="button" className="login-kid" onClick={() => setWho({ kind: 'kid', user })}>
                                    <span className="login-avatar" style={{ background: user.color }}>
                                        <SmartIcon value={user.avatar} size={80} style={{ width: '80%', height: '80%', fontSize: 'clamp(2.5rem, 12dvh, 5rem)' }} />
                                    </span>
                                    <span className="login-name">{user.name}</span>
                                </button>
                            ))}
                        </div>
                        {withPin.length === 0 && <p className="login-none">Ένας γονιός πρέπει να βάλει PIN στα παιδιά.</p>}
                        <button type="button" className="login-all" {...help('login.all')} onClick={() => setWho({ kind: 'all' })}>Όλα τα παιδιά</button>
                    </>
                )}
                {who?.kind === 'kid' && (
                    <>
                        <PinPad anchor
                            title={<><span className="login-avatar small" style={{ background: who.user.color }}><SmartIcon value={who.user.avatar} size={40} /></span>{who.user.name}</>}
                            onPin={pin => login({ as: 'kid', userId: who.user.id, pin })} />
                        <button type="button" className="login-back" {...sound('close')} onClick={() => setWho(null)}>← Πίσω</button>
                    </>
                )}
                {who?.kind === 'all' && (
                    <>
                        <PinPad anchor title="PIN γονιού" hint="Για να δείχνει αυτή η οθόνη όλα τα παιδιά."
                            onPin={pin => login({ as: 'shared', pin })} />
                        <button type="button" className="login-back" {...sound('close')} onClick={() => setWho(null)}>← Πίσω</button>
                    </>
                )}
            </div>
            <style>{`
                .login { height: 100dvh; width: 100vw; box-sizing: border-box; overflow: hidden; display: flex; flex-direction: column; align-items: center;
                    justify-content: center; gap: clamp(0.5rem, 2.5dvh, 1.5rem); padding: 1rem; color: var(--color-text-main);
                    background: linear-gradient(135deg, #0f0c29, #302b63, #24243e); }
                .login-title { margin: 0; font-size: clamp(1.5rem, 6dvh, 2.75rem); text-align: center; }
                .login-kids { display: flex; flex-wrap: wrap; justify-content: center; gap: clamp(1rem, 4vw, 3rem); }
                .login-kid { display: flex; flex-direction: column; align-items: center; gap: 0.5rem; background: none; border: none; color: inherit; font: inherit; cursor: pointer; }
                .login-avatar { width: clamp(88px, 24dvh, 180px); height: clamp(88px, 24dvh, 180px); border-radius: 50%; display: flex; align-items: center; justify-content: center; }
                .login-avatar.small { width: 48px; height: 48px; }
                .login-name { font-size: clamp(1.1rem, 3.5dvh, 1.6rem); }
                .login-none { margin: 0; color: var(--color-text-muted); text-align: center; }
                .login-all, .login-back { min-height: 44px; padding: 0.5rem 1.25rem; border-radius: 999px; border: 1px solid var(--glass-border); background: transparent;
                    color: var(--color-text-muted); font: inherit; font-size: var(--font-size-sm); cursor: pointer; }
            `}</style>
        </HelpScreen>
    );
}
