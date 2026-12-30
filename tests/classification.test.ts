import test from 'node:test';
import assert from 'node:assert/strict';
import { applyConfirmation, buildFrameClassification, finalizeStill } from '../src/services/camera/classification.ts';
import { TemporalConfirmer } from '../src/services/camera/temporalConfirmer.ts';
import { cfg } from './helpers.ts';

const mkBox = (score: number, label = 'quadcopter') => ({ x: 100, y: 100, width: 80, height: 60, label, score, confidence: score * 100 });
const toDet = (b: ReturnType<typeof mkBox>) => ({ ...b, classIndex: 0 });
const build = (over: Partial<Parameters<typeof buildFrameClassification>[0]> = {}) =>
  buildFrameClassification({ detectorStatus: 'ok', detections: [], boxes: [], context: [], latencyMs: 5, now: 1000, ...over }, cfg.camera);

test('ordinary context objects never produce a drone or a threat verdict', () => {
  for (const className of ['airplane', 'kite', 'bird', 'person', 'remote', 'fan', 'helicopter', 'umbrella']) {
    const r = build({ context: [{ className, score: 0.99, x: 0, y: 0, width: 100, height: 100 }] });
    assert.equal(r.verdict, 'NO DRONE DETECTED', className);
    assert.equal(r.frameStatus, 'negative');
    assert.notEqual(r.category, 'DRONE');
  }
});

test('unknown class label from COCO falls back to UNKNOWN category without crashing', () => {
  const r = build({ context: [{ className: 'zorblax', score: 0.9, x: 0, y: 0, width: 10, height: 10 }] });
  assert.equal(r.category, 'UNKNOWN');
  assert.match(r.subClass, /zorblax/);
});

test('negative result reports context confidence as context, never as drone confidence', () => {
  const r = build({ context: [{ className: 'person', score: 0.9, x: 0, y: 0, width: 10, height: 10 }] });
  assert.equal(r.confidenceSource, 'context-model');
  assert.equal(r.category, 'PERSON');
});

test('drone model above threshold -> DRONE CANDIDATE, not yet DRONE DETECTED', () => {
  const b = mkBox(0.9);
  const r = build({ detections: [toDet(b)], boxes: [b] });
  assert.equal(r.verdict, 'DRONE CANDIDATE');
  assert.equal(r.confidenceSource, 'drone-model');
  assert.equal(r.confidence, 90);
});

test('below threshold -> UNCERTAIN (not safe, not drone)', () => {
  const b = mkBox(0.5);
  const r = build({ detections: [toDet(b)], boxes: [b] });
  assert.equal(r.verdict, 'UNCERTAIN');
  assert.equal(r.frameStatus, 'uncertain');
});

test('missing/failed drone model -> DETECTOR UNAVAILABLE, never "safe"', () => {
  const r = build({ detectorStatus: 'model-unavailable', detectorError: 'Model file not found: /models/best.onnx' });
  assert.equal(r.verdict, 'DETECTOR UNAVAILABLE');
  assert.equal(r.frameStatus, 'unavailable');
  assert.match(r.error ?? '', /not found/);
});

test('confirmation promotes candidate to DRONE DETECTED only after N frames; still image promotes immediately', () => {
  const b = mkBox(0.9);
  const frame = (t: number) => build({ detections: [toDet(b)], boxes: [b], now: t });
  const c = new TemporalConfirmer(cfg.camera);
  const results = [0, 500, 1000].map((t) => {
    const f = frame(t);
    const st = c.update({ timestamp: t, status: 'positive', box: b, label: b.label, score: b.score });
    return applyConfirmation(f, st);
  });
  assert.deepEqual(results.map((r) => r.verdict), ['DRONE CANDIDATE', 'DRONE CANDIDATE', 'DRONE DETECTED']);
  assert.equal(finalizeStill(frame(0)).verdict, 'DRONE DETECTED');
  assert.equal(finalizeStill(build()).verdict, 'NO DRONE DETECTED');
});

test('a confirmed track survives one sub-threshold frame (no flicker) but is not extended by negatives forever', () => {
  const b = mkBox(0.9);
  const c = new TemporalConfirmer(cfg.camera);
  [0, 500, 1000].forEach((t) => c.update({ timestamp: t, status: 'positive', box: b, label: 'quadcopter', score: 0.9 }));
  const st = c.update({ timestamp: 1500, status: 'negative', box: null, label: '', score: 0 });
  assert.equal(applyConfirmation(build({ now: 1500 }), st).verdict, 'DRONE DETECTED');
  const later = c.update({ timestamp: 1000 + cfg.camera.releaseMs + 10, status: 'negative', box: null, label: '', score: 0 });
  assert.equal(applyConfirmation(build(), later).verdict, 'NO DRONE DETECTED');
});
