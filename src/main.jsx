import 'lenis/dist/lenis.css';
import './styles/app.css';
import { createRoot } from 'react-dom/client';
import { gsap } from 'gsap';
import Lenis from 'lenis';
import SearchLab from './components/SearchLab.jsx';
import SearchRace from './components/SearchRace.jsx';
import ShadowHunt from './components/ShadowHunt.jsx';
import LightFrame from './components/LightFrame.jsx';
import Capture from './components/Capture.jsx';

const mount = (sel, el) => document.querySelectorAll(sel).forEach(node => createRoot(node).render(el(node)));
mount('#search-lab', () => <SearchLab />);
mount('#search-race', () => <SearchRace />);
mount('#hunt-game', () => <ShadowHunt />);
mount('#rays', () => <LightFrame />);
mount('[data-capture]', n => <Capture kind={n.dataset.capture} />);

// one view at a time, chosen by the tab (and the address, so #hunt opens the hunt)
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const VIEWS = ['lab', 'race', 'hunt', 'about'];
function show(name, animate = true) {
  if (!VIEWS.includes(name)) name = 'lab';
  for (const v of VIEWS) document.getElementById(`view-${v}`).hidden = v !== name;
  document.querySelectorAll('.tab').forEach(t => t.setAttribute('aria-selected', t.dataset.view === name));
  window.scrollTo(0, 0);
  if (animate && !reduce) gsap.fromTo(`#view-${name}`, { autoAlpha: 0, y: 10 }, { autoAlpha: 1, y: 0, duration: .35, ease: 'power2.out' });
  dispatchEvent(new Event('resize')); // canvases in a view that was hidden size themselves again
}
addEventListener('hashchange', () => show(location.hash.slice(1)));
show(location.hash.slice(1), false);

// smooth scrolling on GSAP's clock, for the views that run taller than the screen; off under reduced motion
if (!reduce) {
  const lenis = new Lenis({ duration: 1.1, smoothWheel: true });
  gsap.ticker.add(time => lenis.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);
}
