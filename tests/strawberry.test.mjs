import test from 'node:test';
import assert from 'node:assert/strict';
import GameMode from '../js/gameMode.js';
import { FRUITS } from '../js/fruitConfig.js';

// Exercise gameplay methods without a webcam or DOM; the real constructor only
// wires those dependencies, while these tests cover boost timing and spawning.
function game(time = 30) {
  const mode = Object.create(GameMode.prototype);
  Object.assign(mode, {
    level: 0, time, finished: false, fruitsPerSecond: 1, timeSpeed: 1, juiceSplashes: [],
    spawnBoostRemaining: 0, spawnBoostMultiplier: 1,
    spawnBoostDuration: 0, spawnBoostExtraFruits: 0, strawberryIndicators: [],
  });
  return mode;
}


test('boost preserves twenty seconds of extra spawns at the level deadline', () => {
  for (const time of [30, 10, 5, 0.25]) {
    const mode = game(time);
    mode.handleSpawnBoost({ type: 'strawberry' });
    assert.equal(mode.spawnBoostRemaining, Math.min(time, 10));
    assert.equal((mode.spawnBoostMultiplier - 1) * mode.spawnBoostRemaining, 20);
    mode.handleSpawnBoost({ type: 'strawberry' });
    assert.equal((mode.spawnBoostMultiplier - 1) * mode.spawnBoostRemaining, 20);
  }
  const finished = game(0);
  finished.handleSpawnBoost({ type: 'strawberry' });
  assert.equal(finished.spawnBoostRemaining, 0);
});


test('Poisson integration includes fractional deadlines and splits boost expiry', () => {
  const originalRandom = Math.random;
  let seed = 42;
  // A reproducible random stream checks the actual spawn distribution against
  // its expected budget, rather than duplicating the implementation formula.
  Math.random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  try {
    for (const [time, elapsed, expected] of [[5, 20, 25], [0.25, 1, 20.25], [30, 12, 32]]) {
      let count = 0;
      const trials = 10000;
      for (let i = 0; i < trials; i++) {
        const mode = game(time);
        mode.handleSpawnBoost({ type: 'strawberry' });
        mode.spawnFruit = () => count++;
        mode.advanceSpawning(elapsed);
        assert.equal(mode.spawnBoostRemaining, 0);
      }
      assert.ok(Math.abs(count / trials - expected) < 0.2, `${count / trials} vs ${expected}`);
    }
  } finally {
    Math.random = originalRandom;
  }
});

test('cutting a strawberry with both hands gives no points and activates a triple boost', () => {
  const mode = game();
  mode.canvas = { height: 100 };
  mode.score = 0;
  mode.spawnQueue = [];
  mode.updateDisplay = () => {};
  mode.fruits = [{ type: 'strawberry', alive: true, score: FRUITS.strawberry.score,
    prevX: 10, prevY: 10, x: 10, y: 10, boundingRadius: 5 }];
  const hand = { active: true, prevX: 0, prevY: 10, x: 20, y: 10 };
  mode.checkCollisions({ left: hand, right: hand });
  assert.equal(mode.score, 0);
  assert.equal(mode.spawnBoostMultiplier, 3);
  assert.equal(mode.spawnBoostRemaining, 10);
  assert.equal(mode.fruits.length, 0);
  assert.equal(mode.juiceSplashes.length, 1);
  assert.equal(mode.juiceSplashes[0].ovals.length, 3);
});

// Check both normal and compressed boosts, including overlapping indicators:
// the surviving prefix must retain its identity and fixed random transforms.
test('edge berries track remaining budget and remove topmost layers first', () => {
  for (const time of [30, 0.25]) {
    const mode = game(time);
    mode.fruitsPerSecond = 2;
    mode.handleSpawnBoost({ type: 'strawberry' });
    const original = [...mode.strawberryIndicators];
    assert.equal(original.length, 40);
    for (const berry of original) {
      assert.ok(berry.offset >= -0.3 && berry.offset <= 0.3);
      assert.ok(berry.y >= 0 && berry.y <= 1);
      assert.ok(berry.angle >= 0 && berry.angle < Math.PI * 2);
    }
    mode.handleSpawnBoost({ type: 'strawberry' });
    assert.deepEqual(mode.strawberryIndicators, original);
    mode.spawnFruit = () => {};
    mode.advanceSpawning(mode.spawnBoostDuration / 2);
    mode.updateStrawberryIndicators();
    assert.deepEqual(mode.strawberryIndicators, original.slice(0, 20));
    assert.equal(mode.strawberryIndicators[19], original[19]);
    mode.advanceSpawning(mode.spawnBoostRemaining);
    mode.updateStrawberryIndicators();
    assert.equal(mode.strawberryIndicators.length, 0);
  }
});
