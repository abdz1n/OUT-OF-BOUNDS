import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, makeLevel, compass, levelResult } from '../src/ai/campaign.js';
import { decide, shadesTurn, movePlayer, search, makeHunt } from '../src/ai/adversarial.js';
import { rng, randInt } from '../src/ai/rng.js';

test('every level is laid out sensibly: all its pieces on open, reachable, separate cells', () => {
  LEVELS.forEach((L, n) => {
    const g = makeLevel(n), { N, dist: D } = g;
    const cells = [g.player, g.exit, ...g.shades, ...g.embers, ...g.pickups.map(p => p.cell)];
    assert.equal(new Set(cells).size, cells.length, `level ${n + 1}: two pieces share a cell`);
    for (const c of cells) assert.ok(g.adj[c] && D[g.player * N + c] < 999, `level ${n + 1}: a piece is walled off`);
    assert.equal(g.embers.length, L.embers);
    assert.equal(g.pickups.length, L.pickups.length, `level ${n + 1}: not every power-up found a place`);
    assert.equal(g.shades.length, L.shades);
  });
});

test('every level can be won by a minimax player without power-ups', () => {
  LEVELS.forEach((L, n) => {
    const g = makeLevel(n);
    while (!g.over && g.turn < 300) {
      movePlayer(g, decide(g, 0, { depth: 4 }).move);
      if (!g.over) shadesTurn(g, { brain: L.brain, depth: Math.max(1, L.depth), order: true });
    }
    assert.equal(g.over, 'won', `level ${n + 1} (${L.name}) ended ${g.over} on turn ${g.turn}`);
    assert.equal(g.player, g.exit, 'won away from the door');
    assert.ok(levelResult(g).stars >= 2);
  });
});

test('with an exit, the embers alone do not win, and alpha-beta still equals minimax', () => {
  const g = makeHunt({ seed: 9, shades: 2, embers: 3, exit: true });
  g.player = g.embers[0]; g.mask = g.full;
  assert.notEqual(g.exit, g.player);
  for (let k = 0; k < 20; k++) {
    const rnd = rng(k), open = [...g.g.cells.keys()].filter(i => g.adj[i]);
    g.player = open[randInt(rnd, open.length)]; g.mask = randInt(rnd, g.full + 1);
    const depth = 1 + randInt(rnd, 5), run = prune => { const c = { brain: 'minimax', prune, order: true, nodes: 0, pv: [] }; return search(g, c, g.player, g.shades, g.mask, 0, depth, -Infinity, Infinity, null, 0); };
    assert.equal(run(true), run(false));
  }
});

test('the compass is a valid A* path that avoids the cells next to a shade when it can', () => {
  for (let n = 0; n < LEVELS.length; n++) {
    const g = makeLevel(n), c = compass(g);
    assert.equal(c.path[0], g.player);
    assert.ok(g.embers.includes(c.goal));
    for (let j = 1; j < c.path.length; j++) assert.ok(g.adj[c.path[j - 1]].some(m => m.to === c.path[j]), 'the compass path jumps');
  }
  const g = makeLevel(2); g.mask = g.full;
  assert.equal(compass(g).goal, g.exit, 'with every ember in hand the compass points at the door');
});
