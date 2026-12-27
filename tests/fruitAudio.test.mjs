import test from 'node:test';
import assert from 'node:assert/strict';
import { cutProfile, renderCut, sounds } from '../js/fruitAudio.js';
import GameMode from '../js/gameMode.js';

test('larger fruits sound longer, lower, denser and cracklier', () => {
  const sizes = [.05, .08, .12, .15, .2];
  const profiles = sizes.map(cutProfile);
  assert.equal(profiles[3].duration, 305);
  for (let i = 1; i < sizes.length; i++) {
    const a = profiles[i - 1], b = profiles[i];
    assert.ok(b.duration > a.duration && b.pitch < a.pitch);
    assert.ok(b.tear > a.tear && b.body > a.body);
  }
  for (const size of sizes) {
    const samples = renderCut(size);
    assert.equal(samples.length, cutProfile(size).duration * 48);
    assert.ok(samples.every(x => Math.abs(x) <= 1));
    assert.ok(samples.some(x => Math.abs(x) > .2));
    assert.ok(!samples[0] && !samples.at(-1));
  }
});

test('two hands play one cut per fruit and no fruit sound for robots', t => {
  const cuts = [];
  t.mock.method(sounds, 'cut', size => cuts.push(size));
  const mode = Object.assign(Object.create(GameMode.prototype), {
    canvas: {height: 100}, score: 0, juiceSplashes: [], timeSpeed: 1, spawnQueue: [], updateDisplay() {},
    fruits: ['blueberry', 'basic', 'pineapple', 'robot'].map(type => ({
      type, alive: true, score: 1, prevX: 10, prevY: 10, x: 10, y: 10, boundingRadius: 5
    }))
  });
  const hand = {active: true, prevX: 0, prevY: 10, x: 20, y: 10};
  mode.checkCollisions({left: hand, right: hand});
  assert.deepEqual(cuts, [.05, .15, .2]);
});

test('skin snap leads the friction tail at every fruit size', () => {
  for (const size of [.05, .08, .12, .15, .2]) {
    const samples = renderCut(size);
    const peak = part => Math.max(...part.map(Math.abs));
    const attack = peak(samples.slice(0, 480));
    const middle = peak(samples.slice(samples.length / 3, samples.length / 2));
    assert.ok(attack > middle && middle > .01);
    assert.ok(peak(samples.slice(-480)) < middle);
  }
});
