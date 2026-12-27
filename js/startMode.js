import { sounds } from './fruitAudio.js';
import PoseProcessor from './poseProcessor.js';
import { modelName } from './poseDetector.js';
import { motionDebug } from './motionDebug.js';
import { debug } from './config.js';
import { FRUITS, loadFruitAspects } from './fruitConfig.js';
import { segmentRectIntersect } from './geometry.js';

export default class StartMode {
  constructor(manager) {
    this.manager = manager;
    this.container = document.getElementById('start-screen');
    this.video = document.getElementById('intro-video');
    this.canvas = document.getElementById('intro-canvas');
    this.startFruit = document.getElementById('start-fruit');
    this.startText = document.getElementById('start-text');
    this.instructionText = document.getElementById('instruction-text');
    this.stage = document.getElementById('loading-stage');
    this.detail = document.getElementById('loading-detail');
    this.retry = document.getElementById('retry-start');
    this.retry.onclick = () => location.reload();
    // Use the image of the basic fruit for the start button. Dimensions are set
    // once the fruit images have loaded and their aspect ratios are known.
    this.startFruit.src = FRUITS.basic.image;
    this.pose = new PoseProcessor(this.video, this.canvas);
    this.animationId = null;
    this.lastTime = 0;
    debug('StartMode created');
  }

  // Report real milestones rather than guessing a download percentage. A
  // slow permission prompt remains valid even after the retry button appears.
  showStage(stage, title, hint) {
    clearTimeout(this.slowTimer);
    this.stage.textContent = title;
    this.detail.textContent = hint;
    this.retry.hidden = true;
    this.slowTimer = setTimeout(() => {
      this.detail.textContent = hint + ' Still waiting. You can keep waiting or retry.';
      this.retry.hidden = false;
    }, 15000);
    this.currentStage = stage;
    motionDebug.markStartup(stage, modelName);
  }

  // Check the first inference before enabling gestures. No visible player is
  // a successful inference too. Reloading on retry discards partial runtimes.
  async enter() {
    this.container.style.display = 'block';
    this.startFruit.style.visibility = 'hidden';
    this.startText.style.visibility = 'hidden';
    this.instructionText.style.visibility = 'visible';
    this.instructionText.setAttribute('aria-busy', 'true');
    this.showStage('camera', 'Starting camera…', 'Allow camera access when your browser asks.');
    const images = loadFruitAspects();
    try {
      await this.pose.init(() => this.showStage('model', 'Loading ' + modelName + '…',
        'The first download can take a little longer.'));
      this.showStage('inference', 'Checking the first frame…', modelName);
      // Let the browser paint the status before synchronous model warm-up.
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      await this.pose.update(0, false, () => !!this.manager.panel?.open);
      this.showStage('images', 'Preparing fruit…', 'Checking game images.');
      await images;
      if (Object.values(FRUITS).some(f => !Number.isFinite(f.aspect) ||
          (f.sliceAll && !Number.isFinite(f.sliceAll.piecesAspect)))) {
        throw new Error('Missing fruit image');
      }
    } catch (error) {
      const stage = this.currentStage;
      console.error('Startup failed', stage, modelName, error);
      motionDebug.markStartup(stage, modelName, error.name || 'Error');
      const cameraHint = {
        NotAllowedError: 'Allow camera access in your browser settings and try again.',
        NotFoundError: 'Connect a camera and try again.',
        NotReadableError: 'Close other apps using your camera and try again.',
      };
      const messages = {
        camera: ['Camera unavailable', cameraHint[error.name] || 'Check camera access and use HTTPS or localhost.'],
        model: ['Could not load ' + modelName, 'Check your connection or choose another detector in Debug.'],
        inference: ['Could not process the first frame', 'Try another detector in Debug or restart.'],
        images: ['Could not load game images', 'Check your connection and try again.'],
      };
      [this.stage.textContent, this.detail.textContent] = messages[stage];
      this.retry.hidden = false;
      return;
    } finally {
      clearTimeout(this.slowTimer);
      this.instructionText.setAttribute('aria-busy', 'false');
    }
    motionDebug.markStartup('ready', modelName);

    const h = FRUITS.basic.size * 100;
    this.startFruit.style.height = `${h}vh`;
    this.startFruit.style.width = `${h * FRUITS.basic.aspect}vh`;
    this.startFruit.style.visibility = 'visible';
    if (this.startText) this.startText.style.visibility = 'visible';
    if (this.instructionText) this.instructionText.style.visibility = 'hidden';

    this.lastTime = performance.now();
    this.loop(this.lastTime);
    debug('StartMode enter');
  }

  exit = () => {
    this.container.style.display = 'none';
    cancelAnimationFrame(this.animationId);
    this.pose.stop();
    debug('StartMode exit');
  };

  startGame = () => {
    debug('Switching to game');
    this.manager.level = 0;
    this.manager.lastScore = 0;
    this.manager.switchTo('game');
  };

  loop = async (timestamp) => {
    const frame = await this.manager.trackFrame(this, timestamp);
    if (!frame) return;
    this.checkStartCut(frame.hands);
    if (this.manager.current === 'start') {
      this.animationId = requestAnimationFrame(this.loop);
    }
  };

  checkStartCut(hands) {
    if (!hands) return;
    const rect = this.startFruit.getBoundingClientRect();
    const canvasRect = this.canvas.getBoundingClientRect();
    ['left', 'right'].forEach(side => {
      const h = hands[side];
      if (!h) return;
      const x1 = canvasRect.left + (h.prevX / this.canvas.width) * canvasRect.width;
      const y1 = canvasRect.top + (h.prevY / this.canvas.height) * canvasRect.height;
      const x2 = canvasRect.left + (h.x / this.canvas.width) * canvasRect.width;
      const y2 = canvasRect.top + (h.y / this.canvas.height) * canvasRect.height;
      if (h.active && segmentRectIntersect({x: x1, y: y1}, {x: x2, y: y2}, rect)) {
        sounds.cut(FRUITS.basic.size, 'basic');
        this.startGame();
      }
    });
  }
}
