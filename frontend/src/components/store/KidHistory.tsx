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

// A kid's history, a popup over her own screen: her purchases and gifts. The popup's frame is the store's
// (StoreModal.tsx).
export const KidHistory: React.FC<{
  user: User;
  refusal: string | null;
  refuse: (text: string) => void;
  onClose: () => void;
}> = ({ user, refusal, refuse, onClose }) => {
  const { purchases, gifts, rewards, users } = useGame();
  const myPurchases = purchases.filter((s) => s.userId === user.id);
  const waitingPurchases = myPurchases.filter(s => s.status === 'pending');
  const handedOver = myPurchases.filter(s => s.status === 'done');
  const giftsSent = gifts.filter(t => t.fromUserId === user.id && t.status === 'pending');
  const giftsReceived = gifts.filter(t => t.toUserId === user.id && t.status === 'pending');
  const hasHistory = waitingPurchases.length + handedOver.length
    + giftsSent.length + giftsReceived.length > 0;

  // Records name the kids and the reward by id
  const nameOf = (userId: string) => users.find(u => u.id === userId)?.name;
  const rewardOf = (rewardId: string) => rewards.find(r => r.id === rewardId);

  const handleCancelGift = async (giftId: string) => {
    try {
      await api.cancelGift(giftId);
    } catch (err) {
      console.error(err);
      // 400: a parent decided on it meanwhile
      refuse(err instanceof ApiError && err.status === 400 ? 'Αυτό το δώρο αστεριών δεν ακυρώνεται πια.' : 'Κάτι πήγε στραβά. Δοκίμασε ξανά.');
    }
  };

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

        {!hasHistory && (
          <div className="empty-state">Καμία αγορά ή δώρο αστεριών ακόμα.</div>
        )}

        {/* Gifts to her, waiting for a parent */}
        {giftsReceived.length > 0 && (
          <>
            <h4>🎁 Εισερχόμενες Μεταφορές (Αναμονή)</h4>
            <div className="pending-list">
              {giftsReceived.map(gift => (
                <div key={gift.id} className="pending-item gift-in">
                  <div className="pending-icon">🎁</div>
                  <div className="pending-info">
                    <span className="pending-title">⭐ {gift.amount} από {nameOf(gift.fromUserId) || 'άλλο παιδί'}</span>
                    <span className="pending-date">
                      {format(new Date(gift.createdAt), 'd MMM HH:mm', { locale: el })}
                    </span>
                  </div>
                  <div className="pending-status">⏳ Περιμένει γονιό</div>
                </div>
              ))}
            </div>
          </>
        )}

        {/* Gifts from her, waiting for a parent */}
        {giftsSent.length > 0 && (
          <>
            <h4 style={{ marginTop: '1rem' }}>📤 Εξερχόμενες Μεταφορές (Αναμονή)</h4>
            <div className="pending-list">
              {giftsSent.map(gift => (
                <div key={gift.id} className="pending-item gift-out">
                  <div className="pending-icon">📤</div>
                  <div className="pending-info">
                    <span className="pending-title">⭐ {gift.amount} προς {nameOf(gift.toUserId) || 'άλλο παιδί'}</span>
                    <span className="pending-date">
                      {format(new Date(gift.createdAt), 'd MMM HH:mm', { locale: el })}
                    </span>
                  </div>
                  <button
                    className="gift-cancel-btn"
                    {...sound('unselect')}
                    onClick={() => handleCancelGift(gift.id)}
                  >
                    Ακύρωση
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        {waitingPurchases.length > 0 && (
          <>
            <h4 style={{ marginTop: '1rem' }}>Εκκρεμείς Εξαργυρώσεις</h4>
            <div className="pending-list">
              {waitingPurchases.map(purchase => (
                <div key={purchase.id} className="pending-item">
                  <div className="pending-icon">
                    <SmartIcon value={rewardOf(purchase.rewardId)?.icon || '❓'} />
                  </div>
                  <div className="pending-info">
                    <span className="pending-title">{rewardOf(purchase.rewardId)?.title}</span>
                    <span className="pending-date">
                      {format(new Date(purchase.createdAt), 'd MMM HH:mm', { locale: el })}
                    </span>
                  </div>
                  <div className="pending-status">⏳</div>
                </div>
              ))}
            </div>
          </>
        )}

        {handedOver.length > 0 && (
          <>
            <h4 style={{ marginTop: '1.5rem' }}>Ιστορικό Εξαργυρώσεων</h4>
            <div className="pending-list history">
              {handedOver.slice(0, 10).map(purchase => (
                <div key={purchase.id} className="pending-item done">
                  <div className="pending-icon">
                    <SmartIcon value={rewardOf(purchase.rewardId)?.icon || '❓'} />
                  </div>
                  <div className="pending-info">
                    <span className="pending-title">{rewardOf(purchase.rewardId)?.title}</span>
                    <span className="pending-date">
                      {format(new Date(purchase.createdAt), 'd MMM HH:mm', { locale: el })}
                    </span>
                  </div>
                  <div className="pending-status">✅</div>
                </div>
              ))}
            </div>
          </>
        )}
        </HelpScreen>
      </motion.div>

      <style>{`
        .store-popup h4 {
          margin: 0;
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

        .pending-list {
          display: flex;
          flex-direction: column;
          gap: 0.5rem;
          overflow-y: auto;
          flex: 1;
          min-height: 0;
        }

        .pending-item {
          display: flex;
          align-items: center;
          gap: 0.8rem;
          background: rgba(255,255,255,0.05);
          padding: 0.8rem;
          border-radius: 0.8rem;
        }

        .pending-icon {
          font-size: 1.5rem;
        }

        .pending-info {
          flex: 1;
          display: flex;
          flex-direction: column;
        }

        .pending-title {
          font-weight: 600;
          font-size: 0.9rem;
        }

        .pending-date {
          font-size: 0.7rem;
          opacity: 0.5;
        }

        .pending-status {
          font-size: 1.2rem;
        }

        .pending-item.gift-in {
          border-left: 3px solid #2ecc71;
        }

        .pending-item.gift-out {
          border-left: 3px solid #e67e22;
        }

        .gift-cancel-btn {
          background: rgba(231, 76, 60, 0.8);
          border: none;
          color: white;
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
