import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { User } from '@shared/types';
import { api, ApiError } from '../../api';
import { sfx, sound } from '../../sound/sfx';
import { help } from '../../help/anchors';
import { HelpScreen } from '../../help/HelpProvider';
import { giftTour } from './GiftForm.help';

// The gift form, a popup over a kid's own screen: to which kid, how many of her available stars, send.
// The stars stay hers, promised, until a parent approves. The popup's frame is the store's (StoreModal.tsx).
export const GiftForm: React.FC<{
  user: User;
  others: User[];
  refusal: string | null;
  refuse: (text: string) => void;
  onClose: () => void;
}> = ({ user, others, refusal, refuse, onClose }) => {
  const availableBalance = user.available;
  const [amount, setAmount] = useState<number>(1);
  const [recipient, setRecipient] = useState<string>('');
  const [isSending, setIsSending] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSend = async () => {
    if (!recipient || amount <= 0 || amount > availableBalance) return;

    setIsSending(true);

    try {
      await api.createGift(user.id, recipient, amount);
      sfx('send');
      setSent(true);

      setTimeout(onClose, 2000);
    } catch (err) {
      console.error(err);
      refuse(err instanceof ApiError && err.status === 400 ? 'Δεν έχεις αρκετά διαθέσιμα αστέρια' : 'Κάτι πήγε στραβά. Δοκίμασε ξανά.');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <motion.div
      className="store-popup-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      {...sound('close')}
      onClick={() => !isSending && onClose()}
    >
      <motion.div
        className="store-popup gift-form"
        initial={{ scale: 0.8, y: 50 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.8, y: 50 }}
        onClick={e => e.stopPropagation()}
      >
        <HelpScreen tour={sent ? null : giftTour(user.id)}>
        {sent ? (
          <div className="gift-sent">
            <div className="success-icon">🎉</div>
            <p>Το δώρο αστεριών στάλθηκε!</p>
            <p className="success-hint">Περιμένει γονιό.</p>
          </div>
        ) : (
          <>
            <div className="store-popup-header">
              <h3>🎁 Δώρο αστεριών</h3>
              <button className="popup-close-btn" {...sound('close')} onClick={onClose}>✕</button>
            </div>

            <div className="gift-fields">
              <div className="form-field" {...help('gift.to')}>
                <label>Προς:</label>
                <select
                  value={recipient}
                  onChange={(e) => setRecipient(e.target.value)}
                >
                  <option value="">Επέλεξε παραλήπτη</option>
                  {others.map(u => (
                    <option key={u.id} value={u.id}>{u.name}</option>
                  ))}
                </select>
              </div>

              <div className="form-field">
                <label>Ποσό:</label>
                <div className="amount-input" {...help('gift.amount')}>
                  <button
                    className="amount-btn"
                    {...sound('unselect')}
                    onClick={() => setAmount(Math.max(1, amount - 1))}
                    disabled={amount <= 1}
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min="1"
                    max={availableBalance}
                    value={amount}
                    onChange={(e) => setAmount(Math.min(availableBalance, Math.max(1, parseInt(e.target.value) || 1)))}
                  />
                  <button
                    className="amount-btn"
                    {...sound('select')}
                    onClick={() => setAmount(Math.min(availableBalance, amount + 1))}
                    disabled={amount >= availableBalance}
                  >
                    +
                  </button>
                </div>
                <span className="available-hint">Διαθέσιμα: ⭐ {availableBalance}</span>
              </div>

              <AnimatePresence>
                {refusal && (
                  <motion.div className="store-refusal" role="alert"
                    initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0, x: [0, -8, 8, -5, 5, 0] }} exit={{ opacity: 0 }}>
                    {refusal}
                  </motion.div>
                )}
              </AnimatePresence>

              <button
                className="gift-send-btn"
                {...help('gift.send')}
                onClick={handleSend}
                disabled={!recipient || amount <= 0 || amount > availableBalance || isSending}
              >
                {isSending ? 'Αποστολή...' : `Στείλε ⭐ ${amount}`}
              </button>

              <p className="gift-hint">
                Τα αστέρια περιμένουν μέχρι να εγκρίνει το δώρο ένας γονιός.
              </p>
            </div>
          </>
        )}
        </HelpScreen>
      </motion.div>

      <style>{`
        /* The frame (.store-popup, StoreModal.tsx) is styled after this sheet: a narrower form wins by being more specific */
        .store-popup.gift-form {
          max-width: 400px;
        }

        /* Under the header the form scrolls, so the button and the hint can be reached at 800x480 too */
        .gift-fields {
          display: flex;
          flex-direction: column;
          gap: 1rem;
          min-height: 0;
          overflow-y: auto;
          /* The scroll box clips at its content edge: room under the button so it isn't cut at rest */
          padding-bottom: 0.25rem;
        }


        .gift-fields .store-refusal {
          text-align: center;
        }

        .form-field {
          display: flex;
          flex-direction: column;
          gap: 0.5rem;
        }

        .form-field label {
          font-size: 0.9rem;
          color: #aaa;
        }

        .form-field select {
          background: rgba(0, 0, 0, 0.3);
          border: 1px solid rgba(255, 255, 255, 0.2);
          border-radius: 0.5rem;
          color: white;
          padding: 0.75rem;
          font-size: 1rem;
          cursor: pointer;
        }

        .form-field select:focus {
          outline: none;
          border-color: #a55eea;
        }

        .amount-input {
          display: flex;
          align-items: center;
          gap: 0.5rem;
        }

        .amount-btn {
          background: rgba(255, 255, 255, 0.1);
          border: 1px solid rgba(255, 255, 255, 0.2);
          color: white;
          /* A finger's 44 px (CLAUDE.md), a circle */
          width: 44px;
          height: 44px;
          padding: 0;
          box-sizing: border-box;
          flex: none;
          border-radius: 50%;
          font-size: 1.25rem;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          transition: all 0.2s;
        }

        .amount-btn:hover:not(:disabled) {
          background: rgba(255, 255, 255, 0.2);
        }

        .amount-btn:disabled {
          opacity: 0.3;
          cursor: not-allowed;
        }

        .amount-input input {
          background: rgba(0, 0, 0, 0.3);
          border: 1px solid rgba(255, 255, 255, 0.2);
          border-radius: 0.5rem;
          color: white;
          padding: 0.75rem;
          font-size: 1.25rem;
          text-align: center;
          width: 80px;
        }

        .amount-input input:focus {
          outline: none;
          border-color: #a55eea;
        }

        .available-hint {
          font-size: 0.85rem;
          color: #888;
        }

        .gift-send-btn {
          background: linear-gradient(135deg, #a55eea, #8854d0);
          border: none;
          color: white;
          padding: 1rem;
          border-radius: 0.75rem;
          font-size: 1.1rem;
          font-weight: bold;
          cursor: pointer;
          transition: all 0.2s;
          margin-top: 0.5rem;
        }

        .gift-send-btn:hover:not(:disabled) {
          transform: scale(1.02);
          box-shadow: 0 4px 12px rgba(165, 94, 234, 0.4);
        }

        .gift-send-btn:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }

        .gift-hint {
          font-size: 0.85rem;
          color: #888;
          text-align: center;
          margin: 0;
        }

        .gift-sent {
          display: flex;
          flex-direction: column;
          align-items: center;
          padding: 2rem;
          gap: 1rem;
          text-align: center;
        }

        .success-icon {
          font-size: 4rem;
        }

        .gift-sent p {
          margin: 0;
          color: #ccc;
        }

        .success-hint {
          font-size: 0.85rem !important;
          color: #888 !important;
        }

        /* Short screens (800x480): tighter, last so it wins over the rules above, so the button shows whole without scrolling */
        @media (max-height: 520px) {
          .gift-fields { gap: 0.5rem; }
          .form-field { gap: 0.25rem; }
          .form-field select { padding: 0.5rem; }
          .amount-input input { padding: 0.5rem; }
          .gift-send-btn { padding: 0.6rem; margin-top: 0; }
        }
      `}</style>
    </motion.div>
  );
};
