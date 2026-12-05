import type { Tour } from '../../help/tour';

// The owl on her lessons (the «📖» popup of her own screen, #165). Its bubbles are the ones the ✏️ drawer said
// before, so their recorded clips still speak. With an exam of a lesson she finished: its own edition.
export const lessonsTour = (userId: string, exams = false): Tour => ({
  id: exams ? 'store-lessons-exams' : 'store-lessons',
  user: userId,
  steps: [
    { el: 'lessons.list', title: 'Μαθήματα', text: 'Εδώ είναι τα μαθήματα για διάβασμα. Πάτα ένα όταν σου το ζητήσουν.', side: 'bottom' },
    ...(exams ? [{ el: 'lessons.exams' as const, title: 'Τεστ', text: 'Τελείωσες ένα μάθημα; Εδώ είναι το τεστ του. Κάθε φορά έχει καινούργιες ερωτήσεις.', side: 'top' as const }] : []),
  ],
});
