import test from 'node:test';
import assert from 'node:assert/strict';
import SliceMotion from '../js/sliceMotion.js';
import PoseProcessor from '../js/poseProcessor.js';

// Feed measured positions rather than internal detector state to check real
// gesture shapes, noise, timing and independent wrist tracking.
function run(points, dt = 1 / 60, height = 1000) {
  const motion = new SliceMotion();
  return points.map(point => motion.update(point, dt, height));
}
const point = (x, y = 0) => ({ x, y });

test('a straight stroke requires three fast steps and stays active', () => {
  assert.deepEqual(run([0, 20, 40, 60, 80].map(x => point(x))).map(h => h.active),
    [false, false, false, true, true]);
});

test('smooth arcs remain valid as their direction turns', () => {
  const points = Array.from({ length: 16 }, (_, i) => point(
    100 * Math.cos(i * Math.PI / 12), 100 * Math.sin(i * Math.PI / 12)));
  assert.ok(run(points).slice(3).every(h => h.active));
});

test('stationary noise, isolated jumps, slow motion and small bursts cannot slice', () => {
  for (const points of [
    [0, 20, -20, 20, -20, 0], [0, 0, 100, 0, 0, 0],
    [0, 2, 4, 6, 8, 10], [0, 6, 12, 18]
  ]) assert.ok(run(points.map(x => point(x))).every(h => !h.active));
  assert.ok(run([0, 20, 40, 60].map(x => point(x)), 0.1).every(h => !h.active));
});

test('a reversal immediately disables slicing; a short stop gets a grace period', () => {
  assert.deepEqual(run([0, 20, 40, 60, 40, 20, 0, 0].map(x => point(x))).map(h => h.active),
    [false, false, false, true, false, false, true, true]);
});

test('lost tracking, invalid timing and pauses cannot bridge a stroke', () => {
  for (const gap of [0, -1, NaN, Infinity, 0.2]) {
    const motion = new SliceMotion();
    for (const x of [0, 20, 40, 60]) motion.update(point(x), 1 / 60, 1000);
    const reacquired = motion.update(point(500), gap, 1000);
    assert.equal(reacquired.active, false);
    assert.equal(reacquired.prevX, 500);
    assert.equal(motion.update(point(520), 1 / 60, 1000).active, false);
  }
  assert.deepEqual(run([point(0), point(20), point(40), point(60), null, point(500), point(520)])
    .map(h => h?.active ?? null), [false, false, false, true, null, false, false]);
});

test('thresholds scale with resolution and require sustained motion at high FPS', () => {
  for (const height of [480, 720, 1080]) {
    for (const fps of [30, 60, 120]) {
      const points = Array.from({ length: 20 }, (_, i) => point(i * height * 1.1 / fps));
      const hands = run(points, 1 / fps, height);
      assert.ok(hands.slice(0, 3).every(h => !h.active));
      assert.equal(hands.at(-1).active, true);
    }
  }
});

test('PoseProcessor applies confirmation independently to both hands', async (t) => {
  // Stub only the overlay DOM wiring introduced by the cursor rendering change.
  const originalDocument = globalThis.document;
  globalThis.document = { createElement: () => ({
    setAttribute() {}, getContext: () => ({})
  }) };
  t.after(() => {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  });
  const canvas = { width: 1000, height: 1000, getContext: () => ({}),
    closest: () => ({ appendChild() {} }) };
  const pose = new PoseProcessor({ videoWidth: 1000, videoHeight: 1000 }, canvas);
  let i = 0;
  pose.estimate = async () => ({ keypoints: [
    { name: 'left_wrist', x: i * 20, y: 100, score: 1 },
    { name: 'right_wrist', x: i % 2 ? 120 : 100, y: 100, score: 1 }
  ] });
  for (; i < 6; i++) {
    const hands = await pose.update(1 / 60, false);
    assert.equal(hands.left.active, i >= 3);
    assert.equal(hands.right.active, false);
  }
  pose.stop();
  assert.equal((await pose.update(1 / 60, false)).left.active, false);
});



test('fast wide arcs work across tracking rates', () => {
  for (const fps of [20, 30, 60, 120]) {
    const points = Array.from({ length: fps }, (_, i) => point(
      300 * Math.cos(i / fps * 3.5), 300 * Math.sin(i / fps * 3.5)));
    assert.ok(run(points, 1 / fps).slice(Math.ceil(fps * 0.15)).every(h => h.active));
  }
});

test('two slow camera samples bridge a swipe, three require a fresh launch', () => {
  for (const fps of [20, 30, 60, 120]) {
    const motion = new SliceMotion();
    let x = 0;
    const step = speed => motion.update(point(x += 1000 * speed / fps), 1 / fps, 1000).active;
    step(0);
    for (let i = 0; i < 20; i++) assert.equal(step(.8), false);
    for (let i = 0; i < 6; i++) step(1.3);
    for (const speed of [0, -.15, 1.4, .2, 0, 1.2, .3, .3]) assert.equal(step(speed), true);
    assert.equal(step(.3), false);
    for (let i = 0; i < 10; i++) assert.equal(step(.8), false);
    assert.equal(step(1.3), false);
    assert.equal(step(1.3), false);
    for (let i = 0; i < 5; i++) step(1.3);
    assert.equal(step(1.3), true);
  }
});

test('uneven fast swipes can launch across dips without accepting a slow drift', () => {
  const motion = new SliceMotion();
  let x = 0;
  const step = dx => motion.update(point(x += dx), 1 / 90, 1000).active;
  step(0);
  for (const dx of [20, 2, 20, 2, 20]) assert.equal(step(dx), false);
  assert.equal(step(5), true);
  assert.equal(motion.diagnostics.rescued, true);
  for (const dx of [8, 0, 1, 14]) assert.equal(step(dx), true);
  for (const dx of [0, 0, 0]) step(dx);
  for (let i = 0; i < 30; i++) assert.equal(step(i % 2 ? 11 : 1), false);
});

test('a stop or tracking loss clears the alternate launch window', () => {
  for (const stop of [[null], [point(64), point(64), point(64)]]) {
    const hands = run([0, 20, 22, 42, 44, 64].map(x => point(x))
      .concat(stop, point(69)), 1 / 90);
    assert.equal(hands.at(-1).active, false);
  }
});
