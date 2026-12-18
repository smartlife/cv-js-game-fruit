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

// Generate a reusable mono buffer outside the collision loop. The seeded
// noise keeps size comparisons repeatable and independent of gameplay RNG.
export function renderCut(size, seed = 422) {
  const { duration, pitch, air, wet, tear, body } = cutProfile(size);
  const B = new Float32Array(duration * 48);
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const noise = () => 2 * rand() - 1;
  // State-variable bandpass driven only by turbulent noise.
  function band() {
    let u = 0,
      v = 0;
    return (x, f, q) => {
      let k = Math.tan((Math.PI * f * pitch) / R),
        b = (u + k * (x - v)) / (1 + k * (k + 1 / q)),
        l = v + k * b;
      u = 2 * b - u;
      v = 2 * l - v;
      return b / Math.sqrt(q * k);
    };
  }
  let wind = band(),
    edge = band(),
    flesh = band(),
    drag = band(),
    flutter = 0;
  const bell = (x, w) => Math.exp(-0.5 * (x / w) ** 2);
  for (let i = 0; i < B.length; i++) {
    let t = i / B.length,
      n = noise();
    flutter += 0.008 * (noise() - flutter);
    let sweep = bell(t - 0.32, t < 0.32 ? 0.144 : 0.215),
      flow = bell(t - 0.45, 0.18);
    let f = (440 + 1820 * bell(t - 0.235, t < 0.235 ? 0.13 : 0.21)) * (1 + 0.52 * flutter);
    B[i] =
      air * sweep * (0.32 * wind(n, f, 2.15) + 0.092 * edge(n, f * 2.42, 1.15)) +
      body * flow * 0.22 * flesh(noise(), 285 + 260 * sweep, 1.1) +
      wet * flow * (0.19 + flutter) * drag(noise(), 800 + 520 * flow + 900 * flutter, 1.4);
  }
  // Overlapping wet friction and short, clustered fibre breaks.
  for (let j = 0; j < Math.round(duration * 0.72); j++) {
    let dry = j % 5 < 2,
      at = dry ? [0.345, 0.405, 0.54, 0.625][j % 4] + noise() * 0.032 : 0.16 + 0.66 * rand();
    let start = Math.floor(at * B.length),
      seconds = dry ? 0.0016 + 0.006 * rand() : 0.005 + 0.018 * rand();
    let freq = dry ? 1400 + 3900 * rand() : 330 + 1550 * rand(),
      filter = band();
    let gain = (dry ? tear * 0.46 : wet * 0.275) * (0.23 + 0.77 * rand()) * bell(at - 0.45, 0.21);
    for (let i = start; i < B.length && i < start + seconds * R * 4; i++) {
      let t = (i - start) / (R * seconds);
      B[i] +=
        gain *
        (1 - Math.exp(-t * (dry ? 13 : 4))) *
        Math.exp(-t) *
        filter(noise(), freq * (0.52 + 0.92 * Math.exp(-1.6 * t)), dry ? 1.15 : 2.9);
    }
  }
  // Soft saturation keeps overlapping fibres full without hard clipping.
  return B.map((x, i) => Math.tanh(x * 1.22) * Math.min(1, i / 540, (B.length - i - 1) / 1250));
}

// Share one output across level changes. The browser may suspend audio until
// a click or key press, so sound setup never blocks camera initialization.
class FruitAudio {
  cuts = new Map();

  // Prepare all configured sizes on the first sound attempt. A missing WAV
  // should only silence the swing, leaving synthesized cuts available.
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
  cut(size) {
    this.sequence = ((this.sequence ?? -1) + 1) % 5;
    this.play(this.cuts.get(size), [1, 0.976, 1.035, 0.958, 1.015][this.sequence], 0.51);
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
  let muted = false;
  const label = button.querySelector('span');
  const refresh = () => {
    const on = !muted && sounds.ctx?.state === 'running';
    button.setAttribute('aria-pressed', String(on));
    label.textContent = on ? 'Mute sound' : 'Click to enable sound';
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
  button.onclick = () => {
    muted = button.getAttribute('aria-pressed') === 'true';
    if (muted) {
      sounds.output.gain.value = 0;
      refresh();
    } else attempt();
  };
  document.addEventListener('click', event => {
    if (!button.contains(event.target) && !muted && sounds.ctx?.state !== 'running') attempt();
  }, true);
  attempt();
}
