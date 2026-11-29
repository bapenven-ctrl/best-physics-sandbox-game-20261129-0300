// Procedural sound: three tiny WebAudio blips, no audio files.
// Created lazily on the first user gesture; silent in headless screenshots.
let audioCtx = null;

function ctx() {
  if (audioCtx) return audioCtx;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    audioCtx = new AC();
    return audioCtx;
  } catch {
    return null;
  }
}

function blip(freq, dur, type, gain) {
  const ac = ctx();
  if (!ac || ac.state === 'suspended') return;
  try {
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
    osc.connect(g);
    g.connect(ac.destination);
    osc.start();
    osc.stop(ac.currentTime + dur);
  } catch {
    // Sound is garnish; a failure never breaks the game.
  }
}

export function soundClick() { blip(660, 0.06, 'square', 0.04); }
export function soundBreak() { blip(140, 0.25, 'sawtooth', 0.08); }
export function soundStar() {
  blip(523, 0.12, 'sine', 0.08);
  setTimeout(() => blip(784, 0.18, 'sine', 0.08), 90);
}
export function soundLaunch() { blip(220, 0.3, 'triangle', 0.08); }
