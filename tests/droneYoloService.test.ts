import test from 'node:test';
import assert from 'node:assert/strict';
import { DroneYoloDetector } from '../src/services/droneYoloService.ts';
import { computeLetterbox } from '../src/services/camera/yoloDecode.ts';
import { cfg, makeYoloOutput } from './helpers.ts';

const lb = computeLetterbox(1280, 720, 640);
const input = new Float32Array(3 * 640 * 640);

const detectorWith = (run: () => Promise<unknown>) =>
  new DroneYoloDetector({
    config: () => cfg.camera,
    loadSession: async () => ({
      session: { inputNames: ['images'], outputNames: ['output0'], run: run as never },
      createTensor: (data: Float32Array, dims: number[]) => ({ data, dims }),
    }),
  });

test('detections above/below configured thresholds', async () => {
  const mk = (score: number) => makeYoloOutput([{ cx: 320, cy: 320, w: 100, h: 80, scores: [score, 0] }]);
  const run = (score: number) => async () => ({ output0: mk(score) });
  const hi = await detectorWith(run(0.9)).detectFromInput(input, lb);
  assert.equal(hi.status, 'ok');
  assert.equal(hi.detected, true);
  assert.equal(hi.bestBox?.label, 'quadcopter');
  assert.equal(hi.bestBox?.confidence, 90);
  const mid = await detectorWith(run(0.5)).detectFromInput(input, lb);
  assert.equal(mid.detected, false);
  assert.equal(mid.boxes.length, 1, 'kept as an uncertain candidate');
  const lo = await detectorWith(run(0.2)).detectFromInput(input, lb);
  assert.equal(lo.boxes.length, 0);
});

test('missing model file -> status model-unavailable with the error, retried only on request', async () => {
  let attempts = 0;
  const d = new DroneYoloDetector({ config: () => cfg.camera, loadSession: async () => { attempts++; throw new Error('Model file not found: /models/best.onnx (HTTP 404)'); } });
  const a = await d.detectFromInput(input, lb);
  const b = await d.detectFromInput(input, lb);
  assert.equal(a.status, 'model-unavailable');
  assert.match(a.error ?? '', /not found/);
  assert.equal(b.status, 'model-unavailable');
  assert.equal(attempts, 1, 'a failed load is not retried on every frame');
  await d.load(true);
  assert.equal(attempts, 2, 'explicit retry works');
});

test('malformed outputs produce status error, not a crash and not a detection', async () => {
  const cases: Array<[string, unknown]> = [
    ['wrong shape', { output0: { data: new Float32Array(7 * 8400), dims: [1, 7, 8400] } }],
    ['missing output', {}],
    ['NaN', { output0: makeYoloOutput([{ cx: 1, cy: 1, w: 10, h: 10, scores: [NaN, 0] }]) }],
    ['logits', { output0: makeYoloOutput([{ cx: 100, cy: 100, w: 10, h: 10, scores: [5, 0] }]) }],
  ];
  for (const [name, out] of cases) {
    const r = await detectorWith(async () => out).detectFromInput(input, lb);
    assert.equal(r.status, 'error', name);
    assert.equal(r.detected, false, name);
    assert.ok(r.error, name);
  }
});

test('inference exception is reported, and the next call can still succeed', async () => {
  let n = 0;
  const d = detectorWith(async () => { if (n++ === 0) throw new Error('wasm trap'); return { output0: makeYoloOutput([]) }; });
  assert.equal((await d.detectFromInput(input, lb)).status, 'error');
  assert.equal((await d.detectFromInput(input, lb)).status, 'ok');
});

test('wrong-size input tensor is rejected', async () => {
  const r = await detectorWith(async () => ({ output0: makeYoloOutput([]) })).detectFromInput(new Float32Array(10), lb);
  assert.equal(r.status, 'error');
});
