import LightRays from './reactbits/LightRays.jsx';
import { reducedMotion } from '../game/draw.js';

// A faint lantern glow behind the app's top bar, leaning toward the pointer (React Bits LightRays).
export default function LightFrame() {
  const still = reducedMotion();
  return (
    <LightRays raysOrigin="top-center" raysColor="#f1c27d" raysSpeed={still ? 0 : .5} lightSpread={1.1} rayLength={1.6}
      fadeDistance={1} rayDensity={1.1} glow={.5} haze={.3} atmosphere={.6} saturation={.9} intensity={.55}
      followMouse={!still} mouseInfluence={.08} cursorShadow={false} clickPulse={false} intro={!still} />
  );
}
