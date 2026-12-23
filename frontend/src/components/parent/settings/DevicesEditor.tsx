import { useState } from 'react';
import { api } from '../../../api';
import { useGame } from '../../../context/GameContext';
import { useFeedback } from '../useFeedback';
import { Ago, Avatar, ConfirmButton, Empty, Section } from '../ui';
import { deviceWhat, deviceWho, isPin } from './devices';

// Ρυθμίσεις → «Συσκευές & PIN» (#181, GLOSSARY.md: Device, PIN): the parents' PIN (the first one turns the whole thing
// on; removing it turns it off again), each kid's PIN, and the devices that are logged in, which only a parent logs
// out. This keeps the kids' tablets apart; it is not a lock on the server's other routes (CLAUDE.md).

// One PIN's controls: set or change it (four digits), or take it away
function PinRow({ title, avatar, has, onSet, onRemove, hint }: {
    title: string; avatar?: React.ReactNode; has: boolean; hint?: string;
    onSet: (pin: string) => Promise<boolean>; onRemove: () => Promise<boolean>;
}) {
    const [editing, setEditing] = useState(false);
    const [pin, setPin] = useState('');
    const save = async () => { if (await onSet(pin)) { setEditing(false); setPin(''); } };
    return (
        <li className="p-row p-pin-row">
            {avatar}
            <div className="p-row-main">
                <span className="p-row-title">{title}</span>
                <span className="p-row-sub">{has ? 'Έχει PIN' : hint ?? 'Δεν έχει PIN'}</span>
                {editing && (
                    <form className="p-pin-form" onSubmit={e => { e.preventDefault(); void save(); }}>
                        <input className="p-input" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} autoComplete="off" autoFocus
                            aria-label={`PIN: ${title}`} placeholder="4 ψηφία" value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, ''))} />
                        <button type="submit" className="p-btn primary" disabled={!isPin(pin)}>Αποθήκευση</button>
                        <button type="button" className="p-btn" onClick={() => { setEditing(false); setPin(''); }}>Άκυρο</button>
                    </form>
                )}
            </div>
            {!editing && <button type="button" className="p-btn small" onClick={() => setEditing(true)}>{has ? 'Αλλαγή' : 'Ορισμός'}</button>}
            {!editing && has && <ConfirmButton className="p-btn danger small" onConfirm={() => void onRemove()}>Διαγραφή</ConfirmButton>}
        </li>
    );
}

export function DevicesEditor() {
    const { users, pins, devices, device, adoptDevice } = useGame();
    const { run } = useFeedback();
    const names = Object.fromEntries(users.map(u => [u.id, u.name]));

    return (
        <Section title="Συσκευές & PIN">
            <p className="p-hint">
                Κάθε παιδί μπαίνει στο δικό του tablet με το PIN του και βλέπει μόνο τα δικά του. Μόνο ένας γονιός βγάζει μια συσκευή.
                Όσο δεν υπάρχει PIN γονιού, όλες οι συσκευές δείχνουν όλα τα παιδιά, όπως πριν.
            </p>
            {!pins.parent && <p className="p-hint"><strong>Όταν μπει PIN γονιών, κάθε οθόνη θα ζητάει PIN</strong> και δεν θα δείχνει ρουτίνες ή ειδοποιήσεις μέχρι να μπει κάποιος: ανοίξτε «Όλα τα παιδιά» στην κοινή οθόνη.</p>}
            <ul className="p-list">
                <PinRow title="PIN γονιών" has={pins.parent} hint="Δεν υπάρχει: όλες οι συσκευές είναι ανοιχτές"
                    onSet={pin => run(async () => {
                        const r = await api.setParentPin(pin);
                        if (r.id) adoptDevice(r.id); // the first one makes this device a parent's
                    }, pins.parent ? 'Το PIN των γονιών άλλαξε.' : 'Μπήκε PIN γονιών. Τώρα οι συσκευές ζητούν PIN.')}
                    onRemove={() => run(() => api.removeParentPin(), 'Το PIN γονιών διαγράφηκε. Όλες οι συσκευές δείχνουν όλα τα παιδιά.')} />
                {users.map(u => (
                    <PinRow key={u.id} title={u.name} avatar={<Avatar icon={u.avatar} color={u.color} />} has={pins.kids.includes(u.id)}
                        onSet={pin => run(() => api.setKidPin(u.id, pin), `${u.name}: το PIN αποθηκεύτηκε.`)}
                        onRemove={() => run(() => api.removeKidPin(u.id), `${u.name}: το PIN διαγράφηκε.`)} />
                ))}
            </ul>
            <h3 className="p-subtitle">Συσκευές</h3>
            {devices.length === 0 && <Empty>Καμία συσκευή δεν έχει μπει ακόμα.</Empty>}
            <ul className="p-list">
                {devices.map(d => (
                    <li key={d.id} className="p-row">
                        <div className="p-row-main">
                            <span className="p-row-title">{deviceWho(d, names)}{d.id === device?.id && <> · <em>αυτή η συσκευή</em></>}</span>
                            <span className="p-row-sub">{deviceWhat(d)} · τελευταία φορά <Ago at={d.lastSeenAt} /></span>
                        </div>
                        <ConfirmButton className="p-btn danger small" onConfirm={() => void run(() => api.logoutDevice(d.id), `${deviceWho(d, names)}: η συσκευή βγήκε.`)}>
                            Έξοδος
                        </ConfirmButton>
                    </li>
                ))}
            </ul>
            {!pins.parent && devices.length > 0 && <p className="p-hint">Οι συσκευές θα ξαναζητήσουν PIN όταν μπει PIN γονιών.</p>}
        </Section>
    );
}
