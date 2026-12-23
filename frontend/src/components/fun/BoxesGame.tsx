import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { scores } from '@shared/fun/boxes';
import { sfx, sound } from '../../sound/sfx';
import { SmartIcon } from '../SmartIcon';
import type { InnerBoardProps, OwnBoardProps, SharedBoardProps } from './board';
import { actsHere } from './delivery';
import { CELL, PAD, dotAt, edgeEnds, nearestFree, shouldTurn, type Pt } from './boxesLogic';

const REACH_PX = 52; // a finger finds a line this far away

const BoxesBoard: React.FC<InnerBoardProps<'boxes'>> = ({ game, players, delivery, move }) => {
  const s = game.state;
  const area = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [box, setBox] = useState({ w: 800, h: 400 });
  const [pending, setPending] = useState<number | null>(null);
  const [sentRaw, setSentRaw] = useState<{ edge: number; key: string } | null>(null);
  const down = useRef(false);

  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    const read = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const byId = (id: string) => players.find(p => p.id === id);
  const turnId = s.ids[s.turn];
  const myTurn = !s.over && actsHere(delivery, turnId) && !!byId(turnId);
  const sc = scores(s);
  const total = sc.reduce((a, b) => a + b, 0);

  // Sounds on values, never on object identity: a box closed, the end
  const prev = useRef<{ total: number; over: boolean; id: string } | null>(null);
  useEffect(() => {
    const p = prev.current;
    prev.current = { total, over: s.over, id: game.id };
    if (!p || p.id !== game.id) return;
    if (s.over && !p.over) sfx('done');
    else if (total > p.total) sfx('correct');
    else if (s.last !== null) sfx('place');
  }, [total, s.over, s.last, game.id]);
  // Our line counts as waiting only until the server has drawn one (or restarted)
  const key = `${game.id}:${game.startedAt}:${s.last}`;
  const sent = sentRaw && sentRaw.key === key ? sentRaw.edge : null;

  const turned = shouldTurn(s.cols, s.rows, box.w, box.h);
  const dcols = turned ? s.rows : s.cols, drows = turned ? s.cols : s.rows;
  const vw = dcols * CELL + PAD * 2, vh = drows * CELL + PAD * 2;
  const scale = Math.min(box.w / vw, box.h / vh);
  const colour = (i: number) => byId(s.ids[i])?.color ?? '#ccc';

  const pointAt = (e: React.PointerEvent): Pt => {
    const r = svgRef.current?.getBoundingClientRect();
    if (!r) return { x: -1e6, y: -1e6 };
    return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
  };
  const find = (e: React.PointerEvent) =>
    nearestFree(pointAt(e), s.edges.map((o, i) => (i === sent ? s.turn : o)), s.cols, s.rows, turned, REACH_PX / scale);

  const onDown = (e: React.PointerEvent) => {
    if (s.over || sent !== null) return;
    if (!myTurn) { sfx('nope'); return; }
    down.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    const f = find(e);
    setPending(f);
    if (f !== null) sfx('tap');
  };
  const onMove = (e: React.PointerEvent) => {
    if (!down.current) return;
    const f = find(e);
    if (f !== pending) { setPending(f); if (f !== null) sfx('tap'); }
  };
  const release = () => { down.current = false; };
  const onUp = (e: React.PointerEvent) => {
    if (!down.current) return;
    release();
    const f = find(e);
    setPending(null);
    if (f === null) return;
    setSentRaw({ edge: f, key });
    void move(turnId, { type: 'line', edge: f }).then(played => { if (!played) setSentRaw(null); });
  };
  const onCancel = () => { release(); setPending(null); };

  const turnName = byId(turnId)?.name ?? '';
  const status = s.over ? '' : myTurn ? 'Σειρά σου: πάτησε μια γραμμή' : `Παίζει: ${turnName}`;
  const wide = box.w >= box.h;
  const heads = s.ids.flatMap((id, i) => (s.head[i] > 0 && byId(id) ? [{ name: byId(id)!.name, n: s.head[i] }] : []));
  const dot = (c: number, r: number) => dotAt(c, r, turned);
  const boxes = s.boxes.map((o, b) => ({ o, b })).filter(x => x.o !== null);

  return (
    <div className={`boxes-root ${wide ? 'wide' : 'tall'}`} data-edges={s.edges.filter(o => o !== null).length}>
      <div className="boxes-side">
        <div className="boxes-scores">
          {s.ids.map((id, i) => {
            const p = byId(id);
            if (!p) return null;
            const on = !s.over && s.turn === i;
            return (
              <motion.div key={id} className={`boxes-score ${on ? 'on' : ''}`} style={{ borderColor: on ? p.color : 'transparent' }}
                animate={{ scale: on ? 1.08 : 1 }} transition={{ type: 'spring', stiffness: 300, damping: 18 }}>
                <SmartIcon size={40} value={p.avatar || '👧'} />
                <motion.b key={sc[i]} initial={{ scale: 1.6 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 400, damping: 12 }}>{sc[i]}</motion.b>
              </motion.div>
            );
          })}
        </div>
        <div className="boxes-status" aria-live="polite">{status}</div>
        {heads.length > 0 && (
          <div className="boxes-heads">{heads.map(h => <div key={h.name}>{h.name}: Ξεκινάει με {h.n} {h.n === 1 ? 'κουτάκι' : 'κουτάκια'}</div>)}</div>
        )}
      </div>
      <div className="boxes-area" ref={area}>
        <div className="boxes-pad" style={{ width: vw * scale, height: vh * scale }} {...sound('none')}
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onCancel}>
          <svg ref={svgRef} width={vw * scale} height={vh * scale} viewBox={`0 0 ${vw} ${vh}`}>
            <AnimatePresence initial={false}>
              {boxes.map(({ o, b }) => {
                const c = b % s.cols, r = Math.floor(b / s.cols);
                const tl = dot(c, r), br = dot(c + 1, r + 1);
                const x = Math.min(tl.x, br.x), y = Math.min(tl.y, br.y);
                const p = byId(s.ids[o!]);
                return (
                  <motion.g key={b} initial={{ scale: 0.2, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
                    style={{ transformOrigin: `${x + CELL / 2}px ${y + CELL / 2}px` }} transition={{ type: 'spring', stiffness: 260, damping: 12 }}>
                    <rect x={x + 6} y={y + 6} width={CELL - 12} height={CELL - 12} rx={14} fill={colour(o!)} fillOpacity={0.4} />
                    <foreignObject x={x + 20} y={y + 20} width={CELL - 40} height={CELL - 40}>
                      <div className="boxes-face">{p ? <SmartIcon size={CELL - 44} value={p.avatar || '👧'} /> : null}</div>
                    </foreignObject>
                  </motion.g>
                );
              })}
            </AnimatePresence>
            {s.edges.map((o, e) => {
              const [a, b] = edgeEnds(s.cols, s.rows, e, turned);
              const owner = o ?? (e === sent ? s.turn : null);
              if (owner === null && e !== pending) {
                return <line key={e} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#ffffff" strokeOpacity={0.14} strokeWidth={5} strokeLinecap="round" strokeDasharray="1 14" />;
              }
              if (owner === null) {
                return <line key={e} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={colour(s.turn)} strokeWidth={16} strokeLinecap="round"
                  style={{ filter: `drop-shadow(0 0 10px ${colour(s.turn)}) drop-shadow(0 0 4px white)` }} />;
              }
              return (
                <g key={e}>
                  {e === s.last && <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="white" strokeWidth={20} strokeLinecap="round" strokeOpacity={0.9} />}
                  <motion.line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={colour(owner)} strokeWidth={11} strokeLinecap="round"
                    initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.18 }} />
                </g>
              );
            })}
            {Array.from({ length: (s.cols + 1) * (s.rows + 1) }, (_, i) => {
              const p = dot(i % (s.cols + 1), Math.floor(i / (s.cols + 1)));
              return <circle key={i} cx={p.x} cy={p.y} r={9} fill="#f3f3ff" />;
            })}
          </svg>
        </div>
      </div>
      <style>{`
        .boxes-root { position: absolute; inset: 0; display: flex; padding: 0.3rem; gap: 0.4rem; }
        .boxes-root.wide { flex-direction: row; }
        .boxes-root.tall { flex-direction: column; }
        .boxes-side { flex: none; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.5rem; text-align: center; }
        .boxes-root.wide .boxes-side { width: clamp(120px, 20cqw, 240px); }
        .boxes-scores { display: flex; flex-wrap: wrap; justify-content: center; gap: 0.4rem; }
        .boxes-root.wide .boxes-scores { flex-direction: column; flex-wrap: nowrap; }
        .boxes-score { display: flex; align-items: center; gap: 0.4rem; padding: 0.15rem 0.6rem 0.15rem 0.2rem; border-radius: 2rem; border: 3px solid transparent;
          background: rgba(255,255,255,0.1); min-height: 48px; }
        .boxes-score b { font-size: 1.6rem; min-width: 1.2ch; }
        .boxes-status { font-weight: 700; font-size: clamp(0.85rem, 2.6cqmin, 1.2rem); color: #ffe9a8; }
        .boxes-heads { font-size: clamp(0.72rem, 2cqmin, 0.95rem); color: #b8d8ff; line-height: 1.25; }
        .boxes-area { flex: 1; min-width: 0; min-height: 0; display: grid; place-items: center; }
        .boxes-pad { touch-action: none; cursor: pointer; }
        .boxes-pad svg { display: block; overflow: visible; }
        .boxes-face { width: 100%; height: 100%; display: grid; place-items: center; }
      `}</style>
    </div>
  );
};

export const BoxesShared: React.FC<SharedBoardProps<'boxes'>> = ({ kids, ...rest }) => <BoxesBoard {...rest} delivery={{ kind: 'shared', kids }} />;
export const BoxesOwn: React.FC<OwnBoardProps<'boxes'>> = ({ kid, others, ...rest }) => <BoxesBoard {...rest} delivery={{ kind: 'own', kid, others }} />;
