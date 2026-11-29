import type { Gift, IconValue, Purchase, Reward, User } from '@shared/types';

// A kid's history (GLOSSARY.md: Kid's history), the «📋» popup of her own screen: her purchases and gifts,
// waiting for a parent and done. It lists what STATE carries, with no filter of its own: every waiting one,
// those decided in the last HISTORY_DAYS, and her last LAST_REWARDS_GIVEN purchases handed over whatever
// their age (db.ts, recentPurchases/recentGifts). Done is a purchase handed over or a gift approved; a
// revoked, rejected or cancelled one moved no stars and isn't listed. The «📋» button shows when there is a
// row, so it counts exactly what the popup lists (#47).

export interface HistoryRow {
  key: string;
  waiting: boolean; // waiting for a parent; else done
  icon: IconValue;
  title: string;
  at: string; // when it was made (waiting), or decided (done)
  cancelGift?: string; // her own waiting gift's id: she can take it back
}

type Kid = Pick<User, 'id' | 'name'>;

export function kidHistory(userId: string, { purchases, gifts, rewards, users }: {
  purchases: Purchase[]; gifts: Gift[]; rewards: Reward[]; users: Kid[];
}): HistoryRow[] {
  const nameOf = (id: string) => users.find(u => u.id === id)?.name ?? 'άλλο παιδί';
  const rows: HistoryRow[] = [
    ...purchases.filter(p => p.userId === userId && p.status !== 'revoked').map(p => {
      const reward = rewards.find(r => r.id === p.rewardId);
      const waiting = p.status === 'pending';
      return {
        key: `purchase:${p.id}`, waiting, icon: reward?.icon ?? '❓', title: reward?.title ?? 'Ανταμοιβή',
        at: waiting ? p.createdAt : p.resolvedAt ?? p.createdAt,
      };
    }),
    ...gifts.filter(g => (g.fromUserId === userId || g.toUserId === userId) && (g.status === 'pending' || g.status === 'approved')).map(g => {
      const sent = g.fromUserId === userId;
      const waiting = g.status === 'pending';
      return {
        key: `gift:${g.id}`, waiting, icon: sent ? '📤' : '🎁',
        title: sent ? `⭐ ${g.amount} προς ${nameOf(g.toUserId)}` : `⭐ ${g.amount} από ${nameOf(g.fromUserId)}`,
        at: waiting ? g.createdAt : g.resolvedAt ?? g.createdAt,
        ...(sent && waiting ? { cancelGift: g.id } : {}),
      };
    }),
  ];
  // Waiting first, then done; each newest first
  return rows.sort((a, b) => (a.waiting !== b.waiting ? (a.waiting ? -1 : 1) : b.at.localeCompare(a.at)));
}
