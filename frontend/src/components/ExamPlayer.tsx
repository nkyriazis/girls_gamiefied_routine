import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { Exercise, User } from '@shared/types';
import { asExercise, type Lesson, type LessonQuestion, type LessonSummary } from '@shared/lessons';
import { SHEET_PAYS_AT, answerWords, givenWords, questionText, type ExamSheet } from '@shared/exam';
import { api } from '../api';
import { SmartIcon } from './SmartIcon';
import { MultipleChoiceRenderer } from './exercises/MultipleChoiceRenderer';
import { TrueFalseRenderer } from './exercises/TrueFalseRenderer';
import { MatchPairsRenderer } from './exercises/MatchPairsRenderer';
import { OrderingRenderer } from './exercises/OrderingRenderer';
import { FillBlankRenderer } from './exercises/FillBlankRenderer';
import { LESSON_STYLES, Sort } from './LessonPlayer';
import { help } from '../help/anchors';
import { HelpButton, HelpScreen } from '../help/HelpProvider';
import { examTour } from './ExamPlayer.help';
import { sfx, sound } from '../sound/sfx';

// A lesson's exam (#155, shared/exam.ts): one exam sheet at a time. Five questions drawn from the lesson's exam bank,
// with no text, pages or pictures (it is recall), and no verdict until the last is answered: then «Ας δούμε!» shows
// each one right or not, the right answer, and for a wrong one the book's sentence. Then «Κι άλλες 5;» or ✕. The
// server keeps the sheet: ✕ and a reload come back to the question she was at, never to a new draw.

interface Props {
  lesson: LessonSummary;
  user: User;
  onClose: () => void;
}

export const ExamPlayer: React.FC<Props> = ({ lesson, user, onClose }) => {
  const [sheet, setSheet] = useState<ExamSheet | null>(null);
  const [text, setText] = useState<Lesson | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    Promise.all([api.openExam(lesson.id, user.id), api.getLesson(lesson.id)])
      .then(([s, l]) => { if (live) { setSheet(s); setText(l); } }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [lesson.id, user.id]);

  const answer = async (a: unknown) => {
    if (!sheet || busy || sheet.checkedAt) return;
    setBusy(true);
    try {
      const next = await api.answerExam(lesson.id, user.id, sheet.id, sheet.answers.length, a);
      setSheet(next);
      if (next.checkedAt) {
        sfx('done');
        if ((next.starsAwarded ?? 0) > 0) sfx('stars', { delay: 600 });
      }
    } catch {
      sfx('nope');
    } finally {
      setBusy(false);
    }
  };
  const more = async () => {
    if (busy) return;
    setBusy(true);
    try { setSheet(await api.openExam(lesson.id, user.id)); } catch { sfx('nope'); } finally { setBusy(false); }
  };

  const marked = !!sheet?.checkedAt;
  return (
    <HelpScreen tour={sheet ? examTour(user.id, marked ? 'marked' : 'ask') : null} inline>
      <motion.div className="lesson-player exam-player" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
        <div className="lp-header">
          <div className="lp-user" style={{ '--user-color': user.color } as React.CSSProperties}>
            <SmartIcon value={user.avatar || '👧'} size={36} />
            <span>{user.name}</span>
          </div>
          <h1 className="lp-title">📝 Τεστ: {lesson.title}</h1>
          <HelpButton inline />
          <button className="lp-exit" onClick={onClose} {...help('exam.exit')} {...sound('close')}>✕</button>
        </div>
        {sheet && !marked && (
          <div className="lp-progress" {...help('exam.progress')}>
            {sheet.questions.map((_, i) => (
              <span key={i} className={`lp-dot ${i < sheet.answers.length ? 'done' : ''} ${i === sheet.answers.length ? 'now' : ''}`}>{i < sheet.answers.length ? '✓' : i + 1}</span>
            ))}
          </div>
        )}
        <div className="lp-body">
          {failed && <p className="lp-note">Το τεστ δεν άνοιξε. Δοκίμασε ξανά.</p>}
          {!failed && !sheet && <p className="lp-note">Φόρτωση…</p>}
          <AnimatePresence mode="wait">
            {sheet && !marked && (
              <motion.div key={`${sheet.id}:${sheet.answers.length}`} className="lp-stage" initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -40 }} transition={{ duration: 0.25 }}>
                <Question q={sheet.questions[sheet.answers.length].question} seed={`${sheet.id}:${sheet.answers.length}`} lessonId={lesson.id} busy={busy} onAnswer={answer} />
              </motion.div>
            )}
            {sheet && marked && (
              <motion.div key={`${sheet.id}:marked`} className="lp-stage" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                <Marked sheet={sheet} text={text} busy={busy} onMore={more} onClose={onClose} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <style>{LESSON_STYLES}</style>
        <style>{EXAM_STYLES}</style>
      </motion.div>
    </HelpScreen>
  );
};

/** One question: its text, and the shape's own way to answer it. No verdict here: the answer goes, the next comes. */
const Question: React.FC<{ q: LessonQuestion; seed: string; lessonId: string; busy: boolean; onAnswer: (a: unknown) => void }> = ({ q, seed, lessonId, busy, onAnswer }) => {
  const exercise = asExercise({ id: lessonId, title: '' }, q, seed);
  return (
    <div className="lp-card ex-card">
      <div className="lp-question">{questionText(q)}</div>
      <div className="lp-answer" {...help('exam.answer')}>
        {q.type === 'sort' ? <Sort q={q} disabled={busy} onAnswer={onAnswer} /> : exercise && render(exercise, onAnswer, busy, seed)}
      </div>
    </div>
  );
};

function render(exercise: Exercise, onAnswer: (a: unknown) => void, disabled: boolean, seed: string) {
  switch (exercise.type) {
    case 'multiple-choice': return <MultipleChoiceRenderer exercise={exercise} onAnswer={onAnswer} disabled={disabled} seed={seed} />;
    case 'true-false': return <TrueFalseRenderer exercise={exercise} onAnswer={onAnswer} disabled={disabled} />;
    case 'match-pairs': return <MatchPairsRenderer exercise={exercise} onAnswer={onAnswer} disabled={disabled} />;
    case 'ordering': return <OrderingRenderer exercise={exercise} onAnswer={onAnswer} disabled={disabled} />;
    case 'fill-blank': return <FillBlankRenderer exercise={exercise} onAnswer={onAnswer} disabled={disabled} />;
    default: return null;
  }
}

/** «Ας δούμε!»: every question right or not, the right answer, and for a wrong one what she gave and the book's sentence */
const Marked: React.FC<{ sheet: ExamSheet; text: Lesson | null; busy: boolean; onMore: () => void; onClose: () => void }> = ({ sheet, text, busy, onMore, onClose }) => {
  const results = sheet.results ?? [];
  const right = results.filter(Boolean).length;
  const paid = (sheet.starsAwarded ?? 0) > 0;
  const sentenceOf = (from: string) => {
    const fact = text?.exam?.facts.find(f => f.id === from);
    return fact ? text?.pieces.find(p => p.id === fact.piece)?.sentences[fact.sentence] : undefined;
  };
  return (
    <div className="lp-card ex-marked">
      <h2>Ας δούμε!</h2>
      <p className="ex-score">Βρήκες {right} από {results.length}</p>
      {paid && <p className="lp-stars">+⭐1 Μπράβο!</p>}
      {!paid && right >= Math.min(SHEET_PAYS_AT, results.length) && <p className="lp-note">Τα αστέρια του τεστ για σήμερα τελείωσαν. Μπράβο όμως!</p>}
      {!paid && right < Math.min(SHEET_PAYS_AT, results.length) && <p className="lp-note">Με {SHEET_PAYS_AT} σωστές κερδίζεις ⭐.</p>}
      <ol className="ex-list" {...help('exam.marked')}>
        {sheet.questions.map(({ from, question: q }, i) => {
          const ok = !!results[i];
          const given = ok ? null : givenWords(q, sheet.answers[i]);
          const sentence = ok ? undefined : sentenceOf(from);
          return (
            <li key={i} className={`ex-item ${ok ? 'right' : 'wrong'}`}>
              <div className="ex-q"><span className="ex-mark">{ok ? '✓' : '✗'}</span>{questionText(q)}</div>
              {given && <div className="ex-given">Η απάντησή σου: {given}</div>}
              <div className="ex-right">{ok ? '' : 'Σωστό: '}{answerWords(q)}</div>
              {sentence && <div className="ex-book">📖 Το βιβλίο λέει: «{sentence}»</div>}
            </li>
          );
        })}
      </ol>
      <div className="lp-end-buttons">
        <button type="button" className="lp-again" {...help('exam.more')} {...sound('open')} disabled={busy} onClick={onMore}>Κι άλλες 5;</button>
        <button type="button" className="lp-next" {...sound('close')} onClick={onClose}>Κλείσιμο</button>
      </div>
    </div>
  );
};

const EXAM_STYLES = `
  .ex-card { max-width: 900px; width: 100%; margin: 0 auto; display: flex; flex-direction: column; gap: 1.2rem; }
  .ex-card .lp-question { font-size: 1.35rem; }
  /* The marked sheet fits the screen: the list scrolls inside it, the heading and the buttons stay in sight */
  .ex-marked { max-width: 900px; width: 100%; max-height: 100%; min-height: 0; margin: 0 auto; text-align: left; }
  .ex-card { max-height: 100%; min-height: 0; overflow-y: auto; justify-content: center; }
  .ex-marked h2 { text-align: center; margin: 0; }
  .ex-marked > p { text-align: center; }
  .ex-score { font-size: 1.25rem; font-weight: 700; margin: 0.3rem 0; }
  .ex-list { list-style: none; padding: 0 0.25rem 0 0; margin: 0.4rem 0; display: flex; flex-direction: column; gap: 0.6rem;
    width: 100%; flex: 1 1 auto; min-height: 0; overflow-y: auto; }
  .ex-item { border-radius: 14px; padding: 0.7rem 0.9rem; background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.12); }
  .ex-item.right { border-color: rgba(6, 214, 160, 0.5); }
  .ex-item.wrong { border-color: rgba(255, 107, 107, 0.55); background: rgba(255, 107, 107, 0.06); }
  .ex-q { font-weight: 600; display: flex; gap: 0.5rem; }
  .ex-mark { flex-shrink: 0; width: 1.4rem; text-align: center; }
  .ex-item.right .ex-mark { color: #06d6a0; }
  .ex-item.wrong .ex-mark { color: #ff6b6b; }
  .ex-given { opacity: 0.75; margin: 0.25rem 0 0 1.9rem; }
  .ex-right { margin: 0.25rem 0 0 1.9rem; white-space: pre-line; color: #a6f0ff; }
  .ex-book { margin: 0.35rem 0 0 1.9rem; font-style: italic; opacity: 0.9; }
`;
