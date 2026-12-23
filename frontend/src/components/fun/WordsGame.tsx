import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { cheerOf, WORD_PUZZLES, wordFor, wordKey, wordTyped, type WordsState } from '@shared/fun/words';
import type { User } from '@shared/types';
import { sfx, sound } from '../../sound/sfx';
import { SmartIcon } from '../SmartIcon';
import type { InnerBoardProps, OwnBoardProps, SharedBoardProps } from './board';
import { actsHere } from './delivery';
import { isFound, reshuffle, toggleTile, typedText } from './wordsLogic';

type Say = 'again' | 'unknown' | 'short';
const SAYS: Record<Say, string> = {
  again: 'Το βρήκατε ήδη!',
  unknown: 'Δεν την έχω στη λίστα μου',
  short: 'Βάλε τουλάχιστον 3 γράμματα',
};
const CHEERS = ['Μπράβο!', 'Πολύ ωραία!', 'Φοβερό!'];

interface TrayProps {
  player: User;
  letters: string;
  /** Sends the word; says why it wasn't played, if so */
  submit: (userId: string, text: string) => Promise<Say | null>;
}

/** One kid's own letters and typing */
const Tray: React.FC<TrayProps> = ({ player, letters, submit }) => {
  const n = letters.length;
  const [order, setOrder] = useState(() => Array.from({ length: n }, (_, i) => i));
  const [typed, setTyped] = useState<number[]>([]);
  const [said, setSaid] = useState<Say | null>(null);
  const [busy, setBusy] = useState(false);
  const word = typedText(letters, typed);
  const tap = (tile: number) => { setSaid(null); setTyped(t => toggleTile(t, tile)); };
  const go = async () => {
    if (busy) return;
    if (!wordTyped(word)) { sfx('nope'); setSaid('short'); return; }
    setBusy(true);
    const why = await submit(player.id, word);
    setBusy(false);
    setSaid(why);
    if (why !== 'unknown' && why !== 'short') setTyped([]);
  };
  return (
    <div className="words-tray" style={{ '--kc': player.color, '--per': Math.ceil(n / 2) } as React.CSSProperties}>
      <div className="words-tray-head">
        <span className="words-who"><SmartIcon size={34} value={player.avatar || '👧'} /></span>
        <span className="words-typed" aria-live="polite">
          {typed.length === 0 && <span className="words-typed-empty">Πάτα γράμματα…</span>}
          {typed.map(t => (
            <motion.button key={t} layout initial={{ scale: 0.6 }} animate={{ scale: 1 }} className="words-typed-tile"
              {...sound('unselect')} onClick={() => tap(t)}>{letters[t]}</motion.button>
          ))}
        </span>
      </div>
      <div className="words-say" role="status">{said ? SAYS[said] : ''}</div>
      <div className="words-tiles">
        {order.map(i => (
          <motion.button key={i} layout whileTap={{ scale: 0.88 }} transition={{ type: 'spring', stiffness: 500, damping: 30 }}
            className={`words-tile${typed.includes(i) ? ' used' : ''}`} {...sound(typed.includes(i) ? 'unselect' : 'select')}
            onClick={() => tap(i)}>{letters[i]}</motion.button>
        ))}
      </div>
      <div className="words-buttons">
        <button className="words-btn" aria-label="Σβήσε" {...sound('erase')} onClick={() => { setTyped([]); setSaid(null); }}><span className="words-bt">Σβήσε</span><span className="words-bi" aria-hidden="true">⌫</span></button>
        <button className="words-btn" aria-label="Ανακάτεψε" {...sound('place')} onClick={() => setOrder(o => reshuffle(n, o, Math.random))}><span className="words-bt">Ανακάτεψε</span><span className="words-bi" aria-hidden="true">🔀</span></button>
        <button className="words-btn go" disabled={typed.length === 0 || busy} {...sound('none')} onClick={go}>Βάλ' τη!</button>
      </div>
    </div>
  );
};

/** The words found so far, the hint and the goal */
const List: React.FC<{ state: WordsState; players: User[]; wiggle: { key: string; n: number } | null; over: boolean; canAct: boolean;
  onHint: () => void; onFinish: () => void; cheer: { w: string; size: 1 | 2 | 3; n: number } | null }> =
  ({ state, players, wiggle, over, canAct, onHint, onFinish, cheer }) => {
    const puzzle = WORD_PUZZLES[state.puzzle];
    const colorOf = (id: string) => players.find(p => p.id === id)?.color ?? '#9ad';
    const many = players.length > 1;
    const total = puzzle.words.length;
    const left = over ? puzzle.words.filter(w => !isFound(state, wordKey(w))).sort((a, b) => a.length - b.length) : [];
    const size = state.found.length + left.length > 24 ? 2.2 : state.found.length + left.length > 14 ? 2.7 : 3.3;
    // The newest word stays in sight when the list outgrows its box
    const chips = useRef<HTMLDivElement>(null);
    const count = state.found.length;
    useEffect(() => { const el = chips.current; if (el) el.scrollTop = el.scrollHeight; }, [count]);
    const pct = Math.min(100, Math.round((state.found.length / state.goal) * 100));
    return (
      <div className="words-list" style={{ '--wfs': size } as React.CSSProperties}>
        <div className="words-head">
          {over ? <strong>Η λέξη ήταν: {wordKey(puzzle.base)}</strong>
            : state.reached
              ? <strong className="words-reached">🎉 Τα καταφέρατε! Βρήκατε {state.found.length} από {total}.</strong>
              : <span className="words-goal"><span className="words-bar"><i style={{ width: `${pct}%` }} /></span>
                <b>{state.found.length} / {state.goal}</b> λέξεις</span>}
          {!over && (
            <span className="words-head-buttons">
              <button className="words-btn hint" disabled={!!state.hint || !canAct} {...sound('pick')} onClick={onHint}>💡 Βοήθεια</button>
              {state.reached && <button className="words-btn finish" disabled={!canAct} {...sound('done')} onClick={onFinish}>Τέλος</button>}
            </span>
          )}
        </div>
        <div className="words-chips" ref={chips}>
          <AnimatePresence initial={false}>
            {state.found.map(f => {
              const k = wordKey(f.w);
              const p = players.find(x => x.id === f.by);
              return (
                <motion.span key={k + (wiggle?.key === k ? `-${wiggle.n}` : '')} className="words-chip" style={{ '--kc': colorOf(f.by) } as React.CSSProperties}
                  initial={{ scale: 0.3, opacity: 0 }} animate={wiggle?.key === k ? { scale: 1, opacity: 1, x: [0, -8, 8, -8, 8, 0] } : { scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 380, damping: 18 }}>
                  {many && p && total <= 20 && <SmartIcon size={Math.round(size * 7)} value={p.avatar || '👧'} />}
                  {f.w}
                </motion.span>
              );
            })}
          </AnimatePresence>
          {left.map(w => <span key={w} className="words-chip missed">{w}</span>)}
          {state.hint && !over && (
            <motion.span className="words-chip ghost" initial={{ scale: 0.6 }} animate={{ scale: 1 }}>
              {state.hint.start}{'•'.repeat(Math.max(1, state.hint.len - 2))} <small>({state.hint.len})</small>
            </motion.span>
          )}
          {state.found.length === 0 && !state.hint && <span className="words-empty">Υπάρχουν {total} λέξεις κρυμμένες. Ποια θα βρείτε πρώτη;</span>}
        </div>
        <AnimatePresence>
          {cheer && (
            <motion.div key={cheer.n} className={`words-cheer c${cheer.size}`} initial={{ scale: 0.3, opacity: 0, y: 30 }}
              animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ opacity: 0, y: -30 }} transition={{ type: 'spring', stiffness: 300, damping: 14 }}>
              <span>{cheer.size === 3 ? '🎆 ' : cheer.size === 2 ? '✨ ' : ''}{cheer.w}</span>
              <small>{CHEERS[cheer.size - 1]}</small>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  };

const WordsBoard: React.FC<InnerBoardProps<'words'>> = ({ game, players, delivery, move }) => {
  const { state } = game;
  const over = !!game.completedAt || state.over;
  const trays = players.filter(p => actsHere(delivery, p.id)); // her own: one tray; shared: one for each kid
  const [wiggle, setWiggle] = useState<{ key: string; n: number } | null>(null);
  // A word new in the state, from any screen, is cheered until its time is up; a page loaded mid-game cheers nothing
  const gameKey = game.id + state.puzzle;
  const [cheered, setCheered] = useState({ key: gameKey, n: state.found.length });
  if (cheered.key !== gameKey || state.found.length < cheered.n) setCheered({ key: gameKey, n: 0 });
  const latest = state.found[state.found.length - 1];
  const cheering = latest && state.found.length > cheered.n;
  const count = state.found.length;
  const latestWord = latest?.w;
  useEffect(() => {
    if (!cheering || !latestWord) return;
    const size = cheerOf(latestWord);
    sfx(size === 3 ? 'done' : 'correct');
    const t = setTimeout(() => setCheered({ key: gameKey, n: count }), size === 3 ? 2200 : 1500);
    return () => clearTimeout(t);
  }, [cheering, latestWord, count, gameKey]);
  const cheer = cheering ? { w: latest.w, size: cheerOf(latest.w), n: count } : null;

  const submit = async (userId: string, text: string): Promise<Say | null> => {
    const key = wordKey(text);
    const again = () => { setWiggle({ key, n: Date.now() }); sfx('nope'); return 'again' as const; };
    if (isFound(state, key)) return again();
    if (!wordFor(state.puzzle, key)) { sfx('nope'); return 'unknown'; }
    return (await move(userId, { type: 'word', letters: key })) ? null : again();
  };
  const actor = trays[0]?.id;

  return (
    <div className={`words-board n${Math.min(trays.length, 2)}`} data-found={state.found.length}>
      <List state={state} players={players} wiggle={wiggle} over={over} canAct={!!actor} cheer={cheer}
        onHint={() => { if (actor) void move(actor, { type: 'hint' }); }}
        onFinish={() => { if (actor) void move(actor, { type: 'finish' }); }} />
      {!over && trays.map((p, i) => (
        <div key={p.id + state.letters} className={`words-slot s${trays.length > 1 ? i % 2 : 0}`}>
          <Tray player={p} letters={state.letters} submit={submit} />
        </div>
      ))}
      <style>{`
        .words-board { position: absolute; inset: 0; display: grid; gap: 0.5rem; padding: 0.4rem 0.6rem 0.6rem; box-sizing: border-box;
          grid-template-columns: 1fr; grid-template-rows: minmax(0, 1fr) auto; font-family: inherit; }
        .words-board.n2 { grid-template-columns: auto minmax(0, 1fr) auto; grid-template-rows: minmax(0, 1fr); }
        .words-board.n2 .words-list { grid-column: 2; grid-row: 1; }
        .words-board.n2 .words-slot.s0 { grid-column: 1; grid-row: 1; }
        .words-board.n2 .words-slot.s1 { grid-column: 3; grid-row: 1; }
        /* The owl's button floats at the bottom left: leave it room, below on tall screens and beside on short ones */
        @container (max-aspect-ratio: 1/1) { .words-board { padding-bottom: 78px; } }
        @container (min-aspect-ratio: 1/1) and (max-height: 560px) { .words-board { padding-left: 84px; } }
        .words-slot { container-type: inline-size; display: flex; align-items: flex-end; justify-content: center; min-width: 0; }
        .words-board.n1 .words-slot, .words-board.n0 .words-slot { grid-column: 1; }
        .words-board.n2 .words-slot { width: clamp(210px, 27cqw, 340px); align-items: center; }
        @container (max-aspect-ratio: 1/1) {
          .words-board.n2 { grid-template-columns: 1fr; grid-template-rows: auto minmax(0, 1fr) auto; }
          .words-board.n2 .words-list { grid-column: 1; grid-row: 2; }
          .words-board.n2 .words-slot.s0 { grid-column: 1; grid-row: 1; width: auto; }
          .words-board.n2 .words-slot.s1 { grid-column: 1; grid-row: 3; width: auto; }
        }
        .words-list { position: relative; min-height: 0; display: flex; flex-direction: column; gap: 0.5rem; padding: 0.6rem 0.8rem; border-radius: 1.2rem;
          background: rgba(255,255,255,0.07); overflow: hidden; }
        .words-head { flex: none; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.4rem 0.8rem; font-size: clamp(0.95rem, 2.6cqmin, 1.3rem); }
        .words-goal { display: flex; align-items: center; gap: 0.6rem; }
        .words-bar { display: inline-block; width: clamp(80px, 22cqmin, 220px); height: 0.8rem; border-radius: 1rem; background: rgba(255,255,255,0.15); overflow: hidden; }
        .words-bar i { display: block; height: 100%; background: linear-gradient(90deg, #5ad2ff, #8cf08c); border-radius: 1rem; transition: width 0.4s; }
        .words-reached { color: #ffe27a; }
        .words-head-buttons { display: flex; gap: 0.5rem; }
        .words-chips { flex: 1; min-height: 0; display: flex; flex-wrap: wrap; align-content: flex-start; gap: 0.35rem 0.4rem; overflow-y: auto; overscroll-behavior: contain; }
        .words-chip { display: inline-flex; align-items: center; gap: 0.3em; padding: 0.15em 0.7em; border-radius: 2em; font-weight: 700;
          font-size: max(0.72rem, calc(var(--wfs, 3) * 1cqmin)); color: #fff; background: color-mix(in srgb, var(--kc, #8ad) 38%, #1b1b3a); border: 2px solid var(--kc, #8ad); }
        .words-chip.ghost { border-style: dashed; background: rgba(255,255,255,0.1); border-color: #ffe27a; color: #ffe27a; letter-spacing: 0.08em; }
        .words-chip.missed { background: transparent; border: 2px dashed rgba(255,255,255,0.3); color: rgba(255,255,255,0.55); font-weight: 500; }
        .words-empty { color: #b8b8d8; font-size: clamp(0.95rem, 2.4cqmin, 1.2rem); align-self: center; margin: auto; text-align: center; }
        .words-cheer { position: absolute; inset: 0; margin: auto; width: max-content; max-width: 94%; height: max-content; display: flex; flex-direction: column;
          align-items: center; padding: 0.6rem 1.4rem; border-radius: 1.6rem; pointer-events: none; text-align: center; font-weight: 800;
          background: rgba(20,20,60,0.88); box-shadow: 0 0 40px rgba(255,226,122,0.55); color: #ffe27a; }
        .words-cheer span { font-size: clamp(1.3rem, 6cqmin, 3rem); letter-spacing: 0.06em; }
        .words-cheer.c2 span { font-size: clamp(1.6rem, 8cqmin, 4rem); }
        .words-cheer.c3 { box-shadow: 0 0 70px rgba(255,140,200,0.8); }
        .words-cheer.c3 span { font-size: clamp(1.9rem, 10cqmin, 5rem); color: #ff9ad5; }
        .words-cheer small { color: white; font-size: clamp(0.9rem, 3cqmin, 1.4rem); }
        .words-tray { width: 100%; max-width: 760px; display: flex; flex-direction: column; align-items: center; gap: 0.3rem; padding: 0.5rem 0.6rem; box-sizing: border-box;
          border-radius: 1.2rem; border: 3px solid var(--kc, #8ad); background: color-mix(in srgb, var(--kc, #8ad) 14%, #14143a); }
        .words-tray-head { display: flex; align-items: center; gap: 0.5rem; width: 100%; }
        .words-typed { flex: 1; min-height: 44px; display: flex; align-items: center; flex-wrap: wrap; gap: 0.25rem; padding: 0.15rem 0.5rem; border-radius: 0.8rem; background: rgba(0,0,0,0.3); }
        .words-typed-empty { color: #8f8fb8; font-size: 0.95rem; }
        .words-typed-tile { min-width: 44px; height: 44px; padding: 0; border: none; border-radius: 0.6rem; font: inherit; font-size: 1.4rem; font-weight: 800; color: #1a1a3a; background: #fff3c4; cursor: pointer; }
        .words-say { min-height: 1.3em; font-size: 0.95rem; font-weight: 600; color: #ffd27a; text-align: center; }
        .words-tiles { --tw: clamp(44px, 12cqw, 76px); display: flex; flex-wrap: wrap; justify-content: center; gap: 0.4rem; }
        @container (max-width: 520px) { .words-tiles { max-width: calc(var(--per) * (var(--tw) + 0.4rem)); } }
        @container (max-width: 260px) { .words-tiles { max-width: calc(3 * (var(--tw) + 0.4rem)); } }
        .words-tile { width: var(--tw); height: var(--tw); padding: 0; border: none; border-radius: 22%; font: inherit; font-size: calc(var(--tw) * 0.55); font-weight: 800; color: #1a1a3a;
          background: linear-gradient(160deg, #fff3c4, #ffd166); box-shadow: 0 4px 0 #c9962f; cursor: pointer; }
        .words-tile.used { opacity: 0.25; box-shadow: none; }
        .words-buttons { display: flex; flex-wrap: wrap; justify-content: center; gap: 0.4rem; }
        .words-btn { min-height: 44px; padding: 0.3rem 1rem; border: none; border-radius: 2rem; font: inherit; font-size: 1rem; font-weight: 700; color: white; background: rgba(255,255,255,0.18); cursor: pointer; }
        .words-btn.go { color: #1a1a3a; background: linear-gradient(to right, #8cf08c, #3ed6a0); }
        .words-btn.hint { color: #1a1a3a; background: #ffe27a; }
        .words-btn.finish { color: #1a1a3a; background: linear-gradient(to right, #ffcc33, #ffb300); }
        .words-bi { display: none; }
        /* A narrow tray (two kids side by side on a short screen): the buttons are icons in one row, and her face leaves the head to the typed word */
        @container (max-width: 300px) { .words-bt, .words-who { display: none; } .words-bi { display: inline; font-size: 1.3rem; } .words-btn { min-width: 44px; padding: 0.3rem 0.7rem; } }
        .words-btn:disabled { opacity: 0.4; cursor: default; }
      `}</style>
    </div>
  );
};

export const WordsShared: React.FC<SharedBoardProps<'words'>> = ({ kids, ...rest }) => <WordsBoard {...rest} delivery={{ kind: 'shared', kids }} />;
export const WordsOwn: React.FC<OwnBoardProps<'words'>> = ({ kid, others, ...rest }) => <WordsBoard {...rest} delivery={{ kind: 'own', kid, others }} />;
