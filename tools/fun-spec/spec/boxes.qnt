// Κουτάκια (dots and boxes): shared/fun/boxes.ts and the wrapper (start, line by any kid, over, again).
// Small board: 2x2 boxes (12 lines), 2-3 kids, ids are seats 0..players-1. Lines are numbered as in the rules: the 6
// horizontal ones row by row, then the 6 vertical ones row by row; the table of each box's four sides is written by hand.
module boxes {
  type Move = Begin | Line({ user: int, edge: int }) | Again

  pure val E = 12
  pure val B = 4
  // box 0..3 (row by row): its top, bottom, left, right line
  pure val SIDES: List[List[int]] = List(List(0, 2, 6, 7), List(1, 3, 7, 8), List(2, 4, 9, 10), List(3, 5, 10, 11))

  var edges: List[int]      // who drew each line (a seat), -1: free (a head-start box's four lines are its owner's)
  var boxes: List[int]      // who owns each box, -1: open
  var headBox: int          // the head-start box (-1: none) and its owner
  var headOwner: int
  var turn: int
  var last: int             // the line drawn last, -1: none
  var over: bool
  var players: int
  var lastMove: Move
  var moved: bool
  var prevTurn: int
  var prevOwned: int
  var prevDrawn: int
  var games: int

  pure def owned(b: List[int]): int = b.indices().filter(i => b[i] >= 0).size()
  pure def drawn(e: List[int]): int = e.indices().filter(i => e[i] >= 0).size()
  pure def count(b: List[int], k: int): int = b.indices().filter(i => b[i] == k).size()
  pure def closedBoxes(e: List[int]): Set[int] = 0.to(B - 1).filter(b => SIDES[b].indices().forall(j => e[SIDES[b][j]] >= 0))

  def valid(user: int, edge: int): bool = and { not(over), user == turn, 0 <= edge, edge < E, edges[edge] == -1 }

  action unchanged(m: Move): bool = all {
    edges' = edges, boxes' = boxes, headBox' = headBox, headOwner' = headOwner, turn' = turn, last' = last, over' = over, players' = players,
    lastMove' = m, moved' = false, prevTurn' = turn, prevOwned' = owned(boxes), prevDrawn' = drawn(edges), games' = games,
  }

  action line(user: int, edge: int): bool =
    if (valid(user, edge)) {
      val ne = edges.replaceAt(edge, user)
      // a box closes when its fourth line is drawn: the open boxes now with all four sides
      val closing = closedBoxes(ne).filter(b => boxes[b] == -1)
      val nb = range(0, B).foldl(boxes, (acc, i) => if (closing.contains(i)) acc.replaceAt(i, user) else acc)
      val no = nb.indices().forall(i => nb[i] >= 0)
      all {
        edges' = ne, boxes' = nb, headBox' = headBox, headOwner' = headOwner, last' = edge, over' = no, players' = players,
        turn' = if (closing.size() > 0 or no) turn else (turn + 1) % players,
        lastMove' = Line({ user: user, edge: edge }), moved' = true, prevTurn' = turn, prevOwned' = owned(boxes), prevDrawn' = drawn(edges), games' = games,
      }
    } else unchanged(Line({ user: user, edge: edge }))

  // a head start: no box, or one box with its four lines drawn, already its kid's (seat 1 or 2: one below the top grade)
  pure def withHead(hb: int, ho: int): (List[int], List[int]) =
    (range(0, E).foldl(List(), (acc, e) => acc.append(if (hb >= 0 and SIDES[hb].indices().exists(j => SIDES[hb][j] == e)) ho else -1)),
     range(0, B).foldl(List(), (acc, b) => acc.append(if (b == hb) ho else -1)))

  action again = {
    nondet hb = (-1).to(3).oneOf()
    nondet ho = 1.to(2).filter(k => k < players).oneOf()
    val h = withHead(hb, ho)
    if (over) all {
      edges' = h._1, boxes' = h._2, headBox' = hb, headOwner' = if (hb >= 0) ho else -1, turn' = 0, last' = -1, over' = false, players' = players,
      lastMove' = Again, moved' = true, prevTurn' = turn, prevOwned' = owned(boxes), prevDrawn' = drawn(edges), games' = games + 1,
    } else unchanged(Again)
  }

  action init = {
    nondet n = 2.to(3).oneOf()
    nondet hb = (-1).to(3).oneOf()
    nondet ho = 1.to(2).filter(k => k < n).oneOf()
    val h = withHead(hb, ho)
    all {
      players' = n, edges' = h._1, boxes' = h._2, headBox' = hb, headOwner' = if (hb >= 0) ho else -1,
      turn' = 0, last' = -1, over' = false, lastMove' = Begin, moved' = false, prevTurn' = 0, prevOwned' = 0, prevDrawn' = 0, games' = 1,
    }
  }
  action step = {
    nondet user = (-1).to(3).oneOf()
    nondet edge = (-1).to(12).oneOf()
    nondet onTurn = Bool.oneOf()
    any { line(if (onTurn) turn else user, edge), again }
  }

  // ---- invariants ----
  val shapes = all { edges.length() == E, boxes.length() == B, 2 <= players, players <= 3, 0 <= turn, turn < players }
  val seatsOnly = all {
    edges.indices().forall(i => edges[i] >= -1 and edges[i] < players),
    boxes.indices().forall(i => boxes[i] >= -1 and boxes[i] < players),
  }
  // the boxes add up: every box is open or one kid's, and the kids' counts make the owned ones
  val boxCountAddsUp = owned(boxes) + boxes.indices().filter(i => boxes[i] == -1).size() == B and
    owned(boxes) == count(boxes, 0) + count(boxes, 1) + count(boxes, 2)
  // owner count = closed boxes: a box has an owner exactly when its four lines are drawn
  val ownersAreClosed = 0.to(B - 1).forall(b => (boxes[b] >= 0) iff closedBoxes(edges).contains(b))
  val ownedCountIsClosed = owned(boxes) == closedBoxes(edges).size()
  // a box is its closer's: the kid whose line drew its last side, or the head start's owner
  // closing keeps the turn; any other line passes it round the table
  val closingKeepsTurn = (moved and owned(boxes) > prevOwned) implies turn == prevTurn
  val otherPasses = (moved and lastMove != Again and owned(boxes) == prevOwned) implies turn == (prevTurn + 1) % players
  val atMostTwoAtOnce = (moved and lastMove != Again) implies owned(boxes) <= prevOwned + 2
  val oneLineAtATime = (moved and lastMove != Again) implies drawn(edges) == prevDrawn + 1
  val lastLineIsOurs = last >= 0 implies (edges[last] >= 0 and (moved and lastMove != Again implies edges[last] == prevTurn))
  // over exactly when every box is owned (and then every line is drawn)
  val overMeansAllOwned = over == (owned(boxes) == B)
  val overMeansAllDrawn = over iff drawn(edges) == E
  val noPlayAfterOver = over implies 0.to(3).forall(u => 0.to(11).forall(e => not(valid(u, e))))
  // a head start stays its owner's, with its four lines
  val headStays = headBox >= 0 implies (boxes[headBox] == headOwner and SIDES[headBox].indices().forall(j => edges[SIDES[headBox][j]] == headOwner))
  val headOwnerSeated = headOwner < players
  // a line sent twice is null the second time (the line is taken)
  val repeatIsNull = (moved and lastMove != Again) implies match lastMove { | Line(m) => not(valid(m.user, m.edge)) | _ => true }
  val againFresh = (moved and lastMove == Again) implies (turn == 0 and last == -1 and not(over) and drawn(edges) == (if (headBox >= 0) 4 else 0) and owned(boxes) == (if (headBox >= 0) 1 else 0))
  val inv = all { shapes, seatsOnly, boxCountAddsUp, ownersAreClosed, ownedCountIsClosed, closingKeepsTurn, otherPasses, atMostTwoAtOnce,
    oneLineAtATime, lastLineIsOurs, overMeansAllOwned, overMeansAllDrawn, noPlayAfterOver, headStays, headOwnerSeated, repeatIsNull, againFresh }

  val shape = all {
    edges.length() == E, boxes.length() == B,
    edges.indices().forall(i => edges[i] >= -1 and edges[i] < 3),
    boxes.indices().forall(i => boxes[i] >= -1 and boxes[i] < 3),
    players.in(2.to(3)), turn.in(0.to(2)), headBox.in((-1).to(3)), headOwner.in((-1).to(2)),
    last.in((-1).to(11)), over.in(Bool), moved.in(Bool), prevTurn.in(0.to(2)), prevOwned.in(0.to(B)), prevDrawn.in(0.to(E)),
    games.in(Int), games >= 1,
    lastMove.in(Set(Begin, Again).union(tuples((-1).to(3), (-1).to(12)).map(((u, e)) => Line({ user: u, edge: e })))),
  }
  val inductiveInv = shape and inv

  // ---- witnesses ----
  val neverClose = owned(boxes) == (if (headBox >= 0) 1 else 0)
  val neverKeepsTurn = not(moved and owned(boxes) > prevOwned and not(over))
  val neverPasses = not(moved and lastMove != Again and owned(boxes) == prevOwned and turn != prevTurn)
  val neverDouble = not(moved and lastMove != Again and owned(boxes) == prevOwned + 2)
  val neverOver = not(over)
  val neverTie = not(over and count(boxes, 0) == 2 and count(boxes, 1) == 2)
  val neverThreeKids = not(over and players == 3 and count(boxes, 2) > 0)
  val neverHeadStart = headBox == -1
  val neverOverWithHead = not(over and headBox >= 0)
  val neverRejectedWrongKid = not(not(moved) and match lastMove { | Line(m) => m.user != turn and m.user >= 0 and m.user < players and m.edge >= 0 and m.edge < E and edges[m.edge] == -1 | _ => false })
  val neverRejectedStranger = not(not(moved) and match lastMove { | Line(m) => m.user >= players | _ => false })
  val neverRejectedTaken = not(not(moved) and match lastMove { | Line(m) => m.user == turn and m.edge >= 0 and m.edge < E and edges[m.edge] >= 0 | _ => false })
  val neverRejectedOffBoard = not(not(moved) and match lastMove { | Line(m) => m.user == turn and (m.edge < 0 or m.edge >= E) | _ => false })
  val neverAgain = games == 1
}
