import * as config from './config.js';

// Keep one minute across game screens, in memory only. Prune again on export
// because a background tab or a paused camera may stop producing samples.
export class MotionDebugRecorder {
  recording = true;
  frames = [];
  startup = [];

  // Preserve the startup stage and error class, without device IDs or URLs.
  markStartup(stage, model, error = null) {
    if (this.recording) this.startup.push({ timestampMs: performance.now(), stage, model, error });
  }

  trim(now) {
    while (this.startup.length && this.startup[0].timestampMs < now - 60000) this.startup.shift();
    let n = 0;
    while (n < this.frames.length && this.frames[n].timestampMs < now - 60000) n++;
    if (n) this.frames.splice(0, n);
  }

  append(frame) {
    if (!this.recording) return;
    this.trim(frame.timestampMs);
    this.frames.push(frame);
  }

  setRecording(enabled) {
    this.recording = enabled;
    if (!enabled) this.frames.length = this.startup.length = 0;
  }

  export(now = performance.now()) {
    this.trim(now);
    return JSON.stringify({ schemaVersion: 2, settings: config, exportedAtMs: now,
      timeOrigin: performance.timeOrigin, startup: this.startup, frames: this.frames });
  }
}

export const motionDebug = new MotionDebugRecorder();

// Offer local export on every screen and discard stale poses during idle time.
export function initMotionDebugPanel() {
  const panel = document.getElementById('motion-debug');
  const toggle = document.getElementById('motion-log');
  const download = document.getElementById('motion-debug-download');
  toggle.checked = motionDebug.recording;
  toggle.onchange = () => {
    motionDebug.setRecording(toggle.checked);
    download.disabled = !toggle.checked;
  };
  setInterval(() => motionDebug.trim(performance.now()), 1000);
  document.addEventListener('click', event => {
    if (!panel.contains(event.target)) panel.open = false;
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') panel.open = false;
  });
  download.onclick = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([motionDebug.export()], { type: 'application/json' }));
    link.download = 'fruit-motion-' + Date.now() + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
}
