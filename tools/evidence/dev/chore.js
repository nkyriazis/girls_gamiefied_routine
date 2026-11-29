// Dev only: a chore (or an achievement, a kind of chore) on screen in the state a scene needs.
//   dev.sh chore u1 chore-dishes               claimed by u1 and attempted now, waiting for a parent; its id is printed
//   dev.sh chore u1 chore-dishes claimed       claimed by u1, not yet reported done
//   dev.sh chore - chore-dishes available      open, nobody has taken it yet
//   dev.sh chore undo                          remove every one this made
// Its id starts with c4073000-, so `undo` takes exactly those away. A new call replaces only the earlier one of
// the same chore, so a scene can hold several chores in different states. The screens pick it up on their
// next load (this writes past the server, so nothing is pushed).
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync('/app/routine.db');
const PREFIX = 'c4073000-0000-4000-8000-';
const [kid, choreId, status = 'attempted'] = process.argv.slice(2);
if (kid === 'undo') {
  console.log('removed', db.prepare('DELETE FROM chore_instances WHERE id LIKE ?').run(PREFIX + '%').changes, 'chore(s)');
  process.exit(0);
}
if (!kid || !choreId || !['available', 'claimed', 'attempted'].includes(status)) {
  console.error('usage: chore <kid|-> <choreId> [available|claimed|attempted] | chore undo');
  process.exit(1);
}
const gone = db.prepare('DELETE FROM chore_instances WHERE id LIKE ? AND choreId = ?').run(PREFIX + '%', choreId).changes;
const now = Date.now(), iso = ms => new Date(ms).toISOString();
const id = PREFIX + String(now % 1e12).padStart(12, '0');
const claimed = status !== 'available';
db.prepare(`INSERT INTO chore_instances (id, choreId, status, availableAt, expiresAt, claimedBy, claimedAt, attemptedAt)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(id, choreId, status, iso(now - 30 * 60e3), iso(now + 4 * 3600e3),
  claimed ? kid : null, claimed ? iso(now - 20 * 60e3) : null, status === 'attempted' ? iso(now - 60e3) : null);
console.log('chore', id, choreId, status, claimed ? `by ${kid}` : '', '| earlier one of it removed:', gone);
