import test from 'node:test';
import assert from 'node:assert/strict';
import { computeLetterbox, decodeYolo, decideFrame, filterByGeometry, iou, nms, validateYoloOutput, YoloOutputError } from '../src/services/camera/yoloDecode.ts';
import { cfg, makeYoloOutput } from './helpers.ts';

const names = ['quadcopter', 'fixed-wing'];
const opts = { classNames: names, scoreFloor: 0.35, nmsIou: 0.45 };

test('letterbox: 1280x720 into 640 -> scale .5, vertical padding 140', () => {
  const lb = computeLetterbox(1280, 720, 640);
  assert.equal(lb.scale, 0.5);
  assert.equal(lb.contentW, 640);
  assert.equal(lb.contentH, 360);
  assert.equal(lb.padX, 0);
  assert.equal(lb.padY, 140);
});

test('decode undoes letterbox padding and scale', () => {
  const lb = computeLetterbox(1280, 720, 640);
  // box centred at input (320, 320) = source (640, 360), 100x80 input px -> 200x160 source px
  const { data, dims } = makeYoloOutput([{ cx: 320, cy: 320, w: 100, h: 80, scores: [0.9, 0.01] }]);
  const [d] = decodeYolo(data, dims, lb, opts);
  assert.equal(d.label, 'quadcopter');
  assert.ok(Math.abs(d.x - 540) < 1e-6 && Math.abs(d.y - 280) < 1e-6);
  assert.ok(Math.abs(d.width - 200) < 1e-6 && Math.abs(d.height - 160) < 1e-6);
  assert.ok(Math.abs(d.score - 0.9) < 1e-6);
});

test('class index maps to the right label (fixed-wing = channel 5)', () => {
  const lb = computeLetterbox(640, 640, 640);
  const { data, dims } = makeYoloOutput([{ cx: 100, cy: 100, w: 50, h: 50, scores: [0.1, 0.8] }]);
  const [d] = decodeYolo(data, dims, lb, opts);
  assert.equal(d.label, 'fixed-wing');
});

test('scores below the floor are discarded', () => {
  const lb = computeLetterbox(640, 640, 640);
  const { data, dims } = makeYoloOutput([{ cx: 100, cy: 100, w: 50, h: 50, scores: [0.2, 0.1] }]);
  assert.equal(decodeYolo(data, dims, lb, opts).length, 0);
});

test('boxes are clamped to the source frame', () => {
  const lb = computeLetterbox(640, 640, 640);
  const { data, dims } = makeYoloOutput([{ cx: 10, cy: 10, w: 100, h: 100, scores: [0.9, 0] }]);
  const [d] = decodeYolo(data, dims, lb, opts);
  assert.equal(d.x, 0);
  assert.equal(d.y, 0);
  assert.ok(Math.abs(d.width - 60) < 1e-6);
});

test('NMS keeps the best of overlapping same-class boxes but keeps different classes', () => {
  const lb = computeLetterbox(640, 640, 640);
  const { data, dims } = makeYoloOutput([
    { cx: 200, cy: 200, w: 100, h: 100, scores: [0.9, 0] },
    { cx: 205, cy: 205, w: 100, h: 100, scores: [0.7, 0] },
    { cx: 202, cy: 202, w: 100, h: 100, scores: [0, 0.8] },
  ]);
  const out = decodeYolo(data, dims, lb, opts);
  assert.equal(out.length, 2);
  assert.deepEqual(out.map((d) => d.label).sort(), ['fixed-wing', 'quadcopter']);
});

test('iou basics', () => {
  assert.equal(iou({ x: 0, y: 0, width: 10, height: 10 }, { x: 20, y: 20, width: 5, height: 5 }), 0);
  assert.ok(Math.abs(iou({ x: 0, y: 0, width: 10, height: 10 }, { x: 0, y: 0, width: 10, height: 10 }) - 1) < 1e-9);
  assert.equal(nms([], 0.5, true).length, 0);
});

// ── malformed model output ──
test('wrong channel count (e.g. 3-class model with 2 configured classes) is rejected', () => {
  assert.throws(() => validateYoloOutput([1, 7, 8400], 7 * 8400, 2), YoloOutputError);
});
test('wrong rank / batch is rejected', () => {
  assert.throws(() => validateYoloOutput([6, 8400], 6 * 8400, 2), YoloOutputError);
  assert.throws(() => validateYoloOutput([2, 6, 8400], 2 * 6 * 8400, 2), YoloOutputError);
});
test('data length mismatch is rejected', () => {
  assert.throws(() => validateYoloOutput([1, 6, 8400], 100, 2), YoloOutputError);
});
test('transposed [1,N,C] layout is accepted and decoded identically', () => {
  const lb = computeLetterbox(640, 640, 640);
  const n = 10;
  const data = new Float32Array(n * 6);
  data.set([100, 100, 50, 50, 0.9, 0.05], 3 * 6); // anchor 3
  const out = decodeYolo(data, [1, n, 6], lb, opts);
  assert.equal(out.length, 1);
  assert.equal(out[0].label, 'quadcopter');
});
test('NaN scores are rejected', () => {
  const lb = computeLetterbox(640, 640, 640);
  const { data, dims } = makeYoloOutput([{ cx: 100, cy: 100, w: 50, h: 50, scores: [NaN, 0] }]);
  assert.throws(() => decodeYolo(data, dims, lb, opts), /NaN/);
});
test('logits (scores > 1) are rejected instead of being treated as probabilities', () => {
  const lb = computeLetterbox(640, 640, 640);
  const { data, dims } = makeYoloOutput([{ cx: 100, cy: 100, w: 50, h: 50, scores: [7.2, 0] }]);
  assert.throws(() => decodeYolo(data, dims, lb, opts), /outside \[0, 1\]/);
});
test('zero-size source frame is rejected', () => {
  assert.throws(() => computeLetterbox(0, 0, 640), YoloOutputError);
});

test('geometry filter drops specks, full-frame boxes and slivers', () => {
  const mk = (w: number, h: number) => ({ x: 0, y: 0, width: w, height: h, classIndex: 0, label: 'quadcopter', score: 0.9 });
  const kept = filterByGeometry([mk(2, 2), mk(630, 630), mk(600, 10), mk(80, 60)], 640, 640, cfg.camera);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].width, 80);
});

// ── frame decision ──
const det = (score: number, over = {}) => ({ x: 100, y: 100, width: 80, height: 60, classIndex: 0, label: 'quadcopter', score, ...over });

test('score above threshold -> positive; below -> uncertain; far below -> negative', () => {
  assert.equal(decideFrame([det(0.9)], [], cfg.camera).status, 'positive');
  assert.equal(decideFrame([det(0.65)], [], cfg.camera).status, 'positive'); // boundary is inclusive
  assert.equal(decideFrame([det(0.64)], [], cfg.camera).status, 'uncertain');
  assert.equal(decideFrame([det(0.35)], [], cfg.camera).status, 'uncertain');
  assert.equal(decideFrame([det(0.34)], [], cfg.camera).status, 'negative');
  assert.equal(decideFrame([], [], cfg.camera).status, 'negative');
});

test('the old 0.15 threshold no longer produces a detection', () => {
  assert.equal(decideFrame([det(0.15)], [], cfg.camera).status, 'negative');
  assert.equal(decideFrame([det(0.26)], [], cfg.camera).status, 'negative'); // the synthetic ceiling-fan score seen in the probe
});

test('context objects can never create a drone', () => {
  const ctx = [{ className: 'airplane', score: 0.99, x: 0, y: 0, width: 300, height: 200 }, { className: 'kite', score: 0.95, x: 0, y: 0, width: 50, height: 50 }];
  const d = decideFrame([], ctx, cfg.camera);
  assert.equal(d.status, 'negative');
  assert.equal(d.best, null);
});

test('overlapping context label demotes a mid-confidence drone to uncertain; strong score overrides', () => {
  const ctx = [{ className: 'bird', score: 0.8, x: 100, y: 100, width: 80, height: 60 }];
  const mid = decideFrame([det(0.7)], ctx, cfg.camera);
  assert.equal(mid.status, 'uncertain');
  assert.equal(mid.conflict?.className, 'bird');
  assert.equal(decideFrame([det(0.9)], ctx, cfg.camera).status, 'positive');
});

test('non-overlapping context does not demote', () => {
  const ctx = [{ className: 'person', score: 0.9, x: 400, y: 300, width: 100, height: 200 }];
  assert.equal(decideFrame([det(0.7)], ctx, cfg.camera).status, 'positive');
});
