import { useEffect, useRef, useState } from 'react';
import { gsap } from 'gsap';
import { LEVELS, POWERS, POWER_KEYS, makeLevel, compass, levelResult } from '../ai/campaign.js';
import { decide, shadesTurn, movePlayer, legalMove, replayLine, popcount, ARROWS, BRAINS } from '../ai/adversarial.js';
import { drawHunt, drawPower, fit, cellAt, WORLD, POWER_COLORS, rgba, reducedMotion, MONO } from '../game/draw.js';
import { useTicker, fmt } from '../ui/store.js';
import { sfx, isMuted, setMuted } from '../ui/sound.js';

const KEYS = { ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3, Space: 4, Period: 4 };
const LIVES = 3, FLARE = 4, FROST = 3, GUIDE = 6;
const cellXY = (i, cols) => ({ x: i % cols + .5, y: Math.floor(i / cols) + .5 });
const save = { get() { try { return JSON.parse(localStorage.getItem('lantern-run')) || { unlocked: 0, stars: [], best: 0 }; } catch { return { unlocked: 0, stars: [], best: 0 }; } },
  set(v) { try { localStorage.setItem('lantern-run', JSON.stringify(v)); } catch { /* private window */ } } };
const brainLabel = L => L.brain === 'chase' ? 'Chase · BFS, no look-ahead' : `${BRAINS[L.brain].name} · ${L.depth} moves ahead${L.brain === 'minimax' ? ' · alpha-beta' : ''}`;

function PowerIcon({ kind }) { // the same icon the board draws
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current, d = Math.min(2, devicePixelRatio || 1);
    c.width = c.height = 28 * d; const x = c.getContext('2d'); x.scale(d, d); drawPower(x, kind, 14, 14, 9, 900);
  }, [kind]);
  return <canvas ref={ref} className="pw__icon" aria-hidden="true" />;
}

// A step along the shortest path to the lantern, k times: where a chaser is heading.
function chaseTrail(g, from, k) {
  const out = [from];
  for (let j = 0; j < k; j++) {
    const at = out.at(-1); let best = at, bd = g.dist[at * g.N + g.player];
    for (const m of g.adj[at]) { const d = g.dist[m.to * g.N + g.player]; if (d < bd) { bd = d; best = m.to; } }
    if (best === at) break; out.push(best);
  }
  return out;
}

export default function LanternRun() {
  const [, redraw] = useState(0);
  const bump = () => redraw(n => n + 1);
  const progress = useRef(save.get());
  const run = useRef(null), G = useRef(null), pos = useRef(null);
  const fx = useRef({ parts: [], floats: [], danger: 0, flash: 0 });
  const busy = useRef(false), timer = useRef(0), inView = useRef(false), queued = useRef(null); // one move typed ahead
  const box = useRef(null), board = useRef(null), cv = useRef(null), card = useRef(null), scoreEl = useRef(null), hud = useRef([]);
  const [muted, setMute] = useState(isMuted());

  const newRun = (level = 0) => ({ level, score: 0, shownScore: 0, lives: LIVES, tries: 1, phase: 'intro', inv: {}, flare: 0, frost: 0, guide: null, guideLeft: 0, trails: null, log: [], result: null });
  const loadLevel = n => {
    const r = run.current;
    G.current = makeLevel(n); queued.current = null;
    r.level = n; r.think = ''; r.inv = { compass: 0, flare: 0, frost: 0 }; r.flare = r.frost = r.guideLeft = 0; r.guide = r.trails = null;
    r.log = [`Level ${n + 1}: ${LEVELS[n].name}. Collect ${LEVELS[n].embers} embers, then reach the door.`];
    const cols = G.current.g.cols;
    pos.current = { player: cellXY(G.current.player, cols), shades: G.current.shades.map(s => cellXY(s, cols)) };
    fx.current.parts = []; fx.current.floats = []; fx.current.danger = 0;
  };
  if (!run.current) { run.current = newRun(Math.min(progress.current.unlocked, LEVELS.length - 1)); loadLevel(run.current.level); }

  const say = msg => { const r = run.current; r.log = [msg, ...r.log].slice(0, 4); };
  const overlayIn = () => requestAnimationFrame(() => {
    const el = card.current; if (!el) return;
    gsap.fromTo(el, { autoAlpha: 0, y: 16, scale: .97 }, { autoAlpha: 1, y: 0, scale: 1, duration: reducedMotion() ? 0 : .45, ease: 'back.out(1.6)' });
    el.querySelectorAll('.star.is-on').forEach((s, k) => gsap.fromTo(s, { scale: 0, rotate: -90 }, { scale: 1, rotate: 0, duration: .5, delay: .35 + k * .22, ease: 'back.out(3)', onStart: () => sfx('star') }));
    el.querySelector('button')?.focus({ preventScroll: true });
  });
  const setPhase = p => { run.current.phase = p; bump(); if (p !== 'play') overlayIn(); };
  const addScore = n => {
    const r = run.current; r.score += n;
    gsap.to(r, { shownScore: r.score, duration: reducedMotion() ? 0 : .8, ease: 'power2.out', onUpdate: () => { if (scoreEl.current) scoreEl.current.textContent = fmt(Math.round(r.shownScore)); } });
  };
  const burst = (cell, color, n = 16) => {
    const g = G.current, { x, y } = cellXY(cell, g.g.cols);
    for (let k = 0; k < n; k++) { const a = Math.random() * 6.3, v = .02 + Math.random() * .05; fx.current.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, color }); }
  };
  const float = (cell, text, color = WORLD.glow) => { const { x, y } = cellXY(cell, G.current.g.cols); fx.current.floats.push({ x, y, text, color, life: 1 }); };
  const shake = (s = 6) => { if (!reducedMotion() && board.current) gsap.fromTo(board.current, { x: -s }, { x: 0, duration: .5, ease: 'elastic.out(1.2, .25)', clearProps: 'transform' }); };
  const glide = () => {
    const g = G.current, cols = g.g.cols, d = reducedMotion() ? 0 : .14;
    gsap.to(pos.current.player, { ...cellXY(g.player, cols), duration: d, ease: 'power2.out', overwrite: true });
    pos.current.shades.forEach((p, k) => gsap.to(p, { ...cellXY(g.shades[k], cols), duration: d * 1.3, ease: 'power2.out', overwrite: true }));
  };

  // the flare: what the shades' own search expects from here
  const plan = () => {
    const g = G.current, L = LEVELS[g.level];
    if (L.brain === 'minimax') return replayLine(g.player, g.shades, 1, decide(g, 1, { depth: L.depth, brain: 'minimax' }).pv);
    return [[g.player], ...g.shades.map((s, k) => { const first = decide(g, k + 1, { depth: L.depth || 1, brain: L.brain }).move; return [s, ...chaseTrail(g, first, 3)]; })];
  };
  const refreshAids = () => {
    const r = run.current, g = G.current;
    r.trails = r.flare > 0 ? plan() : null;
    if (r.guideLeft > 0) r.guide = compass(g).path; else r.guide = null;
  };

  const caught = () => {
    const r = run.current, g = G.current;
    r.lives--; sfx('caught'); shake(10); burst(g.player, WORLD.shade, 30);
    fx.current.flash = 1; gsap.to(fx.current, { flash: 0, duration: .6 });
    timer.current = setTimeout(() => setPhase(r.lives > 0 ? 'caught' : 'over'), 650);
    if (r.lives <= 0) { const p = progress.current; p.best = Math.max(p.best, r.score); save.set(p); }
  };
  const cleared = () => {
    const r = run.current, g = G.current, left = POWER_KEYS.reduce((n, k) => n + r.inv[k], 0);
    const res = levelResult(g, { tries: r.tries, powersLeft: left });
    r.result = res; addScore(res.total); sfx('win'); burst(g.exit, WORLD.glow, 40);
    const p = progress.current;
    p.stars[g.level] = Math.max(p.stars[g.level] || 0, res.stars);
    p.unlocked = Math.max(p.unlocked, Math.min(LEVELS.length - 1, g.level + 1));
    if (g.level === LEVELS.length - 1) p.best = Math.max(p.best, r.score);
    save.set(p);
    timer.current = setTimeout(() => setPhase(g.level === LEVELS.length - 1 ? 'victory' : 'clear'), 500);
  };

  const shadesMove = () => {
    const r = run.current, g = G.current, L = LEVELS[g.level];
    if (r.frost > 0) { r.frost--; g.turn++; if (!r.frost) say('The frost melts. The shades move again.'); }
    else {
      const m = shadesTurn(g, { brain: L.brain, depth: Math.max(1, L.depth), order: true });
      glide();
      if (L.brain !== 'chase' && m.tree && !g.over) {
        const you = m.trails[0][1];
        const t = m.tree, d = you == null ? null : g.adj[m.from.p].find(x => x.to === you)?.d ?? 4;
        r.think = `Searched ${fmt(t.ab)} positions${t.plain > t.ab ? ` (plain minimax: ${fmt(t.plain)})` : ''}${d == null ? '' : d === 4 ? ' · expects you to wait' : ` · expects you to go ${ARROWS[d]}`}`;
      }
    }
    if (r.flare > 0) r.flare--;
    busy.current = false;
    if (g.over === 'caught') return caught();
    refreshAids();
    const near = Math.min(...g.shades.map(s => g.dist[g.player * g.N + s]));
    const was = fx.current.danger;
    fx.current.danger = near <= 2 ? 1 : near <= 4 ? .45 : 0;
    if (fx.current.danger === 1 && was < 1) sfx('danger');
    bump();
    const q = queued.current; queued.current = null;
    if (q != null) tryDir(q);
  };

  const step = to => {
    const r = run.current, g = G.current;
    if (r.phase !== 'play' || busy.current || g.over) return;
    const before = g.mask;
    movePlayer(g, to); glide(); sfx('step');
    const pk = g.pickups.find(p => p.cell === to && !p.got);
    if (pk) { pk.got = true; r.inv[pk.kind]++; sfx('pickup'); burst(to, POWER_COLORS[pk.kind], 14); float(to, `+${POWERS[pk.kind].name}`, POWER_COLORS[pk.kind]); say(`Found a ${POWERS[pk.kind].name}. Press ${POWERS[pk.kind].key} to use it.`); }
    if (g.mask !== before) {
      sfx('ember'); burst(to, WORLD.ember, 18); float(to, '+100');
      const el = hud.current[Math.log2(g.mask ^ before)]; if (el) gsap.fromTo(el, { scale: 2 }, { scale: 1, duration: .45, ease: 'back.out(3)' });
      if (g.mask === g.full) { setTimeout(() => sfx('door'), 150); say('Every ember is lit. The door is open: get out!'); burst(g.exit, WORLD.glow, 24); }
    }
    if (r.guideLeft > 0) r.guideLeft--;
    if (g.over === 'won') { bump(); return cleared(); }
    if (g.over === 'caught') { bump(); return caught(); }
    busy.current = true; bump();
    timer.current = setTimeout(shadesMove, 90);
  };
  const tryDir = d => {
    if (run.current.phase !== 'play') return;
    if (busy.current) { queued.current = d; return; }
    const to = legalMove(G.current, d);
    if (to != null) step(to); else sfx('bump');
  };

  const usePower = kind => {
    const r = run.current, g = G.current;
    if (r.phase !== 'play' || busy.current || !r.inv[kind]) return;
    r.inv[kind]--; sfx(kind === 'frost' ? 'frost' : 'power');
    if (kind === 'compass') { r.guideLeft = GUIDE; const c = compass(g); say(`Compass: A* opened ${c.opened} cells and found a path of cost ${c.cost} to the ${g.mask === g.full ? 'door' : 'nearest ember'}.`); }
    if (kind === 'flare') { r.flare = FLARE; say('Flare: the dotted lines are the shades\' own plan. Amber is the move they expect from you.'); }
    if (kind === 'frost') { r.frost = FROST; say(`Frost: the shades are frozen for ${FROST} turns.`); g.shades.forEach(s => burst(s, POWER_COLORS.frost, 12)); }
    refreshAids(); bump();
  };

  const start = () => { sfx('click'); run.current.phase = 'play'; bump(); refreshAids(); };
  const retry = () => { const r = run.current; r.tries++; loadLevel(r.level); setPhase('intro'); };
  const next = () => { const r = run.current; r.tries = 1; loadLevel(r.level + 1); setPhase('intro'); };
  const restart = (level = 0) => { clearTimeout(timer.current); busy.current = false; queued.current = null; run.current = newRun(level); loadLevel(level); if (scoreEl.current) scoreEl.current.textContent = '0'; setPhase('intro'); };
  const primary = () => { const p = run.current.phase; if (p === 'intro') start(); else if (p === 'caught') retry(); else if (p === 'clear') next(); else if (p === 'over' || p === 'victory') restart(0); };
  const act = useRef(null);
  if (import.meta.env.DEV) window.__run = { G, run, act, step }; // for poking at it in the browser while developing
  act.current = { tryDir, usePower, primary, toggleMute: () => { const m = !isMuted(); setMuted(m); setMute(m); } };

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => { inView.current = e.intersectionRatio > .4; }, { threshold: [0, .4, 1] });
    if (box.current) io.observe(box.current);
    const onKey = e => {
      if (!inView.current || e.ctrlKey || e.metaKey || e.altKey || e.target.matches?.('input, select, textarea')) return;
      const a = act.current;
      if (KEYS[e.code] !== undefined) { e.preventDefault(); if (!e.repeat) a.tryDir(KEYS[e.code]); return; }
      const pw = POWER_KEYS.find(k => e.key === POWERS[k].key);
      if (pw) { e.preventDefault(); a.usePower(pw); return; }
      if (e.code === 'Enter' && run.current.phase !== 'play' && !e.target.matches?.('button')) { e.preventDefault(); a.primary(); }
      if (e.code === 'KeyM') a.toggleMute();
    };
    addEventListener('keydown', onKey);
    overlayIn();
    return () => { io.disconnect(); removeEventListener('keydown', onKey); clearTimeout(timer.current); };
  }, []);

  useTicker(box, (now, dt) => {
    const g = G.current, el = cv.current, r = run.current, F = fx.current;
    if (!el) return;
    const f = fit(el, g.g.cols, g.g.rows);
    if (!f) return;
    const { ctx, w, h } = f, cs = w / g.g.cols, P = pos.current, k = dt / 16.7;
    drawHunt(ctx, w, g, { player: [P.player.x * cs, P.player.y * cs], shades: P.shades.map(s => [s.x * cs, s.y * cs]) },
      { now, trails: r.trails, guide: r.guide, frozen: r.frost > 0 });
    F.parts = F.parts.filter(p => (p.life -= .025 * k) > 0);
    for (const p of F.parts) { p.x += p.vx * k; p.y += p.vy * k; p.vx *= .96; p.vy *= .96; ctx.globalAlpha = p.life; ctx.fillStyle = p.color; ctx.fillRect(p.x * cs - cs * .05, p.y * cs - cs * .05, cs * .1, cs * .1); }
    F.floats = F.floats.filter(t => (t.life -= .018 * k) > 0);
    ctx.font = `600 ${Math.max(11, Math.round(cs * .42))}px ${MONO}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const t of F.floats) { ctx.globalAlpha = Math.min(1, t.life * 2); ctx.fillStyle = t.color; ctx.fillText(t.text, t.x * cs, (t.y - (1 - t.life) * 1.4) * cs); }
    ctx.globalAlpha = 1;
    const pulse = F.danger * (reducedMotion() ? .7 : .55 + .45 * Math.sin(now / 160));
    if (pulse > 0 || F.flash > 0) { // the edges go cold when a shade is close
      const v = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * .3, w / 2, h / 2, Math.max(w, h) * .7);
      v.addColorStop(0, rgba(WORLD.shade, 0)); v.addColorStop(1, rgba(WORLD.shade, Math.min(.6, .32 * pulse + F.flash * .6)));
      ctx.fillStyle = v; ctx.fillRect(0, 0, w, h);
    }
  });

  const onBoard = e => {
    const g = G.current, i = cellAt(cv.current, g.g, e);
    if (i < 0) return;
    const cols = g.g.cols, dx = i % cols - g.player % cols, dy = Math.floor(i / cols) - Math.floor(g.player / cols);
    tryDir(!dx && !dy ? 4 : Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0));
  };

  const r = run.current, g = G.current, L = LEVELS[g.level], got = popcount(g.mask), p = progress.current;
  const status = r.phase !== 'play' ? '' : busy.current ? 'The shades are thinking…' : r.frost ? `Shades frozen: ${r.frost}` : got === g.embers.length ? 'Door open: run!' : 'Your move';
  const stars = n => [0, 1, 2].map(k => <span key={k} className={`star${k < n ? ' is-on' : ''}`} aria-hidden="true">★</span>);

  let overlay = null;
  if (r.phase === 'intro') overlay = (
    <div className="run__card" ref={card}>
      <p className="t-label">Level {g.level + 1} of {LEVELS.length}</p>
      <h3>{L.name}</h3>
      <p className="run__brain"><span className="run__dot" />{brainLabel(L)}{L.shades > 1 ? ` · ${L.shades} shades` : ''}</p>
      <p>{L.blurb}</p>
      <p className="t-small muted">Collect {L.embers} embers, then reach the door. Par: {g.par} turns.</p>
      <button type="button" className="chip chip--go" onClick={start}>{r.tries > 1 ? 'Try again' : 'Start'} <kbd>Enter</kbd></button>
    </div>);
  if (r.phase === 'caught') overlay = (
    <div className="run__card" ref={card}>
      <h3>Caught!</h3>
      <p>A shade reached you on turn {g.turn}. {r.lives} {r.lives === 1 ? 'lantern' : 'lanterns'} left.</p>
      <p className="t-small muted">Tip: {L.brain === 'chase' ? 'chasers never plan ahead, so lead them round a loop.' : L.brain === 'expectimax' ? 'expectimax plays the odds: a move it thinks unlikely can slip past it.' : 'use a Flare to see the shade\'s plan, then do something it did not expect.'}</p>
      <button type="button" className="chip chip--go" onClick={retry}>Retry level <kbd>Enter</kbd></button>
    </div>);
  if (r.phase === 'clear' || r.phase === 'victory') { const s = r.result; overlay = (
    <div className="run__card" ref={card}>
      <p className="t-label">{r.phase === 'victory' ? 'You beat every shade' : `Level ${g.level + 1} cleared`}</p>
      <div className="run__stars">{stars(s.stars)}</div>
      <dl className="kv run__sum">
        <dt>Embers</dt><dd className="mono">+{s.embers}</dd>
        <dt>Escape</dt><dd className="mono">+{s.clear}</dd>
        <dt>Speed ({g.turn} of par {g.par})</dt><dd className="mono">+{s.speed}</dd>
        {s.saved > 0 && <><dt>Power-ups saved</dt><dd className="mono">+{s.saved}</dd></>}
        <dt><b>Score</b></dt><dd className="mono"><b>{fmt(r.score)}</b></dd>
      </dl>
      <p className="t-small muted">★ cleared · ★ no lantern lost · ★ within par</p>
      <button type="button" className="chip chip--go" onClick={r.phase === 'victory' ? () => restart(0) : next}>{r.phase === 'victory' ? 'Play again' : 'Next level'} <kbd>Enter</kbd></button>
    </div>); }
  if (r.phase === 'over') overlay = (
    <div className="run__card" ref={card}>
      <h3>Out of lanterns</h3>
      <p>You reached level {g.level + 1} with {fmt(r.score)} points. Best run: {fmt(Math.max(p.best, r.score))}.</p>
      <div className="seg run__again">
        <button type="button" className="chip chip--go" onClick={() => restart(0)}>New run <kbd>Enter</kbd></button>
        <button type="button" className="chip" onClick={() => restart(g.level)}>Practise this level</button>
      </div>
    </div>);

  return (
    <>
      <div className="side">
        <div className="run__top">
          <div><p className="t-label">Score</p><p className="run__score mono" ref={scoreEl}>{fmt(Math.round(r.shownScore))}</p>{r.phase === 'play' && got > 0 && <p className="t-small muted">+{got * 100} when you escape</p>}</div>
          <div className="run__lives" aria-label={`${r.lives} of ${LIVES} lanterns left`}>{Array.from({ length: LIVES }, (_, k) => <i key={k} className={k < r.lives ? 'is-on' : ''} />)}</div>
        </div>
        <div className="run__foe">
          <p className="t-label">Level {g.level + 1} · {L.name}</p>
          <p className="run__brain"><span className="run__dot" />{brainLabel(L)}</p>
          <p className="t-small">{L.blurb}</p>
          <p className="run__think mono" aria-live="off">{L.brain === 'chase' ? 'Thinks: one BFS step toward you' : r.think ? `Shade A: ${r.think}` : 'Shade A has not moved yet'}</p>
        </div>
        <div className="pw" role="group" aria-label="Power-ups">
          {POWER_KEYS.map(k => (
            <button key={k} type="button" className="pw__btn" disabled={!r.inv[k] || r.phase !== 'play'} onClick={() => usePower(k)} title={POWERS[k].line} style={{ '--pw': POWER_COLORS[k] }}>
              <PowerIcon kind={k} /><span>{POWERS[k].name}<small>{k === 'compass' ? 'A* search' : k === 'flare' ? 'see the plan' : 'stop them'}</small></span><b className="mono">{r.inv[k]}</b><kbd>{POWERS[k].key}</kbd>
            </button>
          ))}
        </div>
        <ul className="run__log" aria-live="polite">{r.log.map((m, k) => <li key={r.log.length - k + m} className={k ? 'muted' : ''}>{m}</li>)}</ul>
        <div className="run__levels">
          <p className="t-label">Levels</p>
          <div className="run__map">
            {LEVELS.map((lv, n) => (
              <button key={n} type="button" className="lvl" aria-current={n === g.level} disabled={n > p.unlocked} onClick={() => restart(n)} title={n > p.unlocked ? 'Locked' : lv.name}>
                <span className="mono">{n + 1}</span><span className="lvl__stars">{n > p.unlocked ? '🔒' : stars(p.stars[n] || 0)}</span>
              </button>
            ))}
          </div>
          <div className="run__opts">
            <button type="button" className="chip" aria-pressed={!muted} onClick={() => act.current.toggleMute()}>{muted ? 'Sound off' : 'Sound on'}</button>
            <span className="t-small muted">Best run <b className="mono">{fmt(p.best)}</b></span>
          </div>
        </div>
        <div className="pad" aria-label="Move">
          {[[0, '↑', 'Move up', '1/2'], [3, '←', 'Move left', '2/1'], [4, '·', 'Wait one turn', '2/2'], [1, '→', 'Move right', '2/3'], [2, '↓', 'Move down', '3/2']].map(([d, s, l, a]) => (
            <button key={d} type="button" className="chip" style={{ gridArea: a }} aria-label={l} onClick={() => tryDir(d)}>{s}</button>
          ))}
        </div>
      </div>

      <figure className="stage" ref={box}>
        <div className="board run__board" ref={board}>
          <canvas ref={cv} onPointerDown={onBoard} role="img" aria-label={`Level ${g.level + 1}, turn ${g.turn}: ${got} of ${g.embers.length} embers`} />
          {overlay && <div className="hunt__over run__over">{overlay}</div>}
        </div>
        <div className="hunt__hud">
          <span className="hunt__embers" aria-label={`${got} of ${g.embers.length} embers`}>
            {g.embers.map((_, k) => <i key={k} ref={el => { hud.current[k] = el; }} className={g.mask >> k & 1 ? 'is-got' : ''} />)}
            <span className={`run__door${got === g.embers.length ? ' is-open' : ''}`}>{got === g.embers.length ? 'door open' : 'door locked'}</span>
          </span>
          <span className={`mono${g.turn > g.par ? ' muted' : ''}`}>Turn {g.turn} / par {g.par}</span>
          <span className="mono" aria-live="polite">{status}</span>
        </div>
      </figure>
    </>
  );
}
