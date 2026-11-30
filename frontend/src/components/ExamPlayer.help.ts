import type { Tour } from '../help/tour';

// The owl in a lesson's exam (ExamPlayer.tsx, #155): one tour while she answers, one for the marked sheet, so the owl offers
// each the first time it comes; the frame (✕) in an intro, once.
export type ExamHelpKind = 'ask' | 'marked';
export const EXAM_HELP_KINDS: ExamHelpKind[] = ['ask', 'marked'];

const STEPS: Record<ExamHelpKind, Tour['steps']> = {
  ask: [
    { el: 'exam.progress', title: 'Το τεστ', text: 'Πέντε ερωτήσεις για το μάθημα. Απάντησε σε κάθε ερώτηση, και στο τέλος βλέπουμε μαζί πώς τα πήγες.', side: 'bottom' },
    { el: 'exam.answer', title: 'Από μνήμης', text: 'Εδώ δεν φαίνεται το κείμενο. Θυμήσου τι διάβασες και απάντησε.', side: 'top' },
  ],
  marked: [
    { el: 'exam.marked', title: 'Ας δούμε!', text: 'Εδώ βλέπεις ποιες βρήκες. Σε κάθε λάθος, διάβασε τι λέει το βιβλίο.', side: 'top' },
    { el: 'exam.more', title: 'Κι άλλες;', text: 'Θες άλλες πέντε; Πάτα εδώ. Είναι πάντα καινούργιες ερωτήσεις.', side: 'top' },
  ],
};

export const examTour = (userId: string, kind: ExamHelpKind): Tour => ({
  id: `exam-${kind}`,
  user: userId,
  steps: STEPS[kind],
  intro: {
    id: 'exam-frame',
    steps: [],
    after: [
      { el: 'exam.exit', title: 'Κλείσιμο', text: 'Θες να σταματήσεις; Πάτα εδώ. Οι απαντήσεις σου μένουν, και συνεχίζεις μετά.', side: 'bottom' },
    ],
  },
});
