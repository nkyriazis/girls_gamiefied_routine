// Λέξεις (words from letters): shared/fun/words.ts and the wrapper (start, word/hint/finish by any kid, over, again).
// No turns: every kid hunts at once. A puzzle is W = 16 words (the real «παραμύθι» has 16: replay builds the rules' state on
// it), word i is the i-th of its list. 1-3 kids (seats), goal 6 / 9 / 12 (the real goals by level). A typed word the list
// doesn't have (or a too short one) is the spec's word -1 or 16 or more.
module words {
  type Move = Begin | Word({ user: int, w: int }) | Hint({ user: int, pick: int }) | Finish({ user: int }) | Again

  pure val W = 16

  var players: int
  var goal: int
  var found: List[int]      // the words found, in order
  var by: List[int]         // who found each
  var reached: bool
  var hint: int             // the word the hint is about, -1 none
  var over: bool
  var lastMove: Move
  var moved: bool
  var prevFound: int
  var games: int

  pure def setOf(l: List[int]): Set[int] = l.indices().map(i => l[i])
  def left: Set[int] = 0.to(W - 1).exclude(setOf(found))
  def inGame(user: int): bool = 0 <= user and user < players

  def validWord(user: int, w: int): bool = not(over) and inGame(user) and 0 <= w and w < W and not(setOf(found).contains(w))
  def validHint(user: int, pick: int): bool = not(over) and inGame(user) and (hint == -1 or setOf(found).contains(hint)) and left.contains(pick)
  def validFinish(user: int): bool = not(over) and inGame(user) and reached
  action keep(m: Move): bool = all {
    players' = players, goal' = goal, found' = found, by' = by, reached' = reached, hint' = hint, over' = over,
    lastMove' = m, moved' = false, prevFound' = found.length(), games' = games,
  }

  action word(user: int, w: int): bool = {
    val m = Word({ user: user, w: w })
    // taken only when it is a word of the list, not found yet
    if (validWord(user, w)) {
      val nf = found.append(w)
      all {
        players' = players, goal' = goal, found' = nf, by' = by.append(user), reached' = (reached or nf.length() >= goal),
        hint' = if (hint == w) -1 else hint, over' = (nf.length() >= W), lastMove' = m, moved' = true, prevFound' = found.length(), games' = games,
      }
    } else keep(m)
  }
  // the hint names a word not found yet; one at a time (till it is found)
  action hintMove(user: int, pick: int): bool = {
    val m = Hint({ user: user, pick: pick })
    if (validHint(user, pick))
      all {
        players' = players, goal' = goal, found' = found, by' = by, reached' = reached, hint' = pick, over' = over,
        lastMove' = m, moved' = true, prevFound' = found.length(), games' = games,
      }
    else keep(m)
  }
  action finish(user: int): bool = {
    val m = Finish({ user: user })
    if (validFinish(user))
      all {
        players' = players, goal' = goal, found' = found, by' = by, reached' = reached, hint' = hint, over' = true,
        lastMove' = m, moved' = true, prevFound' = found.length(), games' = games,
      }
    else keep(m)
  }
  // «Πάλι!»: only a finished game; a new puzzle (goal: any level's)
  action again = {
    nondet g = Set(6, 9, 12).oneOf()
    if (over) all {
      players' = players, goal' = g, found' = List(), by' = List(), reached' = false, hint' = -1, over' = false,
      lastMove' = Again, moved' = true, prevFound' = found.length(), games' = games + 1,
    } else keep(Again)
  }
  action init = {
    nondet n = 1.to(3).oneOf()
    nondet g = Set(6, 9, 12).oneOf()
    all {
      players' = n, goal' = g, found' = List(), by' = List(), reached' = false, hint' = -1, over' = false,
      lastMove' = Begin, moved' = false, prevFound' = 0, games' = 1,
    }
  }
  action step = {
    nondet u0 = (-1).to(3).oneOf()
    nondet w0 = (-1).to(16).oneOf()
    nondet fresh = 0.to(3).oneOf()           // three tries in four name a word still to find
    nondet cw = left.union(Set(-1)).oneOf()
    // a hint's word is the system's pick, from what is left (-1 only when nothing is)
    nondet cp = (if (left.size() > 0) left else Set(-1)).oneOf()
    nondet who = 0.to(2).filter(k => k < players).oneOf()
    nondet fin = 0.to(9).oneOf()
    val u = if (u0 < 0 or u0 > 2) who else u0
    val w = if (fresh < 3) cw else w0
    any { word(who, w), word(u, w0), hintMove(who, cp), hintMove(u, cp), finish(if (fin < 2) who else u0), again }
  }

  // ---- invariants ----
  val shapes = all { 1 <= players, players <= 3, found.length() == by.length(), found.length() <= W, Set(6, 9, 12).contains(goal) }
  // no word twice, every found word is the list's, and each has a kid of the game
  val noWordTwice = setOf(found).size() == found.length()
  val foundAreWords = found.indices().forall(i => 0 <= found[i] and found[i] < W)
  val foundByKids = by.indices().forall(i => 0 <= by[i] and by[i] < players)
  // reached exactly once the goal's count is in (and it stays, found never shrinks)
  val reachedMeansGoal = reached iff found.length() >= goal
  // it ends when every word is found, or on «Τέλος», which only a reached goal allows: finish only after the goal
  val overOnlyWhenDone = over implies (found.length() == W or reached)
  val allFoundIsOver = found.length() == W implies over
  // a hint names a word still to find
  val hintOk = hint == -1 or (0 <= hint and hint < W and not(setOf(found).contains(hint)))
  val foundGrowsByOne = (moved and lastMove != Again) implies (found.length() == prevFound or found.length() == prevFound + 1)
  val finishNeedsGoal = (moved and (match lastMove { | Finish(_) => true | _ => false })) implies (reached and over)
  val wordIsNew = (moved and (match lastMove { | Word(m) => true | _ => false })) implies (match lastMove { | Word(m) => found[found.length() - 1] == m.w and by[by.length() - 1] == m.user and found.length() == prevFound + 1 | _ => true })
  // a word sent twice (or a hint, or the end): the second is null
  val repeatIsNull = (moved and lastMove != Again and lastMove != Begin) implies match lastMove {
    | Word(m) => setOf(found).contains(m.w)
    | Finish(_) => over
    | Hint(m) => hint == m.pick or (over and setOf(found).contains(m.pick))
    | _ => true
  }
  val finishedTakesNothing = over implies (0.to(3).forall(u => (-1).to(17).forall(w => not(validWord(u, w)) and not(validHint(u, w)) and not(validFinish(u)))))
  val againFresh = (moved and lastMove == Again) implies (found.length() == 0 and not(reached) and not(over) and hint == -1)
  val inv = all { shapes, noWordTwice, foundAreWords, foundByKids, reachedMeansGoal, overOnlyWhenDone, allFoundIsOver, hintOk, foundGrowsByOne,
    finishNeedsGoal, wordIsNew, repeatIsNull, againFresh }

  // ---- witnesses ----
  val neverFound = found.length() == 0
  val neverTwoKids = not(by.indices().exists(i => by[i] == 0) and by.indices().exists(i => by[i] == 1))
  val neverReached = not(reached)
  val neverFinished = not(over and found.length() < W)
  val neverAllFound = not(found.length() == W)
  val neverHint = hint == -1
  val neverRejectedFound = not(not(moved) and (match lastMove { | Word(m) => inGame(m.user) and 0 <= m.w and m.w < W and setOf(found).contains(m.w) | _ => false }))
  val neverRejectedUnknown = not(not(moved) and (match lastMove { | Word(m) => inGame(m.user) and (m.w < 0 or m.w >= W) | _ => false }))
  val neverRejectedStranger = not(not(moved) and (match lastMove { | Word(m) => not(inGame(m.user)) | _ => false }))
  val neverEarlyFinish = not(not(moved) and (match lastMove { | Finish(m) => inGame(m.user) and not(reached) and not(over) | _ => false }))
  val neverSecondHint = not(not(moved) and (match lastMove { | Hint(m) => inGame(m.user) and hint != -1 and not(over) | _ => false }))
  val neverWonAlone = not(over and players == 1 and found.length() == W)
  val neverAgain = games == 1
}
