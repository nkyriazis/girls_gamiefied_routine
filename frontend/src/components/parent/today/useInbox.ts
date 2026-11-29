import type { Deed, DeedInstance, Reward, Purchase, Gift, User } from '@shared/types';
import { useGame } from '../../../context/GameContext';

// Everything waiting for a parent, newest first, with the kids and reward it names by id.
export type InboxItem = { id: string; at: string } & (
    | { kind: 'gift'; gift: Gift; from?: User; to?: User }
    | { kind: 'purchase'; purchase: Purchase; user?: User; reward?: Reward }
    | { kind: 'deed'; instance: DeedInstance; deed?: Deed; user?: User });

export function useInbox(): InboxItem[] {
    const { gifts, purchases, deedInstances, deeds, rewards, users } = useGame();
    const items: InboxItem[] = [
        ...gifts.filter(t => t.status === 'pending').map(gift => ({
            kind: 'gift' as const, id: gift.id, at: gift.createdAt, gift,
            from: users.find(u => u.id === gift.fromUserId), to: users.find(u => u.id === gift.toUserId),
        })),
        ...purchases.filter(s => s.status === 'pending').map(purchase => ({
            kind: 'purchase' as const, id: purchase.id, at: purchase.createdAt, purchase,
            user: users.find(u => u.id === purchase.userId), reward: rewards.find(r => r.id === purchase.rewardId),
        })),
        ...deedInstances.filter(i => i.status === 'attempted').map(instance => ({
            kind: 'deed' as const,
            id: instance.id,
            at: instance.attemptedAt ?? instance.availableAt,
            instance,
            deed: deeds.find(c => c.id === instance.deedId),
            user: users.find(u => u.id === instance.claimedBy),
        })),
    ];
    return items.sort((a, b) => b.at.localeCompare(a.at));
}
