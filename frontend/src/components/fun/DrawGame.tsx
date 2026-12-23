import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { DRAW_CANVAS, DRAW_TRIES, type DrawStroke } from '@shared/fun/draw';
import { sfx, sound } from '../../sound/sfx';
import { SmartIcon } from '../SmartIcon';
import type { InnerBoardProps, OwnBoardProps, SharedBoardProps } from './board';
import { actingIds, actsHere } from './delivery';
import { DRAW_PALETTE, DRAW_WIDTHS, pathOf, simplifyStroke } from './drawLogic';

const CARD_DOTS = ['🔴', '🟢', '🔵'];
const KEEP_AWAY = 3; // units: points closer than this to the last one are not kept while drawing

const StrokeLine: React.FC<{ stroke: DrawStroke; fresh: boolean }> = ({ stroke, fresh }) => {
  const common = {
    d: pathOf(stroke.pts), fill: 'none', stroke: DRAW_PALETTE[stroke.color] ?? DRAW_PALETTE[0],
    strokeWidth: DRAW_WIDTHS[stroke.size] ?? DRAW_WIDTHS[0], strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const,
  };
  return fresh
    ? <motion.path {...common} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.45, ease: 'easeOut' }} />
    : <path {...common} />;
};

/**
 * Ζωγραφιές: the drawer draws, the others pick the word from six. Everything is drawn from `game.state`; the drawer's own
 * line is also kept here while it is on its way to the server.
 */
const DrawBoard: React.FC<InnerBoardProps<'draw'>> = ({ game, players, delivery, move }) => {
  const s = game.state;
  const drawer = players.find(p => p.id === s.drawer);
  const drawerHere = actsHere(delivery, s.drawer);
  const guessersHere = actingIds(delivery).filter(id => id !== s.drawer && players.some(p => p.id === id));
  // Shared: the drawer and the guessers hold one screen, so what is secret is covered until a tap, and the screen goes to the guessers on «Έτοιμο»
  const shared = delivery.kind === 'shared' && drawerHere && guessersHere.length > 0;
  const drawing = s.phase === 'draw';
  const locked = shared && s.ready; // the device has gone to the guessers
  const canDraw = drawing && drawerHere && !locked;
  const showOptions = drawing && guessersHere.length > 0 && (!drawerHere || s.ready);
  const showTools = canDraw;

  const [color, setColor] = useState(1);
  const [size, setSize] = useState(0);
  const [peekAt, setPeekAt] = useState<string | null>(null);
  const peek = peekAt === s.phase;
  const [pick, setPick] = useState<string | null>(null);
  const [live, setLive] = useState<number[] | null>(null);
  const [pending, setPending] = useState<{ n: number; stroke: DrawStroke }[]>([]);
  const livePts = useRef<number[] | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const nextN = useRef(s.seq);
  const inflight = useRef(0);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const latest = useRef(s);
  useEffect(() => { latest.current = s; });
  const [seen] = useState(() => new Set(s.strokes.map((_, i) => `${s.round}:${i}`)));

  useEffect(() => { if (!inflight.current) nextN.current = s.seq; }, [s.seq]);

  // The sounds of what other screens did
  const prev = useRef({ found: s.found, wrong: s.wrong.length, phase: s.phase });
  useEffect(() => {
    const p = prev.current;
    if (s.phase === 'shown' && p.phase !== 'shown') sfx(s.solvedBy ? 'correct' : 'nope');
    else if (s.wrong.length > p.wrong && s.phase !== 'shown') sfx('wrong');
    prev.current = { found: s.found, wrong: s.wrong.length, phase: s.phase };
  }, [s.found, s.wrong.length, s.phase, s.solvedBy]);

  const queue = useCallback((m: (n: number) => unknown) => {
    if (!drawer) return;
    const n = nextN.current++;
    inflight.current++;
    chain.current = chain.current.then(async () => {
      const ok = await move(drawer.id, m(n));
      inflight.current--;
      if (!ok) { setPending(p => p.filter(x => x.n !== n)); setLive(null); nextN.current = latest.current.seq; }
    });
    return n;
  }, [drawer, move]);

  const pointAt = (e: React.PointerEvent): [number, number] => {
    const r = svgRef.current!.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width * DRAW_CANVAS.w, (e.clientY - r.top) / r.height * DRAW_CANVAS.h];
  };
  const down = (e: React.PointerEvent) => {
    if (!canDraw) { if (!drawerHere && s.phase !== 'shown') sfx('nope'); return; }
    e.currentTarget.setPointerCapture(e.pointerId);
    const [x, y] = pointAt(e);
    livePts.current = [x, y];
    setLive([x, y]);
  };
  const drag = (e: React.PointerEvent) => {
    const pts = livePts.current;
    if (!pts) return;
    const [x, y] = pointAt(e);
    if ((x - pts[pts.length - 2]) ** 2 + (y - pts[pts.length - 1]) ** 2 < KEEP_AWAY ** 2) return;
    pts.push(x, y);
    setLive([...pts]);
  };
  const up = (e: React.PointerEvent) => {
    const pts = livePts.current;
    livePts.current = null;
    if (!pts) return;
    const [x, y] = pointAt(e);
    if (pts.length > 2) pts.push(x, y);
    const stroke: DrawStroke = { color, size, pts: simplifyStroke(pts) };
    sfx('paint');
    const n = queue(k => ({ t: 'stroke', n: k, ...stroke }));
    if (n !== undefined) setPending(p => [...p, { n, stroke }]);
    setLive(null);
  };
  const cancel = () => { livePts.current = null; setLive(null); };

  const undo = () => { if (s.strokes.length || pending.length) { sfx('erase'); queue(n => ({ t: 'undo', n })); } else sfx('nope'); };
  const clear = () => { if (s.strokes.length) { sfx('erase'); queue(n => ({ t: 'clear', n })); } else sfx('nope'); };

  const choose = (word: string) => { if (drawer) { sfx('pick'); void move(drawer.id, { t: 'choose', word }); } };
  const ready = () => { if (drawer) { sfx('open'); void move(drawer.id, { t: 'ready' }); } };
  const who = pick && guessersHere.includes(pick) ? pick : guessersHere[0];
  const guess = async (word: string) => {
    if (!who) return;
    sfx('select');
    const ok = await move(who, { t: 'guess', word });
    if (ok && guessersHere.length > 1) setPick(guessersHere[(guessersHere.indexOf(who) + 1) % guessersHere.length]);
  };
  const next = () => { const first = actingIds(delivery)[0];
    if (first) { sfx('open'); void move(first, { t: 'next', round: s.round }); } };

  // One tap uncovers the secret, another covers it; a new phase covers it again, so nothing secret outlasts its step
  const togglePeek = () => setPeekAt(p => (p === s.phase ? null : s.phase));
  const nameOf = (id: string) => players.find(p => p.id === id)?.name ?? 'παιδί';
  const tries = Array.from({ length: DRAW_TRIES }, (_, i) => (i < DRAW_TRIES - s.wrong.length ? '●' : '○')).join(' ');
  const solver = s.solvedBy ? nameOf(s.solvedBy) : '';

  const face = (id: string, px: number) => {
    const p = players.find(x => x.id === id);
    return p ? <span className="draw-face" style={{ borderColor: p.color }}><SmartIcon size={px} value={p.avatar || '👧'} /></span> : null;
  };

  // The strokes on show: the state's, plus the drawer's own that the state doesn't hold yet
  const pendingShown = pending.filter(p => p.n >= s.seq);

  return (
    <div className="draw-root" data-phase={s.phase} data-round={s.round} data-strokes={s.strokes.length} data-wrong={s.wrong.length}>
      <div className="draw-top">
        <span className="draw-chip">Γύρος {s.round + 1}/{s.rounds}</span>
        <span className="draw-chip">Λέξεις: {s.found}</span>
        {drawer && <span className="draw-chip draw-who">{face(drawer.id, 28)}Ζωγραφίζει: {drawer.name}</span>}
        {drawing && <span className="draw-chip" aria-label={`Προσπάθειες: ${DRAW_TRIES - s.wrong.length}`}>{tries}</span>}
      </div>
      <div className="draw-main">
        <div className="draw-stage">
          <div className="draw-canvas" onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={cancel} {...sound('none')}>
            <svg ref={svgRef} viewBox={`0 0 ${DRAW_CANVAS.w} ${DRAW_CANVAS.h}`} role="img" aria-label="Ο πίνακας ζωγραφικής">
              {s.strokes.map((st, i) => (
                <StrokeLine key={`${s.round}:${i}`} stroke={st} fresh={!drawerHere && !seen.has(`${s.round}:${i}`)} />
              ))}
              {pendingShown.map(p => <StrokeLine key={`p${p.n}`} stroke={p.stroke} fresh={false} />)}
              {live && <path d={pathOf(live)} fill="none" stroke={DRAW_PALETTE[color]} strokeWidth={DRAW_WIDTHS[size]} strokeLinecap="round" strokeLinejoin="round" />}
            </svg>
            {s.phase === 'choose' && (
              <div className="draw-veil">
                {drawerHere ? '🤔 Διάλεξε τι θα ζωγραφίσεις' : (
                  <><motion.span className="draw-pencil" animate={{ rotate: [-12, 12, -12] }} transition={{ repeat: Infinity, duration: 1.4 }}>✏️</motion.span>
                    Παίζει: {drawer?.name ?? 'παιδί'}</>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="draw-panel">
          {s.phase === 'choose' && drawerHere && !shared && (
            <div className="draw-choices">
              {s.choices.map(w => (
                <motion.button key={w} className="draw-word" whileTap={{ scale: 0.94 }} {...sound('none')} onClick={() => choose(w)}>{w}</motion.button>
              ))}
            </div>
          )}
          {s.phase === 'choose' && shared && (
            <div className="draw-choices">
              {peek && <strong className="draw-secret">🤫 Κρυφό! Μόνο για {drawer?.name}</strong>}
              {s.choices.map((w, i) => (
                <motion.button key={w} className="draw-word" whileTap={{ scale: 0.94 }} {...sound('none')}
                  onClick={() => { if (peek) choose(w); else { sfx('select'); togglePeek(); } }}>
                  {peek ? w : CARD_DOTS[i]}
                </motion.button>
              ))}
              {!peek && <button className="draw-peek" {...sound('tap')} onClick={togglePeek}>👁 Πάτα για να δεις</button>}
            </div>
          )}
          {s.phase === 'choose' && !drawerHere && (
            <div className="draw-note">{drawer?.name ?? 'Ένα παιδί'} διαλέγει τι θα ζωγραφίσει…</div>
          )}

          {showTools && (
            <div className="draw-tools">
              {!shared && <div className="draw-target">Ζωγράφισε: <strong>{s.word}</strong></div>}
              {shared && (
                <button className={`draw-peek ${peek ? 'on' : ''}`} {...sound('tap')} onClick={togglePeek}>
                  {peek ? <strong>{s.word}</strong> : '👁 Πάτα για να δεις'}
                </button>
              )}
              <div className="draw-colors">
                {DRAW_PALETTE.map((c, i) => (
                  <button key={c} className={`draw-color ${color === i ? 'on' : ''}`} style={{ background: c }} aria-label={`Χρώμα ${i + 1}`}
                    aria-pressed={color === i} {...sound('select')} onClick={() => setColor(i)} />
                ))}
              </div>
              <div className="draw-row">
                {DRAW_WIDTHS.map((w, i) => (
                  <button key={w} className={`draw-size ${size === i ? 'on' : ''}`} aria-label={i ? 'Χοντρό' : 'Λεπτό'} aria-pressed={size === i}
                    {...sound('select')} onClick={() => setSize(i)}><span style={{ width: 8 + i * 12, height: 8 + i * 12 }} /></button>
                ))}
                <button className="draw-act" {...sound('none')} onClick={undo}>↩ Πίσω</button>
                <button className="draw-act" {...sound('none')} onClick={clear}>🗑 Σβήσε</button>
              </div>
              {shared && <button className="draw-go" {...sound('none')} onClick={ready}>Έτοιμο, μαντέψτε!</button>}
            </div>
          )}

          {drawing && drawerHere && !shared && !showOptions && (
            <div className="draw-note">Όταν βρουν τη λέξη, θα τη δεις εδώ.</div>
          )}

          {showOptions && (
            <div className="draw-guess">
              {guessersHere.length > 1 && (
                <div className="draw-who-row">
                  <span>Μαντεύει:</span>
                  {guessersHere.map(id => (
                    <button key={id} className={who === id ? 'on' : ''} aria-label={nameOf(id)} aria-pressed={who === id} {...sound('select')} onClick={() => setPick(id)}>
                      {face(id, 34)}
                    </button>
                  ))}
                </div>
              )}
              <div className="draw-options">
                {s.options.map(w => {
                  const out = s.wrong.includes(w);
                  return (
                    <motion.button key={w} className={`draw-option ${out ? 'out' : ''}`} disabled={out} animate={out ? { scale: 0.92, opacity: 0.45 } : { scale: 1, opacity: 1 }}
                      whileTap={{ scale: 0.94 }} {...sound('none')} onClick={() => guess(w)}>{w}</motion.button>
                  );
                })}
              </div>
            </div>
          )}

          {s.phase === 'shown' && (
            <AnimatePresence>
              <motion.div className="draw-reveal" initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 16 }}>
                <div className="draw-small">Η λέξη ήταν</div>
                <div className="draw-big">{s.word}</div>
                <div className="draw-result">{solver ? `🎉 Το βρήκε: ${solver}!` : 'Δεν πειράζει, την επόμενη!'}</div>
                {s.round < s.rounds - 1 && <button className="draw-go" {...sound('none')} onClick={next}>Επόμενο →</button>}
              </motion.div>
            </AnimatePresence>
          )}
        </div>
      </div>
      <style>{`
        .draw-root { position: absolute; inset: 0; display: flex; flex-direction: column; gap: 0.3rem; padding: 0.3rem 0.5rem 0.5rem; box-sizing: border-box; font-size: clamp(0.9rem, 2.6cqmin, 1.2rem); }
        .draw-top { flex: none; display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 0.4rem; }
        .draw-chip { display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.15rem 0.7rem; border-radius: 1rem; background: rgba(255,255,255,0.12); font-weight: 700; min-height: 32px; box-sizing: border-box; }
        .draw-face { display: inline-flex; border: 3px solid; border-radius: 50%; overflow: hidden; flex: none; }
        .draw-main { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 0.5rem; }
        .draw-stage { flex: 1 1 0; min-height: 0; min-width: 0; container-type: size; display: grid; place-items: center; }
        .draw-canvas { position: relative; width: min(100cqw, calc(100cqh * 4 / 3)); aspect-ratio: 4 / 3; background: #fff8e8; border-radius: 1rem; overflow: hidden;
          box-shadow: 0 6px 24px rgba(0,0,0,0.45), inset 0 0 0 4px rgba(255,255,255,0.5); touch-action: none; }
        .draw-canvas svg { width: 100%; height: 100%; display: block; }
        .draw-veil { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.6rem; text-align: center;
          background: rgba(30,30,70,0.88); color: white; font-size: clamp(1.1rem, 5cqmin, 2rem); font-weight: 700; padding: 1rem; }
        .draw-pencil { font-size: 3em; }
        .draw-panel { flex: 0 0 auto; display: flex; flex-direction: column; justify-content: center; gap: 0.5rem; min-width: 0; }
        .draw-choices, .draw-tools, .draw-guess, .draw-reveal { display: flex; flex-direction: column; gap: 0.5rem; }
        .draw-word, .draw-option, .draw-act, .draw-go, .draw-peek { min-height: 48px; border: 2px solid transparent; border-radius: 1rem; font: inherit; font-weight: 700; color: white; cursor: pointer;
          background: rgba(255,255,255,0.14); padding: 0.3rem 0.8rem; overflow-wrap: anywhere; touch-action: manipulation; }
        .draw-word { font-size: 1.25em; min-height: 56px; background: linear-gradient(135deg, #6c5ce7, #a463f5); }
        .draw-secret, .draw-target { text-align: center; font-size: 1.1em; }
        .draw-target strong { display: block; font-size: 1.6em; color: #ffd966; }
        .draw-peek { background: rgba(255,255,255,0.1); border-color: rgba(255,255,255,0.3); -webkit-touch-callout: none; }
        .draw-peek.on { background: #ffd966; color: #1a1a3a; }
        .draw-colors { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0.4rem; }
        .draw-color { min-height: 44px; border-radius: 50%; border: 3px solid rgba(255,255,255,0.35); cursor: pointer; aspect-ratio: 1; width: min(100%, 52px); justify-self: center; }
        .draw-color.on { border-color: white; box-shadow: 0 0 0 3px #ffd966; transform: scale(1.08); }
        .draw-row { display: flex; gap: 0.4rem; flex-wrap: wrap; }
        .draw-size { width: 52px; min-height: 48px; border-radius: 1rem; border: 2px solid transparent; background: rgba(255,255,255,0.14); display: grid; place-items: center; cursor: pointer; }
        .draw-size span { display: block; background: white; border-radius: 50%; }
        .draw-size.on { border-color: #ffd966; background: rgba(255,217,102,0.2); }
        .draw-act { flex: 1; }
        .draw-go { background: linear-gradient(to right, #ffcc33, #ffb300); color: #1a1a3a; font-size: 1.15em; min-height: 52px; }
        .draw-options { display: grid; grid-template-columns: 1fr 1fr; gap: 0.45rem; }
        .draw-option { min-height: 52px; font-size: 1.05em; background: linear-gradient(135deg, #2f6fdb, #3fa9f5); }
        .draw-option.out { background: rgba(255,255,255,0.1); text-decoration: line-through; color: #aab; cursor: default; }
        .draw-who-row { display: flex; align-items: center; gap: 0.4rem; }
        .draw-who-row button { width: 48px; height: 48px; padding: 0; border-radius: 50%; border: 3px solid transparent; background: rgba(255,255,255,0.1); display: grid; place-items: center; cursor: pointer; }
        .draw-who-row button.on { border-color: gold; }
        .draw-note { text-align: center; color: #c9c9ee; padding: 0.4rem; }
        .draw-reveal { align-items: center; text-align: center; }
        .draw-small { color: #c9c9ee; }
        .draw-big { font-size: 2.2em; font-weight: 800; color: #ffd966; overflow-wrap: anywhere; line-height: 1.1; }
        .draw-result { font-weight: 700; }
        @container (min-aspect-ratio: 5/4) {
          .draw-main { flex-direction: row; }
          .draw-panel { width: clamp(230px, 36cqw, 380px); }
        }
        @container (max-aspect-ratio: 5/4) {
          .draw-options { grid-template-columns: repeat(3, 1fr); }
          .draw-choices { flex-direction: row; flex-wrap: wrap; }
          .draw-choices > * { flex: 1 1 30%; }
          .draw-secret, .draw-peek { flex: 1 1 100% !important; }
        }
      `}</style>
    </div>
  );
};

/** A new round, or a game started again under the same id, starts the board afresh: nothing of the old line is left */
const DrawFresh: React.FC<InnerBoardProps<'draw'>> = props => (
  <DrawBoard key={`${props.game.id}:${props.game.startedAt}:${props.game.state.round}`} {...props} />
);

export const DrawShared: React.FC<SharedBoardProps<'draw'>> = ({ kids, ...rest }) => <DrawFresh {...rest} delivery={{ kind: 'shared', kids }} />;
export const DrawOwn: React.FC<OwnBoardProps<'draw'>> = ({ kid, others, ...rest }) => <DrawFresh {...rest} delivery={{ kind: 'own', kid, others }} />;
