// Λαβύρινθος (maze): shared/fun/maze.ts and the wrapper (start, go by any kid, over, again). Small mazes: 3x3 cells,
// three hand-written layouts (a snake, the same with a loop, a tree), 1-3 kids, 1-2 fruit. Walls are the rules' bits
// (up 1, right 2, down 4, left 8) per cell, written by hand and checked for agreement between neighbours below.
module maze {
  type Dir = Up | Right | Down | Left
  type Move = Begin | Go({ user: int, dir: Dir, from: int }) | Again
  type Pos = { at: int, fruit: Set[int] }

  pure val W = 3
  pure val CELLS = 9
  pure val DIRS = Set(Up, Right, Down, Left)
  pure val LAYOUTS: Set[List[int]] = Set(List(13, 5, 3, 9, 5, 6, 12, 5, 7), List(13, 5, 3, 9, 1, 6, 12, 4, 7), List(13, 1, 7, 9, 4, 3, 12, 7, 14))

  pure def bit(d: Dir): int = match d { | Up => 1 | Right => 2 | Down => 4 | Left => 8 }
  pure def delta(d: Dir): int = match d { | Up => -3 | Right => 1 | Down => 3 | Left => -1 }
  pure def wallOf(ws: List[int], c: int, d: Dir): bool = (ws[c] / bit(d)) % 2 == 1
  pure def sidesOf(d: Dir): Set[Dir] = match d { | Up => Set(Left, Right) | Down => Set(Left, Right) | Left => Set(Up, Down) | Right => Set(Up, Down) }
  // who may press which direction (the rules' ownersFor): one kid all four; two kids a axis each; three: ↑↓, ←, →
  pure def owners(n: int, d: Dir): Set[int] =
    if (n == 1) Set(0)
    else if (n == 2) (match d { | Up => Set(0) | Down => Set(0) | _ => Set(1) })
    else (match d { | Up => Set(0) | Down => Set(0) | Left => Set(1) | Right => Set(2) })

  // the cells of a slide from `at` in `d`: until a wall, a side opening, a fruit or the door (shut while fruit is left)
  pure def slidePath(ws: List[int], door: int, fruit: Set[int], at: int, d: Dir): List[int] =
    range(0, W).foldl({ cur: at, path: List(at), stop: false }, (a, _) =>
      if (a.stop) a
      else if (wallOf(ws, a.cur, d)) { cur: a.cur, path: a.path, stop: true }
      else {
        val nx = a.cur + delta(d)
        if (nx == door and fruit.size() > 0) { cur: a.cur, path: a.path, stop: true }
        else { cur: nx, path: a.path.append(nx), stop: nx == door or fruit.contains(nx) or sidesOf(d).exists(s => not(wallOf(ws, nx, s))) }
      }).path

  pure def last(p: List[int]): int = p[p.length() - 1]
  pure def succs(ws: List[int], door: int, p: Pos): Set[Pos] =
    DIRS.map(d => slidePath(ws, door, p.fruit, p.at, d)).filter(path => path.length() > 1)
        .map(path => { at: last(path), fruit: p.fruit.exclude(Set(last(path))) })
  // every state the kids can get to from `p`, any direction (every direction has an owner)
  pure def reachable(ws: List[int], door: int, p: Pos): Set[Pos] =
    range(0, 12).foldl(Set(p), (r, _) => r.union(r.map(q => succs(ws, door, q)).flatten()))
  pure def canWin(ws: List[int], door: int, p: Pos): bool =
    reachable(ws, door, p).exists(q => q.at == door and q.fruit.size() == 0)

  var walls: List[int]
  var at: int
  var path: List[int]
  var fruit: Set[int]
  var fruitTotal: int
  var door: int
  var players: int
  var moves: int
  var done: bool
  var lastMove: Move
  var moved: bool
  var prevAt: int
  var prevFruit: int
  var games: int

  def valid(user: int, d: Dir, from: int): bool = and {
    not(done), from == at, owners(players, d).contains(user), slidePath(walls, door, fruit, at, d).length() > 1,
  }
  action unchanged(m: Move): bool = all {
    walls' = walls, at' = at, path' = path, fruit' = fruit, fruitTotal' = fruitTotal, door' = door, players' = players, moves' = moves, done' = done,
    lastMove' = m, moved' = false, prevAt' = at, prevFruit' = fruit.size(), games' = games,
  }
  action go(user: int, d: Dir, from: int): bool =
    if (valid(user, d, from)) {
      val p = slidePath(walls, door, fruit, at, d)
      val nf = fruit.exclude(Set(last(p)))
      all {
        walls' = walls, at' = last(p), path' = p, fruit' = nf, fruitTotal' = fruitTotal, door' = door, players' = players, moves' = moves + 1,
        done' = (last(p) == door and nf.size() == 0),
        lastMove' = Go({ user: user, dir: d, from: from }), moved' = true, prevAt' = at, prevFruit' = fruit.size(), games' = games,
      }
    } else unchanged(Go({ user: user, dir: d, from: from }))

  // a deal: a layout, a door at a dead end, the creature elsewhere in another row and column, 1-2 fruit on other cells
  def deal(ws: List[int], dr: int, a: int, f: Set[int]): bool = and {
    DIRS.filter(d => not(wallOf(ws, dr, d))).size() == 1,
    a != dr, a / W != dr / W, a % W != dr % W,
    f.size() >= 1, f.size() <= 2, not(f.contains(a)), not(f.contains(dr)),
  }
  pure val cells = 0.to(CELLS - 1)
  pure val fruitSets = cells.powerset().filter(s => s.size() >= 1 and s.size() <= 2)

  action init = {
    nondet ws = LAYOUTS.oneOf()
    nondet dr = cells.oneOf()
    nondet a = cells.oneOf()
    nondet f = fruitSets.oneOf()
    nondet n = 1.to(3).oneOf()
    all {
      deal(ws, dr, a, f),
      walls' = ws, at' = a, path' = List(a), fruit' = f, fruitTotal' = f.size(), door' = dr, players' = n, moves' = 0, done' = false,
      lastMove' = Begin, moved' = false, prevAt' = a, prevFruit' = f.size(), games' = 1,
    }
  }
  action again = {
    nondet ws = LAYOUTS.oneOf()
    nondet dr = cells.oneOf()
    nondet a = cells.oneOf()
    nondet f = fruitSets.oneOf()
    if (done) all {
      deal(ws, dr, a, f),
      walls' = ws, at' = a, path' = List(a), fruit' = f, fruitTotal' = f.size(), door' = dr, players' = players, moves' = 0, done' = false,
      lastMove' = Again, moved' = true, prevAt' = at, prevFruit' = fruit.size(), games' = games + 1,
    } else unchanged(Again)
  }
  action step = {
    nondet user = (-1).to(3).oneOf()
    nondet d = DIRS.oneOf()
    nondet fa = 0.to(4).oneOf()
    nondet from = (-1).to(9).oneOf()
    nondet op = 0.to(4).oneOf()
    nondet who = 0.to(2).filter(k => k < players).oneOf()
    any { go(if (op < 4) who else user, d, if (fa < 4) at else from), again }
  }

  // ---- invariants ----
  val layoutAgrees = cells.forall(c => DIRS.forall(d => {
    val nx = c + delta(d)
    // the outer wall is there, and two neighbours agree about the wall between them
    (c / W == 0 implies wallOf(walls, c, Up)) and (c / W == 2 implies wallOf(walls, c, Down)) and
    (c % W == 0 implies wallOf(walls, c, Left)) and (c % W == 2 implies wallOf(walls, c, Right)) and
    ((0 <= nx and nx < CELLS and (d == Up or d == Down or c / W == nx / W)) implies (wallOf(walls, c, d) == wallOf(walls, nx, match d { | Up => Down | Down => Up | Left => Right | Right => Left }))) }))
  val positionIsACell = 0 <= at and at < CELLS and cells.contains(door) and path.length() >= 1 and path.indices().forall(i => 0 <= path[i] and path[i] < CELLS)
  // the door never opens early: nobody stands in it while fruit is left, and done is exactly "at the door with no fruit"
  val doorShut = (at == door) implies fruit.size() == 0
  val doneMeansDoor = done == (at == door and fruit.size() == 0)
  val fruitOnlyShrinks = fruit.size() <= fruitTotal and fruit.forall(c => c != door and 0 <= c and c < CELLS)
  val fruitNotUnderFeet = not(fruit.contains(at))
  val fruitFallsOnlyByMoves = (moved and lastMove != Again) implies (fruit.size() == prevFruit or fruit.size() == prevFruit - 1)
  // a slide: starts where it was, ends where it is, each step one cell through no wall, and a move changes the place
  val pathIsASlide = (moved and lastMove != Again) implies and {
    path[0] == prevAt, last(path) == at, path.length() >= 2,
    path.indices().filter(i => i < path.length() - 1).forall(i => DIRS.exists(d => path[i] + delta(d) == path[i + 1] and not(wallOf(walls, path[i], d)))),
  }
  val movesCounted = moves >= 0
  // a late or repeated move (its `from` is not where the creature is) never moves it; a move that did move was from the place it stood
  val staleFromNeverMoves = (moved and lastMove != Again) implies match lastMove { | Go(m) => m.from == prevAt and owners(players, m.dir).contains(m.user) | _ => true }
  // sent twice, the second is null
  val repeatIsNull = (moved and lastMove != Again) implies match lastMove { | Go(m) => not(valid(m.user, m.dir, m.from)) | _ => true }
  val finishedTakesNothing = done implies cells.forall(c => DIRS.forall(d => 0.to(3).forall(u => not(valid(u, d, c)))))
  // nobody can finish alone with two or more kids: no kid owns both axes
  val noKidHasBothAxes = players >= 2 implies 0.to(2).forall(k => not(owners(players, Up).contains(k) and owners(players, Left).contains(k)))
  val everyDirectionOwned = DIRS.forall(d => owners(players, d).size() >= 1)
  val shapes = walls.length() == CELLS and 1 <= players and players <= 3 and fruitTotal >= 1 and fruitTotal <= 2
  // a move is possible from every state that isn't over
  val notStuck = not(done) implies succs(walls, door, { at: at, fruit: fruit }).size() > 0
  val inv = all { shapes, layoutAgrees, positionIsACell, doorShut, doneMeansDoor, fruitOnlyShrinks, fruitNotUnderFeet, fruitFallsOnlyByMoves, pathIsASlide,
    movesCounted, staleFromNeverMoves, repeatIsNull, finishedTakesNothing, noKidHasBothAxes, everyDirectionOwned }
  // every reachable state can still win: heavy for the model checker, so it is its own invariant
  val invWin = notStuck and (done or canWin(walls, door, { at: at, fruit: fruit }))

  // ---- witnesses ----
  val neverMoved = moves == 0
  val neverFruit = fruit.size() == fruitTotal
  val neverAllFruit = not(fruit.size() == 0 and fruitTotal > 0 and not(done))
  val neverDone = not(done)
  val neverDoneAlone = not(done and players == 1)
  val neverDoneTogether = not(done and players == 3)
  val neverTwoFruit = not(fruitTotal == 2 and fruit.size() == 0)
  val neverStale = not(not(moved) and match lastMove { | Go(m) => m.from != at and m.from >= 0 and owners(players, m.dir).contains(m.user) | _ => false })
  val neverWrongKid = not(not(moved) and match lastMove { | Go(m) => m.from == at and not(owners(players, m.dir).contains(m.user)) and m.user >= 0 and m.user < players | _ => false })
  val neverBump = not(not(moved) and match lastMove { | Go(m) => m.from == at and owners(players, m.dir).contains(m.user) and slidePath(walls, door, fruit, at, m.dir).length() == 1 and not(done) | _ => false })
  val neverShutDoorStops = not(moved and lastMove != Again and fruit.size() > 0 and DIRS.exists(d => at + delta(d) == door))
  val neverStopsAtFruit = not(moved and lastMove != Again and fruit.size() < prevFruit)
  val neverLongSlide = not(moved and lastMove != Again and path.length() >= 3)
  val neverAgain = games == 1
}
