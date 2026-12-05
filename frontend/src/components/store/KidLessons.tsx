import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import type { User } from '@shared/types';
import { lessonLines, pathOf } from '@shared/lessons';
import { useGame } from '../../context/GameContext';
import { sound } from '../../sound/sfx';
import { help } from '../../help/anchors';
import { HelpScreen } from '../../help/HelpProvider';
import { LessonPlayer } from '../LessonPlayer';
import { ExamPlayer } from '../ExamPlayer';
import { examLessons, myLessons } from '../exams';
import { lessonWentBack } from '../resets';
import { lessonsTour } from './KidLessons.help';

// Her lessons and their exams, a popup over her own screen (the «📖 Μαθήματα» button, #165). Nobody schedules
// them, so they are not in the ✏️ drawer: a parent asks her to open one here. A tap plays it over everything,
// through a portal. The popup's frame is the store's (StoreModal.tsx).
export const KidLessons: React.FC<{ user: User; onClose: () => void }> = ({ user, onClose }) => {
  const { lessons, lessonRuns, examSheets, examResults } = useGame();
  const mine = myLessons(user, lessons);
  const exams = examLessons(user, lessons, lessonRuns);
  const runOf = (id: string) => lessonRuns.find(r => r.userId === user.id && r.lessonId === id);
  const [lessonId, setLessonId] = useState<string | null>(null);
  const [examId, setExamId] = useState<string | null>(null);
  // Her exam closes by itself when a parent resets its lesson: the lesson is no longer finished, so it leaves `exams`
  const examOpen = examId ? exams.find(l => l.id === examId) : undefined;

  // A parent's reset (#166) of the lesson she has open closes its player: its own place is gone from the server, and
  // she opens it again fresh from its card (resets.ts). Compared with what the last render had, adjusted during render.
  const openRun = lessonId ? runOf(lessonId) : undefined;
  const [seenRun, setSeenRun] = useState(openRun);
  if (seenRun !== openRun) {
    if (lessonId && seenRun?.lessonId === lessonId && lessonWentBack(seenRun, openRun)) setLessonId(null);
    setSeenRun(openRun);
  }

  return (
    <motion.div
      className="store-popup-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      {...sound('close')}
      onClick={onClose}
    >
      <motion.div
        className="store-popup kid-lessons"
        initial={{ scale: 0.8, y: 50 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.8, y: 50 }}
        onClick={e => e.stopPropagation()}
      >
        <HelpScreen tour={lessonsTour(user.id, exams.length > 0)}>
        <div className="store-popup-header">
          <h3>📖 Μαθήματα</h3>
          <button className="popup-close-btn" {...sound('close')} onClick={onClose}>✕</button>
        </div>

        <div className="kl-scroll">
          {mine.length > 0 && (
            <div className="kl-list" {...help('lessons.list')}>
              {mine.map(l => {
                const run = runOf(l.id);
                const stars = run?.paid.length ?? 0;
                const total = l.stars[pathOf(user)];
                const status = run?.completedAt ? `✓ ⭐${stars}/${total}` : run && (run.at > 0 || run.round > 1) ? `συνέχεια · ⭐${stars}/${total}` : `${l.pieces} κομμάτια · ⭐${total}`;
                return (
                  <motion.button key={l.id} type="button" data-lesson={l.id} className={`kl-card ${run?.completedAt ? 'finished' : ''}`}
                    {...sound('open')} whileTap={{ scale: 0.97 }} onClick={() => setLessonId(l.id)}>
                    <div className="kl-icon">{l.icon ?? '📖'}</div>
                    <div className="kl-info">
                      <h4>{lessonLines(l).first}</h4>
                      <span className="kl-meta">{lessonLines(l).second}</span>
                    </div>
                    <div className="kl-status">{status}</div>
                  </motion.button>
                );
              })}
            </div>
          )}

          {exams.length > 0 && (
            <div className="kl-list" {...help('lessons.exams')}>
              <div className="kl-title">📝 Τεστ</div>
              {exams.map(l => {
                const open = examSheets.find(s => s.userId === user.id && s.lessonId === l.id);
                const done = examResults.find(r => r.userId === user.id && r.lessonId === l.id);
                const status = open ? `συνέχεια · ${open.answers.length}/${open.questions.length}`
                  : done ? `${done.right}/${done.asked} σωστές` : 'καινούργιο';
                return (
                  <motion.button key={l.id} type="button" data-exam={l.id} className="kl-card exam"
                    {...sound('open')} whileTap={{ scale: 0.97 }} onClick={() => setExamId(l.id)}>
                    <div className="kl-icon">📝</div>
                    <div className="kl-info">
                      <h4>Τεστ: {lessonLines(l).first}</h4>
                      <span className="kl-meta">{lessonLines(l).second}</span>
                    </div>
                    <div className="kl-status">{status}</div>
                  </motion.button>
                );
              })}
            </div>
          )}
        </div>

        {/* Inside the popup, whose stopPropagation keeps a tap in the player from closing it (React bubbles through
            portals), and inside its <HelpScreen>, so a player's screen is one level deeper and always wins the owl:
            the popup's tour changing (an exam appears when she finishes a lesson) never takes it over the player */}
        {createPortal(
          <AnimatePresence>
            {lessonId && <LessonPlayer key={lessonId} lessonId={lessonId} user={user} run={runOf(lessonId)} onClose={() => setLessonId(null)} />}
            {examOpen && <ExamPlayer key={examOpen.id} lesson={examOpen} user={user} onClose={() => setExamId(null)} />}
          </AnimatePresence>,
          document.body
        )}
        </HelpScreen>
      </motion.div>

      <style>{`
        .store-popup.kid-lessons { max-width: 560px; }
        .kl-scroll { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 1rem; padding-right: 0.25rem; }
        .kl-list { display: flex; flex-direction: column; gap: 0.6rem; }
        .kl-title { font-size: 0.95rem; font-weight: 600; opacity: 0.8; padding-left: 0.25rem; }
        .kl-card { display: flex; align-items: center; gap: 1rem; flex: none; min-height: 48px;
          border: 1px solid rgba(0, 180, 216, 0.45); background: rgba(0, 180, 216, 0.07);
          border-radius: 16px; padding: 0.8rem 1rem; color: white; cursor: pointer; text-align: left; }
        .kl-card.finished { border-color: rgba(6, 214, 160, 0.4); }
        .kl-card.exam { border-color: rgba(155, 93, 229, 0.5); background: rgba(155, 93, 229, 0.08); }
        .kl-icon { font-size: 1.8rem; flex-shrink: 0; }
        .kl-info { flex: 1; min-width: 0; }
        .kl-card .kl-info h4 { margin: 0 0 0.2rem 0; font-size: 1.05rem; opacity: 1; letter-spacing: normal; }
        .kl-meta { font-size: 0.8rem; opacity: 0.6; }
        .kl-status { flex-shrink: 0; font-weight: bold; font-size: 0.9rem; color: #a6f0ff; white-space: nowrap; }
      `}</style>
    </motion.div>
  );
};
