import test from 'node:test';
import assert from 'node:assert/strict';
import { AudioClassifier, AudioModelError, validateAudioModelConfig, type AudioInferenceBackend, type AudioModelConfig } from '../src/services/audio/audioClassifier.ts';
import { AudioTemporalFilter } from '../src/services/audio/audioTemporal.ts';
import { cfg } from './helpers.ts';

// NOTE: these tests use a STUB backend that returns scripted probabilities. They verify the decision logic,
// tensor shaping and error handling around a model. They say nothing about how well any real model hears drones.

const model: AudioModelConfig = {
  modelFile: 'm.onnx', inputType: 'log_mel', inputShape: [1, 1, 96, 64],
  labels: ['background', 'speech', 'drone'], droneLabels: ['drone'], outputActivation: 'softmax',
};
const tone = (n = 15600, amp = 0.2) => Float32Array.from({ length: n }, (_, i) => amp * Math.sin((2 * Math.PI * 300 * i) / 16000));

function make(output: number[] | ((i: Float32Array, s: number[]) => Float32Array), m: AudioModelConfig = model) {
  const calls: Array<{ len: number; shape: number[] }> = [];
  const backend: AudioInferenceBackend = {
    async run(input, shape) { calls.push({ len: input.length, shape }); return typeof output === 'function' ? output(input, shape) : Float32Array.from(output); },
    async dispose() {},
  };
  const c = new AudioClassifier({ config: () => cfg.audio, loadBackend: async () => ({ backend, model: m }) });
  return { c, calls };
}
const logits = (p: number[]) => p.map((v) => Math.log(v));

test('positive: P(drone) >= threshold and drone is the top class', async () => {
  const { c, calls } = make(logits([0.05, 0.05, 0.9]));
  await c.load();
  const r = await c.classifyWindow(tone(), 16000);
  assert.equal(r.status, 'positive');
  assert.equal(r.label, 'drone');
  assert.ok(Math.abs(r.confidence! - 0.9) < 1e-6);
  assert.deepEqual(calls[0].shape, [1, 1, 96, 64]);
  assert.equal(calls[0].len, 96 * 64, 'one log-mel patch is fed to the model');
});
test('negative: speech is reported as speech with its own confidence', async () => {
  const { c } = make(logits([0.1, 0.85, 0.05]));
  await c.load();
  const r = await c.classifyWindow(tone(), 16000);
  assert.equal(r.status, 'negative');
  assert.equal(r.label, 'speech');
});
test('uncertain: P(drone) between thresholds', async () => {
  const { c } = make(logits([0.3, 0.1, 0.6]));
  await c.load();
  assert.equal((await c.classifyWindow(tone(), 16000)).status, 'uncertain');
});
test('uncertain: flat distribution (unreliable) is "unknown", not a guess', async () => {
  const { c } = make(logits([0.34, 0.33, 0.33]));
  await c.load();
  const r = await c.classifyWindow(tone(), 16000);
  assert.equal(r.status, 'uncertain');
  assert.equal(r.label, 'unknown');
});
test('silence: negative without running the model, confidence null', async () => {
  const { c, calls } = make(logits([0, 0.0001, 0.9999].map((v) => v || 1e-9)));
  await c.load();
  const r = await c.classifyWindow(new Float32Array(15600), 16000);
  assert.equal(r.status, 'negative');
  assert.equal(r.label, 'silence');
  assert.equal(r.confidence, null);
  assert.equal(calls.length, 0);
});
test('invalid input: NaN, clipping, wrong sample rate, too short -> uncertain, model not run', async () => {
  const { c, calls } = make(logits([0.1, 0.1, 0.8]));
  await c.load();
  const nan = tone(); nan[100] = NaN;
  assert.equal((await c.classifyWindow(nan, 16000)).label, 'invalid-input');
  assert.equal((await c.classifyWindow(Float32Array.from({ length: 15600 }, (_, i) => (i % 2 ? 1 : -1)), 16000)).label, 'clipping');
  const sr = await c.classifyWindow(tone(), 44100);
  assert.equal(sr.status, 'uncertain');
  assert.match(sr.reason, /Sample rate/);
  const short = await c.classifyWindow(tone(1000), 16000);
  assert.equal(short.status, 'uncertain');
  assert.match(short.reason, /Insufficient/);
  assert.equal(calls.length, 0);
});
test('wrong output length / NaN / out-of-range outputs raise model-invalid', async () => {
  for (const out of [[0.5, 0.5], [NaN, 0, 0]]) {
    const { c } = make(out); await c.load();
    await assert.rejects(c.classifyWindow(tone(), 16000), (e: unknown) => (e as AudioModelError).kind === 'model-invalid');
  }
  const { c } = make([2, 0, 0], { ...model, outputActivation: 'none' }); await c.load();
  await assert.rejects(c.classifyWindow(tone(), 16000), (e: unknown) => (e as AudioModelError).kind === 'model-invalid');
});
test('tensor size not matching inputShape raises model-invalid (dimension mismatch)', async () => {
  const { c } = make(logits([0.1, 0.1, 0.8]), { ...model, inputShape: [1, 1, 64, 96 + 1] });
  await c.load();
  await assert.rejects(c.classifyWindow(tone(), 16000), (e: unknown) => (e as AudioModelError).kind === 'model-invalid');
});
test('backend exception -> inference-failed', async () => {
  const { c } = make(() => { throw new Error('ort trap'); });
  await c.load();
  await assert.rejects(c.classifyWindow(tone(), 16000), (e: unknown) => (e as AudioModelError).kind === 'inference-failed');
});
test('model load failure surfaces the error and classify() refuses to guess', async () => {
  const c = new AudioClassifier({ config: () => cfg.audio, loadBackend: async () => { throw new AudioModelError('model-missing', 'No audio model installed'); } });
  await assert.rejects(c.load(), (e: unknown) => (e as AudioModelError).kind === 'model-missing');
  assert.equal(c.isReady(), false);
  await assert.rejects(c.classifyWindow(tone(), 16000), (e: unknown) => (e as AudioModelError).kind === 'model-missing');
});
test('sigmoid multi-label output', async () => {
  const { c } = make([-3, -3, 3], { ...model, outputActivation: 'sigmoid' });
  await c.load();
  assert.equal((await c.classifyWindow(tone(), 16000)).status, 'positive');
});
test('waveform models receive raw samples, normalisation is applied to log-mel only', async () => {
  const wf = make(logits([0.1, 0.1, 0.8]), { ...model, inputType: 'waveform', inputShape: [1, 15600] });
  await wf.c.load();
  await wf.c.classifyWindow(tone(), 16000);
  assert.deepEqual(wf.calls[0].shape, [1, 15600]);
  const nm = make((i) => { assert.ok(Math.abs(i.reduce((a, b) => a + b, 0) / i.length) < 10); return Float32Array.from(logits([0.1, 0.1, 0.8])); }, { ...model, normalization: { mean: -5, std: 2 } });
  await nm.c.load();
  assert.equal((await nm.c.classifyWindow(tone(), 16000)).status, 'positive');
});

test('audio-model.json validation', () => {
  assert.doesNotThrow(() => validateAudioModelConfig(model));
  const bad = (m: unknown) => assert.throws(() => validateAudioModelConfig(m), (e: unknown) => (e as AudioModelError).kind === 'config-invalid');
  bad(null); bad({}); bad({ ...model, labels: ['a'] }); bad({ ...model, droneLabels: ['nope'] });
  bad({ ...model, droneLabels: model.labels }); bad({ ...model, inputShape: [] }); bad({ ...model, outputActivation: 'relu' });
  bad({ ...model, normalization: { mean: 0, std: 0 } });
});

// ── temporal filtering ──
test('isolated positives (clicks, speech bursts) never confirm', () => {
  const f = new AudioTemporalFilter(cfg.audio);
  const seq = ['positive', 'negative', 'negative', 'negative', 'positive', 'negative', 'negative', 'negative', 'positive', 'negative'] as const;
  assert.ok(seq.every((s) => !f.push(s).confirmed));
});
test('3 of 4 positive windows confirm (tolerates one miss); newlyConfirmed once; release after 4 non-positive', () => {
  const f = new AudioTemporalFilter(cfg.audio);
  assert.equal(f.push('positive').confirmed, false);
  assert.equal(f.push('negative').confirmed, false);
  assert.equal(f.push('positive').confirmed, false);
  const s = f.push('positive');
  assert.equal(s.confirmed, true);
  assert.equal(s.newlyConfirmed, true);
  assert.equal(f.push('positive').newlyConfirmed, false);
  ['negative', 'uncertain', 'negative'].forEach((x) => assert.equal(f.push(x as 'negative').confirmed, true));
  assert.equal(f.push('negative').confirmed, false);
});
test('uncertain windows do not count as positive', () => {
  const f = new AudioTemporalFilter(cfg.audio);
  for (let i = 0; i < 10; i++) assert.equal(f.push('uncertain').confirmed, false);
});
