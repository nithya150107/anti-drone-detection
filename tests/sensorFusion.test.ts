import test from 'node:test';
import assert from 'node:assert/strict';
import { fuse } from '../src/services/fusion/sensorFusion.ts';
import { AlertManager } from '../src/services/fusion/alertManager.ts';
import { FusionController } from '../src/services/fusion/fusionController.ts';
import { EMPTY_SENSOR_STATE, type SensorState, type SensorStatus } from '../src/types/detection.ts';
import { cfg } from './helpers.ts';

const NOW = 100_000;
const fcfg = cfg.fusion;
const sensor = (source: 'camera' | 'audio', status: SensorStatus, confirmed = false, over: Partial<SensorState> = {}, label = 'x', conf: number | null = 0.9, ts = NOW): SensorState => ({
  availability: 'active', confirmed,
  latest: { source, label, confidence: conf, timestamp: ts, status, details: {} },
  ...over,
});
const off: SensorState = { ...EMPTY_SENSOR_STATE };
const errored: SensorState = { availability: 'error', reason: 'boom', latest: null, confirmed: false };

// Scenario 1
test('S1 camera confirmed + audio confirmed -> CONFIRMED_MULTI, source both, alert', () => {
  const f = fuse(sensor('camera', 'positive', true), sensor('audio', 'positive', true), fcfg, NOW);
  assert.equal(f.level, 'CONFIRMED_MULTI');
  assert.equal(f.source, 'both');
  assert.equal(f.alert, true);
  assert.equal(f.result.confidence, null, 'fused confidence is never fabricated by averaging');
  assert.equal(f.camera.result?.confidence, 0.9, 'per-sensor evidence preserved');
  assert.equal(f.audio.result?.label, 'x');
});
// Scenario 2
test('S2 camera confirmed + audio negative -> visual detection kept, acoustic absence shown', () => {
  const f = fuse(sensor('camera', 'positive', true), sensor('audio', 'negative', false, {}, 'wind', 0.5), fcfg, NOW);
  assert.equal(f.level, 'CONFIRMED_VISUAL');
  assert.equal(f.source, 'visual');
  assert.equal(f.alert, true);
  assert.match(f.reasons.join(' '), /No acoustic confirmation/);
  assert.equal(f.conflict, false);
});
test('S2b strong audio negative flags a conflict but still keeps the visual detection', () => {
  const f = fuse(sensor('camera', 'positive', true), sensor('audio', 'negative', false, {}, 'speech', 0.95), fcfg, NOW);
  assert.equal(f.level, 'CONFIRMED_VISUAL');
  assert.equal(f.conflict, true);
});
test('S2c visual-only alert can be disabled by configuration', () => {
  const f = fuse(sensor('camera', 'positive', true), sensor('audio', 'negative'), { ...fcfg, alertOnVisualOnly: false }, NOW);
  assert.equal(f.level, 'CONFIRMED_VISUAL');
  assert.equal(f.alert, false);
});
// Scenario 3
test('S3 camera negative + audio confirmed -> POSSIBLE_ACOUSTIC, no alert by default, no visual claim', () => {
  const f = fuse(sensor('camera', 'negative', false, {}, 'no-drone', null), sensor('audio', 'positive', true), fcfg, NOW);
  assert.equal(f.level, 'POSSIBLE_ACOUSTIC');
  assert.equal(f.source, 'acoustic');
  assert.equal(f.alert, false);
  assert.match(f.reasons.join(' '), /no bounding box/i);
});
test('S3b acoustic-only alert when explicitly enabled', () => {
  const f = fuse(sensor('camera', 'negative'), sensor('audio', 'positive', true), { ...fcfg, alertOnAcousticOnly: true }, NOW);
  assert.equal(f.level, 'CONFIRMED_ACOUSTIC');
  assert.equal(f.alert, true);
});
test('S3c audio confirmed + camera positive-but-unconfirmed -> PROBABLE, both, no alert yet', () => {
  const f = fuse(sensor('camera', 'positive', false), sensor('audio', 'positive', true), fcfg, NOW);
  assert.equal(f.level, 'PROBABLE');
  assert.equal(f.source, 'both');
  assert.equal(f.alert, false);
});
// Scenario 4
test('S4 both negative -> CLEAR, no alert', () => {
  const f = fuse(sensor('camera', 'negative'), sensor('audio', 'negative'), fcfg, NOW);
  assert.equal(f.level, 'CLEAR');
  assert.equal(f.alert, false);
  assert.equal(f.source, 'none');
});
// Scenario 5
test('S5 audio unavailable: camera confirmed still works and absence is not counted as negative', () => {
  const f = fuse(sensor('camera', 'positive', true), off, fcfg, NOW);
  assert.equal(f.level, 'CONFIRMED_VISUAL');
  assert.equal(f.audio.evidence, 'unavailable');
  assert.match(f.reasons.join(' '), /unavailable/);
});
test('S5b camera unavailable: audio confirmed -> POSSIBLE_ACOUSTIC mentioning the camera is unavailable', () => {
  const f = fuse(errored, sensor('audio', 'positive', true), fcfg, NOW);
  assert.equal(f.level, 'POSSIBLE_ACOUSTIC');
  assert.match(f.reasons.join(' '), /Camera is unavailable/);
});
test('S5c one sensor negative, other unavailable -> CLEAR but coverage is called out', () => {
  const f = fuse(sensor('camera', 'negative'), off, fcfg, NOW);
  assert.equal(f.level, 'CLEAR');
  assert.match(f.reasons.join(' '), /visual only/);
});
test('S5d nothing running -> NO_SENSORS (not CLEAR)', () => {
  assert.equal(fuse(off, off, fcfg, NOW).level, 'NO_SENSORS');
  assert.equal(fuse(errored, errored, fcfg, NOW).level, 'NO_SENSORS');
});
// Scenario 6
test('S6 uncertain camera and uncertain audio -> UNCERTAIN, never confirmed', () => {
  const f = fuse(sensor('camera', 'uncertain'), sensor('audio', 'uncertain'), fcfg, NOW);
  assert.equal(f.level, 'UNCERTAIN');
  assert.equal(f.alert, false);
});
test('S6b conflicting: audio confirmed, camera uncertain -> possible acoustic, conflict flagged', () => {
  const f = fuse(sensor('camera', 'uncertain'), sensor('audio', 'positive', true), fcfg, NOW);
  assert.equal(f.level, 'POSSIBLE_ACOUSTIC');
  assert.equal(f.conflict, true);
  assert.equal(f.alert, false);
});
test('S6c camera positive (unconfirmed) alone -> POSSIBLE_VISUAL, no alert', () => {
  const f = fuse(sensor('camera', 'positive', false), sensor('audio', 'negative'), fcfg, NOW);
  assert.equal(f.level, 'POSSIBLE_VISUAL');
  assert.equal(f.alert, false);
});
test('stale sensor result cannot confirm or refute: treated as uncertain', () => {
  const f = fuse(sensor('camera', 'positive', true, {}, 'x', 0.9, NOW - fcfg.sensorStaleMs - 1), sensor('audio', 'negative'), fcfg, NOW);
  assert.equal(f.camera.evidence, 'uncertain');
  assert.equal(f.alert, false);
});

// ── Alert de-duplication ──
const fusedAlert = (alert: boolean) => ({ ...fuse(sensor('camera', 'positive', true), off, fcfg, NOW), alert });

test('one alarm per incident; continuing detection is suppressed', () => {
  let sounded = 0;
  const m = new AlertManager({ rearmClearMs: 8000, alertCooldownMs: 15000 }, () => sounded++);
  assert.equal(m.evaluate(fusedAlert(true), 0).fired, true);
  for (let t = 500; t < 20000; t += 500) assert.equal(m.evaluate(fusedAlert(true), t).fired, false);
  assert.equal(sounded, 1);
  assert.ok(m.getStatus().alertsSuppressed > 10);
});
test('a brief dip does not start a new incident; a sustained clear re-arms after the cooldown', () => {
  let sounded = 0;
  const m = new AlertManager({ rearmClearMs: 8000, alertCooldownMs: 15000 }, () => sounded++);
  m.evaluate(fusedAlert(true), 0);
  m.evaluate(fusedAlert(false), 2000);
  assert.equal(m.evaluate(fusedAlert(true), 4000).fired, false, 'same incident');
  m.evaluate(fusedAlert(false), 5000);
  m.evaluate(fusedAlert(false), 14000); // clear >= 8s -> re-armed
  assert.equal(m.evaluate(fusedAlert(true), 14500).fired, false, 'inside 15 s cooldown of the previous alarm');
  m.evaluate(fusedAlert(false), 20000);
  m.evaluate(fusedAlert(false), 29000);
  assert.equal(m.evaluate(fusedAlert(true), 30000).fired, true);
  assert.equal(sounded, 2);
});

test('FusionController: independent sensor updates produce one alarm and an event log', () => {
  let t = 1000;
  let sounded = 0;
  const c = new FusionController({ config: () => fcfg, now: () => t, notify: () => sounded++ });
  const cam = (ts: number) => sensor('camera', 'positive', true, {}, 'quadcopter', 0.9, ts);
  const mic = (ts: number) => sensor('audio', 'positive', true, {}, 'drone', 0.9, ts);
  c.setCameraState(cam(t)); t += 100;
  c.setAudioState(mic(t)); t += 100;
  c.setCameraState(cam(t)); t += 100;
  c.setAudioState(mic(t));
  assert.equal(sounded, 1);
  const snap = c.getSnapshot();
  assert.equal(snap.fused.level, 'CONFIRMED_MULTI');
  assert.ok(snap.events.some((e) => e.alerted));
  assert.ok(snap.events.length <= fcfg.recentEventLimit);
  c.setCameraState({ availability: 'unavailable', reason: 'stopped', latest: null, confirmed: false });
  assert.equal(c.getSnapshot().fused.camera.evidence, 'unavailable');
});
