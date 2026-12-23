import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useGame } from '../context/GameContext';
import { api } from '../api';
import type { Exercise, GroupGame, User } from '@shared/types';
import { useAppSounds } from '../hooks/useAppSounds';
import { SmartIcon } from './SmartIcon';
import { help } from '../help/anchors';
import { HelpScreen } from '../help/HelpProvider';
import { gameResultsTour, gameTour, gameWaitTour } from './GroupGameScreen.help';

// Sub-components for exercise types
import { MultipleChoiceRenderer } from './exercises/MultipleChoiceRenderer';
import { TrueFalseRenderer } from './exercises/TrueFalseRenderer';
import { MatchPairsRenderer } from './exercises/MatchPairsRenderer';
import { OrderingRenderer } from './exercises/OrderingRenderer';
import { FillBlankRenderer } from './exercises/FillBlankRenderer';
import { NumberInputRenderer } from './exercises/NumberInputRenderer';
import { sfx, sound } from '../sound/sfx';
import { currentQuestion, playerOnTurn } from '@shared/groupGame';
import { mayAnswer, turnLine, turnSoundDue } from '../context/groupTurn';

interface GroupGameScreenProps {
  game: GroupGame;
  onClose: () => void;
}

export const GroupGameScreen: React.FC<GroupGameScreenProps> = ({ game, onClose }) => {
  const { users, groupGames, view } = useGame();
  const { playSuccess, playError, playComplete } = useAppSounds();
  
  // The game as the latest STATE has it
  const currentGame = useMemo(() =>
    groupGames.find(g => g.id === game.id) || game,
  [groupGames, game]);

  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [submittingUser, setSubmittingUser] = useState<string | null>(null);
  // What the server said about the answer just sent: its stars, not the next question's
  const [feedback, setFeedback] = useState<{ userId: string, correct: boolean, stars: number } | null>(null);

  // Load the game's questions
  useEffect(() => {
    const loadExercises = async () => {
      try {
        const allExercises = await api.getExercises();
        const questions = currentGame.exerciseIds.map((id: string) => 
          allExercises.find(e => e.id === id)
        ).filter(Boolean) as Exercise[];
        setExercises(questions);
      } catch (err) {
        console.error('Failed to load the game\'s questions:', err);
      } finally {
        setIsLoading(false);
      }
    };
    loadExercises();
  }, [currentGame.exerciseIds]);

  // Overall question index (answers accumulate across rounds). Past the end once the last answer
  // is in: the last question stays under its feedback until the results show.
  const overallQuestionIndex = currentQuestion(currentGame);
  const currentExercise = exercises[Math.min(overallQuestionIndex, exercises.length - 1)];
  
  const players = useMemo(() => 
    currentGame.playerIds.map((id: string) => users.find(u => u.id === id)).filter(Boolean) as User[],
  [currentGame.playerIds, users]);

  // The server takes an answer only from this player (shared/groupGame.ts)
  const nextPlayerId = playerOnTurn(currentGame, players.map(p => p.id)) ?? currentGame.playerIds[0];

  // On her own device only she answers, and only on her turn (#181); every other screen answers for whoever is on turn
  const may = mayAnswer(view, currentGame.completedAt ? undefined : nextPlayerId);
  const line = currentGame.completedAt ? null : turnLine(view, nextPlayerId, players.find(p => p.id === nextPlayerId)?.name);

  // The turn coming to her sounds once (the first turn this page sees doesn't: `before` starts as the turn it found)
  const before = useRef<string | undefined>(currentGame.completedAt ? undefined : nextPlayerId);
  const turnNow = currentGame.completedAt ? undefined : nextPlayerId;
  useEffect(() => {
    if (turnSoundDue(view, before.current, turnNow)) sfx('done');
    before.current = turnNow;
  }, [view, turnNow]);

  const handleAnswer = async (answer: unknown) => {
    if (submittingUser || feedback || !may) return;
    
    setSubmittingUser(nextPlayerId);
    try {
      const result = await api.answerGroupGame(currentGame.id, nextPlayerId, currentExercise.id, answer);
      
      setFeedback({ userId: nextPlayerId, correct: result.correct, stars: result.earnedStars });
      if (result.correct) {
        playSuccess();
        sfx('stars', { delay: 350 });
      } else {
        playError();
      }

      // Clear feedback after 1.5s; the last answer's then gives way to the results
      setTimeout(() => {
        setFeedback(null);
        setSubmittingUser(null);
        if (result.game.completedAt) {
          playComplete();
        }
      }, 1500);

    } catch (err) {
      // Refused (another screen answered first, or it isn't this question any more): say nothing,
      // the next STATE shows where the game is
      console.error('Answer submission failed:', err);
      setSubmittingUser(null);
    }
  };

  if (isLoading) return <div className="game-loading">Προετοιμασία ερωτήσεων...<style>{styles}</style></div>;
  if (!currentExercise && !currentGame.completedAt) return <div className="game-error">Σφάλμα φόρτωσης άσκησης.</div>;

  // Final Results Screen, once the last answer's «+⭐» has shown
  if (currentGame.completedAt && !feedback) {
    return (
      <HelpScreen tour={gameResultsTour()}>
      <motion.div 
        className="game-container results-screen"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
      >
        <div className="results-card">
          <h1>Μπράβο! 🎉</h1>
          <h3>Το παιχνίδι ολοκληρώθηκε!</h3>
          
          <div className="final-scores" {...help('game.scores')}>
            {players.map((player: User) => (
              <div key={player.id} className="player-result">
                <div className="player-avatar">
                   <SmartIcon value={player.avatar} />
                </div>
                <div className="player-info">
                  <span className="player-name">{player.name}</span>
                  <span className="player-stars">⭐ {currentGame.totalStarsEarned[player.id] || 0}</span>
                </div>
              </div>
            ))}
          </div>

          <motion.button 
            className="finish-btn"
            {...help('game.finish')}
            {...sound('close')}
            onClick={onClose}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
          >
            Επιστροφή στο Ταμπλό
          </motion.button>
        </div>
        <style>{styles}</style>
      </motion.div>
      </HelpScreen>
    );
  }

  // Keyed on the question and the player: each player meets the question fresh (pairs to match,
  // the first order, empty gaps and digits), not as the last player left it
  const turnKey = `${overallQuestionIndex}:${nextPlayerId}`;
  const renderExercise = () => {
    switch (currentExercise.type) {
      case 'multiple-choice':
        return <MultipleChoiceRenderer key={turnKey} exercise={currentExercise} onAnswer={handleAnswer} disabled={!!submittingUser || !may} />;
      case 'true-false':
        return <TrueFalseRenderer key={turnKey} exercise={currentExercise} onAnswer={handleAnswer} disabled={!!submittingUser || !may} />;
      case 'match-pairs':
        return <MatchPairsRenderer key={turnKey} exercise={currentExercise} onAnswer={handleAnswer} disabled={!!submittingUser || !may} />;
      case 'ordering':
        return <OrderingRenderer key={turnKey} exercise={currentExercise} onAnswer={handleAnswer} disabled={!!submittingUser || !may} />;
      case 'fill-blank':
        return <FillBlankRenderer key={turnKey} exercise={currentExercise} onAnswer={handleAnswer} disabled={!!submittingUser || !may} />;
      case 'number-input':
        return <NumberInputRenderer key={turnKey} exercise={currentExercise} onAnswer={handleAnswer} disabled={!!submittingUser || !may} />;
      default:
        return <div>Τύπος άσκησης μη διαθέσιμος</div>;
    }
  };

  return (
    <HelpScreen tour={line?.waiting ? gameWaitTour() : gameTour(currentExercise?.type)}>
    <div className="game-container">
      {/* Header Info */}
      <div className="game-header">
        <div className="game-progress" {...help('game.progress')}>
          <div className="round-indicator">Γύρος {currentGame.currentRound} / {currentGame.totalRounds}</div>
          <div className="question-indicator">Ερώτηση {Math.min(currentGame.currentQuestionIndex + 1, currentGame.questionsPerRound)} / {currentGame.questionsPerRound}</div>
        </div>
        
        <div className="players-scores" {...help('game.turn')}>
          {players.map((player: User) => (
            <div key={player.id} className={`player-puck ${!currentGame.completedAt && nextPlayerId === player.id ? 'active-turn' : ''}`}>
              <span className="player-puck-name">{player.name}</span>
              <span className="player-puck-stars">⭐ {currentGame.totalStarsEarned[player.id] || 0}</span>
            </div>
          ))}
        </div>

        <button className="exit-game-btn" onClick={onClose} {...help('game.exit')} {...sound('close')}>✕ Κλείσιμο</button>
      </div>

      <AnimatePresence mode="wait">
        <motion.div 
          key={currentExercise.id}
          className="exercise-stage"
          initial={{ x: 300, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: -300, opacity: 0 }}
          transition={{ type: "spring", stiffness: 300, damping: 30 }}
        >
          <div className="exercise-content" {...help('game.question')}>
            <div className="exercise-reward">⭐ {currentExercise.stars}</div>
            <h1 className="exercise-title">{currentExercise.title}</h1>
            {currentExercise.body && <p className="exercise-body">{currentExercise.body}</p>}
            
            {currentExercise.figure && (
              <div className="exercise-figure">
                <SmartIcon value={currentExercise.figure} size={300} style={{ borderRadius: '1rem' }} />
              </div>
            )}

            {'question' in currentExercise && currentExercise.question && (
              <div className="exercise-question">
                {currentExercise.question}
              </div>
            )}

            {line && (
              <div className={`turn-line ${line.waiting ? 'waiting' : 'mine'}`} role="status" {...(line.waiting ? help('game.waiting') : {})}>
                {line.text}
              </div>
            )}

            {/* Not her turn: the answers can be read but nothing in them can be pressed (inert: no tap, no focus) */}
            <div className={`renderer-container ${may ? '' : 'not-yours'}`} {...help('game.answer')} inert={!may}>
               {renderExercise()}
            </div>
          </div>
        </motion.div>
      </AnimatePresence>

      {/* Answer Feedback Overlay */}
      <AnimatePresence>
        {feedback && (
          <motion.div 
            className={`feedback-overlay ${feedback.correct ? 'correct' : 'incorrect'}`}
            // Centred by Framer's x/y: its scale replaces a CSS transform
            initial={{ scale: 0.5, opacity: 0, x: '-50%', y: '-50%' }}
            animate={{ scale: 1, opacity: 1, x: '-50%', y: '-50%' }}
            exit={{ scale: 1.5, opacity: 0, x: '-50%', y: '-50%' }}
          >
            <div className="feedback-icon">
              {feedback.correct ? '✨' : '❌'}
            </div>
            <div className="feedback-text">
              {feedback.correct ? '+⭐' + feedback.stars : 'Δοκίμασε ξανά!'}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <style>{styles}</style>
    </div>
    </HelpScreen>
  );
};

// Both the game and its results screen mount these
const styles = `
        .game-container {
          position: fixed;
          top: 0;
          left: 0;
          width: 100vw;
          height: 100vh;
          background: radial-gradient(circle at center, #2a2a4a 0%, #000 100%);
          z-index: var(--z-player);
          color: white;
          display: flex;
          flex-direction: column;
          overflow: hidden;
        }

        /* One row on the kiosk. On a phone it wraps: the round and «✕ Κλείσιμο» on the first row,
           the players' pucks on their own row under them, so the exit is never off screen. */
        .game-header {
          padding: 1.5rem 2rem;
          display: flex;
          flex-wrap: wrap;
          gap: 0.75rem;
          justify-content: space-between;
          align-items: center;
          background: rgba(255, 255, 255, 0.05);
          border-bottom: 1px solid rgba(255, 255, 255, 0.1);
        }
        @media (max-width: 600px) {
          .game-header { padding: 0.75rem 1rem; row-gap: 0.6rem; }
          .game-header .players-scores {
            order: 3;
            flex-basis: 100%;
            min-width: 0;
            flex-wrap: wrap;
            justify-content: center;
            gap: 0.5rem;
          }
          .game-header .player-puck.active-turn { transform: scale(1.05); }
        }

        .game-progress {
          display: flex;
          flex-direction: column;
          gap: 0.25rem;
        }

        .round-indicator {
          font-weight: bold;
          color: gold;
        }

        .question-indicator {
          font-size: 0.9rem;
          opacity: 0.7;
        }

        .players-scores {
          display: flex;
          gap: 1rem;
        }

        .player-puck {
          background: rgba(255, 255, 255, 0.1);
          padding: 0.5rem 1rem;
          border-radius: 2rem;
          display: flex;
          gap: 0.75rem;
          align-items: center;
          border: 2px solid rgba(255,255,255,0.1);
          transition: all 0.3s;
          opacity: 0.6;
        }

        .player-puck.active-turn {
          border-color: gold;
          background: rgba(255, 215, 0, 0.15);
          transform: scale(1.1);
          opacity: 1;
          box-shadow: 0 0 15px rgba(255, 215, 0, 0.2);
        }

        .player-puck-stars {
          color: gold;
          font-weight: bold;
        }

        .exit-game-btn {
          background: rgba(255, 71, 87, 0.2);
          border: 2px solid rgba(255, 71, 87, 0.5);
          color: white;
          padding: 0.5rem 1.2rem;
          flex-shrink: 0;
          border-radius: 1rem;
          cursor: pointer;
          font-size: 1.2rem;
          display: flex;
          align-items: center;
          justify-content: center;
          transition: all 0.2s;
          font-weight: bold;
        }

        .exit-game-btn:active {
          background: #ff4757;
          transform: scale(0.95);
        }

        .exercise-stage {
          flex: 1;
          min-height: 0;
          overflow-y: auto; /* what doesn't fit scrolls inside the stage, the header stays */
          display: flex;
          justify-content: center;
          align-items: safe center;
          padding: 2rem;
          max-width: 1000px;
          margin: 0 auto;
          width: 100%;
        }

        .exercise-content {
          width: 100%;
          display: flex;
          flex-direction: column;
          align-items: center;
          text-align: center;
          gap: 1.5rem;
        }

        .exercise-reward {
          background: rgba(255, 215, 0, 0.12);
          border: 2px solid rgba(255, 215, 0, 0.5);
          color: gold;
          font-size: 1.3rem;
          font-weight: bold;
          padding: 0.35rem 1.2rem;
          border-radius: 2rem;
        }

        .exercise-title {
          font-size: 2.2rem;
          margin: 0;
          color: #fff;
          text-shadow: 0 4px 10px rgba(0,0,0,0.5);
        }

        .exercise-body {
          font-size: 1.2rem;
          opacity: 0.8;
          max-width: 800px;
        }

        .exercise-figure {
          max-width: 400px;
          border-radius: 1rem;
          overflow: hidden;
          box-shadow: 0 10px 30px rgba(0,0,0,0.5);
          border: 4px solid rgba(255,255,255,0.1);
        }

        .exercise-figure img {
          width: 100%;
          display: block;
        }

        .exercise-question {
          font-size: 1.8rem;
          font-weight: bold;
          margin: 1rem 0;
          color: #a0a0ff;
        }

        .turn-line {
          font-size: clamp(1rem, 3.2dvh, 1.4rem);
          font-weight: bold;
          padding: 0.4rem 1.2rem;
          border-radius: 2rem;
          max-width: 100%;
        }
        .turn-line.mine { color: #1a1a2e; background: gold; }
        .turn-line.waiting { color: #fff; background: rgba(255, 255, 255, 0.14); border: 2px solid rgba(255, 255, 255, 0.3); }
        .renderer-container.not-yours { filter: grayscale(0.6); } /* disabled already dims them; still readable */

        .renderer-container {
          width: 100%;
          max-width: 800px;
          min-height: 200px;
        }

        /* A short screen (800x480): the question, the turn line and the first answers fit above the fold */
        @media (max-height: 560px) {
          .game-header { padding: 0.5rem 1.5rem; }
          .exercise-stage { padding: 0.5rem 1.5rem; }
          .exercise-content { gap: 0.5rem; }
          .exercise-reward { font-size: 1rem; padding: 0.15rem 0.8rem; }
          .exercise-title { font-size: 1.6rem; }
          .exercise-question { font-size: 1.4rem; margin: 0.25rem 0; }
          .renderer-container { min-height: 0; }
        }

        /* Results Screen */
        .results-screen {
          justify-content: center;
          align-items: center;
        }

        .results-card {
          background: rgba(255, 255, 255, 0.05);
          padding: 4rem;
          border-radius: 3rem;
          border: 2px solid gold;
          text-align: center;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 2rem;
          box-shadow: 0 0 100px rgba(255, 215, 0, 0.2);
        }

        .results-card h1 {
          font-size: 4rem;
          margin: 0;
          background: linear-gradient(to bottom, #fff, gold);
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
        }

        .final-scores {
          display: flex;
          gap: 3rem;
          margin: 2rem 0;
        }

        .player-result {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 1rem;
        }

        .player-result .player-avatar {
          font-size: 5rem;
          background: rgba(255,255,255,0.1);
          width: 120px;
          height: 120px;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          border: 4px solid rgba(255,255,255,0.2);
        }

        .player-info {
          display: flex;
          flex-direction: column;
        }

        .player-name {
          font-size: 1.5rem;
          font-weight: bold;
        }

        .player-stars {
          font-size: 2rem;
          color: gold;
          font-weight: bold;
        }

        .finish-btn {
          background: gold;
          color: black;
          border: none;
          padding: 1.2rem 3rem;
          border-radius: 2rem;
          font-size: 1.4rem;
          font-weight: bold;
          cursor: pointer;
        }

        /* On a phone the card fits the width: less padding, smaller avatars and title */
        @media (max-width: 600px) {
          .results-card {
            box-sizing: border-box;
            max-width: calc(100vw - 32px);
            padding: 2rem 1.25rem;
            border-radius: 2rem;
            gap: 1.25rem;
          }
          .results-card h1 { font-size: 2.6rem; }
          .final-scores { gap: 1.5rem; margin: 0.5rem 0; flex-wrap: wrap; justify-content: center; }
          .player-result .player-avatar { width: 88px; height: 88px; font-size: 3.5rem; }
          .finish-btn { padding: 1rem 2rem; }
        }

        /* Feedback Overlay */
        .feedback-overlay {
          position: fixed;
          top: 50%;
          left: 50%;
          z-index: calc(var(--z-player) + 10);
          padding: 3rem 5rem;
          border-radius: 2rem;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 1rem;
          pointer-events: none;
        }

        .feedback-overlay.correct {
          background: rgba(46, 213, 115, 0.95);
          box-shadow: 0 0 50px rgba(46, 213, 115, 0.5);
        }

        .feedback-overlay.incorrect {
          background: rgba(255, 71, 87, 0.95);
          box-shadow: 0 0 50px rgba(255, 71, 87, 0.5);
        }

        .feedback-icon {
          font-size: 5rem;
        }

        .feedback-text {
          font-size: 2.5rem;
          font-weight: bold;
          text-shadow: 0 2px 10px rgba(0,0,0,0.3);
        }

        .game-loading {
          position: fixed;
          top: 0;
          left: 0;
          width: 100vw;
          height: 100vh;
          background: #000;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 2rem;
          color: white;
          z-index: var(--z-player);
        }
`;
