import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ECHO_HEARTS } from '@shared/fun/echo';
import { sfx, sound } from '../../sound/sfx';
import { SmartIcon } from '../SmartIcon';
import type { InnerBoardProps, OwnBoardProps, SharedBoardProps } from './board';
import { actsHere } from './delivery';
import { branchY, PAD_LOOKS, padSpot, playNote, stepMs, vineSpot } from './echoLogic';

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

const EchoBoard: React.FC<InnerBoardProps<'echo'>> = ({ game, players, delivery, move }) => {
  const s = game.state;
  const turnId = s.order[s.turn];
  const turnKid = players.find(p => p.id === turnId);
  const actor = actsHere(delivery, turnId);
  const deliveryRef = useRef(delivery);
  useEffect(() => { deliveryRef.current = delivery; });

  const [lit, setLit] = useState<{ pad: number; soft: boolean } | null>(null);
  const [replay, setReplay] = useState(0);
  // What she tapped, for the state it was tapped in; what was sent, for which state
  const [tapped, setTapped] = useState<{ seq: number; notes: number[] }>({ seq: -1, notes: [] });
  const [sentSeq, setSentSeq] = useState<number | null>(null);
  // The melody's playing is over for this state (and replay press)
  const [doneKey, setDoneKey] = useState('');
  const key = `${game.id}:${s.seq}:${replay}`;
  const playing = !s.over && doneKey !== key;
  const buf = tapped.seq === s.seq ? tapped.notes : [];
  const sending = sentSeq === s.seq;
  const prevSeq = useRef<string | null>(null);

  // Every state: the attempt before it, for a screen that only watches, then the melody
  useEffect(() => {
    let stop = false;
    const prev = prevSeq.current;
    prevSeq.current = `${game.id}:${s.seq}`;
    const fresh = prev !== null && prev !== `${game.id}:${s.seq}`;
    const mine = actsHere(deliveryRef.current, s.order[s.turn]);
    const speed = stepMs(s.melody.length);
    const show = async (notes: number[], soft: boolean) => {
      for (const n of notes) {
        if (stop) return;
        setLit({ pad: n, soft });
        playNote(n, soft ? 0.35 : 1, speed);
        await sleep(speed * 0.7);
        if (stop) return;
        setLit(null);
        await sleep(speed * 0.3);
      }
    };
    (async () => {
      await sleep(250);
      if (stop) return;
      if (fresh && s.last) {
        if (s.last.kind === 'wrong') sfx('wrong', { volume: 0.6 });
        if (!actsHere(deliveryRef.current, s.last.by)) {
          await show(s.last.notes, true);
          if (s.last.kind === 'wrong') await sleep(500);
        } else if (s.last.kind === 'wrong') await sleep(700);
      }
      if (stop) return;
      if (s.over) { sfx(s.won ? 'done' : 'wrong'); return; }
      if (s.phase === 'repeat') {
        await sleep(300);
        await show(s.melody, !mine);
      }
      if (!stop) setDoneKey(key);
    })();
    return () => { stop = true; setLit(null); };
    // The effect follows the state's values, never the objects (every STATE makes new ones)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const send = (m: unknown, seq: number) => {
    setSentSeq(seq);
    move(turnId, m).then(played => {
      if (!played) { setSentSeq(null); setTapped({ seq, notes: [] }); sfx('nope'); }
    });
  };
  const tap = (pad: number) => {
    if (s.over) return;
    if (!actor || playing || sending) { sfx('nope'); return; }
    playNote(pad, 1);
    setLit({ pad, soft: false });
    setTimeout(() => setLit(l => (l?.pad === pad ? null : l)), 220);
    if (s.phase === 'add') { send({ type: 'add', note: pad, length: s.melody.length }, s.seq); return; }
    const notes = [...buf, pad];
    setTapped({ seq: s.seq, notes });
    const wrong = notes[notes.length - 1] !== s.melody[notes.length - 1];
    if (wrong || notes.length === s.melody.length) send({ type: 'repeat', notes, length: s.melody.length }, s.seq);
  };

  const canReplay = actor && !s.over && !playing && !sending && buf.length === 0;
  const name = turnKid?.name ?? 'κάποιο παιδί';
  const color = turnKid?.color ?? 'gold';
  let say: string;
  if (s.over) say = s.won ? 'Μπράβο, τα καταφέρατε!' : 'Ωραία προσπάθεια!';
  else if (!actor) say = playing ? `Παίζει: ${name}` : `Παίζει: ${name}. Ακούστε!`;
  else if (playing) say = 'Άκου!';
  else if (s.phase === 'add') say = 'Βάλε μια δική σου νότα!';
  else say = 'Τώρα παίξε εσύ!';

  return (
    <div className="echo-board" data-seq={s.seq}>
      <div className="echo-top">
        <div className="echo-turn" style={{ borderColor: color }}>
          {turnKid && <SmartIcon size={44} value={turnKid.avatar || '👧'} />}
          <div className="echo-say"><b>{say}</b></div>
        </div>
        <div className="echo-hearts" aria-label={`Καρδιές: ${s.hearts}`}>
          {Array.from({ length: ECHO_HEARTS }, (_, i) => (
            <motion.span key={i} animate={i < s.hearts ? { scale: 1 } : { scale: [1.5, 0.8], rotate: [0, -20, 0] }}
              transition={{ type: 'spring', stiffness: 300, damping: 12 }}>{i < s.hearts ? '❤️' : '🖤'}</motion.span>
          ))}
        </div>
      </div>

      <div className="echo-branch">
        <svg className="echo-arc" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d={`M0 ${branchY(0)} Q50 6 100 ${branchY(1)}`} fill="none" stroke="#8a5a34"
            strokeWidth="14" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <svg className="echo-vine" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <polyline points={Array.from({ length: s.pads }, (_, i) => { const v = vineSpot(i, s.pads); return `${v.x},${v.y}`; }).join(' ')}
            fill="none" stroke="#8a5a34" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {Array.from({ length: s.pads }, (_, i) => {
          const { x, y } = padSpot(i, s.pads);
          const v = vineSpot(i, s.pads);
          const look = PAD_LOOKS[i];
          const on = lit?.pad === i;
          return (
            <div key={i} className="echo-slot" style={{ ['--x' as string]: `${x}%`, ['--y' as string]: `${y}%`, ['--vx' as string]: `${v.x}%`, ['--vy' as string]: `${v.y}%`, ['--n' as string]: s.pads }}>
              <motion.button className="echo-pad" aria-label={`Νότα ${i + 1}`} {...sound('none')}
                style={{ background: `radial-gradient(circle at 35% 30%, #fff8 0%, ${look.color} 45%, ${look.color}cc 100%)`, boxShadow: on ? `0 0 5cqmin 1.5cqmin ${look.color}` : `0 0.6cqmin 0 #0005` }}
                animate={{ scale: on ? (lit?.soft ? 1.08 : 1.2) : 1, y: on ? -6 : 0, opacity: !actor && !on ? 0.85 : 1 }}
                whileTap={actor && !playing ? { scale: 0.92 } : undefined}
                transition={{ type: 'spring', stiffness: 500, damping: 18 }}
                onClick={() => tap(i)}>
                <img className="echo-animal" src={`/fun/piece-${look.animal}.webp`} alt="" draggable={false} />
              </motion.button>
            </div>
          );
        })}
      </div>

      <div className="echo-bottom">
        <div className="echo-dots" aria-hidden="true">
          {s.melody.map((_, i) => (
            <motion.i key={i} className={i < buf.length || (actor && s.phase === 'add') ? 'on' : ''}
              animate={i === buf.length - 1 ? { scale: [1.6, 1] } : { scale: 1 }} />
          ))}
          {actor && s.phase === 'add' && <i className="plus">+</i>}
        </div>
        <button className="echo-again" disabled={!canReplay} {...sound('select')} onClick={() => setReplay(r => r + 1)}>🔁 Άκου ξανά</button>
      </div>

      <style>{`
        .echo-board { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; padding: 1cqh 2cqw; gap: 1cqh; }
        .echo-top { flex: none; width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 2cqw; }
        .echo-turn { display: flex; align-items: center; gap: 0.6rem; padding: 0.2rem 0.9rem 0.2rem 0.3rem; border: 3px solid; border-radius: 2rem; background: rgba(0,0,0,0.3); min-width: 0; }
        .echo-say { font-size: clamp(0.85rem, 4.2cqmin, 1.3rem); line-height: 1.15; }
        .echo-hearts { display: flex; gap: 0.2rem; font-size: clamp(1.3rem, 5cqmin, 2rem); flex: none; }
        .echo-hearts span { display: inline-block; }
        .echo-branch { position: relative; flex: 1; min-height: 0; width: 100%; max-width: 1100px; }
        .echo-branch svg { position: absolute; inset: 0; width: 100%; height: 100%; }
        .echo-vine { display: none; }
        .echo-slot { position: absolute; width: 0; height: 0; left: var(--x); top: var(--y); }
        .echo-pad { position: absolute; left: 0; top: 0; translate: -50% -50%; --s: clamp(46px, min(calc(86cqw / var(--n)), 27cqh), 150px);
          width: var(--s); height: var(--s); padding: 0; border: 0.5cqmin solid rgba(255,255,255,0.7); border-radius: 46% 46% 50% 50%; cursor: pointer; display: grid; place-items: center; }
        .echo-pad::before { content: ''; position: absolute; left: 50%; top: -22%; width: 3px; height: 22%; background: #d9c3a5; translate: -50% 0; }
        .echo-animal { width: 76%; height: 76%; object-fit: contain; pointer-events: none; }
        .echo-bottom { flex: none; display: flex; align-items: center; justify-content: center; gap: 2cqw; flex-wrap: wrap; width: 100%; min-height: 48px; }
        .echo-dots { display: flex; flex-wrap: wrap; gap: 0.3rem; align-items: center; justify-content: center; max-width: 60cqw; }
        .echo-dots i { width: 0.8rem; height: 0.8rem; border-radius: 50%; background: rgba(255,255,255,0.2); display: block; font-style: normal; }
        .echo-dots i.on { background: #ffe066; }
        .echo-dots i.plus { width: auto; height: auto; background: none; font-weight: 800; color: #ffe066; }
        .echo-again { min-height: 48px; padding: 0.3rem 1.2rem; border: none; border-radius: 2rem; font: inherit; font-weight: 700; font-size: 1.05rem; cursor: pointer;
          color: #1a1a3a; background: linear-gradient(to right, #8be0ff, #6ec6ff); }
        .echo-again:disabled { opacity: 0.35; cursor: default; }
        @container (max-aspect-ratio: 4/5) {
          .echo-arc { display: none; }
          .echo-vine { display: block; }
          .echo-slot { left: var(--vx); top: var(--vy); }
          .echo-pad { --s: clamp(46px, min(40cqw, calc(62cqh / var(--n))), 150px); }
          .echo-pad::before { display: none; }
        }
      `}</style>
    </div>
  );
};

export const EchoShared: React.FC<SharedBoardProps<'echo'>> = ({ kids, ...rest }) => <EchoBoard {...rest} delivery={{ kind: 'shared', kids }} />;
export const EchoOwn: React.FC<OwnBoardProps<'echo'>> = ({ kid, others, ...rest }) => <EchoBoard {...rest} delivery={{ kind: 'own', kid, others }} />;
