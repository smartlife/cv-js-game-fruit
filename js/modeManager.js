import { debug } from './config.js';

export default class ModeManager {
  constructor(panel = null) {
    this.panel = panel;
    this.pauseVersion = 0;
    panel?.addEventListener('toggle', () => { this.pauseVersion++; });
    this.modes = {};
    this.current = null;
    this.level = 0;
    this.lastScore = 0;
    debug('ModeManager created');
  }

  // Inference can finish after the panel opens or closes. Discard frames
  // crossing either boundary, and reset the stroke before accepting inputs.
  // The camera keeps sampling while the game clock is stopped.
  async trackFrame(mode, timestamp, draw = true) {
    const version = this.pauseVersion;
    const paused = !!this.panel?.open;
    const resume = mode.wasPaused || (mode.pauseVersion != null && mode.pauseVersion !== version);
    if (!paused && resume) mode.pose.resetSampling();
    const dt = resume && !paused ? 0 : Math.max(0, timestamp - mode.lastTime) / 1000;
    mode.lastTime = timestamp;
    mode.pauseVersion = version;
    const blocked = () => paused || !!this.panel?.open || version !== this.pauseVersion;
    const hands = await mode.pose.update(dt, draw, blocked);
    mode.wasPaused = blocked();
    if (mode.wasPaused) {
      if (!draw) mode.pose.drawPalms(hands);
      mode.animationId = requestAnimationFrame(mode.loop);
      return null;
    }
    return { dt, hands };
  }

  register(name, mode) {
    this.modes[name] = mode;
    debug('Mode registered', name);
  }

  async switchTo(name) {
    if (this.current && this.modes[this.current]) {
      this.modes[this.current].exit();
    }
    this.current = name;
    if (this.modes[name]) {
      await this.modes[name].enter();
    }
    debug('Switched to', name);
  }
}
