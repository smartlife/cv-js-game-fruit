import test from 'node:test';
import assert from 'node:assert/strict';
import { selectedModel, modelURL } from '../js/poseDetector.js';
import ModeManager from '../js/modeManager.js';
import { MotionDebugRecorder } from '../js/motionDebug.js';

test('picker remembers Thunder while explicit URLs override one visit', () => {
  const data = new Map();
  const host = {
    location: { href: 'https://example.org/?detector=movenet&other=2' },
    localStorage: { setItem: (k, v) => data.set(k, v), getItem: k => data.get(k) }
  };
  assert.equal(selectedModel('', host), 'mediapipe');
  const url = modelURL('thunder', host);
  assert.equal(url.search, '?other=2');
  assert.equal(selectedModel(url.search, host), 'thunder');
  assert.equal(selectedModel('?detector=movenet', host), 'movenet');
  assert.equal(selectedModel('', host), 'thunder');
  host.localStorage.getItem = () => 'obsolete';
  assert.equal(selectedModel('', host), 'mediapipe');
});

test('without storage the selected model survives the restart via URL', () => {
  const host = {
    location: { href: 'https://example.org/' },
    get localStorage() { throw new Error('blocked'); }
  };
  assert.equal(selectedModel('', host), 'mediapipe');
  assert.equal(selectedModel(modelURL('thunder', host).search, host), 'thunder');
});

test('opening Debug mid-inference suppresses actions, keeps sampling and resumes cleanly', async t => {
  const panel = new EventTarget();
  const manager = new ModeManager(panel);
  const frames = [];
  const resets = [];
  const mode = {
    lastTime: 0, loop() {},
    pose: {
      resetSampling() { resets.push('reset'); },
      async update(dt, draw, blocked) {
        await Promise.resolve();
        frames.push(blocked());
        return { left: { active: true } };
      }
    }
  };
  const raf = globalThis.requestAnimationFrame;
  t.after(() => { globalThis.requestAnimationFrame = raf; });
  globalThis.requestAnimationFrame = () => 1;
  const inFlight = manager.trackFrame(mode, 10);
  panel.open = true;
  panel.dispatchEvent(new Event('toggle'));
  assert.equal(await inFlight, null);
  assert.equal(await manager.trackFrame(mode, 5000), null);
  panel.open = false;
  panel.dispatchEvent(new Event('toggle'));
  assert.equal((await manager.trackFrame(mode, 7000)).dt, 0);
  assert.equal((await manager.trackFrame(mode, 7020)).dt, .02);
  assert.deepEqual(frames, [true, true, false, false]);
  assert.equal(resets.length, 1);
});

test('startup diagnostics obey the same retention and opt-out rules as pose data', () => {
  const log = new MotionDebugRecorder();
  log.markStartup('model', 'MoveNet Thunder', 'TypeError');
  assert.equal(JSON.parse(log.export()).startup[0].error, 'TypeError');
  assert.deepEqual(JSON.parse(log.export(performance.now() + 61000)).startup, []);
  log.markStartup('ready', 'MoveNet Thunder');
  log.setRecording(false);
  log.markStartup('inference', 'MoveNet Thunder');
  assert.deepEqual(log.startup, []);
});
