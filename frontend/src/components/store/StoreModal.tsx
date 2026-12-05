import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { User } from '@shared/types';
import { sfx, sound } from '../../sound/sfx';
import { useGame } from '../../context/GameContext';
import { UserExercises } from '../UserExercises';
import { help } from '../../help/anchors';
import { HelpScreen } from '../../help/HelpProvider';
import { storeTour } from './StoreModal.help';
import { PurchaseCelebration, Rewards, type Bought } from './Rewards';
import { GiftForm } from './GiftForm';
import { KidHistory } from './KidHistory';
import { kidHistory } from './kidHistory';
import { KidLessons } from './KidLessons';
import { examLessons, myLessons } from '../exams';

// A kid's own screen, opened from her picture: her stars, her exercises beside the rewards, and three popups,
// her lessons, the gift form and her history. Each part is its own file here, with its owl beside it.
export const StoreModal: React.FC<{ user: User; onClose: () => void }> = ({ user, onClose }) => {
  // Earning stars sits next to spending them: her exercises of the day and «Κι άλλο πρόβλημα»
  const { exerciseAssignments, config, lessons: library, lessonRuns, users, purchases, gifts, rewards } = useGame();
  // Lessons of her class in the library (an exam only comes with one): the «📖 Μαθήματα» button, and the owl's
  // edition that explains it (#165)
  const hasLessons = myLessons(user, library).length > 0 || examLessons(user, library, lessonRuns).length > 0;
  const canEarn = exerciseAssignments.some(a => a.userId === user.id) || (!!user.grade && (config.settings.extraProblemsPerDay ?? 10) > 0);
  // A revision card among hers: the tour's edition that explains its pill
  const revision = exerciseAssignments.some(a => a.userId === user.id && a.revision && !a.extra);
  // An extra problem she left with ✕: the edition that explains its card (#67)
  const extra = exerciseAssignments.some(a => a.userId === user.id && a.extra && a.status === 'pending');
  // A retry of an item shown worked among hers: the edition that explains its pill (#136)
  const retry = exerciseAssignments.some(a => a.userId === user.id && a.retryOf && !a.extra);
  const [justPurchased, setJustPurchased] = useState<Bought | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [showGift, setShowGift] = useState(false);
  const [showLessons, setShowLessons] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  // Stars promised in her pending gifts stay hers but can't be spent: the server says what is available
  const availableBalance = user.available;
  // The «📋» button shows when her history lists something: it counts exactly its rows (#47)
  const hasHistory = kidHistory(user.id, { purchases, gifts, rewards, users }).length > 0;

  // The other kids, whom she can give stars
  const otherUsers = users.filter(u => u.id !== user.id);

  // A purchase or gift the server refused (a gift made on another screen took the stars first, say).
  // It shows where she is looking: under the balance, or in the gift form or her history
  // while one is open. Never a browser alert().
  const refuse = (text: string) => {
    sfx('nope');
    setRefusal(text);
    setTimeout(() => setRefusal(current => current === text ? null : current), 3500);
  };

  const bought = (b: Bought) => {
    setJustPurchased(b);
    setTimeout(() => setJustPurchased(null), 2000);
  };

  return (
    <HelpScreen tour={storeTour(user.id, revision, extra, retry, hasLessons)}>
      <motion.div
        className="store-overlay"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        {...sound('close')}
        onClick={onClose}
      >
        <AnimatePresence>
          {justPurchased && <PurchaseCelebration bought={justPurchased} />}
        </AnimatePresence>

        <motion.div
          className={`store-card ${canEarn ? 'with-earn' : ''}`}
          initial={{ scale: 0.8, y: 50 }}
          animate={{ scale: 1, y: 0 }}
          onClick={e => e.stopPropagation()}
        >
          <div className="store-header">
            <h2>{user.name}</h2>
            <div className="balance-section">
              <motion.div
                className="user-balance"
                {...help('store.balance')}
                key={user.stars}
                initial={{ scale: 1 }}
                animate={{ scale: [1, 1.3, 1] }}
                transition={{ duration: 0.3 }}
              >
                ⭐ {user.stars}
              </motion.div>
              {availableBalance < user.stars && (
                <div className="pending-balance-hint">
                  (Διαθέσιμα: ⭐ {availableBalance})
                </div>
              )}
              <AnimatePresence>
                {refusal && !showGift && !showHistory && (
                  <motion.div className="store-refusal" role="alert"
                    initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0, x: [0, -8, 8, -5, 5, 0] }} exit={{ opacity: 0 }}>
                    {refusal}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          <div className={`store-content ${canEarn ? 'with-earn' : ''}`}>
            {canEarn && (
              <div className="earn-section" {...help('store.earn')}>
                <h3>✏️ Ασκήσεις</h3>
                <UserExercises user={user} />
              </div>
            )}
            <Rewards user={user} refuse={refuse} onBought={bought} actions={<>
              {hasLessons && (
                <button
                  className="lessons-btn"
                  {...help('store.lessons')}
                  {...sound('open')}
                  onClick={() => setShowLessons(true)}
                >
                  📖 Μαθήματα
                </button>
              )}
              {otherUsers.length > 0 && (
                <button
                  className="gift-btn"
                  {...help('store.gift')}
                  {...sound('open')}
                  onClick={() => setShowGift(true)}
                >
                  🎁 Δώρο αστεριών
                </button>
              )}
              {hasHistory && (
                <button
                  className="history-btn"
                  {...help('store.history')}
                  {...sound(showHistory ? 'close' : 'open')}
                  onClick={() => setShowHistory(!showHistory)}
                >
                  📋 Ιστορικό
                </button>
              )}
            </>} />
          </div>

          <button className="close-btn" onClick={onClose} {...help('store.close')} {...sound('close')}>Κλείσιμο</button>
        </motion.div>

        <AnimatePresence>
          {showHistory && (
            <KidHistory user={user} refusal={refusal} refuse={refuse} onClose={() => setShowHistory(false)} />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {showLessons && <KidLessons user={user} onClose={() => setShowLessons(false)} />}
        </AnimatePresence>

        <AnimatePresence>
          {showGift && (
            <GiftForm user={user} others={otherUsers} refusal={refusal} refuse={refuse} onClose={() => setShowGift(false)} />
          )}
        </AnimatePresence>
      </motion.div>

      <style>{`
        .store-overlay {
          position: fixed;
          top: 0;
          left: 0;
          width: 100%;
          height: 100%;
          background: rgba(0,0,0,0.8);
          z-index: var(--z-modal);
          display: flex;
          align-items: center;
          justify-content: center;
          backdrop-filter: blur(5px);
        }

        .store-card {
          background: #2a2a4a;
          width: 90%;
          max-width: 800px;
          border-radius: 2rem;
          padding: 2rem;
          border: 2px solid rgba(255,255,255,0.1);
          box-shadow: 0 20px 50px rgba(0,0,0,0.5);
          display: flex;
          flex-direction: column;
          gap: 1.5rem;
          max-height: 90vh;
          overflow: hidden;
        }

        .store-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          border-bottom: 1px solid rgba(255,255,255,0.1);
          padding-bottom: 1rem;
        }

        .store-header h2 {
          margin: 0;
          font-size: 1.5rem;
        }

        .user-balance {
          font-size: 1.5rem;
          font-weight: bold;
          color: gold;
          background: rgba(255,215,0,0.1);
          padding: 0.5rem 1rem;
          border-radius: 1rem;
        }

        .store-content {
          display: flex;
          flex-direction: column;
          overflow: hidden;
          flex: 1;
        }

        /* Earning next to buying: side by side in landscape, stacked (and scrolling) otherwise */
        .store-content.with-earn { overflow-y: auto; gap: 1.5rem; }
        .store-content.with-earn .rewards-section { flex: none; overflow: visible; }
        .earn-section { display: flex; flex-direction: column; gap: 0.75rem; }
        .earn-section h3 { margin: 0; }
        @media (min-width: 900px) and (orientation: landscape) {
          .store-card.with-earn { max-width: 1150px; }
          .store-content.with-earn { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr); overflow: hidden; }
          .store-content.with-earn .earn-section, .store-content.with-earn .rewards-section { min-height: 0; overflow-y: auto; padding-right: 0.3rem; }
        }

        .history-btn {
          background: rgba(255,255,255,0.1);
          border: 1px solid rgba(255,255,255,0.2);
          color: white;
          padding: 0.75rem 1.25rem;
          border-radius: 0.5rem;
          font-size: 0.9rem;
          cursor: pointer;
          transition: all 0.2s;
          -webkit-tap-highlight-color: transparent;
          touch-action: manipulation;
          user-select: none;
        }

        @media (hover: hover) and (pointer: fine) {
          .history-btn:hover {
            background: rgba(255,255,255,0.2);
          }
        }

        /* Her lessons (#165): the lesson cards' teal */
        .lessons-btn {
          background: rgba(0, 180, 216, 0.18);
          border: 1px solid rgba(0, 180, 216, 0.6);
          color: white;
          padding: 0.75rem 1.25rem;
          border-radius: 0.5rem;
          font-size: 0.9rem;
          cursor: pointer;
          -webkit-tap-highlight-color: transparent;
          touch-action: manipulation;
          user-select: none;
        }

        /* The frame of the popups, her lessons, the gift form and her history (their own styles are beside them) */
        .store-popup-overlay {
          position: fixed;
          top: 0;
          left: 0;
          width: 100%;
          height: 100%;
          background: rgba(0,0,0,0.5);
          z-index: calc(var(--z-modal) + 10);
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .store-popup {
          background: #2a2a4a;
          width: 90%;
          max-width: 500px;
          max-height: 80vh;
          border-radius: 1.5rem;
          padding: 1.5rem;
          border: 2px solid rgba(255,255,255,0.1);
          box-shadow: 0 20px 50px rgba(0,0,0,0.5);
          display: flex;
          flex-direction: column;
          gap: 1rem;
          overflow: hidden;
        }

        .store-popup-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          border-bottom: 1px solid rgba(255,255,255,0.1);
          padding-bottom: 0.75rem;
        }

        .store-popup-header h3 {
          margin: 0;
        }

        .popup-close-btn {
          background: transparent;
          border: none;
          color: white;
          font-size: 1.5rem;
          cursor: pointer;
          padding: 0.25rem 0.5rem;
          line-height: 1;
          /* A finger's 44 px, like the −/+ and «Ακύρωση» in the same popups */
          min-width: 44px;
          min-height: 44px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          opacity: 0.7;
          transition: opacity 0.2s;
        }

        .popup-close-btn:hover {
          opacity: 1;
        }

        h3 {
          margin: 0;
          font-size: 1.1rem;
          opacity: 0.8;
          letter-spacing: 1px;
        }

        .close-btn {
          background: rgba(255,255,255,0.1);
          border: none;
          color: white;
          padding: 1rem;
          border-radius: 1rem;
          font-size: 1rem;
          cursor: pointer;
          transition: background 0.2s;
          -webkit-tap-highlight-color: transparent;
          touch-action: manipulation;
          user-select: none;
          min-height: 48px;
        }

        @media (hover: hover) and (pointer: fine) {
          .close-btn:hover {
            background: rgba(255,255,255,0.2);
          }
        }

        /* Balance section */
        .balance-section {
          display: flex;
          flex-direction: column;
          align-items: flex-end;
          gap: 0.25rem;
        }

        .pending-balance-hint {
          font-size: 0.75rem;
          color: #ff9f43;
          opacity: 0.9;
        }
        .store-refusal {
          font-size: 0.95rem;
          font-weight: 600;
          color: #ff6b6b;
          background: rgba(255,107,107,0.12);
          padding: 0.3rem 0.75rem;
          border-radius: 0.75rem;
        }

        /* Header buttons */
        .header-buttons {
          display: flex;
          gap: 0.5rem;
        }

        .gift-btn {
          background: linear-gradient(135deg, #a55eea, #8854d0);
          border: none;
          color: white;
          padding: 0.75rem 1.25rem;
          border-radius: 0.5rem;
          font-size: 0.9rem;
          cursor: pointer;
          transition: all 0.2s;
          -webkit-tap-highlight-color: transparent;
        }

        .gift-btn:hover {
          transform: scale(1.02);
          box-shadow: 0 4px 12px rgba(165, 94, 234, 0.4);
        }

        @media (max-width: 768px) {
          .store-card {
            width: 95%;
            padding: 1.5rem;
          }
          .store-popup {
            width: 95%;
            max-height: 85vh;
          }
          .header-buttons {
            flex-direction: column;
            gap: 0.25rem;
          }
        }
      `}</style>
    </HelpScreen>
  );
};
