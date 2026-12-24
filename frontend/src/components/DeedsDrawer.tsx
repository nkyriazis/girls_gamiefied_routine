import React, { useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { SmartIcon } from './SmartIcon';
import { useGame } from '../context/GameContext';
import { api } from '../api';
import { help } from '../help/anchors';
import { HelpScreen } from '../help/HelpProvider';
import { deedsTour } from './DeedsDrawer.help';
import type { Deed, DeedInstance, User, DeedKind } from '@shared/types';
import { KIND_WORDS, kindOf } from './deedKinds';
import { sfx, sound } from '../sound/sfx';

interface DeedsDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    kind?: DeedKind; // which kind of deed it lists (deedKinds.ts)
}

// Helper to format time remaining
function formatTimeRemaining(expiresAt: string): string {
    const now = new Date();
    const expires = new Date(expiresAt);
    const diffMs = expires.getTime() - now.getTime();

    if (diffMs <= 0) return 'Έληξε';

    const hours = Math.floor(diffMs / (1000 * 60 * 60));
    const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));

    if (hours > 0) {
        return `${hours}ω ${minutes}λ`;
    }
    return `${minutes}λ`;
}

// The card's status line. One waiting for a parent has none: its ⏳ line says it (and the owl points there), and
// the two would say «Περιμένει γονιό» twice (#146).
function getStatusBadge(status: DeedInstance['status'], kind: DeedKind): { text: string; color: string } | null {
    switch (status) {
        case 'available':
            return { text: 'Διαθέσιμο', color: '#4cc9f0' };
        case 'claimed':
            return { text: KIND_WORDS[kind].claimed, color: '#ffd60a' };
        case 'attempted':
            return null;
        case 'confirmed':
            return { text: 'Ολοκληρώθηκε! ✓', color: '#06d6a0' };
        case 'rejected':
            return { text: 'Απορρίφθηκε', color: '#ef476f' };
        case 'expired':
            return { text: 'Έληξε', color: '#adb5bd' };
        default:
            return { text: status, color: '#adb5bd' };
    }
}

interface DeedWithInstance {
    deed: Deed;
    instance: DeedInstance;
    eligibleUsers: User[];
    claimedByUser?: User;
}

// A reported one, until a parent confirms it (GLOSSARY.md, «Words on the kids' screens»)
const WAITING = 'Περιμένει γονιό';

const EMPTY_ICON: Record<DeedKind, string> = { chore: '🧹', achievement: '🌟' };

export const DeedsDrawer: React.FC<DeedsDrawerProps> = ({ isOpen, onClose, kind = 'chore' }) => {
    const { users, kids, view, deeds, deedInstances } = useGame();
    const words = KIND_WORDS[kind];
    const isAchievement = kind === 'achievement';

    // Group active deed instances with their deed definitions
    const activeDeeds = useMemo(() => {
        const result: DeedWithInstance[] = [];

        for (const instance of deedInstances) {
            // Skip expired instances
            if (instance.status === 'expired') continue;

            const deed = deeds.find(c => c.id === instance.deedId);
            if (!deed) continue;
            
            if (kindOf(deed) !== kind) continue;

            // Get eligible users for this deed
            const eligibleUsers = deed.eligibleUsers && deed.eligibleUsers.length > 0
                ? kids.filter(u => deed.eligibleUsers!.includes(u.id))
                : kids;

            // Get the user who claimed it (if any)
            const claimedByUser = instance.claimedBy
                ? users.find(u => u.id === instance.claimedBy)
                : undefined;

            result.push({ deed, instance, eligibleUsers, claimedByUser });
        }

        // Sort: available first, then claimed, then attempted, then completed
        const statusOrder: Record<string, number> = {
            'available': 0,
            'claimed': 1,
            'attempted': 2,
            'confirmed': 3,
            'rejected': 4
        };

        return result.sort((a, b) =>
            (statusOrder[a.instance.status] ?? 99) - (statusOrder[b.instance.status] ?? 99)
        );
    }, [deeds, deedInstances, users, kids, kind]);

    const handleClaim = async (instanceId: string, userId: string) => {
        try {
            await api.claimDeed(instanceId, userId);
            sfx('select');
        } catch (error) {
            console.error('Failed to claim deed:', error);
        }
    };

    const handleAttempt = async (instanceId: string) => {
        try {
            await api.attemptDeed(instanceId);
            sfx('send');
        } catch (error) {
            console.error('Failed to mark deed as done:', error);
        }
    };

    return (
        <HelpScreen tour={isOpen ? deedsTour(kind) : null}>
        <AnimatePresence>
            {isOpen && (
                <>
                    {/* Backdrop */}
                    <motion.div
                        className="deeds-backdrop"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        {...sound('close')}
                        onClick={onClose}
                    />

                    {/* Drawer */}
                    <motion.div
                        className={`deeds-drawer ${isAchievement ? 'achievement' : ''}`}
                        initial={{ x: '100%' }}
                        animate={{ x: 0 }}
                        exit={{ x: '100%' }}
                        transition={{ type: 'spring', damping: 25, stiffness: 300 }}
                    >
                        <div className="deeds-header">
                            <h2>{words.title}</h2>
                            <button className="close-btn" {...sound('close')} onClick={onClose}>✕</button>
                        </div>

                        <div className="deeds-content">
                            {activeDeeds.length === 0 ? (
                                <div className="empty-state" {...help('deeds.empty')}>
                                    <span className="empty-icon">{EMPTY_ICON[kind]}</span>
                                    <p>{words.empty}</p>
                                    <p className="hint">{words.emptyHint}</p>
                                </div>
                            ) : (
                                <div className="deed-list">
                                    {activeDeeds.map(({ deed, instance, eligibleUsers, claimedByUser }) => {
                                        const badge = getStatusBadge(instance.status, kind);
                                        const isAvailable = instance.status === 'available';
                                        const isClaimed = instance.status === 'claimed';
                                        const isAttempted = instance.status === 'attempted';
                                        const isCompleted = instance.status === 'confirmed' || instance.status === 'rejected';

                                        return (
                                            <motion.div
                                                key={instance.id}
                                                className={`deed-card ${instance.status} ${isAchievement ? 'achievement' : ''}`}
                                                {...help('deeds.card')}
                                                initial={{ opacity: 0, y: 10 }}
                                                animate={{ opacity: 1, y: 0 }}
                                            >
                                                <div className="deed-main">
                                                    <div className="deed-icon">
                                                        <SmartIcon value={deed.icon} size={48} />
                                                    </div>
                                                    <div className="deed-info">
                                                        <h4>{deed.title}</h4>
                                                        <div className="deed-meta">
                                                            <span className="stars">⭐ {instance.starsAwarded ?? deed.defaultStars}</span>
                                                            {!isCompleted && (
                                                                <span className="expires">⏱ {formatTimeRemaining(instance.expiresAt)}</span>
                                                            )}
                                                            {claimedByUser && !isAvailable && (
                                                                <span className="claimed-by" style={{ color: claimedByUser.color }}>
                                                                    {claimedByUser.name}
                                                                </span>
                                                            )}
                                                        </div>
                                                        {badge && (
                                                            <div className="deed-status" style={{ color: badge.color }}>
                                                                {badge.text}
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>

                                                {/* Available: Show user buttons to claim */}
                                                {isAvailable && (
                                                    <div className="deed-actions">
                                                        {/* On her device there is no «who?»: the one button is hers */}
                                                        {view.mode !== 'kid' && <span className="action-label">{words.claim}</span>}
                                                        <div className="user-buttons">
                                                            {eligibleUsers.map(user => (
                                                                <button
                                                                    key={user.id}
                                                                    className="user-claim-btn"
                                                                    {...help('deeds.claim')}
                                                                    onClick={() => handleClaim(instance.id, user.id)}
                                                                    style={{ '--user-color': user.color } as React.CSSProperties}
                                                                >
                                                                    <SmartIcon value={user.avatar} size={28} />
                                                                    <span>{user.name}</span>
                                                                </button>
                                                            ))}
                                                        </div>
                                                    </div>
                                                )}

                                                {/* Claimed: Show "I did it" button with user context */}
                                                {isClaimed && claimedByUser && (
                                                    <div className="deed-actions">
                                                        <button
                                                            className={`done-btn ${isAchievement ? 'achievement' : ''}`}
                                                            {...help('deeds.done')}
                                                            onClick={() => handleAttempt(instance.id)}
                                                            style={{ '--user-color': claimedByUser.color } as React.CSSProperties}
                                                        >
                                                            <SmartIcon value={claimedByUser.avatar} size={24} />
                                                            <span>{words.done(claimedByUser.name)}</span>
                                                        </button>
                                                    </div>
                                                )}

                                                {/* Attempted: Show waiting indicator */}
                                                {isAttempted && (
                                                    <div className="deed-actions">
                                                        <span className="waiting-text" {...help('deeds.waiting')}>⏳ {WAITING}</span>
                                                    </div>
                                                )}
                                            </motion.div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    </motion.div>
                </>
            )}

            <style>{`
        .deeds-backdrop {
          position: fixed;
          inset: 0;
          background: rgba(0, 0, 0, 0.5);
          z-index: var(--z-drawer);
        }

        .deeds-drawer {
          position: fixed;
          top: 0;
          right: 0;
          bottom: 0;
          width: min(420px, 92vw);
          background: var(--color-surface, #1a1a2e);
          z-index: calc(var(--z-drawer) + 1);
          display: flex;
          flex-direction: column;
          box-shadow: -4px 0 20px rgba(0, 0, 0, 0.3);
        }

        .deeds-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 1rem 1.5rem;
          border-bottom: 1px solid rgba(255, 255, 255, 0.1);
        }

        .deeds-header h2 {
          margin: 0;
          font-size: 1.5rem;
        }

        .close-btn {
          background: transparent;
          border: none;
          color: white;
          font-size: 1.5rem;
          cursor: pointer;
          padding: 0.5rem;
          opacity: 0.7;
          transition: opacity 0.2s;
        }

        .close-btn:hover {
          opacity: 1;
        }

        .deeds-content {
          flex: 1;
          overflow-y: auto;
          padding: 1rem;
          padding-bottom: calc(1rem + env(safe-area-inset-bottom, 0px));
          -webkit-overflow-scrolling: touch;
        }

        .deed-list {
          display: flex;
          flex-direction: column;
          gap: 1rem;
          padding-bottom: 1rem;
        }

        .deed-card {
          background: rgba(255, 255, 255, 0.05);
          border-radius: 16px;
          padding: 1rem;
          border: 1px solid rgba(255, 255, 255, 0.1);
        }

        .deed-card.available {
          border-color: rgba(76, 201, 240, 0.4);
          background: rgba(76, 201, 240, 0.05);
        }

        .deed-card.claimed {
          border-color: rgba(255, 214, 10, 0.4);
          background: rgba(255, 214, 10, 0.05);
        }

        .deed-card.attempted {
          border-color: rgba(251, 133, 0, 0.4);
          background: rgba(251, 133, 0, 0.05);
        }

        .deed-card.confirmed {
          border-color: rgba(6, 214, 160, 0.4);
          background: rgba(6, 214, 160, 0.05);
        }

        .deed-card.rejected {
          border-color: rgba(239, 71, 111, 0.3);
          background: rgba(239, 71, 111, 0.05);
          opacity: 0.7;
        }

        .deed-main {
          display: flex;
          gap: 1rem;
          align-items: flex-start;
        }

        .deed-icon {
          flex-shrink: 0;
        }

        .deed-info {
          flex: 1;
          min-width: 0;
        }

        .deed-info h4 {
          margin: 0 0 0.25rem 0;
          font-size: 1.1rem;
        }

        .deed-meta {
          display: flex;
          flex-wrap: wrap;
          gap: 0.5rem 1rem;
          font-size: 0.85rem;
          margin-bottom: 0.25rem;
        }

        .deed-meta .stars {
          color: #ffd60a;
        }

        .deed-meta .expires {
          color: rgba(255, 255, 255, 0.6);
        }

        .deed-meta .claimed-by {
          font-weight: 600;
        }

        .deed-status {
          font-size: 0.8rem;
          font-weight: 600;
        }

        .deed-actions {
          margin-top: 1rem;
          padding-top: 1rem;
          border-top: 1px solid rgba(255, 255, 255, 0.1);
        }

        .action-label {
          display: block;
          font-size: 0.85rem;
          color: rgba(255, 255, 255, 0.7);
          margin-bottom: 0.75rem;
        }

        .user-buttons {
          display: flex;
          flex-wrap: wrap;
          gap: 0.5rem;
        }

        .user-claim-btn {
          display: flex;
          align-items: center;
          gap: 0.5rem;
          background: rgba(255, 255, 255, 0.1);
          border: 2px solid var(--user-color);
          border-radius: 2rem;
          padding: 0.5rem 1rem;
          color: white;
          cursor: pointer;
          transition: all 0.2s;
          font-size: 0.9rem;
        }

        .user-claim-btn:hover {
          background: rgba(255, 255, 255, 0.2);
          transform: scale(1.05);
        }

        .user-claim-btn:active {
          transform: scale(0.95);
        }

        .done-btn {
          width: 100%;
          padding: 0.75rem 1rem;
          border-radius: 10px;
          border: 2px solid var(--user-color, #06d6a0);
          font-weight: 600;
          font-size: 1rem;
          cursor: pointer;
          transition: transform 0.1s;
          background: #06d6a0;
          color: #0d1b2a;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 0.5rem;
        }

        .done-btn:hover {
          transform: scale(1.02);
        }

        .done-btn:active {
          transform: scale(0.98);
        }

        .waiting-text {
          display: block;
          text-align: center;
          font-size: 0.9rem;
          color: rgba(255, 255, 255, 0.7);
        }

        .empty-state {
          text-align: center;
          padding: 3rem 1rem;
          color: rgba(255, 255, 255, 0.6);
        }

        .empty-state .empty-icon {
          font-size: 4rem;
          display: block;
          margin-bottom: 1rem;
          opacity: 0.5;
        }

        .empty-state p {
          margin: 0.5rem 0;
        }

        .empty-state .hint {
          font-size: 0.85rem;
          opacity: 0.7;
        }

        /* An achievement's own colours */
        .deeds-drawer.achievement {
          background: linear-gradient(135deg, #1a1a2e 0%, #2d1b4e 100%);
        }

        .deed-card.achievement.available {
          border-color: rgba(102, 126, 234, 0.4);
          background: rgba(102, 126, 234, 0.1);
        }

        .deed-card.achievement.claimed {
          border-color: rgba(118, 75, 162, 0.4);
          background: rgba(118, 75, 162, 0.1);
        }

        .done-btn.achievement {
          background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
          border-color: #764ba2;
        }
      `}</style>
        </AnimatePresence>
        </HelpScreen>
    );
};
