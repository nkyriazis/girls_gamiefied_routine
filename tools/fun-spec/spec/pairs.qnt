// Ζευγάρια (pairs): the rules of shared/fun/pairs.ts and the wrapper around them (backend/src/funGames.ts:
// start, move by any kid, over, again). Small board: 3 pictures, 6 cards, 1-3 kids. Kid ids are 0..players-1.
// The deal (which picture where) is chosen by init from a few layouts; `start` itself is checked in replay/pairs.mjs.
module pairs {
  type Move = Begin | Flip({ user: int, index: int }) | Again

  pure val PICS = 3
  pure val N = 6

  var cards: List[int]
  var found: List[int]      // per card: the kid who found its pair, -1 while face down
  var open: List[int]       // the cards turned over now (0-2); a miss stays until the next flip
  var turn: int
  var flips: int
  var players: int
  var completed: bool       // the wrapper's completedAt
  var lastMove: Move
  var moved: bool           // ghost: the last event changed the state (a move that is not null)
  var prevTurn: int         // ghost: the turn before the last event
  var prevFound: int        // ghost: cards found before the last event
  var games: int            // ghost: starts so far

  pure def foundCount(f: List[int]): int = f.indices().filter(i => f[i] >= 0).size()

  // Whether `user`'s flip of `index` means something now (what the rules answer with a state, not null)
  def valid(user: int, index: int): bool = and {
    not(completed),                         // the wrapper: a finished game takes no move
    user == turn,                           // (a kid who is not in the game is never on turn)
    0 <= index, index < N,
    found[index] == -1,
    not(open.length() == 1 and open[0] == index),
  }
  val over = found.indices().forall(i => found[i] >= 0)

  action unchanged(m: Move): bool = all {
    cards' = cards, found' = found, open' = open, turn' = turn, flips' = flips, players' = players, completed' = completed,
    lastMove' = m, moved' = false, prevTurn' = turn, prevFound' = foundCount(found), games' = games,
  }

  action flip(user: int, index: int): bool =
    if (valid(user, index)) {
      val first = if (open.length() == 1) open[0] else -1
      val hit = open.length() == 1 and cards[open[0]] == cards[index]
      val nf = if (hit) found.replaceAt(first, user).replaceAt(index, user) else found
      val no = if (open.length() != 1) List(index) else if (hit) List() else List(first, index)
      val nt = if (open.length() == 1 and not(hit)) (turn + 1) % players else turn
      all {
        cards' = cards, found' = nf, open' = no, turn' = nt, flips' = flips + 1, players' = players,
        completed' = nf.indices().forall(i => nf[i] >= 0),
        lastMove' = Flip({ user: user, index: index }), moved' = true, prevTurn' = turn, prevFound' = foundCount(found), games' = games,
      }
    } else unchanged(Flip({ user: user, index: index }))

  // «Πάλι!»: only a finished game starts over (the kid who went second starts: replay checks the order); the deal is new
  action again = {
    nondet c = layouts.oneOf()
    if (completed) all {
      cards' = c, found' = List(-1, -1, -1, -1, -1, -1), open' = List(), turn' = 0, flips' = 0, players' = players,
      completed' = false, lastMove' = Again, moved' = true, prevTurn' = turn, prevFound' = foundCount(found), games' = games + 1,
    } else unchanged(Again)
  }

  pure val layouts = Set(List(0, 0, 1, 1, 2, 2), List(0, 1, 2, 0, 1, 2), List(0, 1, 1, 2, 2, 0), List(0, 1, 2, 2, 1, 0))

  action init = {
    nondet n = 1.to(3).oneOf()
    nondet c = layouts.oneOf()
    all {
      cards' = c, found' = List(-1, -1, -1, -1, -1, -1), open' = List(), turn' = 0, flips' = 0, players' = n, completed' = false,
      lastMove' = Begin, moved' = false, prevTurn' = 0, prevFound' = 0, games' = 1,
    }
  }

  action step = {
    nondet user = (-1).to(3).oneOf()      // 3 is never a kid; -1 is not an id at all
    nondet index = (-1).to(6).oneOf()     // -1 and 6 are off the board
    // a kid on turn is tried more often than chance gives, so runs reach the end
    nondet onTurn = Bool.oneOf()
    any { flip(if (onTurn) turn else user, index), again }
  }

  // ---- invariants ----
  val sound = 0.to(PICS - 1).forall(p => cards.indices().filter(i => cards[i] == p).size() == 2)
  val shapes = all { cards.length() == N, found.length() == N, open.length() <= 2, 1 <= players, players <= 3, 0 <= turn, turn < players }
  // no card found twice: a found card's twin is found by the same kid, so pairs are whole, and the count is even
  val pairsWhole = found.indices().forall(i => found[i] >= 0 implies
    cards.indices().exists(j => j != i and cards[j] == cards[i] and found[j] == found[i]))
  val foundByKids = found.indices().forall(i => found[i] >= -1 and found[i] < players)
  val evenFound = foundCount(found) % 2 == 0
  // never more than 2 open, never twice the same card, never a found one; two open are a miss
  val openOk = all {
    open.indices().forall(a => 0 <= open[a] and open[a] < N and found[open[a]] == -1),
    open.length() == 2 implies open[0] != open[1],
    open.length() == 2 implies cards[open[0]] != cards[open[1]],
  }
  // a turn never passes on a pair; it passes on a miss (to the next kid, round the table)
  val hitKeepsTurn = (moved and foundCount(found) > prevFound) implies turn == prevTurn
  val missPassesTurn = (moved and open.length() == 2 and foundCount(found) == prevFound and lastMove != Again)
    implies turn == (prevTurn + 1) % players
  val pairAddsTwo = foundCount(found) == prevFound or foundCount(found) == prevFound + 2 or lastMove == Again
  val flipsCountEvery = flips >= foundCount(found)
  // a move sent twice is null the second time, wherever that can be told (alone, after a miss, the same flip is a new one)
  val repeatIsNull = (moved and lastMove != Again and lastMove != Begin) implies match lastMove {
    | Flip(m) => not(valid(m.user, m.index)) or (players == 1 and open.length() == 2)
    | _ => true
  }
  // a finished game takes no move, and nothing is found without a kid
  val overTakesNothing = (over or completed) implies 0.to(3).forall(u => 0.to(5).forall(i => not(valid(u, i))))
  val completedIsOver = completed == over
  val againOnlyWhenOver = (moved and lastMove == Again) implies (not(completed) and foundCount(found) == 0 and flips == 0)
  val inv = all { sound, shapes, pairsWhole, foundByKids, evenFound, openOk, hitKeepsTurn, missPassesTurn, pairAddsTwo,
    flipsCountEvery, repeatIsNull, overTakesNothing, completedIsOver, againOnlyWhenOver }

  val shape = all {
    cards.length() == N, found.length() == N, open.length() <= 2,
    cards.indices().forall(i => 0 <= cards[i] and cards[i] < PICS),
    found.indices().forall(i => found[i] >= -1 and found[i] < 3),
    open.indices().forall(i => 0 <= open[i] and open[i] < N),
    players.in(1.to(3)), turn.in(0.to(2)), flips.in(Int), flips >= 0,
    prevTurn.in(0.to(2)), prevFound.in(0.to(N)), games.in(Int), games >= 1,
    completed.in(Bool), moved.in(Bool),
    lastMove.in(Set(Begin, Again).union(tuples((-1).to(3), (-1).to(6)).map(((u, i)) => Flip({ user: u, index: i })))),
  }
  val inductiveInv = shape and inv

  // ---- witnesses: each must be violated (the state is reachable) ----
  val neverHit = foundCount(found) == 0
  val neverMiss = open.length() != 2
  val neverMissPassed = not(moved and open.length() == 2 and players > 1 and turn != prevTurn)
  val neverHitKeeps = not(moved and foundCount(found) > prevFound and players > 1)
  val neverRejectedWrongKid = not(not(moved) and match lastMove { | Flip(m) => m.user != turn and m.user >= 0 and m.user < players | _ => false })
  val neverRejectedStranger = not(not(moved) and match lastMove { | Flip(m) => m.user >= players | _ => false })
  val neverRejectedRepeat = not(not(moved) and match lastMove { | Flip(m) => m.user == turn and 0 <= m.index and m.index < N and found[m.index] >= 0 | _ => false })
  val neverComplete = not(over)
  val neverCompleteAlone = not(over and players == 1)
  val neverCompleteTogether = not(over and players == 3 and found.indices().exists(i => found[i] == 2))
  val neverAgain = games == 1
  val neverMissThenOverRejected = not(completed and not(moved))
}
