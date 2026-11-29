import type { Deed, DeedInstance, Reward, Spending, StarTransfer, User } from '@shared/types';
import { useGame } from '../../../context/GameContext';

// Everything waiting for a parent, newest first, with the kids and reward it names by id.
export type InboxItem = { id: string; at: string } & (
    | { kind: 'transfer'; transfer: StarTransfer; from?: User; to?: User }
    | { kind: 'spending'; spending: Spending; user?: User; reward?: Reward }
    | { kind: 'deed'; instance: DeedInstance; deed?: Deed; user?: User });

export function useInbox(): InboxItem[] {
    const { starTransfers, spendings, deedInstances, deeds, rewards, users } = useGame();
    const items: InboxItem[] = [
        ...starTransfers.filter(t => t.status === 'pending').map(transfer => ({
            kind: 'transfer' as const, id: transfer.id, at: transfer.createdAt, transfer,
            from: users.find(u => u.id === transfer.fromUserId), to: users.find(u => u.id === transfer.toUserId),
        })),
        ...spendings.filter(s => s.status === 'pending').map(spending => ({
            kind: 'spending' as const, id: spending.id, at: spending.createdAt, spending,
            user: users.find(u => u.id === spending.userId), reward: rewards.find(r => r.id === spending.rewardId),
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
