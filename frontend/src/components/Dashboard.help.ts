import type { HelpStep, Tour } from '../help/tour';

// The owl on the home screen: what each button opens, or the routine on screen.

const OWL: HelpStep = { el: 'help.owl', title: 'Είμαι πάντα εδώ', text: 'Όποτε δεν ξέρεις τι να κάνεις, πάτα τη Βάγια, την κουκουβάγια, και θα σου δείξω.' };

// A new edition whenever a step's words change, so the owl offers it again (#146: «Επιτυχίες»; the group game's
// questions are «Ερωτήσεις», never her own exercises' «Ασκήσεις»; a kid's picture is her «φατσούλα»; #169: the owl
// is «Βάγια» and says so; #181: on her own device the exercises are hers, not everyone's)
export const homeTour = (): Tour => ({
  id: 'home-6',
  steps: [
    { id: 'hello', title: 'Γεια σου! 🦉', text: 'Είμαι η Βάγια, η κουκουβάγια-βοηθός. Έλα να σου δείξω τι κάνει κάθε κουμπί.' },
    { el: 'home.clock', title: 'Η ώρα', text: 'Η ώρα και η μέρα. Όταν είναι ώρα για ρουτίνα, εμφανίζεται εδώ.', say: 'Εδώ βλέπεις την ώρα και τη μέρα. Όταν είναι ώρα για ρουτίνα, εμφανίζεται εδώ.' },
    { el: 'home.kid', title: 'Η δική σου γωνιά', text: 'Πάτα τη φατσούλα σου: βλέπεις τα αστέρια σου, κερδίζεις κι άλλα και τα ξοδεύεις σε ανταμοιβές.', side: 'top', demo: 'tap' },
    { el: 'home.exercises', title: 'Ασκήσεις της ημέρας', text: 'Οι ασκήσεις της ημέρας. Ο αριθμός λέει πόσες περιμένουν.', side: 'left' },
    // The two side buttons say the pay rule alike (GLOSSARY.md: a parent confirms both), each with its drawer's own words
    { el: 'home.chores', title: 'Δουλειές', text: 'Δουλειές του σπιτιού. Αναλαμβάνεις μία, την κάνεις, ένας γονιός την επιβεβαιώνει και παίρνεις αστέρια.', side: 'left', say: 'Δουλειές του σπιτιού! Αναλαμβάνεις μία, την κάνεις, ένας γονιός την επιβεβαιώνει και παίρνεις αστέρια.' },
    { el: 'home.achievements', title: 'Επιτυχίες', text: 'Επιτυχίες στο σχολείο και έξω. Πατάς «Το πέτυχα!», ένας γονιός το επιβεβαιώνει και παίρνεις αστέρια.', side: 'left', say: 'Επιτυχίες στο σχολείο και έξω! Πατάς «Το πέτυχα», ένας γονιός το επιβεβαιώνει και παίρνεις αστέρια.' },
    { el: 'home.game', title: 'Παιχνίδι παρέας', text: 'Ερωτήσεις για όλα τα παιδιά μαζί, με τη σειρά, μπροστά στην οθόνη.', side: 'left' },
    OWL,
  ],
});

// Quiet: no «Να σου δείξω;» over the routine and alarm cards (the owl still wiggles). A new edition whenever
// a step's words change (#146: a routine's task is an «εργασία»; #169: the owl's last step names her, «Βάγια»)
export const routineTour = (): Tour => ({
  id: 'routine-3',
  quiet: true,
  steps: [
    { el: 'routine.timeline', title: 'Η ρουτίνα σου', text: 'Κάθε τελεία είναι μια εργασία της ρουτίνας. Η φωτεινή είναι αυτή που κάνεις τώρα.' },
    { el: 'routine.task', title: 'Τι κάνεις τώρα', text: 'Αυτή είναι η εργασία σου. Το ρολόι μετράει πόσος χρόνος μένει.' },
    { el: 'routine.done', title: 'Τελείωσες;', text: 'Μόλις την τελειώσεις, πάτα εδώ. Αν προλάβεις πριν τελειώσει το ρολόι, παίρνεις όλα τα αστέρια!', side: 'top', demo: 'tap' },
    { el: 'routine.exit', title: 'Κλείσιμο', text: 'Το ✕ ρωτάει αν θα κλείσει η ρουτίνα. Καλύτερα να την τελειώσεις πρώτα!', side: 'bottom', say: 'Κλείσιμο. Το Χ ρωτάει αν θα κλείσει η ρουτίνα. Καλύτερα να την τελειώσεις πρώτα!' },
    { el: 'alarm.dismiss', title: 'Ξυπνητήρι', text: 'Πάτα εδώ για να το σταματήσεις.', side: 'top', demo: 'tap' },
    OWL,
  ],
});
