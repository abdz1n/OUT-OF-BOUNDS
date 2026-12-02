# Lantern Labyrinth

A maze game about AI search, made for a college AI course. Escape shades that think with minimax, alpha-beta and
expectimax, out-plan BFS, DFS, UCS, greedy and A* to the cheapest path, then open the labs to watch every algorithm work.

![Lantern Run: the compass (A*) and a flare showing the shades' minimax plan](public/share.jpg)

Two games and four labs, one tab each:

| Tab | What it is |
|---|---|
| **Lantern Run** (`#play`) | The main game. 8 levels: collect the embers, then escape through the door. Each level's shades think with a stronger AI, from a BFS chaser to minimax 6 moves deep. 3 lives, score, stars, power-ups, sound. |
| **Pathfinder** (`#path`) | Trace the cheapest route through stone (cost 1) and water (cost 5), then see how the five search algorithms did on the same map. 5 rounds. |
| **Search lab** (`#lab`) | One algorithm at a time, step by step, with its frontier. Paint walls and water. |
| **Race** (`#race`) | All five algorithms side by side on one map. |
| **Shade lab** (`#hunt`) | The hunt as a sandbox: choose the shades' brain and look-ahead, see their game tree. |
| **How it works** (`#about`) | Five animated pictures of the ideas. |

**Project guide (PDF):** [docs/Lantern-Labyrinth-Guide.pdf](docs/Lantern-Labyrinth-Guide.pdf) explains the AI, how to play both games, the labs and the code, with diagrams and screenshots. Arabic version for the team: [docs/Lantern-Labyrinth-Guide-AR.pdf](docs/Lantern-Labyrinth-Guide-AR.pdf).

## The problem

A lantern-bearer is lost in a labyrinth. Stone costs 1 to cross and water costs 5.

1. **Find the way to the door.** Which route, and how much of the labyrinth do you have to open to find it?
2. **Survive the shades.** Collect six embers while one or two shades hunt you. How does a shade choose a move
   against a player who fights back?

## Where the AI is

| Part of the game | Algorithms | What you see |
|---|---|---|
| Lantern Run: the shades | Chase (BFS), expectimax, minimax with alpha-beta, 1 to 3 shades, 3 to 6 moves deep | Each level card says which brain the shades use. A live line shows how many positions Shade A searched and what it expects you to do. |
| Lantern Run: power-ups | **Compass** = A* on a copy of the maze where cells next to a shade cost 5. **Flare** = the shades' own minimax plan, drawn. **Frost** = the shades skip 3 turns. | The compass path bends around danger; the flare shows the dotted plan. |
| Pathfinder | BFS, DFS, UCS, greedy, A* against your own path | Your cost vs the cheapest; click an algorithm to replay its search. |
| Search lab | BFS, DFS, uniform-cost search, greedy best-first, A* (Manhattan heuristic, adjustable weight w) | Every opened cell glows in order, the frontier flickers, the next cell to open is ringed, and the frontier's queue is listed with g, h and f. Hover any cell to read its g, h and f. |
| Race | All five on one map | Five boards side by side and a scoreboard: cells opened, path cost, and which ones found the cheapest path. |
| Shadow hunt | Depth-limited **minimax** with **alpha-beta pruning** and move ordering, **expectimax**, and a plain BFS **chase** as the baseline | The top two levels of the shade's game tree, how many positions alpha-beta skipped compared with plain minimax, and dotted trails of the line the shade expects you to play. |

The shades score a position with an evaluation function, from the lantern's side:

```
score = 100 × embers collected − 3 × steps to the nearest ember − Σ 60 ÷ (steps to each shade + 1)
        (+15 when two shades stand on one cell, so they learn to split up)
```

Maze distances are precomputed with a BFS from every cell. On the default map (map 28), A* opens 154 cells and
UCS opens 566, and both find the cheapest path, cost 72. Greedy opens 85 but pays 120, and BFS pays 144 because it
wades through water.

## Play it without installing anything

Download **[Lantern-Labyrinth.html](Lantern-Labyrinth.html)** (on GitHub: open it, then the download button) and
double-click it. The whole app is in that one file and runs in any modern browser, offline too (fonts fall back to
system fonts without internet). To rebuild it after changing the code: `npm run build:single`.

## Run it

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # the algorithm checks
npm run build      # the site, in dist/
npm run preview    # serves dist/, works offline
```

For a presentation without internet: run `npm install` and `npm run build` once while online, then
`npm run preview` works offline. Fonts fall back to system fonts without a connection.

**Live page:** turn on GitHub Pages once (Settings > Pages > Source: GitHub Actions). After that, every push to
`main` is tested, built and published by `.github/workflows/deploy.yml`.

## How the code is organised

```
src/ai/          the AI, plain JavaScript with no browser code, so it runs in Node and in the tests
  grid.js          seeded labyrinths (recursive backtracker, rooms, water)
  search.js        BFS, DFS, UCS, greedy, A* and weighted A*, plus the frontier at any step
  adversarial.js   the hunt: minimax, alpha-beta with move ordering, expectimax, chase, evaluation
  campaign.js      Lantern Run: the 8 levels, power-ups, the A* compass, par and stars
src/game/draw.js the canvas drawing for the labyrinth, the hunt, power-ups and the game tree
src/ui/sound.js  synthesized sound effects (Web Audio, no files)
src/components/  the React parts: LanternRun, Pathfinder, SearchLab, SearchRace, ShadowHunt (Shade lab), Capture
test/            node:test checks (npm test)
```

`npm test` checks that every Lantern Run level is laid out sensibly and **can be won** by a minimax player without
power-ups (each level's seed was picked for that), that the compass returns a valid A* path, and, on 40 seeded random labyrinths: every path is valid and its cost is right, A* costs exactly as
much as UCS, no algorithm beats UCS, BFS takes the fewest steps, alpha-beta always returns the same value as plain
minimax (with and without move ordering) and never searches more positions, and expectimax never scores a shade's
position above minimax.

## Built with

- **React 19 and Vite** for the page and its game parts.
- **GSAP** for the animation: switching tabs, the pieces gliding between cells, the game tree growing after each
  move, the race places and the end-of-hunt card. It also drives Lenis.
- **Lenis** for smooth scrolling (off under reduced motion).
- **React Bits** components: LightRays (the glow behind the top bar), ClickSpark (sparks when you click a board) and CountUp
  (the alpha-beta counts). React Bits is © David Haz, MIT + Commons Clause; see `src/components/reactbits/LICENSE.md`.

## Suggested team roles

- Search algorithms: the lab, the race and Pathfinder
- Minimax, alpha-beta, expectimax and the evaluation function: the shades and the Shade lab
- The game: Lantern Run's levels, power-ups, scoring, drawing and sound
- Testing and the presentation
