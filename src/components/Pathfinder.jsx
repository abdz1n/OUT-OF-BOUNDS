import { useEffect, useRef, useState } from 'react';
import { gsap } from 'gsap';
import { makeSearchMap, COST, WALL, openNeighbors } from '../ai/grid.js';
import { runSearch, ALGOS, ALGO_KEYS } from '../ai/search.js';
import { drawSearch, drawPath, fit, cellAt, WORLD, reducedMotion } from '../game/draw.js';
import { useTicker, fmt } from '../ui/store.js';
import { sfx } from '../ui/sound.js';

// Five rounds, each map bigger than the last. Seeds picked so the shortest path wades through water
// (BFS and greedy pay more than the cheapest path) and A* opens far fewer cells than UCS.
export const ROUNDS = [[15, 9, 12], [19, 11, 9], [23, 13, 13], [29, 17, 15], [35, 21, 2]];
const DIRS = { ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3 };
const pathCost = (g, path) => path.slice(1).reduce((s, i) => s + COST[g.cells[i]], 0);
const best = { get() { try { return +localStorage.getItem('lantern-path-best') || 0; } catch { return 0; } }, set(v) { try { localStorage.setItem('lantern-path-best', v); } catch { /* private */ } } };

export function grade(cost, optimal) {
  const stars = cost === optimal ? 3 : cost <= optimal * 1.2 ? 2 : 1;
  return { stars, points: Math.round(500 * optimal / cost) + (stars === 3 ? 250 : 0) };
}

export default function Pathfinder() {
  const [, redraw] = useState(0);
  const bump = () => redraw(n => n + 1);
  const S = useRef(null), box = useRef(null), cv = useRef(null), card = useRef(null), drag = useRef(false), inView = useRef(false);
  const load = (round, total = 0) => {
    const [cols, rows, seed] = ROUNDS[round], m = makeSearchMap(seed, cols, rows);
    S.current = { round, total, ...m, path: [m.start], phase: 'trace', runs: null, show: 'astar', t: 0, result: null };
  };
  if (!S.current) load(0);

  const finish = () => {
    const s = S.current;
    s.runs = Object.fromEntries(ALGO_KEYS.map(a => [a, runSearch(s.g, s.start, s.goal, a)]));
    const mine = pathCost(s.g, s.path), opt = s.runs.ucs.cost;
    s.result = { mine, opt, ...grade(mine, opt) };
    s.total += s.result.points; s.phase = 'check'; s.t = 0;
    if (s.total > best.get() && s.round === ROUNDS.length - 1) best.set(s.total);
    sfx('door'); bump();
    requestAnimationFrame(() => card.current && gsap.fromTo(card.current, { autoAlpha: 0, y: 12 }, { autoAlpha: 1, y: 0, duration: reducedMotion() ? 0 : .4, ease: 'power3.out', onComplete: () => sfx(s.result.stars === 3 ? 'win' : 'star') }));
  };
  const extend = i => { // step the trace onto cell i: forward to a neighbour, or back along the trace
    const s = S.current;
    if (s.phase !== 'trace' || i < 0 || s.g.cells[i] === WALL) return;
    const at = s.path.indexOf(i);
    if (at >= 0) { if (at < s.path.length - 1) { s.path.length = at + 1; sfx('click'); bump(); } return; }
    if (!openNeighbors(s.g, s.path.at(-1)).includes(i)) return;
    s.path.push(i); sfx('step');
    if (i === s.goal) finish(); else bump();
  };
  const onDown = e => { drag.current = true; e.currentTarget.setPointerCapture?.(e.pointerId); extend(cellAt(cv.current, S.current.g, e)); };
  const onMove = e => { if (drag.current) extend(cellAt(cv.current, S.current.g, e)); };
  const undo = () => { const s = S.current; if (s.phase === 'trace' && s.path.length > 1) { s.path.pop(); bump(); } };
  const clear = () => { const s = S.current; load(s.round, s.total - (s.result?.points || 0)); bump(); };
  const nextRound = () => { const s = S.current; if (s.round < ROUNDS.length - 1) load(s.round + 1, s.total); else load(0); bump(); };
  const act = useRef(null);
  act.current = { extend, undo, nextRound };

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => { inView.current = e.intersectionRatio > .4; }, { threshold: [0, .4, 1] });
    if (box.current) io.observe(box.current);
    const up = () => { drag.current = false; };
    const onKey = e => {
      if (!inView.current || e.ctrlKey || e.metaKey || e.altKey || e.target.matches?.('input, select, textarea')) return;
      const s = S.current, d = DIRS[e.code];
      if (d !== undefined && s.phase === 'trace') {
        e.preventDefault();
        const head = s.path.at(-1), c = head % s.g.cols, to = [head - s.g.cols, c < s.g.cols - 1 ? head + 1 : -1, head + s.g.cols, c > 0 ? head - 1 : -1][d];
        if (to >= 0 && to < s.g.cells.length) act.current.extend(to);
      }
      if (e.code === 'Backspace') { e.preventDefault(); act.current.undo(); }
      if (e.code === 'Enter' && s.phase === 'check' && !e.target.matches?.('button')) act.current.nextRound();
    };
    addEventListener('pointerup', up); addEventListener('keydown', onKey);
    return () => { io.disconnect(); removeEventListener('pointerup', up); removeEventListener('keydown', onKey); };
  }, []);

  useTicker(box, (now, dt) => {
    const s = S.current, el = cv.current;
    if (!el) return;
    const f = fit(el, s.g.cols, s.g.rows);
    if (!f) return;
    const run = s.runs?.[s.show] || null, cs = f.w / s.g.cols;
    if (run) s.t += Math.max(1, run.steps / 90) * dt / 16.7; // every replay takes about the same time
    const pathP = run ? Math.max(0, (s.t - run.steps) / 30) : 0;
    drawSearch(f.ctx, f.w, s.g, run, s.t, { start: s.start, goal: s.goal, now, pathP });
    f.ctx.globalAlpha = .9;
    drawPath(f.ctx, s.path, s.g.cols, cs, 1, WORLD.shade, WORLD.shade, Math.max(2, cs * .18));
    f.ctx.globalAlpha = 1;
  });

  const s = S.current, cost = pathCost(s.g, s.path), res = s.result;
  const showAlgo = a => { s.show = a; s.t = 0; sfx('click'); bump(); };
  const stars = n => [0, 1, 2].map(k => <span key={k} className={`star${k < n ? ' is-on' : ''}`} aria-hidden="true">★</span>);
  const beat = res ? ALGO_KEYS.filter(a => res.mine < s.runs[a].cost).map(a => ALGOS[a].short) : [];

  return (
    <>
      <div className="side">
        <div className="run__top">
          <div><p className="t-label">Score</p><p className="run__score mono">{fmt(s.total)}</p></div>
          <div className="t-small muted" style={{ textAlign: 'right' }}>Round <b className="mono">{s.round + 1}</b> of {ROUNDS.length}<br />Best <b className="mono">{fmt(best.get())}</b></div>
        </div>
        <div className="run__foe">
          <p className="t-label">How to play</p>
          <p className="t-small">Drag from the lantern to the door (or use the arrow keys). <b>Stone costs 1, water costs 5.</b> Find the cheapest route, then see how the five search algorithms did on the same map.</p>
          <p className="t-small muted">Drag back over your trace, or press Backspace, to undo.</p>
        </div>
        <dl className="kv">
          <dt>Your cost so far</dt><dd className="mono">{cost}</dd>
          <dt>Steps</dt><dd className="mono">{s.path.length - 1}</dd>
        </dl>
        {res && (
          <div className="pf__table">
            <p className="t-label">You vs the algorithms · click one to replay it</p>
            <table className="mini">
              <thead><tr><th>Who</th><th>Path cost</th><th>Cells opened</th></tr></thead>
              <tbody>
                <tr className="is-you"><td>You</td><td>{res.mine}</td><td>your head</td></tr>
                {ALGO_KEYS.map(a => (
                  <tr key={a} className={s.show === a ? 'is-next' : ''} onClick={() => showAlgo(a)} style={{ cursor: 'pointer' }}>
                    <td>{ALGOS[a].short}{s.runs[a].cost === res.opt ? ' ✓' : ''}</td><td>{s.runs[a].cost}</td><td>{fmt(s.runs[a].steps)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="seg">{ALGO_KEYS.map(a => <button key={a} type="button" className="chip" aria-pressed={s.show === a} onClick={() => showAlgo(a)}>{ALGOS[a].short}</button>)}</div>
            <p className="t-small muted">{ALGOS[s.show].text}</p>
          </div>
        )}
        <div className="seg">
          <button type="button" className="chip" onClick={undo} disabled={s.phase !== 'trace' || s.path.length < 2}>Undo</button>
          <button type="button" className="chip" onClick={clear}>Restart round</button>
        </div>
      </div>

      <figure className="stage" ref={box}>
        {res && (
          <div className="pf__result" ref={card}>
            <div className="run__stars">{stars(res.stars)}</div>
            <div>
              <p><b>Your path: {res.mine}</b> · cheapest possible: {res.opt}</p>
              <p className="t-small muted">{res.mine === res.opt ? 'As good as A* and UCS!' : `${res.mine - res.opt} more than A*.`}{beat.length ? ` You beat ${beat.join(' and ')}.` : ''} +{res.points} points</p>
            </div>
            <button type="button" className="chip chip--go" onClick={nextRound}>{s.round < ROUNDS.length - 1 ? 'Next round' : 'Play again'} <kbd>Enter</kbd></button>
          </div>
        )}
        <div className="board">
          <canvas ref={cv} onPointerDown={onDown} onPointerMove={onMove} role="img" aria-label={`Pathfinder round ${s.round + 1}: your path costs ${cost}`} />
        </div>
        <div className="hunt__hud">
          <span className="pf__legend"><i className="sw sw--stone" />stone 1 <i className="sw sw--water" />water 5 <i className="sw sw--you" />your path {res && <><i className="sw sw--algo" />{ALGOS[s.show].short}</>}</span>
          <span className="mono">{s.phase === 'trace' ? (s.path.length > 1 ? `cost ${cost}` : 'Start at the lantern') : `${ALGOS[s.show].short} opened ${fmt(s.runs[s.show].steps)} cells`}</span>
        </div>
      </figure>
    </>
  );
}
