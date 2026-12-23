import { DB_FILE } from './paths';
import { Store } from './store';

// Forget the parents' PIN (#181): the whole PIN feature is off again, every device is as before, /parent is open.
// Run it in the backend container when the parents' PIN is lost; the screens follow within a minute.
//   npm run forget-parent-pin       (uses DB_FILE)

const store = new Store(DB_FILE);
try {
  const had = store.pins.deleteWhere("id = 'parent'") > 0;
  if (had) {
    store.appendLog({ id: crypto.randomUUID(), timestamp: new Date().toISOString(), type: 'PIN_REMOVED', details: { who: 'parent', by: 'forget-parent-pin' } });
  }
  console.log(had
    ? 'The parents\' PIN is forgotten: every device is as before, and /parent is open. Set a new one in Ρυθμίσεις → Συσκευές & PIN.'
    : 'There was no parents\' PIN; nothing to do.');
} finally {
  store.close();
}
