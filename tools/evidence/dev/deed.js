// Dev only: a deed (a chore or an achievement, GLOSSARY.md) on screen in the state a scene needs.
//   dev.sh deed u1 chore-dishes               claimed by u1 and attempted now, waiting for a parent; its id is printed
//   dev.sh deed u1 chore-dishes claimed       claimed by u1, not yet reported done
//   dev.sh deed - chore-dishes available      open, nobody has taken it yet
//   dev.sh deed undo                          remove every one this made
// Its id starts with c4073000-, so `undo` takes exactly those away. A new call replaces only the earlier one of
// the same deed, so a scene can hold several deeds in different states. The screens pick it up on their
// next load (this writes past the server, so nothing is pushed).
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync('/app/routine.db');
const PREFIX = 'c4073000-0000-4000-8000-';
const [kid, deedId, status = 'attempted'] = process.argv.slice(2);
if (kid === 'undo') {
  console.log('removed', db.prepare('DELETE FROM deed_instances WHERE id LIKE ?').run(PREFIX + '%').changes, 'deed(s)');
  process.exit(0);
}
if (!kid || !deedId || !['available', 'claimed', 'attempted'].includes(status)) {
  console.error('usage: deed <kid|-> <deedId> [available|claimed|attempted] | deed undo');
  process.exit(1);
}
const gone = db.prepare('DELETE FROM deed_instances WHERE id LIKE ? AND deedId = ?').run(PREFIX + '%', deedId).changes;
const now = Date.now(), iso = ms => new Date(ms).toISOString();
const id = PREFIX + String(now % 1e12).padStart(12, '0');
const claimed = status !== 'available';
db.prepare(`INSERT INTO deed_instances (id, deedId, status, availableAt, expiresAt, claimedBy, claimedAt, attemptedAt)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(id, deedId, status, iso(now - 30 * 60e3), iso(now + 4 * 3600e3),
  claimed ? kid : null, claimed ? iso(now - 20 * 60e3) : null, status === 'attempted' ? iso(now - 60e3) : null);
console.log('deed', id, deedId, status, claimed ? `by ${kid}` : '', '| earlier one of it removed:', gone);
