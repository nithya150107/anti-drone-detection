import test from 'node:test';
import assert from 'node:assert/strict';
import { TemporalConfirmer } from '../src/services/camera/temporalConfirmer.ts';
import { cfg } from './helpers.ts';

const box = (x = 100, y = 100) => ({ x, y, width: 80, height: 60 });
const pos = (t: number, x = 100, y = 100) => ({ timestamp: t, status: 'positive' as const, box: box(x, y), label: 'quadcopter', score: 0.9 });
const neg = (t: number) => ({ timestamp: t, status: 'negative' as const, box: null, label: '', score: 0 });
const unc = (t: number) => ({ timestamp: t, status: 'uncertain' as const, box: box(), label: 'quadcopter', score: 0.5 });

test('a single positive frame never confirms', () => {
  const c = new TemporalConfirmer(cfg.camera);
  const s = c.update(pos(0));
  assert.equal(s.confirmed, false);
  assert.equal(s.progress.current, 1);
});

test('three consecutive positives on the same object confirm exactly once', () => {
  const c = new TemporalConfirmer(cfg.camera);
  assert.equal(c.update(pos(0)).newlyConfirmed, null);
  assert.equal(c.update(pos(500, 105)).newlyConfirmed, null);
  const s3 = c.update(pos(1000, 110));
  assert.equal(s3.confirmed, true);
  assert.ok(s3.newlyConfirmed);
  const s4 = c.update(pos(1500, 115));
  assert.equal(s4.confirmed, true);
  assert.equal(s4.newlyConfirmed, null, 'must not re-announce a continuing detection');
  assert.equal(s4.primary?.id, s3.primary?.id, 'same track id');
});

test('uncertain and negative frames add no hits', () => {
  const c = new TemporalConfirmer(cfg.camera);
  c.update(pos(0));
  c.update(unc(300));
  c.update(neg(600));
  const s = c.update(pos(900));
  assert.equal(s.progress.current, 2);
  assert.equal(s.confirmed, false);
});

test('a gap longer than gapResetMs restarts the streak', () => {
  const c = new TemporalConfirmer(cfg.camera);
  c.update(pos(0));
  c.update(pos(500));
  const s = c.update(pos(500 + cfg.camera.gapResetMs + 1));
  assert.equal(s.progress.current, 1);
  assert.equal(s.confirmed, false);
});

test('one dropped frame inside the gap window does not reset', () => {
  const c = new TemporalConfirmer(cfg.camera);
  c.update(pos(0));
  c.update(neg(500));
  c.update(pos(1000));
  assert.equal(c.update(pos(1500)).confirmed, true);
});

test('confirmation is released after releaseMs without a positive, then a new streak is needed', () => {
  const c = new TemporalConfirmer(cfg.camera);
  [0, 500, 1000].forEach((t) => c.update(pos(t)));
  assert.equal(c.update(neg(2000)).confirmed, true, 'still confirmed shortly after');
  const released = c.update(neg(1000 + cfg.camera.releaseMs + 1));
  assert.equal(released.confirmed, false);
  const again = c.update(pos(9000));
  assert.equal(again.confirmed, false);
  assert.equal(again.progress.current, 1);
});

test('two distant objects are tracked separately and do not combine hits', () => {
  const c = new TemporalConfirmer(cfg.camera);
  c.update(pos(0, 50, 50));
  c.update(pos(400, 900, 600));
  const s = c.update(pos(800, 50, 52));
  assert.equal(s.confirmed, false);
  assert.equal(s.tracks.length, 2);
});

test('reset() clears all tracks (camera stop/restart)', () => {
  const c = new TemporalConfirmer(cfg.camera);
  [0, 500, 1000].forEach((t) => c.update(pos(t)));
  c.reset();
  const s = c.update(pos(1100));
  assert.equal(s.confirmed, false);
  assert.equal(s.tracks.length, 1);
});
