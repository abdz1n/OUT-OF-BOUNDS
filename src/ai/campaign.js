// Lantern Run: the campaign. Each level is a hunt with an exit door, and the shades get a stronger brain as you
// climb. Power-ups are AI too: the compass is A*, the flare shows the shades' minimax plan, the frost stops them.
import { makeHunt, popcount } from './adversarial.js';
import { newGrid, WATER, FLOOR } from './grid.js';
import { runSearch } from './search.js';
import { rng, shuffle } from './rng.js';

export const POWERS = {
  compass: { name: 'Compass', key: '1', line: 'A* finds the cheapest way to the next ember. Cells next to a shade count as danger and cost 5, so the path bends around them.' },
  flare: { name: 'Flare', key: '2', line: 'For 4 turns you see the line each shade planned with its search: where it will go and where it expects you to go.' },
  frost: { name: 'Frost', key: '3', line: 'The shades freeze for 3 turns. Their search still runs in your head: use the time.' },
};
export const POWER_KEYS = Object.keys(POWERS);

// brain and depth are what the shades think with; the blurb is what the level card teaches.
// Each seed was picked so a minimax player 4 plies deep wins without power-ups (test/campaign.test.js checks it).
export const LEVELS = [
  { name: 'First Light', seed: 103, shades: 1, brain: 'chase', depth: 0, embers: 3, cols: 15, rows: 11, pickups: ['compass'],
    blurb: 'This shade has no plan. Every turn it takes one step along the shortest path to you, found with BFS. Lead it around a loop.' },
  { name: 'The Gambler', seed: 107, shades: 1, brain: 'expectimax', depth: 3, embers: 4, cols: 17, rows: 13, pickups: ['flare', 'compass'],
    blurb: 'Expectimax looks 3 moves ahead but guesses you move at random, so it plays for the average. Do the unexpected.' },
  { name: 'The Thinker', seed: 115, shades: 1, brain: 'minimax', depth: 4, embers: 4, cols: 19, rows: 13, pickups: ['frost', 'compass'],
    blurb: 'Minimax looks 4 moves ahead and assumes you play your best. It picks the move that leaves you worst off.' },
  { name: 'Twin Hunters', seed: 102, shades: 2, brain: 'chase', depth: 0, embers: 5, cols: 21, rows: 15, pickups: ['frost', 'compass', 'flare'],
    blurb: 'Two chasers, both following BFS straight at you. They often end up in the same corridor.' },
  { name: 'Pack Tactics', seed: 106, shades: 2, brain: 'minimax', depth: 3, embers: 5, cols: 21, rows: 15, pickups: ['flare', 'frost', 'compass'],
    blurb: 'Two minimax shades plan together. Their score rewards standing apart, so they learn to cut off your escape.' },
  { name: 'Pruned Minds', seed: 118, shades: 2, brain: 'minimax', depth: 5, embers: 6, cols: 23, rows: 15, pickups: ['compass', 'frost', 'flare'],
    blurb: 'Alpha-beta pruning skips the branches that cannot change the decision, so these shades afford 5 moves of look-ahead.' },
  { name: 'Three Shades', seed: 141, shades: 3, brain: 'minimax', depth: 4, embers: 6, cols: 25, rows: 17, pickups: ['frost', 'compass', 'flare', 'frost'],
    blurb: 'A third shade starts in the middle. The game tree now has four players: you, then each shade in turn.' },
  { name: 'The Warden', seed: 116, shades: 2, brain: 'minimax', depth: 6, embers: 7, cols: 25, rows: 17, pickups: ['flare', 'frost', 'compass', 'frost'],
    blurb: 'The last level: two shades searching 6 moves deep with alpha-beta and best-moves-first ordering. Use everything.' },
];

// The level's hunt, its power-ups on the floor and its par: the turns a careful route takes.
export function makeLevel(n, seed = LEVELS[n].seed) {
  const L = LEVELS[n];
  const game = makeHunt({ seed, shades: L.shades, embers: L.embers, cols: L.cols, rows: L.rows, exit: true });
  const { N, dist: D } = game, rnd = rng(seed * 7 + 1), taken = new Set([game.player, game.exit, ...game.shades, ...game.embers]);
  game.pickups = [];
  for (const i of shuffle([...Array(N).keys()].filter(i => game.adj[i]), rnd)) {
    if (game.pickups.length === L.pickups.length) break;
    if (taken.has(i) || D[game.player * N + i] < 3 || game.shades.some(s => D[s * N + i] < 3)) continue;
    if (game.pickups.some(p => D[p.cell * N + i] < 4)) continue;
    game.pickups.push({ cell: i, kind: L.pickups[game.pickups.length], got: false });
    taken.add(i);
  }
  game.par = par(game);
  game.level = n;
  return game;
}

// Nearest-ember-first tour, then the door, with some slack for dodging.
export function par(game) {
  const { N, dist: D } = game, left = [...game.embers];
  let at = game.player, len = 0;
  while (left.length) {
    let k = 0;
    left.forEach((e, j) => { if (D[at * N + e] < D[at * N + left[k]]) k = j; });
    len += D[at * N + left[k]]; at = left.splice(k, 1)[0];
  }
  len += D[at * N + game.exit];
  return Math.ceil(len * 1.25) + 4;
}

// The compass: A* to the nearest ember (or the open door) on a copy of the maze where cells next to a shade cost 5.
export function compass(game) {
  const { g, N, dist: D, embers, mask, player: p } = game;
  const targets = mask === game.full ? [game.exit] : embers.filter((_, k) => !(mask >> k & 1));
  const goal = targets.reduce((a, b) => D[p * N + b] < D[p * N + a] ? b : a);
  const grid = newGrid(g.cols, g.rows);
  grid.cells.set(g.cells);
  for (const s of game.shades) for (const { to } of game.adj[s]) if (grid.cells[to] === FLOOR && to !== goal) grid.cells[to] = WATER;
  const run = runSearch(grid, p, goal, 'astar');
  return { path: run.path, goal, opened: run.steps, cost: run.cost };
}

// Points for a cleared level, and its stars: cleared, cleared without being caught, cleared within par.
export function levelResult(game, { tries = 1, powersLeft = 0 } = {}) {
  const embers = popcount(game.mask) * 100, clear = 300, speed = Math.max(0, game.par - game.turn) * 15;
  const stars = 1 + (tries === 1) + (game.turn <= game.par);
  return { embers, clear, speed, saved: powersLeft * 50, total: embers + clear + speed + powersLeft * 50, stars };
}
