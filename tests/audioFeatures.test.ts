import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyzeSignal, fft, logMelSpectrogram, melFilterbank, patchSamples, resample, YAMNET_STYLE_PARAMS } from '../src/services/audio/audioFeatures.ts';

const sine = (hz: number, sr: number, n: number, amp = 0.5) => Float32Array.from({ length: n }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / sr));

test('patch is 96 frames for 15600 samples; output dims', () => {
  assert.equal(patchSamples(), 15600);
  const m = logMelSpectrogram(sine(440, 16000, 15600));
  assert.equal(m.frames, 96);
  assert.equal(m.melBins, 64);
  assert.equal(m.data.length, 96 * 64);
  assert.ok(m.data.every(Number.isFinite));
});

test('TypeScript log-mel matches the numpy implementation used for training (fixture)', () => {
  const fx = JSON.parse(readFileSync(new URL('./fixtures/logmel_fixture.json', import.meta.url), 'utf8'));
  const sr = 16000;
  const x = new Float32Array(fx.samples);
  for (let i = 0; i < x.length; i++) {
    x[i] = 0.3 * Math.sin((2 * Math.PI * 220 * i) / sr) + 0.2 * Math.sin((2 * Math.PI * 1500.5 * i) / sr) + 0.1 * Math.sin((2 * Math.PI * 3137.3 * i) / sr + 0.7);
  }
  const m = logMelSpectrogram(x);
  assert.equal(m.frames, fx.frames);
  let maxErr = 0;
  for (let i = 0; i < m.data.length; i++) maxErr = Math.max(maxErr, Math.abs(m.data[i] - fx.data[i]));
  assert.ok(maxErr < 2e-3, `max abs diff ${maxErr}`);
});

test('mel filterbank: DC row is zero, weights in [0,1], every band has support', () => {
  const p = YAMNET_STYLE_PARAMS;
  const w = melFilterbank(p);
  for (let m = 0; m < p.melBins; m++) assert.equal(w[m], 0);
  let any = new Array(p.melBins).fill(false);
  for (let s = 0; s < 257; s++) for (let m = 0; m < p.melBins; m++) { const v = w[s * p.melBins + m]; assert.ok(v >= 0 && v <= 1.0000001); if (v > 0) any[m] = true; }
  assert.ok(any.every(Boolean));
});

test('tone energy lands in the correct mel band region (low tone vs high tone)', () => {
  const argmax = (a: Float32Array) => a.indexOf(Math.max(...a));
  const lo = logMelSpectrogram(sine(300, 16000, 4000)).data.slice(0, 64);
  const hi = logMelSpectrogram(sine(4000, 16000, 4000)).data.slice(0, 64);
  assert.ok(argmax(lo) < argmax(hi));
});

test('FFT of a pure bin-aligned tone peaks at the right bin', () => {
  const n = 512, re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = Math.cos((2 * Math.PI * 32 * i) / n);
  fft(re, im);
  const mag = Array.from(re, (r, i) => Math.hypot(r, im[i]));
  assert.equal(mag.indexOf(Math.max(...mag.slice(0, 256))), 32);
  assert.throws(() => fft(new Float64Array(300), new Float64Array(300)));
});

test('resample 48k -> 16k keeps tone frequency and length; rejects bad rates', () => {
  const x = sine(1000, 48000, 48000);
  const y = resample(x, 48000, 16000);
  assert.equal(y.length, 16000);
  const m = logMelSpectrogram(y.subarray(0, 15600));
  const ref = logMelSpectrogram(sine(1000, 16000, 15600, 0.5));
  let maxErr = 0;
  for (let i = 0; i < m.data.length; i++) maxErr = Math.max(maxErr, Math.abs(m.data[i] - ref.data[i]));
  assert.ok(maxErr < 0.5, `mel mismatch after resample ${maxErr}`);
  assert.throws(() => resample(x, 0, 16000));
  assert.equal(resample(x, 16000, 16000).length, x.length);
});

test('resampling removes content above the target Nyquist instead of aliasing it', () => {
  const y = resample(sine(12000, 48000, 48000, 0.5), 48000, 16000); // 12 kHz > 8 kHz Nyquist
  assert.ok(analyzeSignal(y.subarray(200, y.length - 200)).rms < 0.02);
});

test('too-short input is rejected', () => {
  assert.throws(() => logMelSpectrogram(new Float32Array(100)));
});

test('signal analysis: silence, clipping, NaN', () => {
  assert.equal(analyzeSignal(new Float32Array(100)).rmsDbfs, -Infinity);
  assert.ok(analyzeSignal(Float32Array.from({ length: 100 }, () => 1)).clipFraction === 1);
  assert.equal(analyzeSignal([0.1, NaN, Infinity]).nonFinite, 2);
  const s = analyzeSignal(sine(100, 16000, 16000, 0.5));
  assert.ok(Math.abs(s.rmsDbfs - 20 * Math.log10(0.5 / Math.SQRT2)) < 0.1);
});
