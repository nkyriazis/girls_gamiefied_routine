// Dev only: take running flows and routines off screen.
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync('/app/routine.db');
// A routine leaves the screen as a close does: its place goes, the run stays in routine_runs as history.
console.log('flow_runs', db.prepare('DELETE FROM flow_runs').run().changes, 'routine_run_places', db.prepare('DELETE FROM routine_run_places').run().changes);
