// Ηχώ (echo): shared/fun/echo.ts and the wrapper (start, repeat/add by any kid, over, again). 4-6 pads (the real levels),
// 1-3 kids (seats), 3 hearts (the real number). The winning melody length is WIN = 5 here (20 in the app): replay/echo.mjs
// plays the rules with ECHO_WIN set to it, and tests the real 20 on its own.
module echo {
  type Kind = KNone | KRepeat | KWrong | KAdd
  type Last = { by: int, kind: Kind, notes: List[int] }
  type Phase = PRepeat | PAdd
  type Move = Begin | Repeat({ user: int, notes: List[int], length: int, rnd: int }) | Add({ user: int, note: int, length: int }) | Again({ first: int })

  pure val HEARTS = 3
  pure val WIN = 5

  var pads: int
  var melody: List[int]
  var players: int
  var turn: int
  var phase: Phase
  var hearts: int
  var best: int
  var over: bool
  var won: bool
  var seq: int
  var last: Last
  var lastMove: Move
  var moved: bool
  var prevMelody: List[int]
  var prevTurn: int
  var prevHearts: int
  var prevBest: int
  var prevPhase: Phase
  var games: int

  pure def noLast: Last = { by: -1, kind: KNone, notes: List() }
  pure def isNote(n: int, p: int): bool = 0 <= n and n < p
  // the first place `got` differs from the melody (-1: none)
  pure def wrongAt(got: List[int], m: List[int]): int =
    range(0, got.length()).foldl(-1, (acc, i) => if (acc == -1 and got[i] != m[i]) i else acc)

  def validRepeat(user: int, notes: List[int], ln: int): bool = and {
    not(over), user == turn, ln == melody.length(), phase == PRepeat,
    notes.length() >= 1, notes.length() <= melody.length(), notes.indices().forall(i => isNote(notes[i], pads)),
    // a right start that stops short of the whole melody means nothing yet
    wrongAt(notes, melody) >= 0 or notes.length() == melody.length(),
  }
  def validAdd(user: int, note: int, ln: int): bool = and {
    not(over), user == turn, ln == melody.length(), phase == PAdd, isNote(note, pads),
  }

  action keep(m: Move): bool = all {
    pads' = pads, melody' = melody, players' = players, turn' = turn, phase' = phase, hearts' = hearts, best' = best, over' = over, won' = won,
    seq' = seq, last' = last, lastMove' = m, moved' = false, prevMelody' = melody, prevTurn' = turn, prevHearts' = hearts, prevBest' = best, prevPhase' = phase, games' = games,
  }
  action ghosts(m: Move): bool = all { lastMove' = m, moved' = true, prevMelody' = melody, prevTurn' = turn, prevHearts' = hearts, prevBest' = best, prevPhase' = phase }
  pure def maxOf(a: int, b: int): int = if (a > b) a else b

  action repeat(user: int, notes: List[int], ln: int, rnd: int): bool = {
    val m = Repeat({ user: user, notes: notes, length: ln, rnd: rnd })
    if (validRepeat(user, notes, ln)) {
      val w = wrongAt(notes, melody)
      if (w >= 0) all {
        // a wrong note costs a heart; she tries again (turn and phase stay)
        pads' = pads, melody' = melody, players' = players, turn' = turn, phase' = phase, hearts' = hearts - 1, best' = best,
        over' = (hearts - 1 <= 0), won' = won, seq' = seq + 1, last' = { by: user, kind: KWrong, notes: notes.slice(0, w + 1) },
        games' = games, ghosts(m),
      } else if (players == 1) {
        val nm = melody.append(rnd)
        val win = nm.length() >= WIN
        all {
          pads' = pads, melody' = nm, players' = players, turn' = turn, phase' = phase, hearts' = hearts,
          best' = if (win) nm.length() else maxOf(best, melody.length()),
          over' = win, won' = win, seq' = seq + 1, last' = { by: user, kind: KRepeat, notes: notes }, games' = games, ghosts(m),
        }
      } else all {
        pads' = pads, melody' = melody, players' = players, turn' = turn, phase' = PAdd, hearts' = hearts,
        best' = maxOf(best, melody.length()), over' = over, won' = won, seq' = seq + 1,
        last' = { by: user, kind: KRepeat, notes: notes }, games' = games, ghosts(m),
      }
    } else keep(m)
  }
  action add(user: int, note: int, ln: int): bool = {
    val m = Add({ user: user, note: note, length: ln })
    if (validAdd(user, note, ln)) {
      val nm = melody.append(note)
      val win = nm.length() >= WIN
      all {
        pads' = pads, melody' = nm, players' = players, turn' = (turn + 1) % players, phase' = PRepeat, hearts' = hearts,
        best' = if (win) nm.length() else best, over' = win, won' = win, seq' = seq + 1, last' = { by: user, kind: KAdd, notes: List(note) },
        games' = games, ghosts(m),
      }
    } else keep(m)
  }
  // «Πάλι!»: only a finished game starts over, a new melody of one note, the hearts full
  action again = {
    nondet f = 0.to(5).filter(x => x < pads).oneOf()
    val m = Again({ first: f })
    if (over) all {
      pads' = pads, melody' = List(f), players' = players, turn' = 0, phase' = PRepeat, hearts' = HEARTS, best' = 0, over' = false, won' = false, seq' = 0,
      last' = noLast, games' = games + 1, ghosts(m),
    } else keep(m)
  }

  action init = {
    nondet p = 4.to(6).oneOf()
    nondet n = 1.to(3).oneOf()
    nondet f = 0.to(5).filter(x => x < p).oneOf()
    all {
      pads' = p, melody' = List(f), players' = n, turn' = 0, phase' = PRepeat, hearts' = HEARTS, best' = 0, over' = false, won' = false, seq' = 0, last' = noLast,
      lastMove' = Begin, moved' = false, prevMelody' = List(f), prevTurn' = 0, prevHearts' = HEARTS, prevBest' = 0, prevPhase' = PRepeat, games' = 1,
    }
  }

  // attempts a screen could send: the melody itself, a right start, a wrong note somewhere, a bad note, too long, empty
  def attempts: Set[List[int]] = {
    val m = melody
    Set(m, List(), m.append(0)).union(m.indices().map(k => m.slice(0, k)))
      .union(m.indices().map(j => m.replaceAt(j, (m[j] + 1) % pads)))
      .union(m.indices().map(j => m.slice(0, j).append((m[j] + 1) % pads)))
      .union(m.indices().map(j => m.replaceAt(j, pads)))
      .union(m.indices().map(j => m.replaceAt(j, -1)))
  }
  action step = {
    nondet user = (-1).to(3).oneOf()
    nondet onTurn = Bool.oneOf()
    nondet exact = Bool.oneOf()
    nondet notes = attempts.oneOf()
    nondet len = (-1).to(6).oneOf()
    nondet atLen = Bool.oneOf()
    nondet note = (-1).to(6).oneOf()
    nondet rnd = 0.to(5).filter(x => x < pads).oneOf()
    val u = if (onTurn) turn else user
    val l = if (atLen) melody.length() else len
    any { repeat(u, if (exact) melody else notes, l, rnd), add(u, note, l), again }
  }

  // ---- invariants ----
  val shapes = all { 4 <= pads, pads <= 6, 1 <= players, players <= 3, 0 <= turn, turn < players, melody.length() >= 1 }
  val notesInRange = melody.indices().forall(i => isNote(melody[i], pads))
  val heartsSane = 0 <= hearts and hearts <= HEARTS
  // hearts only fall, one at a time, and only on a wrong attempt
  val heartsFallOnWrong = (moved and (match lastMove { | Again(_) => false | _ => true })) implies (hearts == prevHearts or (hearts == prevHearts - 1 and last.kind == KWrong))
  val overMeansWonOrNoHearts = over == (won or hearts == 0)
  val wonMeansLong = won implies (melody.length() >= WIN and best == melody.length() and hearts > 0)
  val longMeansWon = melody.length() >= WIN implies won
  val lostMeansNoHearts = (over and not(won)) implies hearts == 0
  // the melody grows by one, only by an add (or alone, by the repeat that was right); it keeps what it had
  val growsByOne = (moved and lastMove != Begin) implies match lastMove {
    | Again(_) => true
    | _ => (melody.length() == prevMelody.length() or melody.length() == prevMelody.length() + 1) and prevMelody.indices().forall(i => melody[i] == prevMelody[i])
  }
  val growthHasACause = (moved and melody.length() > prevMelody.length()) implies (last.kind == KAdd or (last.kind == KRepeat and players == 1))
  val addAddsExactlyHerNote = (moved and last.kind == KAdd) implies (melody[melody.length() - 1] == last.notes[0] and last.notes.length() == 1)
  val noGrowthWithoutCause = (moved and last.kind == KWrong) implies melody == prevMelody
  // turns: they pass only by an add, round the table
  val turnMovesOnAdd = (moved and lastMove != Begin) implies match lastMove {
    | Again(_) => turn == 0
    | _ => if (last.kind == KAdd) turn == (prevTurn + 1) % players else turn == prevTurn
  }
  val aloneAlwaysRepeats = players == 1 implies phase == PRepeat
  val addPhaseAfterRightRepeat = (moved and last.kind == KRepeat and players >= 2) implies (phase == PAdd and prevPhase == PRepeat)
  val bestBounded = best <= melody.length() and best >= prevBest or lastMove == Begin or (moved and (match lastMove { | Again(_) => true | _ => false }))
  val bestNeverFalls = (moved and (match lastMove { | Again(_) => false | _ => true })) implies best >= prevBest
  val seqCountsMoves = seq >= 0
  val seqStepsByOne = (moved and (match lastMove { | Again(_) => false | Begin => false | _ => true })) implies seq == (if (last.kind == KNone) -1 else seq)
  val lastBy = last.kind != KNone implies (0 <= last.by and last.by < players)
  val lastNotesInRange = last.notes.indices().forall(i => isNote(last.notes[i], pads))
  val lastMatchesMelody = (last.kind == KRepeat and players >= 2 and phase == PAdd) implies last.notes == melody
  // a move sent twice is null the second time wherever that can be told: a right repeat (the phase moved on), an add (the length moved)
  // — not a wrong attempt: that is a try, and the same try again is a new one
  val repeatIsNull = (moved and lastMove != Begin) implies match lastMove {
    | Repeat(m) => last.kind == KWrong or not(validRepeat(m.user, m.notes, m.length))
    | Add(m) => not(validAdd(m.user, m.note, m.length))
    | _ => true
  }
  val overTakesNothing = over implies (0.to(3).forall(u => (-1).to(6).forall(l => not(validAdd(u, 0, l)) and attempts.forall(a => not(validRepeat(u, a, l))))))
  val againFresh = (moved and (match lastMove { | Again(_) => true | _ => false })) implies (melody.length() == 1 and hearts == HEARTS and best == 0 and not(over) and last.kind == KNone and seq == 0)
  val inv = all { shapes, notesInRange, heartsSane, heartsFallOnWrong, overMeansWonOrNoHearts, wonMeansLong, longMeansWon, lostMeansNoHearts,
    growsByOne, growthHasACause, addAddsExactlyHerNote, noGrowthWithoutCause, turnMovesOnAdd, aloneAlwaysRepeats, addPhaseAfterRightRepeat,
    bestNeverFalls, lastBy, lastNotesInRange, lastMatchesMelody, repeatIsNull, overTakesNothing, againFresh }

  // ---- witnesses ----
  val neverRight = not(moved and last.kind == KRepeat)
  val neverWrong = not(moved and last.kind == KWrong)
  val neverAdd = not(moved and last.kind == KAdd)
  val neverTwoHearts = hearts > 1
  val neverNoHearts = not(over and not(won))
  val neverWon = not(won)
  val neverWonAlone = not(won and players == 1)
  val neverWonTogether = not(won and players >= 2)
  val neverLostTogether = not(over and not(won) and players >= 2)
  val neverRejectedStale = not(not(moved) and match lastMove { | Repeat(m) => m.length != melody.length() and m.user == turn and not(over) | Add(m) => m.length != melody.length() and m.user == turn and not(over) | _ => false })
  val neverRejectedIncomplete = not(not(moved) and match lastMove { | Repeat(m) => m.user == turn and m.length == melody.length() and m.notes.length() >= 1 and m.notes.length() < melody.length() and wrongAt(m.notes, melody) == -1 and not(over) | _ => false })
  val neverRejectedPhase = not(not(moved) and match lastMove { | Add(m) => m.user == turn and m.length == melody.length() and phase == PRepeat and not(over) | _ => false })
  val neverRejectedWrongKid = not(not(moved) and match lastMove { | Repeat(m) => m.user != turn and m.user >= 0 and m.user < players | _ => false })
  val neverRejectedBadNote = not(not(moved) and match lastMove { | Add(m) => m.user == turn and m.length == melody.length() and phase == PAdd and not(isNote(m.note, pads)) | _ => false })
  val neverAgain = games == 1
  val neverAfterOver = not(over and not(moved) and (match lastMove { | Repeat(m) => m.user == turn | _ => false }))
}
