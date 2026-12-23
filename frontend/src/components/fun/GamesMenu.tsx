import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { FUN_RULES } from '@shared/fun';
import type { FunKind, FunLevel } from '@shared/fun/types';
import type { User } from '@shared/types';
import { api } from '../../api';
import { useGame } from '../../context/GameContext';
import { help } from '../../help/anchors';
import { HelpScreen } from '../../help/HelpProvider';
import { sfx, sound } from '../../sound/sfx';
import { SmartIcon } from '../SmartIcon';
import { funMenuTour, funSetupTour } from './FunGames.help';
import { FUN_WORDS, READY_KINDS } from './words';

const LEVELS: { level: FunLevel; label: string }[] = [
  { level: 1, label: 'Εύκολο' }, { level: 2, label: 'Μέτριο' }, { level: 3, label: 'Δύσκολο' },
];

interface GamesMenuProps {
  onClose: () => void;
  onGroupGame: () => void;
  /** Shows a fun game on this screen */
  onOpen: (gameId: string) => void;
}

/** The games (🎲): the running fun games to join from this screen, the group game, and each fun game's start. */
export const GamesMenu: React.FC<GamesMenuProps> = ({ onClose, onGroupGame, onOpen }) => {
  const { users, funGames } = useGame();
  const [kind, setKind] = useState<FunKind | null>(null);
  // The running game whose ✕ asks before it stops for everyone
  const [stopping, setStopping] = useState<string | null>(null);
  const stop = (id: string) => {
    setStopping(null);
    api.closeFunGame(id, true).catch(err => { console.error('Could not stop the game:', err); sfx('nope'); });
  };
  const kinds = READY_KINDS.filter(k => FUN_RULES[k].players.min <= users.length);

  return (
    <HelpScreen tour={kind ? null : funMenuTour()}>
      <motion.div className="fun-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
        <motion.div className="fun-card" initial={{ scale: 0.9, y: 20 }} animate={{ scale: 1, y: 0 }}>
          <div className="fun-head">
            {kind && <button className="fun-round" aria-label="Πίσω" {...sound('close')} onClick={() => setKind(null)}>←</button>}
            <h2>{kind ? <><img className="fun-badge small" src={`/fun/badge-${kind}.webp`} alt="" /> {FUN_WORDS[kind].title}</> : <><img className="fun-badge small" src="/fun/badge-games.webp" alt="" /> Παιχνίδια</>}</h2>
            <button className="fun-round" aria-label="Κλείσιμο" {...sound('close')} onClick={onClose}>✕</button>
          </div>
          {kind ? <Setup kind={kind} users={users} onStarted={onOpen} /> : (
            <div className="fun-scroll">
              {funGames.length > 0 && (
                <div className="fun-running" {...help('fun.running')}>
                  {funGames.map(g => (stopping === g.id ? (
                    <div key={g.id} className="fun-join">
                      <span className="fun-name">Να σταματήσει για όλα τα παιδιά;</span>
                      <button className="fun-level" {...sound('close')} onClick={() => stop(g.id)}>Ναι</button>
                      <button className="fun-level" {...sound('unselect')} onClick={() => setStopping(null)}>Όχι</button>
                    </div>
                  ) : (
                    <div key={g.id} className="fun-row">
                      <button className="fun-join" {...sound('open')} onClick={() => onOpen(g.id)}>
                        <img className="fun-badge" src={`/fun/badge-${g.kind}.webp`} alt="" />
                        <span className="fun-name">Παίζεται τώρα: {FUN_WORDS[g.kind].title}</span>
                        <span className="fun-faces">{users.filter(u => g.playerIds.includes(u.id)).map(u => (
                          <span key={u.id} className="fun-face"><SmartIcon size={36} value={u.avatar || '👧'} /></span>))}</span>
                      </button>
                      <button className="fun-round" aria-label="Σταμάτα το παιχνίδι" {...sound('select')} onClick={() => setStopping(g.id)}>✕</button>
                    </div>
                  )))}
                </div>
              )}
              <div className="fun-grid" {...help('fun.menu')}>
                {kinds.map(k => (
                  <button key={k} className="fun-tile" {...sound('open')} onClick={() => setKind(k)}>
                    <img className="fun-badge" src={`/fun/badge-${k}.webp`} alt="" />
                    <span className="fun-name">{FUN_WORDS[k].title}</span>
                    <span className="fun-blurb">{FUN_WORDS[k].blurb}</span>
                  </button>
                ))}
                <button className="fun-tile" {...sound('open')} onClick={onGroupGame}>
                  <img className="fun-badge" src="/fun/badge-group.webp" alt="" />
                  <span className="fun-name">Παιχνίδι παρέας</span>
                  <span className="fun-blurb">Ερωτήσεις με τη σειρά, για αστέρια.</span>
                </button>
              </div>
            </div>
          )}
        </motion.div>
        <style>{`
          .fun-overlay { position: fixed; inset: 0; z-index: var(--z-modal); display: flex; align-items: center; justify-content: center;
            padding: clamp(0.5rem, 2dvh, 1rem); background: rgba(0,0,0,0.85); backdrop-filter: blur(10px); }
          .fun-card { width: 100%; max-width: 820px; max-height: 100%; display: flex; flex-direction: column; box-sizing: border-box;
            gap: clamp(0.6rem, 2.5dvh, 1.5rem); padding: clamp(0.8rem, 3dvh, 2rem); border-radius: 2rem; color: white;
            background: linear-gradient(135deg, #2a2a4a 0%, #1a1a3a 100%); border: 2px solid rgba(255,255,255,0.1); }
          .fun-head { display: flex; align-items: center; gap: 0.75rem; }
          .fun-head h2 { flex: 1; margin: 0; font-size: clamp(1.3rem, 4dvh, 1.8rem); }
          .fun-round { display: grid; place-items: center; padding: 0; width: 48px; height: 48px; flex: none; border: none; border-radius: 50%; font-size: 1.3rem; color: white;
            background: rgba(255,255,255,0.12); cursor: pointer; }
          .fun-scroll { overflow-y: auto; min-height: 0; display: flex; flex-direction: column; gap: 1rem; }
          .fun-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(150px, 45%), 1fr)); gap: 0.8rem; }
          .fun-tile, .fun-join { display: flex; align-items: center; border: 2px solid rgba(255,255,255,0.12); border-radius: 1.3rem;
            background: rgba(255,255,255,0.07); color: white; cursor: pointer; font: inherit; }
          .fun-tile { flex-direction: column; gap: 0.3rem; padding: clamp(0.6rem, 2dvh, 1.1rem) 0.6rem; }
          .fun-running { display: flex; flex-direction: column; gap: 0.5rem; }
          .fun-row { display: flex; align-items: center; gap: 0.5rem; }
          .fun-join { flex: 1; min-width: 0; gap: 0.8rem; padding: 0.6rem 1rem; border-color: gold; background: rgba(255,215,0,0.12); text-align: left; }
          .fun-join .fun-name { flex: 1; }
          .fun-badge { width: clamp(56px, 15dvh, 104px); aspect-ratio: 1; }
          .fun-badge.small, .fun-join .fun-badge { width: 48px; vertical-align: middle; }
          .fun-name { font-weight: 700; font-size: 1.05rem; }
          .fun-blurb { font-size: 0.85rem; color: #b8b8d8; text-align: center; }
          .fun-faces { display: flex; gap: 0.3rem; }
          .fun-face { width: 36px; height: 36px; display: grid; place-items: center; font-size: 1.6rem; }
          .fun-field { display: flex; flex-wrap: wrap; justify-content: center; gap: 0.8rem; }
          .fun-kid, .fun-level { min-height: 48px; border: 2px solid transparent; border-radius: 1.3rem; cursor: pointer; font: inherit;
            color: white; background: rgba(255,255,255,0.07); }
          .fun-kid { width: 110px; padding: 0.7rem 0.4rem; display: flex; flex-direction: column; align-items: center; gap: 0.3rem; font-size: 1rem; }
          .fun-kid .fun-face { width: 56px; height: 56px; }
          .fun-level { padding: 0.5rem 1.4rem; font-size: 1.05rem; font-weight: 600; }
          .fun-kid.on, .fun-level.on { border-color: gold; background: rgba(255,215,0,0.16); }
          .fun-refusal { text-align: center; font-weight: 600; color: #ff6b6b; }
          .fun-start { align-self: center; min-height: 52px; padding: 0.7rem 2.6rem; border: none; border-radius: 2rem; cursor: pointer;
            font: inherit; font-size: 1.25rem; font-weight: 700; color: #1a1a3a; background: linear-gradient(to right, #ffcc33, #ffb300); }
          .fun-start:disabled { opacity: 0.5; filter: grayscale(1); cursor: not-allowed; }
        `}</style>
      </motion.div>
    </HelpScreen>
  );
};

const Setup: React.FC<{ kind: FunKind; users: User[]; onStarted: (gameId: string) => void }> = ({ kind, users, onStarted }) => {
  const { min, max } = FUN_RULES[kind].players;
  const [playerIds, setPlayerIds] = useState(() => users.slice(0, max).map(u => u.id));
  const [level, setLevel] = useState<FunLevel>(1);
  const [starting, setStarting] = useState(false);
  const [refused, setRefused] = useState(false);
  const toggle = (id: string) => setPlayerIds(ids => (ids.includes(id) ? ids.filter(p => p !== id) : [...ids, id]));
  const start = async () => {
    setStarting(true);
    setRefused(false);
    try {
      onStarted((await api.startFunGame(kind, playerIds, level)).id);
    } catch (err) {
      console.error('Could not start the game:', err);
      sfx('nope');
      setRefused(true);
      setStarting(false);
    }
  };
  return (
    <HelpScreen tour={funSetupTour()}>
      <div className="fun-scroll">
        <div className="fun-field" {...help('fun.players')}>
          {users.map(u => (
            <button key={u.id} className={`fun-kid ${playerIds.includes(u.id) ? 'on' : ''}`} aria-pressed={playerIds.includes(u.id)}
              {...sound(playerIds.includes(u.id) ? 'unselect' : 'select')} onClick={() => toggle(u.id)}>
              <span className="fun-face"><SmartIcon size={56} value={u.avatar || '👧'} /></span>{u.name}
            </button>
          ))}
        </div>
        <div className="fun-field" {...help('fun.level')}>
          {LEVELS.map(l => (
            <button key={l.level} className={`fun-level ${level === l.level ? 'on' : ''}`} aria-pressed={level === l.level}
              {...sound('select')} onClick={() => setLevel(l.level)}>{l.label}</button>
          ))}
        </div>
        {refused && <div className="fun-refusal" role="alert">Κάτι πήγε στραβά. Δοκίμασε ξανά.</div>}
        <button className="fun-start" {...help('fun.start')} {...sound('open')} onClick={start}
          disabled={starting || playerIds.length < min || playerIds.length > max}>
          {playerIds.length < min && min > 1 ? `Θέλει ${min} παιδιά` : '🎮 Πάμε!'}
        </button>
      </div>
    </HelpScreen>
  );
};
