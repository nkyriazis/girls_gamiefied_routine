import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { PAIRS_PICTURES } from '@shared/fun/pairs';
import { sfx, sound } from '../../sound/sfx';
import { SmartIcon } from '../SmartIcon';
import type { InnerBoardProps, OwnBoardProps, SharedBoardProps } from './board';
import { actsHere } from './delivery';
import { pairsGrid } from './pairsLogic';

const MISS_MS = 1100;

const PairsBoard: React.FC<InnerBoardProps<'pairs'>> = ({ game, players, delivery, move }) => {
  const s = game.state;
  const n = s.cards.length;
  const turnKid = players.find(p => p.id === s.turn);
  const colorOf = (id: string | null) => players.find(p => p.id === id)?.color ?? '#7fd6ff';

  // The box the cards share, measured, so the columns follow its shape
  const area = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 300, h: 300 });
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    const read = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const gap = Math.max(4, Math.min(12, Math.round(Math.min(box.w, box.h) / 45)));
  const grid = pairsGrid(n, box.w - 16, box.h - 12, gap);

  // A miss stays on show for a moment, then turns back here; one already there at load is face down
  const missKey = s.open.length === 2 ? s.flips : null;
  const [expired, setExpired] = useState<number | null>(() => missKey);
  useEffect(() => {
    if (missKey === null || missKey === expired) return;
    const t = setTimeout(() => setExpired(missKey), MISS_MS);
    return () => clearTimeout(t);
  }, [missKey, expired]);
  const missShown = missKey !== null && missKey !== expired;

  // A card just tapped shows at once, until the state catches up
  const [pending, setPending] = useState<{ index: number; flips: number } | null>(null);
  const pendingIndex = pending && pending.flips === s.flips ? pending.index : null;

  // Sounds for what changed, never for the first look
  const prev = useRef({ flips: s.flips, found: s.found.filter(Boolean).length, over: game.completedAt });
  useEffect(() => {
    const found = s.found.filter(Boolean).length;
    const p = prev.current;
    if (s.flips !== p.flips) {
      if (found > p.found) sfx('correct');
      else if (s.open.length === 2) sfx('wrong');
    }
    prev.current = { flips: s.flips, found, over: game.completedAt };
  }, [s.flips, s.found, s.open.length, game.completedAt]);

  const canAct = actsHere(delivery, s.turn) && !missShown && !game.completedAt;
  const tap = (i: number) => {
    if (game.completedAt) return;
    if (!canAct || s.found[i] !== null || (s.open.length === 1 && s.open[0] === i) || pendingIndex !== null) {
      if (s.found[i] === null) sfx('nope');
      return;
    }
    sfx('tap');
    setPending({ index: i, flips: s.flips });
    move(s.turn, { type: 'flip', index: i }).then(ok => { if (!ok) { sfx('nope'); setPending(null); } });
  };

  const faceUp = (i: number) =>
    s.found[i] !== null || i === pendingIndex || (s.open.includes(i) && (s.open.length === 1 || missShown));
  const solo = s.order.length < 2;
  const pairsOf = (id: string) => s.found.filter(f => f === id).length / 2;

  return (
    <div className="pairs-board" data-flips={s.flips}>
      <div className="pairs-strip">
        {solo ? (
          <div className="pairs-chip on" style={{ ['--kid' as string]: colorOf(s.order[0]) }}>
            {turnKid && <SmartIcon size={34} value={turnKid.avatar || '👧'} />}
            <b>{Math.ceil(s.flips / 2)}</b> κινήσεις
          </div>
        ) : s.order.map(id => {
          const p = players.find(x => x.id === id);
          if (!p) return null;
          const on = id === s.turn && !game.completedAt;
          return (
            <motion.div key={id} className={`pairs-chip${on ? ' on' : ''}`} style={{ ['--kid' as string]: p.color }}
              animate={{ scale: on ? 1.08 : 1 }} transition={{ type: 'spring', stiffness: 300, damping: 18 }}>
              <SmartIcon size={34} value={p.avatar || '👧'} />
              <b>{pairsOf(id)}</b>
              {on && !actsHere(delivery, id) && <span className="pairs-playing">Παίζει: {p.name}</span>}
            </motion.div>
          );
        })}
      </div>
      <div className="pairs-area" ref={area}>
        <div className="pairs-grid" style={{ gridTemplateColumns: `repeat(${grid.cols}, ${grid.size}px)`, gridAutoRows: `${grid.size}px`, gap }}>
          {s.cards.map((c, i) => {
            const up = faceUp(i);
            const owner = s.found[i];
            return (
              <div key={i} className="pairs-slot">
                <button className="pairs-card" aria-label={up ? `Κάρτα ${PAIRS_PICTURES[c]}` : 'Κάρτα'} {...sound('none')} onClick={() => tap(i)}>
                  <motion.div className="pairs-inner" initial={false} animate={{ rotateY: up ? 180 : 0, scale: owner ? [1, 1.12, 1] : 1 }}
                    transition={{ rotateY: { type: 'spring', stiffness: 220, damping: 20 }, scale: { duration: 0.4 } }}>
                    <div className="pairs-face pairs-back"><span>✦</span></div>
                    <div className="pairs-face pairs-front" style={owner ? { ['--kid' as string]: colorOf(owner) } : undefined} data-found={owner ? '1' : '0'}>
                      <img className="pairs-picture" src={`/fun/card-${PAIRS_PICTURES[c]}.webp`} alt="" draggable={false} />
                    </div>
                  </motion.div>
                </button>
              </div>
            );
          })}
        </div>
      </div>
      <style>{`
        .pairs-board { position: absolute; inset: 0; display: flex; flex-direction: column; }
        .pairs-strip { flex: none; display: flex; justify-content: center; align-items: center; gap: 0.6rem; min-height: 52px; padding: 2px 8px; flex-wrap: wrap; }
        .pairs-chip { display: flex; align-items: center; gap: 0.4rem; padding: 3px 12px 3px 4px; border-radius: 2rem; font-size: 1.05rem;
          background: rgba(255,255,255,0.08); border: 3px solid transparent; }
        .pairs-chip.on { border-color: var(--kid); background: color-mix(in srgb, var(--kid) 30%, #1b1b3a); box-shadow: 0 0 14px color-mix(in srgb, var(--kid) 60%, transparent); }
        .pairs-chip b { font-size: 1.3rem; min-width: 1ch; }
        .pairs-playing { font-size: 0.85rem; color: #d8d8f0; }
        .pairs-area { flex: 1; min-height: 0; display: grid; place-items: center; overflow: hidden; }
        .pairs-grid { display: grid; justify-content: center; }
        .pairs-slot { perspective: 700px; }
        .pairs-card { width: 100%; height: 100%; padding: 0; border: none; background: none; cursor: pointer; -webkit-tap-highlight-color: transparent; }
        .pairs-inner { position: relative; width: 100%; height: 100%; transform-style: preserve-3d; }
        .pairs-face { position: absolute; inset: 0; display: grid; place-items: center; border-radius: 14%; backface-visibility: hidden; -webkit-backface-visibility: hidden; }
        .pairs-back { background: linear-gradient(135deg, #5a4bd6, #2fb5c9); color: rgba(255,255,255,0.7); font-size: 1.6rem; box-shadow: inset 0 0 0 3px rgba(255,255,255,0.25), 0 3px 6px rgba(0,0,0,0.4); }
        .pairs-front { transform: rotateY(180deg); background: #fdf6e3; box-shadow: 0 3px 6px rgba(0,0,0,0.4); line-height: 1; }
        .pairs-front[data-found='1'] { background: color-mix(in srgb, var(--kid) 40%, #fdf6e3); box-shadow: inset 0 0 0 4px var(--kid), 0 3px 6px rgba(0,0,0,0.4); }
        .pairs-front { overflow: hidden; }
        .pairs-picture { width: 100%; height: 100%; object-fit: cover; }
        .pairs-front[data-found='1'] .pairs-picture { width: 88%; height: 88%; border-radius: 12%; }
      `}</style>
    </div>
  );
};

export const PairsShared: React.FC<SharedBoardProps<'pairs'>> = ({ kids, ...rest }) => <PairsBoard {...rest} delivery={{ kind: 'shared', kids }} />;
export const PairsOwn: React.FC<OwnBoardProps<'pairs'>> = ({ kid, others, ...rest }) => <PairsBoard {...rest} delivery={{ kind: 'own', kid, others }} />;
