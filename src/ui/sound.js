// Tiny synthesized sound effects (Web Audio, no files). The mute choice is remembered.
let ctx = null, muted = (() => { try { return localStorage.getItem('lantern-mute') === '1'; } catch { return false; } })();

export const isMuted = () => muted;
export function setMuted(v) { muted = v; try { localStorage.setItem('lantern-mute', v ? '1' : '0'); } catch { /* private window */ } }

function tone(freq, { at = 0, dur = .12, type = 'sine', vol = .12, slide = 0 } = {}) {
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + dur + .02);
}

const SOUNDS = {
  step: () => tone(220, { dur: .05, type: 'triangle', vol: .04 }),
  bump: () => tone(110, { dur: .08, type: 'square', vol: .03 }),
  ember: () => { tone(880, { dur: .12 }); tone(1320, { at: .07, dur: .18 }); },
  door: () => [523, 659, 784].forEach((f, i) => tone(f, { at: i * .06, dur: .2, type: 'triangle' })),
  power: () => tone(440, { dur: .25, type: 'sawtooth', vol: .05, slide: 660 }),
  pickup: () => { tone(660, { dur: .08, type: 'triangle' }); tone(990, { at: .06, dur: .12, type: 'triangle' }); },
  danger: () => tone(70, { dur: .14, type: 'sine', vol: .18 }),
  frost: () => [1500, 1200, 1700].forEach((f, i) => tone(f, { at: i * .04, dur: .3, vol: .04 })),
  caught: () => { tone(300, { dur: .5, type: 'sawtooth', vol: .08, slide: -220 }); tone(60, { dur: .4, vol: .2 }); },
  win: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, { at: i * .09, dur: .3, type: 'triangle', vol: .09 })),
  star: () => tone(1568, { dur: .25, type: 'triangle', vol: .07 }),
  click: () => tone(600, { dur: .03, type: 'square', vol: .02 }),
};

export function sfx(name) {
  if (muted) return;
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    SOUNDS[name]?.();
  } catch { /* no audio on this device */ }
}
