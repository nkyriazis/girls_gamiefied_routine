import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { User } from '@shared/types';
import { api, ApiError } from '../../api';
import { sfx, sound } from '../../sound/sfx';
import { help } from '../../help/anchors';
import { HelpScreen } from '../../help/HelpProvider';
import { transferTour } from './GiftForm.help';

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
  const [transferAmount, setTransferAmount] = useState<number>(1);
  const [selectedRecipient, setSelectedRecipient] = useState<string>('');
  const [isTransferring, setIsTransferring] = useState(false);
  const [transferSuccess, setTransferSuccess] = useState(false);

  const handleTransfer = async () => {
    if (!selectedRecipient || transferAmount <= 0 || transferAmount > availableBalance) return;

    setIsTransferring(true);

    try {
      await api.createTransfer(user.id, selectedRecipient, transferAmount);
      sfx('send');
      setTransferSuccess(true);

      setTimeout(onClose, 2000);
    } catch (err) {
      console.error(err);
      refuse(err instanceof ApiError && err.status === 400 ? 'Δεν έχεις αρκετά διαθέσιμα αστέρια' : 'Κάτι πήγε στραβά. Δοκίμασε ξανά.');
    } finally {
      setIsTransferring(false);
    }
  };

  return (
    <motion.div
      className="activity-popup-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      {...sound('close')}
      onClick={() => !isTransferring && onClose()}
    >
      <motion.div
        className="activity-popup transfer-dialog"
        initial={{ scale: 0.8, y: 50 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.8, y: 50 }}
        onClick={e => e.stopPropagation()}
      >
        <HelpScreen tour={transferSuccess ? null : transferTour(user.id)}>
        {transferSuccess ? (
          <div className="transfer-success">
            <div className="success-icon">🎉</div>
            <p>Το αίτημα μεταφοράς στάλθηκε.</p>
            <p className="success-hint">Περιμένει γονιό.</p>
          </div>
        ) : (
          <>
            <div className="activity-popup-header">
              <h3>🎁 Δώσε Αστέρια</h3>
              <button className="popup-close-btn" {...sound('close')} onClick={onClose}>✕</button>
            </div>

            <div className="transfer-form">
              <div className="form-field" {...help('transfer.to')}>
                <label>Προς:</label>
                <select
                  value={selectedRecipient}
                  onChange={(e) => setSelectedRecipient(e.target.value)}
                >
                  <option value="">Επέλεξε παραλήπτη</option>
                  {others.map(u => (
                    <option key={u.id} value={u.id}>{u.name}</option>
                  ))}
                </select>
              </div>

              <div className="form-field">
                <label>Ποσό:</label>
                <div className="amount-input" {...help('transfer.amount')}>
                  <button
                    className="amount-btn"
                    {...sound('unselect')}
                    onClick={() => setTransferAmount(Math.max(1, transferAmount - 1))}
                    disabled={transferAmount <= 1}
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min="1"
                    max={availableBalance}
                    value={transferAmount}
                    onChange={(e) => setTransferAmount(Math.min(availableBalance, Math.max(1, parseInt(e.target.value) || 1)))}
                  />
                  <button
                    className="amount-btn"
                    {...sound('select')}
                    onClick={() => setTransferAmount(Math.min(availableBalance, transferAmount + 1))}
                    disabled={transferAmount >= availableBalance}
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
                className="send-transfer-btn"
                {...help('transfer.send')}
                onClick={handleTransfer}
                disabled={!selectedRecipient || transferAmount <= 0 || transferAmount > availableBalance || isTransferring}
              >
                {isTransferring ? 'Αποστολή...' : `Στείλε ⭐ ${transferAmount}`}
              </button>

              <p className="transfer-hint">
                Τα αστέρια θα δεσμευτούν μέχρι να εγκρίνει ο γονέας.
              </p>
            </div>
          </>
        )}
        </HelpScreen>
      </motion.div>

      <style>{`
        /* The frame (.activity-popup, StoreModal.tsx) is styled after this sheet: a narrower form wins by being more specific */
        .activity-popup.transfer-dialog {
          max-width: 400px;
        }

        .transfer-form {
          display: flex;
          flex-direction: column;
          gap: 1rem;
        }

        .transfer-form .store-refusal {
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
          width: 40px;
          height: 40px;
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

        .send-transfer-btn {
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

        .send-transfer-btn:hover:not(:disabled) {
          transform: scale(1.02);
          box-shadow: 0 4px 12px rgba(165, 94, 234, 0.4);
        }

        .send-transfer-btn:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }

        .transfer-hint {
          font-size: 0.85rem;
          color: #888;
          text-align: center;
          margin: 0;
        }

        .transfer-success {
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

        .transfer-success p {
          margin: 0;
          color: #ccc;
        }

        .success-hint {
          font-size: 0.85rem !important;
          color: #888 !important;
        }
      `}</style>
    </motion.div>
  );
};
