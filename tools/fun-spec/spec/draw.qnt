// Ζωγραφιές (draw and guess): shared/fun/draw.ts and the wrapper (start, moves by any kid, over, again). 2-3 kids (seats),
// every kid draws twice, so 4 or 6 rounds. Words are abstract ids 0..9 (the real lists are checked in replay/draw.mjs
// against the rules' own tables); 3 choices, 6 options, 3 wrong guesses end a round (the real numbers); at most MAXS
// strokes (3 here, 60 in the app: replay plays the rules with it set to 3). A stroke's shape (colour, size, points) is a
// flag, `ok`: whether it is a well-formed one; replay sends a real valid or invalid stroke for it.
module draw {
  type Phase = Choose | Drawing | Shown
  type GuessKind = GRight | GWrong | GCrossed | GNone
  type Move =
    | Begin
    | MChoose({ user: int, pick: int })
    | MStroke({ user: int, n: int, ok: bool })
    | MUndo({ user: int, n: int })
    | MClear({ user: int, n: int })
    | MReady({ user: int })
    | MGuess({ user: int, g: GuessKind })
    | MNext({ user: int, round: int })
    | Again

  pure val TRIES = 3
  pure val OPTIONS = 6
  pure val CHOICES = 3
  pure val MAXS = 3
  pure val WORDS = 10

  var players: int
  var round: int
  var phase: Phase
  var drawer: int
  var choices: List[int]
  var word: int                // -1 until she picks
  var options: Set[int]        // empty until she picks
  var strokes: int
  var seq: int
  var ready: bool
  var wrong: Set[int]
  var found: int
  var solvedBy: int            // -1: nobody
  var used: Set[int]
  var failed: int              // ghost: rounds that ended with nobody finding the word
  var lastMove: Move
  var moved: bool
  var games: int

  pure def allWords = 0.to(WORDS - 1)
  pure def rounds(n: int): int = 2 * n
  pure val threes: Set[Set[int]] = allWords.powerset().filter(s => s.size() == CHOICES)
  pure val sixes: Set[Set[int]] = allWords.powerset().filter(s => s.size() == OPTIONS)
  pure def triples(avoid: Set[int]): Set[Set[int]] = threes.filter(s => s.intersect(avoid).size() == 0)
  pure def setOf(l: List[int]): Set[int] = l.indices().map(i => l[i])
  pure def listOf(s: Set[int]): List[int] = s.fold(List(), (l, x) => l.append(x))
  def over: bool = phase == Shown and round >= rounds(players) - 1

  action keep(m: Move): bool = all {
    players' = players, round' = round, phase' = phase, drawer' = drawer, choices' = choices, word' = word, options' = options, strokes' = strokes,
    seq' = seq, ready' = ready, wrong' = wrong, found' = found, solvedBy' = solvedBy, used' = used, failed' = failed, lastMove' = m, moved' = false, games' = games,
  }
  // the fields a move leaves alone are written in each action; `edit` is for the ones that only touch a few
  action edit(m: Move, ph: Phase, w: int, o: Set[int], ch: List[int], st: int, sq: int, rd: bool, wr: Set[int], f: int, sb: int, u: Set[int], fl: int): bool = all {
    players' = players, round' = round, phase' = ph, drawer' = drawer, choices' = ch, word' = w, options' = o, strokes' = st,
    seq' = sq, ready' = rd, wrong' = wr, found' = f, solvedBy' = sb, used' = u, failed' = fl, lastMove' = m, moved' = true, games' = games,
  }

  def inGame(user: int): bool = 0 <= user and user < players

  action choose(user: int, pick: int): bool = {
    val m = MChoose({ user: user, pick: pick })
    if (not(over) and inGame(user) and phase == Choose and user == drawer and 0 <= pick and pick < CHOICES) {
      val w = choices[pick]
      nondet os = sixes.filter(s => s.contains(w)).oneOf()
      edit(m, Drawing, w, os, List(), strokes, seq, ready, wrong, found, solvedBy, used.union(Set(w)), failed)
    } else keep(m)
  }
  action stroke(user: int, n: int, ok: bool): bool = {
    val m = MStroke({ user: user, n: n, ok: ok })
    if (not(over) and inGame(user) and phase == Drawing and user == drawer and n == seq and strokes < MAXS and ok)
      edit(m, phase, word, options, choices, strokes + 1, seq + 1, ready, wrong, found, solvedBy, used, failed)
    else keep(m)
  }
  action undo(user: int, n: int): bool = {
    val m = MUndo({ user: user, n: n })
    if (not(over) and inGame(user) and phase == Drawing and user == drawer and n == seq and strokes > 0)
      edit(m, phase, word, options, choices, strokes - 1, seq + 1, ready, wrong, found, solvedBy, used, failed)
    else keep(m)
  }
  action clear(user: int, n: int): bool = {
    val m = MClear({ user: user, n: n })
    if (not(over) and inGame(user) and phase == Drawing and user == drawer and n == seq and strokes > 0)
      edit(m, phase, word, options, choices, 0, seq + 1, ready, wrong, found, solvedBy, used, failed)
    else keep(m)
  }
  action readyMove(user: int): bool = {
    val m = MReady({ user: user })
    if (not(over) and inGame(user) and phase == Drawing and user == drawer and not(ready))
      edit(m, phase, word, options, choices, strokes, seq, true, wrong, found, solvedBy, used, failed)
    else keep(m)
  }
  // a guess names an option: the word (right), another not crossed out (wrong), one crossed out already, or none of the options
  action guess(user: int, g: GuessKind): bool = {
    val m = MGuess({ user: user, g: g })
    val others = options.exclude(Set(word)).exclude(wrong)
    val ok = not(over) and inGame(user) and phase == Drawing and user != drawer
    if (ok and g == GRight)
      edit(m, Shown, word, options, choices, strokes, seq, ready, wrong, found + 1, user, used, failed)
    else if (ok and g == GWrong and others.size() > 0) {
      val nw = wrong.union(Set(others.fold(-1, (a, x) => if (a == -1 or x < a) x else a)))
      if (nw.size() >= TRIES) edit(m, Shown, word, options, choices, strokes, seq, ready, nw, found, solvedBy, used, failed + 1)
      else edit(m, phase, word, options, choices, strokes, seq, ready, nw, found, solvedBy, used, failed)
    } else keep(m)
  }
  // «Επόμενο»: the next round; anyone may press it, naming the round it is
  action nextRound(user: int, rd: int): bool = {
    val m = MNext({ user: user, round: rd })
    if (not(over) and inGame(user) and phase == Shown and rd == round) {
      nondet ch = triples(used).oneOf()
      all {
        players' = players, round' = round + 1, phase' = Choose, drawer' = (round + 1) % players, choices' = listOf(ch), word' = -1, options' = Set(),
        strokes' = 0, seq' = 0, ready' = false, wrong' = Set(), found' = found, solvedBy' = -1, used' = used, failed' = failed,
        lastMove' = m, moved' = true, games' = games,
      }
    } else keep(m)
  }
  // «Πάλι!»: a finished game starts over (the kid who went second draws first: replay relabels the seats)
  action again = {
    nondet ch = triples(Set()).oneOf()
    if (over) all {
      players' = players, round' = 0, phase' = Choose, drawer' = 0, choices' = listOf(ch), word' = -1, options' = Set(), strokes' = 0, seq' = 0, ready' = false,
      wrong' = Set(), found' = 0, solvedBy' = -1, used' = Set(), failed' = 0, lastMove' = Again, moved' = true, games' = games + 1,
    } else keep(Again)
  }
  action init = {
    nondet n = 2.to(3).oneOf()
    nondet ch = triples(Set()).oneOf()
    all {
      players' = n, round' = 0, phase' = Choose, drawer' = 0, choices' = listOf(ch), word' = -1, options' = Set(), strokes' = 0, seq' = 0, ready' = false,
      wrong' = Set(), found' = 0, solvedBy' = -1, used' = Set(), failed' = 0, lastMove' = Begin, moved' = false, games' = 1,
    }
  }
  action step = {
    nondet u0 = (-1).to(3).oneOf()
    nondet onDrawer = 0.to(2).oneOf()           // the drawer in two of three tries, otherwise anyone
    nondet other = 0.to(2).filter(k => k < players).oneOf()
    nondet pick = (-1).to(3).oneOf()
    nondet gg = Set(GRight, GWrong, GCrossed, GNone).oneOf()
    nondet fresh = 0.to(3).oneOf()
    nondet n0 = (-1).to(6).oneOf()
    nondet ok = Bool.oneOf()
    nondet rd = (-1).to(7).oneOf()
    val du = if (onDrawer < 2) drawer else (if (onDrawer == 2) other else u0)
    val nn = if (fresh < 3) seq else n0
    val rr = if (fresh < 3) round else rd
    any { choose(du, pick), stroke(du, nn, ok), undo(du, nn), clear(du, nn), readyMove(du), guess(if (u0 < 0) other else u0, gg), guess(other, gg), nextRound(u0, rr), nextRound(other, rr), again }
  }

  // ---- invariants ----
  val shapes = all { 2 <= players, players <= 3, 0 <= round, round < rounds(players), 0 <= strokes, strokes <= MAXS, seq >= 0 }
  // every kid draws twice: the drawer goes round the table by the round, and the game has 2 rounds a kid
  val drawerByRound = drawer == round % players
  val everyoneDrawsTwice = rounds(players) == 2 * players and 0.to(2).forall(k => k < players implies 0.to(5).filter(r => r < rounds(players) and r % players == k).size() == 2)
  // the drawer never guesses, nor finds: whoever found the word is a guesser
  val drawerNeverGuesses = solvedBy != drawer and (solvedBy >= 0 implies (0 <= solvedBy and solvedBy < players))
  val guessNeverByDrawer = (moved and (match lastMove { | MGuess(m) => true | _ => false })) implies (match lastMove { | MGuess(m) => m.user != drawer | _ => true })
  // found + failed rounds = rounds played (a round is played once its word is shown)
  val roundsAdd = found + failed == round + (if (phase == Shown) 1 else 0)
  val foundBounded = found <= rounds(players) and failed <= rounds(players)
  // no word twice: the picked words are as many as the rounds started, the choices are unused, the options are 6 holding the word
  val noWordTwice = used.size() == round + (if (phase == Choose) 0 else 1)
  val choicesFresh = phase == Choose implies (choices.length() == CHOICES and setOf(choices).size() == CHOICES and setOf(choices).intersect(used).size() == 0)
  val wordPicked = (phase == Choose) iff (word == -1)
  val wordWasUsed = word >= 0 implies used.contains(word)
  val optionsOk = (phase == Choose) iff (options.size() == 0)
  val optionsHoldWord = phase != Choose implies (options.size() == OPTIONS and options.contains(word))
  val wrongOptions = wrong.subseteq(options) and not(wrong.contains(word)) and wrong.size() <= TRIES
  // a round ends with the word found or 3 wrong
  val shownMeansEnded = phase == Shown implies ((solvedBy >= 0 and wrong.size() < TRIES) or (solvedBy == -1 and wrong.size() == TRIES))
  val drawingIsOpen = phase == Drawing implies (solvedBy == -1 and wrong.size() < TRIES)
  val chooseIsClean = phase == Choose implies (strokes == 0 and seq == 0 and not(ready) and wrong.size() == 0 and solvedBy == -1)
  // a stroke, undo or clear names the number it is: seq counts them, and a repeat (stale n) means nothing
  val repeatIsNull = (moved and (match lastMove { | MStroke(_) => true | MUndo(_) => true | MClear(_) => true | MChoose(_) => true | MReady(_) => true | _ => false })) implies match lastMove {
    | MStroke(m) => m.n != seq
    | MUndo(m) => m.n != seq
    | MClear(m) => m.n != seq
    | MChoose(m) => phase != Choose
    | MReady(m) => ready
    | _ => true
  }
  val nextRepeatIsNull = (moved and (match lastMove { | MNext(_) => true | _ => false })) implies (match lastMove { | MNext(m) => m.round != round | _ => true })
  val guessRepeatIsNull = (moved and (match lastMove { | MGuess(m) => m.g != GRight and m.g != GCrossed | _ => false })) implies true
  val finishedTakesNothing = over implies (0.to(3).forall(u => (-1).to(8).forall(r => not(
    (phase == Shown and not(over)))))) and (over implies phase == Shown)
  val againFresh = (moved and lastMove == Again) implies (round == 0 and found == 0 and failed == 0 and used.size() == 0 and phase == Choose and drawer == 0)
  val inv = all { shapes, drawerByRound, everyoneDrawsTwice, drawerNeverGuesses, guessNeverByDrawer, roundsAdd, foundBounded, noWordTwice, choicesFresh,
    wordPicked, wordWasUsed, optionsOk, optionsHoldWord, wrongOptions, shownMeansEnded, drawingIsOpen, chooseIsClean, repeatIsNull, nextRepeatIsNull, againFresh }

  // ---- witnesses ----
  val neverChosen = phase == Choose
  val neverDrawn = strokes == 0
  val neverUndone = not(moved and (match lastMove { | MUndo(_) => true | _ => false }))
  val neverCleared = not(moved and (match lastMove { | MClear(_) => true | _ => false }))
  val neverReady = not(ready)
  val neverFound = found == 0
  val neverFailed = failed == 0
  val neverOver = not(over)
  val neverOverAllFound = not(over and found == rounds(players))
  val neverOverMixed = not(over and found > 0 and failed > 0)
  val neverSecondDraw = round < players
  val neverCrossed = wrong.size() == 0
  val neverTwoCrossedFound = not(phase == Shown and solvedBy >= 0 and wrong.size() == 2)
  val neverDrawerGuessRefused = not(not(moved) and (match lastMove { | MGuess(m) => m.user == drawer and phase == Drawing | _ => false }))
  val neverStaleStroke = not(not(moved) and (match lastMove { | MStroke(m) => m.user == drawer and m.n != seq and phase == Drawing and m.ok | _ => false }))
  val neverBadStroke = not(not(moved) and (match lastMove { | MStroke(m) => m.user == drawer and m.n == seq and phase == Drawing and not(m.ok) | _ => false }))
  val neverStrokeCap = not(strokes == MAXS)
  val neverCrossedRepeat = not(not(moved) and (match lastMove { | MGuess(m) => m.g == GCrossed and wrong.size() > 0 and phase == Drawing | _ => false }))
  val neverAgain = games == 1
  val neverLateNext = not(not(moved) and (match lastMove { | MNext(m) => m.round != round and phase == Shown | _ => false }))
}
