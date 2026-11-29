import { useEffect, useRef, useState } from 'react';
import { format } from 'date-fns';
import { el } from 'date-fns/locale';
import type { HistoryEntry, HistoryPage, IconValue } from '@shared/types';
import { api } from '../../../api';
import { useGame } from '../../../context/GameContext';
import { SmartIcon } from '../../SmartIcon';
import { useFeedback } from '../useFeedback';
import { Empty, Stars } from '../ui';
import { exerciseOutcome, type ExerciseChip } from './exercises';

interface Row {
    key: string;
    at: string;
    icon: IconValue;
    title: string;
    outcome: string;
    stars: number;
    undone: boolean; // rejected, revoked or cancelled: no stars moved
    exercise?: { amount: string; chips: ExerciseChip[] }; // a finished exercise (#68), in place of stars
}

const TRANSFER_OUTCOME = { approved: 'Εγκρίθηκε', rejected: 'Απορρίφθηκε', cancelled: 'Ακυρώθηκε από το παιδί', pending: '' };

// An entry of a kind this page doesn't know (a newer server than the page) is skipped, never a crash
const idOf = (e: HistoryEntry): string | undefined => {
    switch (e.kind) {
        case 'spending': return e.spending.id;
        case 'transfer': return e.transfer.id;
        case 'deed': return e.instance.id;
        case 'exercise': return e.assignment.id;
        default: return undefined;
    }
};
const known = (page: HistoryPage): HistoryPage => ({ ...page, entries: page.entries.filter(e => idOf(e) !== undefined) });
const keyOf = (e: HistoryEntry) => `${e.kind}:${idOf(e)}`;
// The server's order: newest first, ties by id
const older = (a: HistoryEntry, b: HistoryEntry) => a.at < b.at || (a.at === b.at && idOf(a)! < idOf(b)!);

interface Loaded {
    kid: string | null;
    entries: HistoryEntry[];
    next: string | null; // where «Περισσότερα» continues
    olderPages: boolean; // pages after the first are loaded: their cursor, not the first page's, is `next`
}

// The first page, fresh: it replaces what it covers, and the older pages already loaded stay below it
function withFirst(loaded: Loaded, first: HistoryPage): Loaded {
    const last = first.entries[first.entries.length - 1];
    if (!first.next || !loaded.olderPages || !last) return { ...loaded, entries: first.entries, next: first.next, olderPages: false };
    const keys = new Set(first.entries.map(keyOf));
    return { ...loaded, entries: [...first.entries, ...loaded.entries.filter(e => older(e, last) && !keys.has(keyOf(e)))] };
}

function withOlder(loaded: Loaded, page: HistoryPage): Loaded {
    const keys = new Set(loaded.entries.map(keyOf));
    return { ...loaded, entries: [...loaded.entries, ...page.entries.filter(e => !keys.has(keyOf(e)))], next: page.next, olderPages: true };
}

// What parents and kids decided: rewards given, star gifts, deeds (chores, achievements), and how the exercises went (#68). It is read from the server a page at a
// time (GET /api/history), since STATE carries only the last 30 days; the first page is read again whenever
// a STATE arrives, so a decision shows up here as it is made. The pages stay in this view (not GameContext).
export function HistoryView() {
    const { spendings, starTransfers, deedInstances, exerciseAssignments, deeds, rewards, users } = useGame();
    const { notify } = useFeedback();
    const [kid, setKid] = useState<string | null>(null);
    // Null until a first page arrives. It belongs to one kid; while another kid's first page is on its way,
    // nothing is shown (not «Δεν υπάρχει ακόμη ιστορικό.», which is true only once her page came back empty).
    const [loaded, setLoaded] = useState<Loaded | null>(null);
    const [busy, setBusy] = useState(false);
    const kidNow = useRef(kid);
    kidNow.current = kid;

    // On a kid chosen and on every STATE (a decision may have been made): the first page again
    useEffect(() => {
        let current = true;
        api.history(null, kid).then(first => {
            if (!current) return;
            setLoaded(l => withFirst(l?.kid === kid ? l : { kid, entries: [], next: null, olderPages: false }, known(first)));
        }).catch(() => current && notify('Το ιστορικό δεν διαβάστηκε', 'error'));
        return () => { current = false; };
    }, [kid, spendings, starTransfers, deedInstances, exerciseAssignments, notify]);

    const shown = loaded?.kid === kid ? loaded : null;

    const more = async () => {
        const next = shown?.next;
        if (!next) return;
        setBusy(true);
        try {
            const page = await api.history(next, kid);
            setLoaded(l => (l && l.kid === kidNow.current && l.next === next ? withOlder(l, known(page)) : l));
        } catch {
            notify('Το ιστορικό δεν διαβάστηκε', 'error');
        } finally {
            setBusy(false);
        }
    };

    const name = (id?: string) => users.find(u => u.id === id)?.name ?? id ?? '';
    const reward = (id: string) => rewards.find(r => r.id === id);
    const rows: Row[] = (shown?.entries ?? []).flatMap((e): Row[] => {
        switch (e.kind) {
            case 'spending': {
                const s = e.spending;
                return [{
                    key: keyOf(e), at: e.at, icon: reward(s.rewardId)?.icon ?? '🎀', title: `${name(s.userId)}: ${reward(s.rewardId)?.title ?? s.rewardId}`,
                    outcome: s.status === 'done' ? 'Δόθηκε' : 'Ακυρώθηκε', stars: -s.cost, undone: s.status === 'revoked',
                }];
            }
            case 'transfer': {
                const t = e.transfer;
                return [{
                    key: keyOf(e), at: e.at, icon: '🎁', title: `${name(t.fromUserId)} → ${name(t.toUserId)}`,
                    outcome: TRANSFER_OUTCOME[t.status], stars: t.amount, undone: t.status !== 'approved',
                }];
            }
            case 'deed': {
                const i = e.instance, deed = deeds.find(c => c.id === i.deedId);
                return [{
                    key: keyOf(e), at: e.at, icon: deed?.icon ?? '🧹', title: `${name(i.claimedBy)}: ${deed?.title ?? i.deedId}`,
                    outcome: i.status === 'confirmed' ? 'Επιβεβαιώθηκε' : 'Απορρίφθηκε', stars: i.starsAwarded ?? 0, undone: i.status === 'rejected',
                }];
            }
            case 'exercise': {
                const a = e.assignment, { icon, amount, chips, label } = exerciseOutcome(a, e.exercise);
                return [{
                    key: keyOf(e), at: e.at, icon, title: `${name(a.userId)} · ${e.exercise?.title ?? a.exerciseId}`, outcome: label ?? '',
                    stars: 0, undone: false, exercise: { amount, chips },
                }];
            }
            default: return [];
        }
    });

    return (
        <section className="p-section">
            <div className="p-chips" role="group" aria-label="Παιδί">
                <button type="button" className={kid ? 'p-chip' : 'p-chip on'} onClick={() => setKid(null)}>Όλα</button>
                {users.map(u => (
                    <button key={u.id} type="button" className={kid === u.id ? 'p-chip on' : 'p-chip'} onClick={() => setKid(u.id)}>{u.name}</button>
                ))}
            </div>
            {shown && rows.length === 0 && <Empty>Δεν υπάρχει ακόμη ιστορικό.</Empty>}
            <ul className="p-list">
                {rows.map(e => (
                    <li key={e.key} className={e.undone ? 'p-row undone' : 'p-row'}>
                        <SmartIcon value={e.icon} size={32} />
                        <div className="p-row-main">
                            <div className="p-row-title">{e.title}</div>
                            {e.exercise && (
                                <div className="p-row-chips">
                                    {e.exercise.chips.map(c => (
                                        <span key={c.text} className={['p-tally', c.shown && 'shown', c.retry && 'retry'].filter(Boolean).join(' ')}>{c.text}</span>
                                    ))}
                                </div>
                            )}
                            <div className="p-row-sub">{e.outcome && `${e.outcome} · `}{format(new Date(e.at), 'd MMM yyyy, HH:mm', { locale: el })}</div>
                        </div>
                        {e.exercise ? <span className="p-stars">{e.exercise.amount}</span> : e.stars !== 0 && <Stars value={e.stars} sign />}
                    </li>
                ))}
            </ul>
            {shown?.next && (
                <button type="button" className="p-btn ghost wide" disabled={busy} onClick={more}>{busy ? 'Φόρτωση…' : 'Περισσότερα'}</button>
            )}
        </section>
    );
}
