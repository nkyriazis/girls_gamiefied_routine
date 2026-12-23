import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { slide, type MazeDir, type MazeState } from '@shared/fun/maze';
import type { User } from '@shared/types';
import { sfx, sound } from '../../sound/sfx';
import { SmartIcon } from '../SmartIcon';
import type { InnerBoardProps, OwnBoardProps, SharedBoardProps } from './board';
import { actingIds, actsHere } from './delivery';
import { ARROW, fruitOf, KEY_DIR, ownedBy, padOf, slideMs, wallPath } from './mazeLogic';


const Pad: React.FC<{
  user: User; state: MazeState; mine: boolean; faceSize: number; press: (id: string, d: MazeDir) => void;
}> = ({ user, state, mine, faceSize, press }) => {
  const dirs = ownedBy(state, user.id);
  const { cells, cols, rows } = padOf(dirs);
  if (!mine) {
    return (
      <div className="maze-ghost" aria-label={`Παίζει: ${user.name}`}>
        <SmartIcon size={faceSize} value={user.avatar || '👧'} />
        <span>Παίζει: {user.name}</span>
        <span className="maze-ghost-dirs">{dirs.map(d => ARROW[d]).join(' ')}</span>
      </div>
    );
  }
  return (
    <div className="maze-pad" style={{ '--c': user.color } as React.CSSProperties}>
      <div className="maze-face" style={{ width: faceSize, height: faceSize }}><SmartIcon size={faceSize} value={user.avatar || '👧'} /></div>
      <div className="maze-keys" style={{ gridTemplateColumns: `repeat(${cols}, var(--btn))`, gridTemplateRows: `repeat(${rows}, var(--btn))` }}>
        {cells.map(({ dir, col, row }) => (
          <motion.button key={dir} className="maze-key" style={{ gridColumn: col, gridRow: row }} aria-label={ARROW[dir]}
            {...sound('none')} whileTap={{ scale: 0.88 }} onPointerDown={e => { e.preventDefault(); press(user.id, dir); }}>
            {ARROW[dir]}
          </motion.button>
        ))}
      </div>
    </div>
  );
};

const MazeBoard: React.FC<InnerBoardProps<'maze'>> = ({ game, players, delivery, move }) => {
  const s = game.state;
  const stateRef = useRef(s);
  stateRef.current = s;
  const deliveryRef = useRef(delivery);
  deliveryRef.current = delivery;
  const busyUntil = useRef(0);
  const queued = useRef<{ id: string; dir: MazeDir } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [bump, setBump] = useState({ n: 0, dir: 'up' as MazeDir });

  const press = useCallback((id: string, dir: MazeDir) => {
    const cur = stateRef.current;
    if (cur.done || !actsHere(deliveryRef.current, id)) return;
    const path = slide(cur, dir);
    if (!path) { sfx('nope'); setBump(b => ({ n: b.n + 1, dir })); return; }
    const now = performance.now();
    if (now < busyUntil.current) { queued.current = { id, dir }; return; }
    const ms = slideMs(path.length);
    busyUntil.current = now + ms;
    sfx('tap');
    move(id, { type: 'go', dir, from: cur.at }).then(played => { if (!played) busyUntil.current = 0; });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const q = queued.current;
      queued.current = null;
      if (q) press(q.id, q.dir);
    }, ms + 30);
  }, [move]);
  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const dir = KEY_DIR[e.key];
      if (!dir) return;
      e.preventDefault();
      const id = actingIds(deliveryRef.current).find(p => stateRef.current.owners[dir].includes(p));
      if (id) press(id, dir);
      else sfx('nope');
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [press]);

  // Sounds for what the other screen's kid did too
  const prev = useRef({ moves: s.moves, fruit: s.fruit.length, done: s.done });
  useEffect(() => {
    const p = prev.current;
    if (s.moves !== p.moves || s.done !== p.done) {
      if (s.done && !p.done) sfx('done', { delay: 0.25 });
      else if (s.fruit.length < p.fruit) sfx('pick', { delay: slideMs(s.path.length) / 1000 - 0.1 });
      else if (s.moves !== p.moves && s.moves > 0) sfx('place', { volume: 0.5 });
    }
    prev.current = { moves: s.moves, fruit: s.fruit.length, done: s.done };
  }, [s.moves, s.fruit.length, s.done, s.path.length]);
  // The creature's last slide, drawn the same wherever the state came from
  const xy = (c: number) => ({ x: (c % s.w) + 0.5, y: Math.floor(c / s.w) + 0.5 });
  const pathKey = s.path.join(',');
  const kf = useMemo(() => ({
    x: s.path.map(c => xy(c).x), y: s.path.map(c => xy(c).y),
    times: s.path.length > 1 ? s.path.map((_, i) => i / (s.path.length - 1)) : undefined
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [pathKey, s.w]);
  const walls = useMemo(() => wallPath(s), [s]);
  const doorOpen = s.fruit.length === 0;
  const door = xy(s.door);
  // The snail is drawn facing right; it turns with its last sideways slide
  const facing = s.path.length > 1 && xy(s.path[s.path.length - 1]).x < xy(s.path[0]).x ? 'scale(-1 1)' : undefined;
  const open = s.fruitTotal - s.fruit.length;

  const real = players.filter(p => actsHere(delivery, p.id));
  const faceSize = players.length > 4 ? 36 : 44;
  const sides: User[][] = [[], []];
  players.forEach((p, i) => sides[i % 2].push(p));
  const colsOf = (ps: User[]) => ps.reduce((n, p) => n + (actsHere(delivery, p.id) ? padOf(ownedBy(s, p.id)).cols : 1), 0);
  const solo = real.length <= 1;

  return (
    <div className={`maze-root ${solo ? 'solo' : ''}`} data-moves={s.moves} style={{ '--cols': colsOf(sides[0]) + colsOf(sides[1]) } as React.CSSProperties}>
      {[0, 1].map(i => (
        <div key={i} className={`maze-side side-${i}`}>
          {sides[i].map(p => <Pad key={p.id} user={p} state={s} mine={actsHere(delivery, p.id)} faceSize={faceSize} press={press} />)}
        </div>
      ))}
      <div className="maze-stage">
        <div className="maze-hud" aria-label={`Φρούτα ${open} από ${s.fruitTotal}`}>
          {Array.from({ length: s.fruitTotal }, (_, i) => (
            <motion.span key={i} className={i < open ? 'got' : ''} animate={i < open ? { scale: [1, 1.5, 1] } : { scale: 1 }}>
              <img src="/fun/piece-strawberry.webp" alt="" />
            </motion.span>
          ))}
          <span className="maze-door-note"><img src={`/fun/piece-door-${doorOpen ? 'open' : 'shut'}.webp`} alt="" />{doorOpen && 'Η πόρτα άνοιξε!'}</span>
        </div>
        <div className="maze-svg-box">
          <svg viewBox={`-0.15 -0.15 ${s.w + 0.3} ${s.h + 0.3}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label="Λαβύρινθος">
            <rect x="0" y="0" width={s.w} height={s.h} rx="0.2" fill="#23234d" />
            {s.path.length > 1 && (
              <polyline points={s.path.map(c => `${xy(c).x},${xy(c).y}`).join(' ')} fill="none" stroke="rgba(255,209,102,0.16)"
                strokeWidth="0.3" strokeLinecap="round" strokeLinejoin="round" />
            )}
            <path d={walls} stroke="#9aa0ff" strokeWidth="0.09" strokeLinecap="round" fill="none" className="maze-walls" />
            <motion.g animate={doorOpen ? { scale: [1, 1.12, 1] } : { scale: 1 }} transition={{ repeat: doorOpen ? Infinity : 0, duration: 1.4 }}
              style={{ originX: `${door.x}px`, originY: `${door.y}px`, transformBox: 'view-box' }}>
              <circle cx={door.x} cy={door.y} r="0.46" fill={doorOpen ? 'rgba(120,255,160,0.35)' : 'rgba(255,255,255,0.08)'} />
              <image href={`/fun/piece-door-${doorOpen ? 'open' : 'shut'}.webp`} x={door.x - 0.42} y={door.y - 0.42} width="0.84" height="0.84" />
            </motion.g>
            {s.fruit.map(c => (
              <motion.image key={c} href={`/fun/piece-${fruitOf(c)}.webp`} x={xy(c).x - 0.36} y={xy(c).y - 0.36} width="0.72" height="0.72"
                initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} style={{ transformBox: 'fill-box', transformOrigin: 'center' }} />
            ))}
            <motion.g initial={false} animate={kf} transition={{ duration: slideMs(s.path.length) / 1000, ease: 'easeInOut', times: kf.times }}>
              <motion.g key={bump.n}
                animate={bump.n === 0 ? undefined : { x: [0, bump.dir === 'left' ? -0.12 : bump.dir === 'right' ? 0.12 : 0, 0, bump.dir === 'left' ? -0.06 : bump.dir === 'right' ? 0.06 : 0, 0],
                  y: [0, bump.dir === 'up' ? -0.12 : bump.dir === 'down' ? 0.12 : 0, 0, bump.dir === 'up' ? -0.06 : bump.dir === 'down' ? 0.06 : 0, 0] }}
                transition={{ duration: 0.3 }}>
                <motion.g animate={s.done ? { y: [0, -0.3, 0], scaleY: [1, 1.15, 0.9, 1] } : { y: [0, -0.04, 0] }}
                  transition={{ repeat: Infinity, duration: s.done ? 0.8 : 1.6 }} style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>
                  <ellipse cx="0" cy="0.32" rx="0.3" ry="0.08" fill="rgba(0,0,0,0.35)" />
                  <image href="/fun/piece-snail.webp" x="-0.42" y="-0.44" width="0.84" height="0.84" transform={facing} />
                </motion.g>
              </motion.g>
            </motion.g>
          </svg>
        </div>
      </div>
      <style>{`
        .maze-root { position: absolute; inset: 0; display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: stretch;
          gap: clamp(0.3rem, 1.5cqw, 1rem); padding: 0.2rem clamp(0.3rem, 1.5cqw, 1rem) 0.4rem;
          --btn: clamp(56px, 17cqh, 96px); }
        .maze-root.solo { --btn: clamp(64px, 22cqh, 120px); }
        .maze-side.side-0 { grid-column: 1; grid-row: 1; }
        .maze-side.side-1 { grid-column: 3; grid-row: 1; }
        .maze-stage { grid-column: 2; grid-row: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; }
        .maze-side { display: flex; flex-direction: column; justify-content: center; gap: clamp(0.4rem, 2cqh, 1rem); }
        .maze-pad { display: flex; flex-direction: column; align-items: center; gap: 0.3rem; }
        .maze-face { border-radius: 50%; overflow: hidden; border: 3px solid var(--c); background: rgba(255,255,255,0.08); flex: none; }
        .maze-keys { display: grid; gap: clamp(4px, 1cqmin, 10px); touch-action: none; }
        .maze-key { border: none; border-radius: 28%; background: var(--c); color: white; font: inherit; font-size: calc(var(--btn) * 0.42);
          line-height: 1; display: grid; place-items: center; padding: 0; cursor: pointer; touch-action: none; text-shadow: 0 2px 3px rgba(0,0,0,0.5);
          box-shadow: inset 0 0 0 3px rgba(255,255,255,0.45), 0 5px 0 rgba(0,0,0,0.35); -webkit-tap-highlight-color: transparent; }
        .maze-ghost { display: flex; flex-direction: column; align-items: center; gap: 0.2rem; text-align: center; max-width: 9rem;
          padding: 0.5rem; border-radius: 1rem; background: rgba(255,255,255,0.08); font-size: 0.95rem; color: #d8d8f0; }
        .maze-ghost-dirs { font-size: 1.3rem; letter-spacing: 0.2em; opacity: 0.8; }
        .maze-hud { flex: none; min-height: 2rem; display: flex; align-items: center; justify-content: center; gap: 0.25rem; font-size: clamp(1.1rem, 3.4cqmin, 1.6rem); }
        .maze-hud img { width: 1.9rem; height: 1.9rem; vertical-align: middle; }
        .maze-hud span:not(.got):not(.maze-door-note) img { filter: grayscale(1) opacity(0.45); }
        .maze-door-note { font-weight: 700; color: #b9ffcf; margin-left: 0.3rem; }
        .maze-svg-box { flex: 1; min-height: 0; position: relative; }
        .maze-svg-box svg { position: absolute; inset: 0; width: 100%; height: 100%; filter: drop-shadow(0 0 6px rgba(120,130,255,0.35)); }
        @container (orientation: portrait) {
          .maze-root { grid-template-columns: 1fr 1fr; grid-template-rows: minmax(0, 1fr) auto;
            --btn: clamp(48px, min(15cqh, (92cqw - 96px) / (var(--cols) + 0.7)), 96px); }
          .maze-root.solo { --btn: clamp(64px, min(17cqh, (92cqw - 96px) / (var(--cols) + 0.7)), 120px); }
          .maze-stage { grid-column: 1 / -1; grid-row: 1; }
          .maze-side.side-0 { grid-column: 1; grid-row: 2; flex-direction: row; flex-wrap: wrap; justify-content: flex-start; align-items: flex-end; padding: 0; }
          .maze-side.side-1 { grid-column: 2; grid-row: 2; flex-direction: row; flex-wrap: wrap; justify-content: flex-end; align-items: flex-end; }
          .maze-ghost { max-width: 7rem; font-size: 0.8rem; }
        }
      `}</style>
    </div>
  );
};

export const MazeShared: React.FC<SharedBoardProps<'maze'>> = ({ kids, ...rest }) => <MazeBoard {...rest} delivery={{ kind: 'shared', kids }} />;
export const MazeOwn: React.FC<OwnBoardProps<'maze'>> = ({ kid, others, ...rest }) => <MazeBoard {...rest} delivery={{ kind: 'own', kid, others }} />;
