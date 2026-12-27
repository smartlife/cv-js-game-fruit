import { sounds } from './fruitAudio.js';
import PoseProcessor from './poseProcessor.js';
import Fruit from './fruit.js';
import { DEBUG, debug } from './config.js';
import { LEVELS, chooseFruit } from './levelConfig.js';
import { FRUITS, loadFruitAspects } from './fruitConfig.js';
import { segmentsClose } from './geometry.js';
import { createJuiceSplash, drawJuiceSplash } from './juiceSplash.js';

function samplePoisson(lambda) {
  const L = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= Math.random();
  } while (p > L);
  return k - 1;
}

export default class GameMode {
  constructor(manager) {
    this.manager = manager;
    this.level = 0;
    this.container = document.getElementById('game-screen');
    this.timerEl = document.getElementById('timer');
    this.scoreEl = document.getElementById('score');
    this.canvas = document.getElementById('game-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.video = document.getElementById('game-video');
    this.pose = new PoseProcessor(this.video, this.canvas);
    this.time = 0;
    this.score = 0;
    this.fruits = [];
    this.juiceSplashes = [];
    this.spawnBoostRemaining = 0;
    this.spawnBoostMultiplier = 1;
    this.spawnBoostDuration = 0;
    this.spawnBoostExtraFruits = 0;
    this.strawberryIndicators = [];
    this.fruitsPerSecond = 1;
    this.animationId = null;
    this.lastTime = 0;
    this.timeSpeed = 1;
    // Pieces from pomegranate explosions are queued here so they are added
    // after the current collision check completes. This prevents the spawning
    // hand stroke from slicing them immediately.
    this.spawnQueue = [];
    debug('GameMode created');
  }

  // Enter prepares the webcam and loads fruit images so spawn calculations
  // can use the correct aspect ratios for each fruit.
  async enter() {
    this.container.style.display = 'block';
    await Promise.all([this.pose.init(), loadFruitAspects()]);
    this.level = this.manager.level;
    const levelCfg = LEVELS[this.level];
    this.timeSpeed = levelCfg.speed;
    this.fruitsPerSecond = levelCfg.fruitsPerSecond || 1;
    this.finished = false;
    this.timerEl.style.visibility = 'visible';
    this.time = levelCfg.time;
    this.score = 0;
    this.fruits = [];
    this.juiceSplashes = [];
    this.spawnQueue = [];
    this.spawnBoostRemaining = 0;
    this.spawnBoostMultiplier = 1;
    this.spawnBoostDuration = 0;
    this.spawnBoostExtraFruits = 0;
    this.strawberryIndicators = [];
    this.updateDisplay();
    this.elapsedMs = 0;
    this.lastTime = performance.now();
    this.loop(this.lastTime);
    debug('GameMode enter');
  }

  exit() {
    this.container.style.display = 'none';
    cancelAnimationFrame(this.animationId);
    this.pose.stop();
    this.juiceSplashes.length = 0;
    this.strawberryIndicators = [];
    debug('GameMode exit');
  }

  updateDisplay() {
    this.timerEl.textContent = `Time: ${Math.ceil(this.time)}`;
    this.scoreEl.textContent = `Score: ${this.score}`;
  }

  spawnFruit() {
    const cfg = chooseFruit(this.level, this.spawnBoostRemaining > 0);
    if (!cfg) return;
    // Spawn from either side and calculate a parabolic trajectory.
    // 1) pick a random side and starting height
    // 2) choose a peak higher than the start
    // 3) pick a point where the fruit will cross the bottom
    //    (0.5-1.5 screen widths away) and derive velocities
    // Each fruit's display height is a fraction of the screen and the width
    // is scaled by the aspect ratio measured from the loaded image so it
    // appears without distortion.
    const height = this.canvas.height * cfg.size;
    const width = height * cfg.aspect;
    const radius = Math.max(width, height) / 2; // used as bounding circle
    const side = Math.random() < 0.5 ? 'left' : 'right';
    const x = side === 'left' ? -radius : this.canvas.width + radius;

    // parameters controlling spawn randomness
    const startMin = 0.1;  // 10% of screen height
    const startMax = 0.9;  // 90% of screen height
    const peakLimit = 0.95; // 95% of screen height
    const fallMin = 0.5;   // 50% of screen width
    const fallMax = 1.5;   // 150% of screen width

    const startNorm = startMin + Math.random() * (startMax - startMin);
    const peakNorm = startNorm + Math.random() * (peakLimit - startNorm);

    // convert from bottom-based percentage to canvas coordinates
    const startY = this.canvas.height * (1 - startNorm);
    const highestY = this.canvas.height * (1 - peakNorm);

    const g = 800;
    const vy = -Math.sqrt(2 * g * (startY - highestY));

    let fallNorm = fallMin + Math.random() * (fallMax - fallMin); // 0.5-1.5
    if (side === 'right') fallNorm = fallMin - Math.random() * (fallMax - fallMin); // 0.5 to -0.5
    const fallX = this.canvas.width * fallNorm;

    const tCross = (-vy + Math.sqrt(vy * vy + 2 * g * (this.canvas.height - startY))) / g;
    const vx = (fallX - x) / tCross;
    const endVy = vy + g * tCross;

    const fruit = new Fruit(cfg.imageObj || cfg.image, x, startY, vx, vy, width, height, cfg.score, this.canvas.width, cfg.type);
    fruit.highestY = highestY;
    fruit.endVy = endVy;

    this.fruits.push(fruit);
  }

  // Preserve the configured extra spawn budget even near the end of a level.
  // Timers use real seconds, independently of the fruit physics speed. Existing
  // strawberries cannot stack or refresh a boost, including two cut together.
  handleSpawnBoost(fruit) {
    const cfg = FRUITS[fruit.type]?.spawnBoost;
    if (!cfg || this.finished || this.time <= 0 || this.spawnBoostRemaining > 0) return;
    this.spawnBoostRemaining = Math.min(cfg.duration, this.time);
    this.spawnBoostMultiplier = 1 +
      (cfg.multiplier - 1) * cfg.duration / this.spawnBoostRemaining;
    this.spawnBoostDuration = this.spawnBoostRemaining;
    this.spawnBoostExtraFruits = this.fruitsPerSecond * (cfg.multiplier - 1) * cfg.duration;
    // The Poisson process has an expected extra budget, not a fixed spawn count.
    // Round up fractional budgets so their final fraction still has an indicator.
    this.strawberryIndicators = Array.from(
      { length: Math.ceil(this.spawnBoostExtraFruits) }, () => ({
        right: Math.random() < 0.5,
        offset: Math.random() * 0.6 - 0.3,
        y: Math.random(),
        angle: Math.random() * Math.PI * 2,
      }));
  }

  // Integrate the Poisson spawn rate across boost expiry and the level deadline.
  // Sampling each real-time slice avoids losing a short boost's final fraction
  // of a second; bounded chunks also keep the Poisson sampler numerically stable.
  advanceSpawning(realDt) {
    let remaining = Math.min(realDt, Math.max(0, this.time));
    while (remaining > 0) {
      const boosted = this.spawnBoostRemaining > 0;
      const duration = Math.min(remaining, 1, boosted ? this.spawnBoostRemaining : Infinity);
      const rate = this.fruitsPerSecond * (boosted ? this.spawnBoostMultiplier : 1);
      const count = samplePoisson(rate * duration);
      for (let i = 0; i < count; i++) this.spawnFruit();
      remaining -= duration;
      if (boosted) {
        this.spawnBoostRemaining = Math.max(0, this.spawnBoostRemaining - duration);
        if (this.spawnBoostRemaining === 0) this.spawnBoostMultiplier = 1;
      }
    }
  }

  // Shrink the remaining expected budget in real time. Canvas draw order is the
  // z-order: truncating the tail removes the topmost overlapping berries first,
  // while the retained berries keep their original position and rotation.
  updateStrawberryIndicators() {
    const count = this.spawnBoostRemaining > 0
      ? Math.ceil(this.spawnBoostExtraFruits * this.spawnBoostRemaining / this.spawnBoostDuration)
      : 0;
    this.strawberryIndicators.length = Math.min(this.strawberryIndicators.length, count);
  }

  // Draw static decorations at the canvas edges using the gameplay artwork and
  // size. Normalized positions preserve placement when the video canvas resizes;
  // centers sit within ±0.3 image widths of either edge. They have no collisions.
  drawStrawberryIndicators() {
    const cfg = FRUITS.strawberry;
    if (!cfg.imageObj?.complete || !cfg.imageObj.naturalWidth) return;
    const height = this.canvas.height * cfg.size;
    const width = height * cfg.aspect;
    for (const berry of this.strawberryIndicators) {
      this.ctx.save();
      this.ctx.translate((berry.right ? this.canvas.width : 0) + berry.offset * width,
        berry.y * this.canvas.height);
      this.ctx.rotate(berry.angle);
      this.ctx.drawImage(cfg.imageObj, -width / 2, -height / 2, width, height);
      this.ctx.restore();
    }
  }

  // Fruits can define a `sliceAll` option in their config. When a pomegranate
  // is cut this method removes all other fruits, awards their score and
  // spawns a ring of fast pieces. The ten pieces are evenly spaced
  // around a full circle. Each explosion picks a random orientation so
  // the pattern varies. Pieces are queued so the slicing stroke that
  // triggered the explosion does not cut them immediately.
  handleSliceAll(fruit) {
    const baseCfg = FRUITS[fruit.type];
    const cfg = baseCfg.sliceAll;
    if (!cfg) return;
    // Remove and score all other fruits currently on screen.
    this.fruits.forEach(other => {
      if (other !== fruit && other.alive && other.type !== 'piece') {
        other.alive = false;
        this.score += other.score;
      }
    });
    // Spawn ten pieces travelling at equal angular offsets around the
    // fruit. A small random shift ensures the pattern is not always the
    // same while keeping the pieces evenly spaced.
    const pieceCount = 10;
    // Start the ring of pieces at a random orientation so explosions
    // look unique. The full 2π range ensures a complete circle of pieces.
    const shift = Math.random() * Math.PI * 2;
    const angles = [];
    for (let i = 0; i < pieceCount; i++) {
      const angle = shift + i * (Math.PI * 2 / pieceCount);
      angles.push(angle);
      const speed = cfg.piecesSpeed * this.canvas.height;
      const vx = Math.cos(angle) * speed;
      const vy = Math.sin(angle) * speed;
      const h = this.canvas.height * baseCfg.size * 0.5;
      const w = h * (cfg.piecesAspect || baseCfg.aspect);
      const p = new Fruit(cfg.piecesImageObj || cfg.piecesImage, fruit.x, fruit.y, vx, vy,
        w, h, 0, null, 'piece');
      this.spawnQueue.push(p);
    }
    debug('Spawned pieces', angles.map(a => Math.round(a * 180 / Math.PI)), this.spawnQueue);
    this.updateDisplay();
  }

  // checkCollisions handles slicing detection against both hands and removes
  // fruits that have moved off screen. It also triggers pomegranate explosions
  // and strawberry boosts when appropriate, and cleans up off-screen pieces.
  checkCollisions(hands, now = performance.now()) {
    const palmR = this.canvas.height * 0.03;
    this.fruits.forEach(f => {
      if (!f.alive) return;
      ['left', 'right'].forEach(side => {
        const h = hands[side];
        if (!f.alive || !h || !h.active) return;
        const p1 = { x: h.prevX, y: h.prevY };
        const p2 = { x: h.x, y: h.y };
        const f1 = { x: f.prevX, y: f.prevY };
        const f2 = { x: f.x, y: f.y };
        const radius = f.boundingRadius + palmR;
        if (segmentsClose(p1, p2, f1, f2, radius)) {
          f.alive = false;
          this.score += f.score;
          const cfg = FRUITS[f.type];
          // A direct hit plays once. Indirect pomegranate clears stay silent.
          if (f.type !== 'robot') sounds.cut(cfg?.size ?? .075, f.type === 'piece' ? 'blueberry' : f.type);
          if (cfg?.spawnBoost) this.handleSpawnBoost(f);
          if (cfg?.juice && this.canvas.height > 0) {
            this.juiceSplashes.push(createJuiceSplash(f, h, cfg, this.canvas.height,
              this.timeSpeed, now));
          }
          // Pieces spawned from a pomegranate explosion do not exist in
          // the FRUITS config. Guard against undefined so they can be cut
          // without crashing the game.
          if (cfg && cfg.sliceAll) {
            this.handleSliceAll(f);
          } else {
            this.updateDisplay();
          }
        }
      });
    });
    this.fruits = this.fruits.filter(f => {
      if (!f.alive) return false;
      if (f.type === 'piece') {
        const r = f.boundingRadius;
        return (
          f.x >= -r && f.x <= this.canvas.width + r &&
          f.y >= -r && f.y <= this.canvas.height + r
        );
      }
      return f.y < this.canvas.height + 100;
    });
    if (this.spawnQueue.length) {
      this.fruits.push(...this.spawnQueue);
      this.spawnQueue.length = 0;
    }
  }

  loop = async (timestamp) => {
    // Advance every gameplay effect, including juice decay, in unpaused time.
    const frame = await this.manager.trackFrame(this, timestamp, false);
    if (!frame) return;
    const { dt: realDt, hands } = frame;
    this.elapsedMs += realDt * 1000;
    if (!this.finished) {
      this.advanceSpawning(realDt);
      this.time -= realDt;
      if (this.time <= 0) {
        this.time = 0;
        this.finished = true;
        this.timerEl.style.visibility = 'hidden';
      }
    }
    this.updateStrawberryIndicators();
    const dt = realDt * this.timeSpeed;
    this.fruits.forEach(f => f.update(dt));
    const now = this.elapsedMs;
    this.juiceSplashes = this.juiceSplashes.filter(splash => splash.expires > now);
    this.checkCollisions(hands, now);

    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    // The canvas overlays the camera feed. Draw the juice before the sprites
    // so the stains stay behind the fruit and track the glass, not the fruit.
    for (const splash of this.juiceSplashes) {
      drawJuiceSplash(this.ctx, splash, this.canvas.height, now);
    }
    this.fruits.forEach(f => f.draw(this.ctx));
    this.drawStrawberryIndicators();
    this.pose.drawPalms(hands);

    this.updateDisplay();

    if (this.finished && this.fruits.length === 0) {
      this.manager.lastScore = this.score;
      this.manager.switchTo('complete');
      return;
    }

    this.animationId = requestAnimationFrame(this.loop);
  };
}
