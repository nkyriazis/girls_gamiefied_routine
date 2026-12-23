import React, { useCallback, useState } from 'react';
import { motion } from 'framer-motion';
import type { FunGame, FunGameOfKind, FunKind } from '@shared/fun/types';
import type { User } from '@shared/types';
import { api } from '../../api';
import { useGame } from '../../context/GameContext';
import { help } from '../../help/anchors';
import { HelpScreen } from '../../help/HelpProvider';
import { sfx, sound } from '../../sound/sfx';
import { SmartIcon } from '../SmartIcon';
import type { FunBoard } from './board';
import { FUN_BOARDS } from './boards';
import { deliveryOf } from './delivery';
import { funGameTour } from './FunGames.help';
import { FUN_WORDS } from './words';

/** The game's board for how it reaches this screen. A board's props follow its kind, which the switch on `kind` can't carry across */
const Board: React.FC<{ game: FunGame; players: User[]; mine: string | null; move: (id: string, m: unknown) => Promise<boolean> }> = ({ game, players, mine, move }) => {
  const d = deliveryOf(players, mine);
  const boards = FUN_BOARDS[game.kind] as unknown as FunBoard<FunKind>;
  const common = { game: game as FunGameOfKind<FunKind>, players, move };
  return d.kind === 'shared' ? <boards.shared {...common} kids={d.kids} /> : <boards.own {...common} kid={d.kid} others={d.others} />;
};
const headline = (game: FunGame, players: User[]) =>
  (FUN_WORDS[game.kind].headline as (state: FunGame['state'], players: User[]) => string)(game.state, players);

/**
 * A fun game on this screen: who plays here, the game's board, and its end. Other screens show the same game from
 * the 🎲 menu; ✕ leaves it here and it stays there until it ends or nobody touches it.
 */
export const FunGameScreen: React.FC<{ game: FunGame; onClose: () => void }> = ({ game, onClose }) => {
  const { users } = useGame();
  const players = game.playerIds.flatMap(id => users.find(u => u.id === id) ?? []);
  // Everyone until a kid says this screen is hers
  const [mine, setMine] = useState<string | null>(null);
  const delivery = deliveryOf(players, mine);
  const [failed, setFailed] = useState(false);
  const { id } = game;
  const move = useCallback(async (userId: string, m: unknown) => {
    try {
      const { played } = await api.moveFunGame(id, userId, m);
      setFailed(false);
      return played;
    } catch (err) {
      console.error('The move was not sent:', err);
      sfx('nope');
      setFailed(true);
      return false;
    }
  }, [id]);
  const again = () => { api.restartFunGame(id).then(() => setFailed(false), () => { sfx('nope'); setFailed(true); }); };
  const finish = () => {
    onClose();
    api.closeFunGame(id).catch(err => console.error('Could not close the game:', err));
  };

  return (
    <HelpScreen tour={funGameTour(game.kind)}>
      <motion.div className="fun-screen" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
        <div className="fun-bar">
          <h2><img src={`/fun/badge-${game.kind}.webp`} alt="" /> <span>{FUN_WORDS[game.kind].title}</span></h2>
          {players.length > 1 && (
            <div className="fun-here" {...help('fun.here')}>
              <span className="fun-here-label">Εδώ παίζει:</span>
              <button className={delivery.kind === 'shared' ? 'on' : ''} aria-pressed={delivery.kind === 'shared'} {...sound('select')} onClick={() => setMine(null)}>Όλα</button>
              {players.map(p => (
                <button key={p.id} aria-label={p.name} aria-pressed={delivery.kind === 'own' && delivery.kid.id === p.id} className={delivery.kind === 'own' && delivery.kid.id === p.id ? 'on' : ''}
                  {...sound('select')} onClick={() => setMine(p.id)}><SmartIcon size={42} value={p.avatar || '👧'} /></button>
              ))}
            </div>
          )}
          <button className="fun-exit" aria-label="Κλείσιμο" {...help('fun.exit')} {...sound('close')} onClick={game.completedAt ? finish : onClose}>✕</button>
        </div>
        {failed && <div className="fun-failed" role="alert">Κάτι πήγε στραβά. Δοκίμασε ξανά.</div>}
        <div className="fun-board" {...help('fun.board')}><Board game={game} players={players} mine={mine} move={move} /></div>
        {game.completedAt && (
          <motion.div className="fun-end" initial={{ y: 60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.8 }}>
            <strong>{headline(game, players)}</strong>
            <button {...help('fun.again')} {...sound('open')} onClick={again}>🔄 Πάλι!</button>
            <button className="quiet" {...sound('close')} onClick={finish}>Κλείσιμο</button>
          </motion.div>
        )}
        <style>{`
          .fun-screen { position: fixed; inset: 0; z-index: var(--z-player); display: flex; flex-direction: column; color: white;
            background: radial-gradient(circle at 50% 30%, #34346a 0%, #16162f 100%); user-select: none; -webkit-user-select: none; }
          .fun-bar { display: flex; align-items: center; gap: 0.6rem; padding: 0.4rem 0.7rem 0.4rem 66px; flex: none; }
          /* The owl sits in the bar here, not in the corner: a board uses every corner, and a phone has none
             to spare. A routine or alarm over the game has the corner back */
          body:has(.fun-screen):not(:has(.routine-slot)) .help-anchor.floating { top: 8px; left: 10px; bottom: auto; right: auto; }
          body:has(.fun-screen):not(:has(.routine-slot)) .help-anchor.floating .help-btn { width: 44px; height: 44px; min-width: 0; min-height: 0; padding: 0; }
          body:has(.fun-screen):not(:has(.routine-slot)) .help-anchor.floating .help-offer { display: none; }
          body:has(.fun-screen):not(:has(.routine-slot)) .help-anchor.floating .help-btn-owl { font-size: 1.5rem; }
          .fun-bar h2 { margin: 0; flex: 1; font-size: clamp(1rem, 3dvh, 1.5rem); white-space: nowrap; }
          .fun-bar h2 img { width: 44px; height: 44px; vertical-align: middle; }
          .fun-here { display: flex; align-items: center; gap: 0.4rem; }
          .fun-here button { width: 48px; height: 48px; display: grid; place-items: center; padding: 0; overflow: hidden; border-radius: 50%;
            border: 3px solid transparent; background: rgba(255,255,255,0.1); color: white; font: inherit; font-size: 0.85rem; font-weight: 700; cursor: pointer; }
          .fun-here button.on { border-color: gold; background: rgba(255,215,0,0.2); }
          .fun-here-label { font-size: 0.9rem; color: #b8b8d8; }
          .fun-exit { display: grid; place-items: center; padding: 0; width: 48px; height: 48px; flex: none; border: none; border-radius: 50%; font-size: 1.3rem; color: white;
            background: rgba(255,255,255,0.12); cursor: pointer; }
          .fun-board { flex: 1; min-height: 0; container-type: size; position: relative; }
          .fun-failed { flex: none; text-align: center; font-weight: 600; color: #ff8a8a; }
          .fun-end { flex: none; display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 0.6rem 1.2rem; padding: 0.6rem 1rem;
            background: rgba(0,0,0,0.45); }
          .fun-end strong { font-size: clamp(1.1rem, 3.5dvh, 1.6rem); }
          .fun-end button { min-height: 48px; padding: 0.4rem 1.6rem; border: none; border-radius: 2rem; cursor: pointer; font: inherit; font-size: 1.1rem;
            font-weight: 700; color: #1a1a3a; background: linear-gradient(to right, #ffcc33, #ffb300); }
          .fun-end button.quiet { color: white; background: rgba(255,255,255,0.15); }
          @media (max-width: 600px) { .fun-bar h2 span, .fun-here-label { display: none; } }
        `}</style>
      </motion.div>
    </HelpScreen>
  );
};
