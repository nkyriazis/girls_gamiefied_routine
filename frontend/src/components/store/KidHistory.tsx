import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { format } from 'date-fns';
import { el } from 'date-fns/locale';
import type { User } from '@shared/types';
import { SmartIcon } from '../SmartIcon';
import { api, ApiError } from '../../api';
import { sound } from '../../sound/sfx';
import { useGame } from '../../context/GameContext';
import { help } from '../../help/anchors';
import { HelpScreen } from '../../help/HelpProvider';
import { historyTour } from './KidHistory.help';
import { kidHistory, type HistoryRow } from './kidHistory';

// A kid's history, a popup over her own screen: her purchases and gifts, waiting for a parent and done
// (kidHistory.ts says which). One list under the header scrolls, so every row can be reached on a small
// screen. The popup's frame is the store's (StoreModal.tsx).
export const KidHistory: React.FC<{
  user: User;
  refusal: string | null;
  refuse: (text: string) => void;
  onClose: () => void;
}> = ({ user, refusal, refuse, onClose }) => {
  const { purchases, gifts, rewards, users } = useGame();
  const rows = kidHistory(user.id, { purchases, gifts, rewards, users });
  const waiting = rows.filter(r => r.waiting);
  const done = rows.filter(r => !r.waiting);

  const handleCancelGift = async (giftId: string) => {
    try {
      await api.cancelGift(giftId);
    } catch (err) {
      console.error(err);
      // 400: a parent decided on it meanwhile
      refuse(err instanceof ApiError && err.status === 400 ? 'Αυτό το δώρο αστεριών δεν ακυρώνεται πια.' : 'Κάτι πήγε στραβά. Δοκίμασε ξανά.');
    }
  };

  const row = ({ cancelGift, ...r }: HistoryRow) => (
    <div key={r.key} className={`history-row ${r.waiting ? 'waiting' : 'done'}`}>
      <div className="history-icon"><SmartIcon value={r.icon} /></div>
      <div className="history-info">
        <span className="history-title">{r.title}</span>
        <span className="history-date">{format(new Date(r.at), 'd MMM HH:mm', { locale: el })}</span>
      </div>
      {cancelGift ? (
        <button className="gift-cancel-btn" {...sound('unselect')} onClick={() => handleCancelGift(cancelGift)}>
          Ακύρωση
        </button>
      ) : (
        <div className="history-status">{r.waiting ? '⏳' : '✅'}</div>
      )}
    </div>
  );

  return (
    <motion.div
      className="store-popup-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      {...sound('close')}
      onClick={onClose}
    >
      <motion.div
        className="store-popup"
        initial={{ scale: 0.8, y: 50 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.8, y: 50 }}
        onClick={e => e.stopPropagation()}
        {...help('history.list')}
      >
        <HelpScreen tour={historyTour(user.id)}>
        <div className="store-popup-header">
          <h3>📋 Ιστορικό</h3>
          <button className="popup-close-btn" {...sound('close')} onClick={onClose}>✕</button>
        </div>

        <AnimatePresence>
          {refusal && (
            <motion.div className="store-refusal history-refusal" role="alert"
              initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0, x: [0, -8, 8, -5, 5, 0] }} exit={{ opacity: 0 }}>
              {refusal}
            </motion.div>
          )}
        </AnimatePresence>

        {rows.length === 0 ? (
          <div className="empty-state">Καμία αγορά ή δώρο αστεριών ακόμα.</div>
        ) : (
          <div className="history-scroll">
            {waiting.length > 0 && (
              <section>
                <h4>⏳ Περιμένουν γονιό</h4>
                <div className="history-list">{waiting.map(row)}</div>
              </section>
            )}
            {done.length > 0 && (
              <section>
                <h4>✅ Έγιναν</h4>
                <div className="history-list">{done.map(row)}</div>
              </section>
            )}
          </div>
        )}
        </HelpScreen>
      </motion.div>

      <style>{`
        .store-popup h4 {
          margin: 0 0 0.5rem;
          font-size: 0.9rem;
          opacity: 0.7;
          letter-spacing: 0.5px;
        }

        .empty-state {
          opacity: 0.5;
          font-style: italic;
          text-align: center;
          padding: 1rem;
        }

        /* One list scrolls under the header, the sections in it at their own height: never a list per
           section squeezed to share what is left (at 800x480 that left each one 0 px, #146) */
        .history-scroll {
          flex: 1;
          min-height: 0;
          overflow-y: auto;
          display: flex;
          flex-direction: column;
          gap: 1rem;
          padding-right: 0.25rem;
        }

        .history-list {
          display: flex;
          flex-direction: column;
          gap: 0.5rem;
        }

        .history-row {
          display: flex;
          align-items: center;
          gap: 0.8rem;
          background: rgba(255,255,255,0.05);
          padding: 0.6rem 0.8rem;
          border-radius: 0.8rem;
          flex: none;
        }

        .history-row.waiting {
          border-left: 3px solid #e67e22;
        }

        .history-row.done {
          border-left: 3px solid #2ecc71;
        }

        .history-icon {
          font-size: 1.5rem;
        }

        .history-info {
          flex: 1;
          min-width: 0;
          display: flex;
          flex-direction: column;
        }

        .history-title {
          font-weight: 600;
          font-size: 0.9rem;
          overflow-wrap: anywhere;
        }

        .history-date {
          font-size: 0.7rem;
          opacity: 0.5;
        }

        .history-status {
          font-size: 1.2rem;
        }

        .gift-cancel-btn {
          background: rgba(231, 76, 60, 0.8);
          border: none;
          color: white;
          min-height: 44px;
          padding: 0.5rem 0.75rem;
          border-radius: 0.5rem;
          font-size: 0.8rem;
          cursor: pointer;
          transition: all 0.2s;
        }

        .gift-cancel-btn:hover {
          background: #e74c3c;
        }

        .history-refusal {
          text-align: center;
          margin-bottom: 0.75rem;
        }
      `}</style>
    </motion.div>
  );
};
