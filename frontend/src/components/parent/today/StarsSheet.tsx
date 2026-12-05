import { useState } from 'react';
import type { User } from '@shared/types';
import { api } from '../../../api';
import { useGame } from '../../../context/GameContext';
import { useFeedback } from '../useFeedback';
import { Avatar, ConfirmButton, Sheet } from '../ui';
import { resetDone, started, whereItIs } from './kidExercises';

const QUICK = [1, 5, 10, 20, 50];

// A kid, from Σήμερα: give or take stars by hand, and her exercises of today, each one she (or another kid on her
// card) started with a reset back to not started (#166). The stars a reset exercise paid stay: taken here if needed.
export function StarsSheet({ user, onClose }: { user: User; onClose: () => void }) {
    const { run } = useFeedback();
    const { exerciseAssignments } = useGame();
    const todays = exerciseAssignments.filter(a => a.userId === user.id);
    const [amount, setAmount] = useState(10);
    const valid = Number.isInteger(amount) && amount > 0;
    // Stars promised in pending gifts can't be taken until the gift is approved or rejected
    const promised = user.stars - user.available;
    const blockedByGift = valid && amount > user.available && promised > 0;

    const change = async (delta: number) => {
        const verb = delta > 0 ? `+${delta}` : `${delta}`;
        if (await run(() => api.adjustStars(user.id, delta), `${user.name}: ${verb} ⭐`)) onClose();
    };

    return (
        <Sheet title={user.name} onClose={onClose}>
            <div className="p-stars-head">
                <Avatar icon={user.avatar} color={user.color} size={64} />
                <div>
                    <div className="p-kid-name">{user.name}</div>
                    <div className="p-kid-stars big">⭐ {user.stars}</div>
                    {promised > 0 && <div className="p-row-sub">Διαθέσιμα ⭐ {user.available} · ⭐ {promised} σε δώρο που περιμένει</div>}
                </div>
            </div>
            <div className="p-chips" role="group" aria-label="Πόσα αστέρια">
                {QUICK.map(n => (
                    <button key={n} type="button" className={n === amount ? 'p-chip on' : 'p-chip'} onClick={() => setAmount(n)}>{n}</button>
                ))}
                <input className="p-input p-amount" type="number" inputMode="numeric" min={1} aria-label="Άλλο ποσό"
                    value={amount} onChange={e => setAmount(e.target.valueAsNumber)} />
            </div>
            <div className="p-actions">
                <button type="button" className="p-btn ghost" disabled={!valid || amount > user.available} onClick={() => change(-amount)}>− Αφαίρεση {valid ? amount : ''}</button>
                <button type="button" className="p-btn primary" disabled={!valid} onClick={() => change(amount)}>+ Προσθήκη {valid ? amount : ''}</button>
            </div>
            {blockedByGift && <p className="p-hint" role="note" style={{ marginTop: 12 }}>Για να αφαιρέσετε πάνω από ⭐ {user.available}, απορρίψτε πρώτα το δώρο.</p>}
            <h3 className="p-sheet-sub">Σημερινές ασκήσεις</h3>
            {todays.length === 0
                ? <p className="p-hint">Καμία άσκηση σήμερα.</p>
                : <ul className="p-list p-kid-exercises">
                    {todays.map(a => {
                        const title = a.exercise?.title ?? a.exerciseId;
                        const steps = a.exercise?.type === 'problem' ? a.exercise.steps.length : undefined;
                        return (
                            <li key={a.id} className="p-row">
                                <span className="p-row-main">
                                    <span className="p-row-title">{title}</span>
                                    <span className="p-row-sub">{a.extra ? 'Έξτρα · ' : ''}{whereItIs(a, steps)}</span>
                                </span>
                                {/* Keyed on what it holds: an armed «Σίγουρα;» never carries over to a newer state of it */}
                                {started(a) && (
                                    <ConfirmButton key={`${a.id}:${a.status}:${a.attempts}`}
                                        onConfirm={() => run(() => api.resetExerciseAssignment(a.id, user.id), resetDone(user.name, title, a.starsAwarded ?? 0))}>
                                        Μηδενισμός
                                    </ConfirmButton>
                                )}
                            </li>
                        );
                    })}
                </ul>}
            {todays.some(started) && <p className="p-hint" style={{ marginTop: 8 }}>Ο μηδενισμός ξαναφέρνει την άσκηση όπως πριν την ανοίξει κάποιος. Τα αστέρια που έδωσε μένουν.</p>}
        </Sheet>
    );
}
