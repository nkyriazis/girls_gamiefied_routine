import React, { useState } from 'react';
import { motion } from 'framer-motion';
import type { Reward, User } from '@shared/types';
import { SmartIcon } from '../SmartIcon';
import { api, ApiError } from '../../api';
import { sfx, sound } from '../../sound/sfx';
import { useTouchDevice } from '../../hooks/useTouchDevice';
import { useGame } from '../../context/GameContext';
import { help } from '../../help/anchors';

export interface Bought { reward: Reward; cost: number }

// The rewards a kid can buy on her own screen: each card asks first, inside itself, since a kid can't undo
// a purchase (only a parent can). `actions` are the buttons beside the heading (the store's).
export const Rewards: React.FC<{
  user: User;
  refuse: (text: string) => void;
  onBought: (bought: Bought) => void;
  actions: React.ReactNode;
}> = ({ user, refuse, onBought, actions }) => {
  const { rewards } = useGame();
  const isTouchDevice = useTouchDevice();
  const [purchasingId, setPurchasingId] = useState<string | null>(null);
  // A purchase asks first, inside the reward's own card: a kid can't undo it (only a parent can)
  const [askingId, setAskingId] = useState<string | null>(null);
  // Stars promised in her pending gifts stay hers but can't be spent: the server says what is available
  const availableBalance = user.available;

  const handleBuy = async (reward: Reward) => {
    if (availableBalance < reward.cost) return refuse('Δεν έχεις αρκετά διαθέσιμα αστέρια');

    setPurchasingId(reward.id);

    try {
      await api.spendStars(user.id, reward.id);

      // Show purchase animation
      onBought({ reward, cost: reward.cost });
      sfx('spend');
    } catch (err) {
      console.error(err);
      refuse(err instanceof ApiError && err.status === 400 ? 'Δεν έχεις αρκετά διαθέσιμα αστέρια' : 'Κάτι πήγε στραβά. Δοκίμασε ξανά.');
    } finally {
      setPurchasingId(null);
    }
  };

  return (
    <div className="rewards-section">
      <div className="rewards-header">
        <h3>Εξαργύρωση</h3>
        <div className="header-buttons">{actions}</div>
      </div>
      <div className="rewards-grid" {...help('store.rewards')}>
        {rewards.map(reward => {
          const canAfford = availableBalance >= reward.cost;
          const isPurchasing = purchasingId === reward.id;
          const isAsking = askingId === reward.id && canAfford && !isPurchasing;
          const tappable = canAfford && !isPurchasing && !isAsking;
          return (
            <motion.div
              key={reward.id}
              className={`reward-item ${!canAfford ? 'disabled' : ''} ${isPurchasing ? 'purchasing' : ''} ${isAsking ? 'asking' : ''}`}
              {...sound(isAsking ? 'none' : tappable ? 'select' : 'nope')}
              onClick={() => tappable && setAskingId(reward.id)}
              whileHover={!isTouchDevice && tappable ? { scale: 1.05 } : {}}
              whileTap={tappable ? { scale: 0.95 } : {}}
              animate={isPurchasing ? {
                scale: [1, 1.1, 0.9, 1],
                rotate: [0, -5, 5, 0]
              } : {}}
              transition={{ duration: 0.3 }}
            >
              {isAsking ? (
                <div className="buy-ask" role="dialog" aria-label={`Να πάρεις «${reward.title}»;`}>
                  <p className="buy-ask-text">Να πάρεις «{reward.title}» για ⭐ {reward.cost};</p>
                  <div className="buy-ask-buttons">
                    {/* handleBuy plays 'spend' (or 'nope' if the server refuses) */}
                    <button className="buy-ask-btn buy-ask-yes" {...sound('none')}
                      onClick={e => { e.stopPropagation(); setAskingId(null); void handleBuy(reward); }}>Ναι</button>
                    <button className="buy-ask-btn buy-ask-no" {...sound('unselect')}
                      onClick={e => { e.stopPropagation(); setAskingId(null); }}>Όχι</button>
                  </div>
                </div>
              ) : (
                <>
                  <motion.div
                    className="reward-icon"
                    animate={isPurchasing ? {
                      scale: [1, 1.3, 1],
                      rotate: [0, 360]
                    } : {}}
                    transition={{ duration: 0.5 }}
                  >
                    <SmartIcon value={reward.icon} />
                  </motion.div>
                  <div className="reward-info">
                    <span className="reward-title">{reward.title}</span>
                    <span className="reward-cost">⭐ {reward.cost}</span>
                  </div>
                </>
              )}
            </motion.div>
          );
        })}
      </div>

      <style>{`
        .rewards-section {
          flex: 1;
          display: flex;
          flex-direction: column;
          gap: 1rem;
          overflow: hidden;
        }

        .rewards-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
        }

        .rewards-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
          gap: 1rem;
          overflow-y: auto;
          padding: 0.5rem;
          flex: 1;
          min-height: 0;
          align-content: start;
        }

        .reward-item {
          background: rgba(255,255,255,0.05);
          border-radius: 1rem;
          padding: 1rem;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 0.5rem;
          cursor: pointer;
          transition: all 0.2s;
          border: 1px solid transparent;
          -webkit-tap-highlight-color: transparent;
          touch-action: manipulation;
          user-select: none;
          min-height: 140px;
        }

        @media (hover: hover) and (pointer: fine) {
          .reward-item:hover:not(.disabled):not(.purchasing) {
            background: rgba(255,255,255,0.1);
          }
        }

        .reward-item.purchasing {
          background: rgba(255,215,0,0.2);
          border-color: gold;
          pointer-events: none;
        }

        .reward-item.disabled {
          opacity: 0.5;
          cursor: not-allowed;
          filter: grayscale(1);
        }

        .reward-icon {
          font-size: 2.5rem;
        }

        /* The question before a purchase, in the reward's card: two buttons a finger can hit
           (48 px), side by side (one over the other only in a card too narrow for both), so the
           card stays about its own height and fits the grid's visible rows down to 800x480 */
        .reward-item.asking {
          background: rgba(255,215,0,0.12);
          border-color: rgba(255,215,0,0.6);
          padding: 0.6rem;
          cursor: default;
          justify-content: center;
        }
        .buy-ask {
          display: flex;
          flex-direction: column;
          align-items: stretch;
          gap: 0.5rem;
          width: 100%;
          text-align: center;
        }
        .buy-ask-text {
          margin: 0;
          font-size: 0.85rem;
          font-weight: 700;
          overflow-wrap: anywhere;
        }
        .buy-ask-buttons {
          display: flex;
          flex-wrap: wrap;
          gap: 0.4rem;
        }
        .buy-ask-btn {
          flex: 1 1 3rem;
          min-height: 48px;
          padding: 0.4rem 0.5rem;
          border: none;
          border-radius: 0.8rem;
          font-size: 1rem;
          font-weight: 800;
          cursor: pointer;
          -webkit-tap-highlight-color: transparent;
          touch-action: manipulation;
        }
        .buy-ask-yes {
          background: transparent;
          color: white;
          border: 2px solid rgba(255,255,255,0.7);
        }
        /* «Όχι» keeps her stars: the bright one, as in the routine's question */
        .buy-ask-no {
          background: gold;
          color: #1a1a2e;
        }

        .reward-info {
          display: flex;
          flex-direction: column;
          align-items: center;
          text-align: center;
        }

        .reward-title {
          font-size: 0.9rem;
          font-weight: 600;
        }

        .reward-cost {
          color: gold;
          font-weight: bold;
        }

        @media (max-width: 768px) {
          .rewards-grid {
            grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
            gap: 0.75rem;
          }
          .rewards-header {
            flex-direction: column;
            align-items: flex-start !important;
            gap: 0.5rem;
          }
        }
      `}</style>
    </div>
  );
};

// What she just bought, over her screen for a moment
export const PurchaseCelebration: React.FC<{ bought: Bought }> = ({ bought }) => (
  <motion.div
    className="purchase-celebration"
    initial={{ opacity: 0, scale: 0.5, y: 50 }}
    animate={{ opacity: 1, scale: 1, y: 0 }}
    exit={{ opacity: 0, scale: 1.5, y: -100 }}
    transition={{ duration: 0.5 }}
  >
    <motion.div
      className="celebration-icon"
      animate={{
        rotate: [0, -10, 10, -10, 10, 0],
        scale: [1, 1.2, 1, 1.2, 1]
      }}
      transition={{ duration: 0.5 }}
    >
      <SmartIcon value={bought.reward.icon} />
    </motion.div>
    <div className="celebration-text">
      {bought.reward.title}
    </div>
    <div className="celebration-cost">
      -⭐ {bought.cost}
    </div>

    <style>{`
      .purchase-celebration {
        position: absolute;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        z-index: calc(var(--z-modal) + 10);
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 1rem;
        background: rgba(0,0,0,0.9);
        padding: 3rem;
        border-radius: 2rem;
        border: 3px solid gold;
        box-shadow: 0 0 50px rgba(255,215,0,0.5);
      }

      .celebration-icon {
        font-size: 6rem;
        filter: drop-shadow(0 0 20px gold);
      }

      .celebration-text {
        font-size: 2rem;
        font-weight: bold;
        color: white;
        text-shadow: 0 0 10px rgba(255,215,0,0.5);
      }

      .celebration-cost {
        font-size: 1.5rem;
        color: gold;
        font-weight: bold;
      }
    `}</style>
  </motion.div>
);
