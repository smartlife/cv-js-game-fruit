import { juicyCut } from './juicyCut.js';
import { FRUITS } from './fruitConfig.js';
const R = 48000;

// Sizes are fractions of screen height. Anchor the chosen 305 ms cut at
// watermelon size, with deeper resonances and more fibres in larger fruit.
export function cutProfile(size) {
  const step = Math.max(-1, Math.min(0.5, (size - 0.15) / 0.1));
  return {
    duration: Math.round(305 + 130 * step),
    pitch: 1 - 0.32 * step,
    air: 0.52,
    wet: 0.95,
    tear: 1.34 + 0.23 * step,
    body: 1.48 + 0.38 * step,
  };
}

// Prepare one size-specific effect per fruit before gameplay.
export function renderCut(size, seed = 422) {
  return juicyCut(cutProfile(size), seed);
}

// Share one output across level changes. The browser may suspend audio until
// a click or key press, so sound setup never blocks camera initialization.
class FruitAudio {
  cuts = new Map();

  // Use the size-based fallback until each fruit's own WAV is decoded.
  // Loading independently keeps one failed request from muting other hits.
  enable() {
    if (!this.ctx) {
      const ctx = (this.ctx = new AudioContext());
      this.output = ctx.createGain();
      this.output.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);
      for (const size of new Set([0.075, ...Object.values(FRUITS).map((f) => f.size)])) {
        const samples = renderCut(size);
        const buffer = ctx.createBuffer(1, samples.length, R);
        buffer.copyToChannel(samples, 0);
        this.cuts.set(size, buffer);
      }
      for (const [type, cfg] of Object.entries(FRUITS)) {
        if (!cfg.juice) continue;
        fetch(new URL(`../audio/cut-${type}.wav?v=2`, import.meta.url))
          .then(response => response.arrayBuffer())
          .then(bytes => ctx.decodeAudioData(bytes))
          .then(buffer => this.cuts.set(type, buffer))
          .catch(error => console.warn('Using fallback cut', type, error));
      }
      fetch(new URL('../audio/air-whip.wav', import.meta.url))
        .then((response) => response.arrayBuffer())
        .then((bytes) => ctx.decodeAudioData(bytes))
        .then((buffer) => {
          this.whip = buffer;
        })
        .catch((error) => console.warn('Swing sound unavailable', error));
    }
    this.output.gain.value = 1;
    return this.ctx.resume();
  }

  // New sources let simultaneous hits overlap. Leave headroom for combos.
  play(buffer, rate, volume) {
    if (!buffer || this.ctx.state !== 'running' || !this.output.gain.value) return;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const gain = this.ctx.createGain();
    gain.gain.value = volume;
    source.connect(gain).connect(this.output);
    source.start();
  }

  // Subtle variation avoids identical repeats without changing spawn randomness.
  cut(size, type) {
    this.sequence = ((this.sequence ?? -1) + 1) % 5;
    this.play(this.cuts.get(type) ?? this.cuts.get(size), [1, 0.976, 1.035, 0.958, 1.015][this.sequence], 0.51);
  }

  // Faster gestures compress the original air recording.
  swing(speed) {
    this.play(this.whip, Math.max(0.8, Math.min(1.8, 0.68 + speed * 0.38)), 0.28);
  }
}

export const sounds = new FruitAudio();

// Web Audio has no universal permission prompt. Observe actual context state:
// resume may stay pending until a trusted gesture, so never await it at startup.
// Remember explicit mute separately to prevent unrelated clicks undoing it.
export function initSoundPanel(button) {
  const key = 'fruit-slice:muted';
  const mute = document.getElementById('mute');
  let muted = false;
  try { muted = localStorage.getItem(key) === 'true'; }
  catch { /* The toggle still works for this tab. */ }
  const label = button.querySelector('span');
  const refresh = () => {
    const on = !muted && sounds.ctx?.state === 'running';
    button.hidden = on;
    mute.checked = muted;
    label.textContent = 'Click to enable sound';
  };
  const attempt = () => {
    try {
      sounds.enable().then(refresh, refresh);
      sounds.ctx.onstatechange = refresh;
      refresh();
    } catch {
      label.textContent = 'Sound unavailable';
    }
  };
  // Persist only the user's choice. A blocked autoplay attempt is temporary.
  const setMute = value => {
    muted = value;
    try { localStorage.setItem(key, String(value)); }
    catch { /* Storage is optional. */ }
    if (muted) {
      if (sounds.output) sounds.output.gain.value = 0;
      refresh();
    } else attempt();
  };
  mute.onchange = () => setMute(mute.checked);
  button.onclick = () => setMute(false);
  document.addEventListener('click', event => {
    if (event.target !== mute && !button.contains(event.target) && !muted && sounds.ctx?.state !== 'running') attempt();
  }, true);
  if (muted) refresh();
  else attempt();
}
