import {
  SLICE_WINDOW_SECONDS, SLICE_WINDOW_SPEED, ACTIVE_SPEED_FRACTION, SLICE_MIN_STEPS, SLICE_MIN_STEP_FRACTION,
  SLICE_MIN_TRAVEL_FRACTION, SLICE_MIN_DURATION, SLICE_MAX_SAMPLE_GAP,
  SLICE_MIN_DIRECTION_COSINE, SLICE_MIN_STRAIGHTNESS,
  SLICE_CONTINUE_SPEED_FRACTION, SLICE_GRACE_FRAMES, SLICE_MAX_STEP_FRACTION
} from './config.js';

/**
 * Confirm several coherent samples before slicing, allowing arcs but rejecting
 * alternating jitter. After confirmation use a lower speed threshold and allow
 * two slow camera samples, so a broad stroke does not flicker on every slow
 * frame. Reversals, tracking loss and invalid sample gaps reset immediately.
 * Large single-frame relocations reset the baseline without sweeping a slice.
 * Retain a trailing window with enough time and travel to confirm the stroke.
 */
export default class SliceMotion {
  constructor() {
    this.reset();
  }

  reset() {
    this.diagnostics = { reasons: ["reset"] };
    this.window = [];
    this.previous = null;
    this.steps = [];
    this.active = false;
    this.slowFrames = 0;
  }

  update(point, dt, height) {
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) {
      this.reset();
      this.diagnostics = { reasons: ["missing-or-invalid-wrist"] };
      return null;
    }
    const validInterval = Number.isFinite(dt) && dt > 0 && dt <= SLICE_MAX_SAMPLE_GAP;
    const wasActive = this.active;
    const hadPrevious = !!this.previous;
    if (!validInterval) this.reset();
    const previous = validInterval && this.previous ? this.previous : point;
    const dx = point.x - previous.x;
    const dy = point.y - previous.y;
    const distance = Math.hypot(dx, dy);
    const speed = validInterval ? distance / dt : 0;
    if (distance > height * SLICE_MAX_STEP_FRACTION) {
      this.reset();
      this.previous = { x: point.x, y: point.y };
      this.diagnostics = { wasActive, active: false, dx, dy, distance, speed,
        normalizedSpeed: speed / height, reasons: ['position-jump'] };
      return { ...point, vx: 0, vy: 0, speed: 0, active: false, prevX: point.x, prevY: point.y };
    }
    // A detector may bunch motion into alternating short and long steps.
    // Count net progress over a short time window, never accumulated jitter.
    const window = this.window;
    // Expire incomplete gestures too, including repeated stationary samples.
    if (!this.active && window.length > SLICE_GRACE_FRAMES &&
        window.slice(-SLICE_GRACE_FRAMES - 1).every(s => s.distance <= height * s.dt * SLICE_CONTINUE_SPEED_FRACTION)) {
      window.length = 0;
    }
    if (hadPrevious && validInterval) window.push({ dx, dy, dt, distance });
    let span = window.reduce((sum, step) => sum + step.dt, 0);
    while (window.length > SLICE_MIN_STEPS && span - window[0].dt >= SLICE_WINDOW_SECONDS) {
      span -= window.shift().dt;
    }
    const wx = window.reduce((sum, step) => sum + step.dx, 0);
    const wy = window.reduce((sum, step) => sum + step.dy, 0);
    const net = Math.hypot(wx, wy);
    const path = window.reduce((sum, step) => sum + step.distance, 0);
    const windowSpeed = span ? net / (height * span) : 0;
    // Require distributed forward motion, so one position jump cannot launch.
    const forward = window.filter(s => s.dx * wx + s.dy * wy > net * height * s.dt * 0.4);
    const fastSteps = forward.filter(s => s.distance > height * s.dt * ACTIVE_SPEED_FRACTION);
    const smoothLaunch = span >= SLICE_WINDOW_SECONDS && fastSteps.length >= SLICE_MIN_STEPS &&
      windowSpeed > SLICE_WINDOW_SPEED && net >= path * 0.8 && dx * wx + dy * wy > 0 &&
      speed > height * 0.4;
    let active = false;
    let directionCosine = null;
    let directionReset = false;
    const speedThreshold = this.active ? SLICE_CONTINUE_SPEED_FRACTION : ACTIVE_SPEED_FRACTION;
    if (speed > height * speedThreshold && distance >= height * SLICE_MIN_STEP_FRACTION) {
      this.slowFrames = 0;
      const last = this.steps.at(-1);
      directionCosine = last ? (dx * last.dx + dy * last.dy) / (distance * last.distance) : null;
      if (last && directionCosine < SLICE_MIN_DIRECTION_COSINE) {
        directionReset = true;
        this.steps = [];
        this.active = false;
      }
      // A reversal must clear the higher launch threshold again.
      if (!directionReset || speed > height * ACTIVE_SPEED_FRACTION) {
        this.steps.push({ dx, dy, distance, dt });
      }
      // Retain enough samples to confirm strokes at high frame rates as well.
      while (this.steps.length > SLICE_MIN_STEPS &&
        this.steps.slice(1).reduce((sum, step) => sum + step.dt, 0) >= SLICE_MIN_DURATION &&
        this.steps.slice(1).reduce((sum, step) => sum + step.distance, 0) >= height * SLICE_MIN_TRAVEL_FRACTION) {
        this.steps.shift();
      }
      const travel = this.steps.reduce((sum, step) => sum + step.distance, 0);
      const duration = this.steps.reduce((sum, step) => sum + step.dt, 0);
      const netX = this.steps.reduce((sum, step) => sum + step.dx, 0);
      const netY = this.steps.reduce((sum, step) => sum + step.dy, 0);
      active = this.steps.length >= SLICE_MIN_STEPS && duration >= SLICE_MIN_DURATION &&
        travel >= height * SLICE_MIN_TRAVEL_FRACTION &&
        Math.hypot(netX, netY) / travel >= SLICE_MIN_STRAIGHTNESS;
    } else {
      this.slowFrames = this.active ? this.slowFrames + 1 : 0;
      active = this.active && this.slowFrames <= SLICE_GRACE_FRAMES;
      if (!active) this.steps = [];
    }
    // Do not carry an old launch across a stop or reversal. The fast path
    // remains available for clean three-step cuts at lower camera rates.
    const rescued = !active && !wasActive && smoothLaunch;
    if (rescued) {
      active = true;
      this.steps = forward.slice(-SLICE_MIN_STEPS);
      this.slowFrames = 0;
    }
    if (wasActive && !active) this.window = directionReset ? [{ dx, dy, dt, distance }] : [];
    // Capture all gates without changing the activation decision, so recorded
    // white frames explain which threshold or reset prevented confirmation.
    const travel = this.steps.reduce((sum, step) => sum + step.distance, 0);
    const duration = this.steps.reduce((sum, step) => sum + step.dt, 0);
    const netX = this.steps.reduce((sum, step) => sum + step.dx, 0);
    const netY = this.steps.reduce((sum, step) => sum + step.dy, 0);
    const straightness = travel ? Math.hypot(netX, netY) / travel : 0;
    const gates = {
      validInterval, hadPrevious, speed: speed > height * speedThreshold,
      stepDistance: distance >= height * SLICE_MIN_STEP_FRACTION,
      steps: this.steps.length >= SLICE_MIN_STEPS, duration: duration >= SLICE_MIN_DURATION,
      travel: travel >= height * SLICE_MIN_TRAVEL_FRACTION,
      straightness: straightness >= SLICE_MIN_STRAIGHTNESS
    };
    this.diagnostics = { wasActive, active, dx, dy, distance, speed,
      normalizedSpeed: speed / height, speedThresholdPx: height * speedThreshold,
      directionCosine, directionReset, steps: this.steps.length, travel, duration,
      straightness, windowSpeed, rescued, slowFrames: this.slowFrames, gates,
      reasons: [...Object.entries(gates).filter(([, passed]) => !passed).map(([name]) => name),
        ...(directionReset ? ['direction-reset'] : []),
        ...(rescued ? ["window-launch"] : active ? [gates.speed && gates.stepDistance ? 'confirmed' : 'pause-grace'] : [])] };
    this.active = active;
    this.previous = { x: point.x, y: point.y };
    return { ...point, vx: validInterval ? dx / dt : 0, vy: validInterval ? dy / dt : 0,
      speed, active, prevX: previous.x, prevY: previous.y };
  }
}
