import test from 'node:test';
import assert from 'node:assert/strict';
import { MotionDebugRecorder } from '../js/motionDebug.js';

test('rolling capture keeps a full minute at 60 fps and expires during pauses', () => {
  const log = new MotionDebugRecorder();
  for (let i = 0; i <= 4200; i++) log.append({timestampMs: i * 1000 / 60});
  assert.equal(log.frames.length, 3601);
  assert.equal(log.frames[0].timestampMs, 10000);
  assert.equal(JSON.parse(log.export(130000)).frames.length, 1);
  assert.equal(JSON.parse(log.export(130001)).frames.length, 0);
});

test('capture includes empty detections and clearing is immediate on opt-out', () => {
  const log = new MotionDebugRecorder();
  log.append({timestampMs: 10, keypoints: []});
  log.append({timestampMs: 20, keypoints: [{score: 0.01}]});
  const data = JSON.parse(log.export(30));
  assert.deepEqual(data.frames.map(f => f.keypoints), [[], [{score: 0.01}]]);
  assert.equal(data.settings.ACTIVE_SPEED_FRACTION, 0.25);
  log.setRecording(false);
  log.append({timestampMs: 40});
  assert.equal(log.frames.length, 0);
  log.setRecording(true);
  log.append({timestampMs: 50});
  assert.equal(log.frames.length, 1);
});
