/**
 * audioFeatures.ts — dependency-free audio DSP used by the acoustic detector.
 *
 * Front-end = "YAMNet-style" log-mel patches:
 *   16 kHz mono, 25 ms periodic-Hann window, 10 ms hop, 512-pt FFT magnitude,
 *   64 HTK-mel bands 125-7500 Hz (DC bin excluded, as in tf.signal.linear_to_mel_weight_matrix),
 *   log(mel + 0.001), patches of 96 frames (= 15 600 samples ≈ 0.975 s).
 *
 * The SAME front-end is implemented in numpy in training/audio_frontend.py. tests/audioFeatures.test.ts
 * checks TS output against a numpy-generated fixture so training and inference cannot silently diverge.
 *
 * NOTE: parity with TensorFlow's own implementation (and therefore with the published YAMNet weights)
 * could not be checked in the build environment (no TensorFlow / YAMNet available offline). If you load a
 * model that was trained with a different front-end, set its parameters in audio-model.json and update
 * audio_frontend.py accordingly.
 */

export interface FrontEndParams {
  sampleRate: number;
  windowSamples: number;
  hopSamples: number;
  fftSize: number;
  melBins: number;
  melMinHz: number;
  melMaxHz: number;
  logOffset: number;
  patchFrames: number;
}

export const YAMNET_STYLE_PARAMS: FrontEndParams = {
  sampleRate: 16000,
  windowSamples: 400,
  hopSamples: 160,
  fftSize: 512,
  melBins: 64,
  melMinHz: 125,
  melMaxHz: 7500,
  logOffset: 0.001,
  patchFrames: 96,
};

/** Samples (at params.sampleRate) needed for exactly one patch. */
export function patchSamples(p: FrontEndParams = YAMNET_STYLE_PARAMS): number {
  return p.windowSamples + p.hopSamples * (p.patchFrames - 1);
}

// ── FFT ──────────────────────────────────────────────────────────────────────

interface FftPlan {
  n: number;
  cos: Float64Array;
  sin: Float64Array;
  rev: Uint32Array;
}
const plans = new Map<number, FftPlan>();

function getPlan(n: number): FftPlan {
  let plan = plans.get(n);
  if (plan) return plan;
  if (n < 2 || (n & (n - 1)) !== 0) throw new Error(`FFT size must be a power of two, got ${n}`);
  const cos = new Float64Array(n / 2);
  const sin = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) {
    cos[i] = Math.cos((2 * Math.PI * i) / n);
    sin[i] = -Math.sin((2 * Math.PI * i) / n);
  }
  const rev = new Uint32Array(n);
  const bits = Math.log2(n);
  for (let i = 0; i < n; i++) {
    let r = 0;
    for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b);
    rev[i] = r;
  }
  plan = { n, cos, sin, rev };
  plans.set(n, plan);
  return plan;
}

/** In-place radix-2 complex FFT. */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  const { cos, sin, rev } = getPlan(n);
  for (let i = 0; i < n; i++) {
    const j = rev[i];
    if (j > i) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const step = n / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < half; k++) {
        const wr = cos[k * step];
        const wi = sin[k * step];
        const a = start + k;
        const b = a + half;
        const xr = re[b] * wr - im[b] * wi;
        const xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
      }
    }
  }
}

// ── Mel filterbank ───────────────────────────────────────────────────────────

const hzToMel = (f: number): number => 1127 * Math.log(1 + f / 700);

const melCache = new Map<string, Float64Array>();

/** Weight matrix [specBins x melBins], row-major, spec bin 0 (DC) all zero. */
export function melFilterbank(p: FrontEndParams): Float64Array {
  const key = `${p.sampleRate}|${p.fftSize}|${p.melBins}|${p.melMinHz}|${p.melMaxHz}`;
  const cached = melCache.get(key);
  if (cached) return cached;
  const specBins = p.fftSize / 2 + 1;
  const nyquist = p.sampleRate / 2;
  const w = new Float64Array(specBins * p.melBins);
  const lo = hzToMel(p.melMinHz);
  const hi = hzToMel(p.melMaxHz);
  const edges = new Float64Array(p.melBins + 2);
  for (let i = 0; i < edges.length; i++) edges[i] = lo + ((hi - lo) * i) / (p.melBins + 1);
  for (let s = 1; s < specBins; s++) {
    const mel = hzToMel((nyquist * s) / (specBins - 1));
    for (let m = 0; m < p.melBins; m++) {
      const lower = edges[m];
      const center = edges[m + 1];
      const upper = edges[m + 2];
      const lowerSlope = (mel - lower) / (center - lower);
      const upperSlope = (upper - mel) / (upper - center);
      w[s * p.melBins + m] = Math.max(0, Math.min(lowerSlope, upperSlope));
    }
  }
  melCache.set(key, w);
  return w;
}

// ── Log-mel spectrogram ──────────────────────────────────────────────────────

export interface LogMel {
  /** frames x melBins, row-major (frame-major). */
  data: Float32Array;
  frames: number;
  melBins: number;
}

export function logMelSpectrogram(samples: Float32Array, p: FrontEndParams = YAMNET_STYLE_PARAMS): LogMel {
  if (samples.length < p.windowSamples) {
    throw new Error(`Need at least ${p.windowSamples} samples for one frame, got ${samples.length}`);
  }
  const frames = 1 + Math.floor((samples.length - p.windowSamples) / p.hopSamples);
  const specBins = p.fftSize / 2 + 1;
  const win = new Float64Array(p.windowSamples);
  for (let i = 0; i < p.windowSamples; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / p.windowSamples); // periodic Hann
  const mel = melFilterbank(p);
  const re = new Float64Array(p.fftSize);
  const im = new Float64Array(p.fftSize);
  const mag = new Float64Array(specBins);
  const out = new Float32Array(frames * p.melBins);

  for (let f = 0; f < frames; f++) {
    const off = f * p.hopSamples;
    re.fill(0);
    im.fill(0);
    for (let i = 0; i < p.windowSamples; i++) re[i] = samples[off + i] * win[i];
    fft(re, im);
    for (let s = 0; s < specBins; s++) mag[s] = Math.hypot(re[s], im[s]);
    for (let m = 0; m < p.melBins; m++) {
      let acc = 0;
      for (let s = 1; s < specBins; s++) acc += mag[s] * mel[s * p.melBins + m];
      out[f * p.melBins + m] = Math.log(acc + p.logOffset);
    }
  }
  return { data: out, frames, melBins: p.melBins };
}

/** Log-mel of the LAST patch worth of samples. Throws if fewer than one patch is supplied. */
export function lastLogMelPatch(samples: Float32Array, p: FrontEndParams = YAMNET_STYLE_PARAMS): LogMel {
  const need = patchSamples(p);
  if (samples.length < need) throw new Error(`Need ${need} samples for one patch, got ${samples.length}`);
  return logMelSpectrogram(samples.subarray(samples.length - need), p);
}

// ── Resampling ───────────────────────────────────────────────────────────────

/**
 * Band-limited resampler (Hann-windowed sinc low-pass + interpolation).
 * Used to convert the microphone's native rate (usually 44.1/48 kHz) to the model rate.
 * The low-pass is applied when down-sampling to avoid aliasing high-frequency noise into the drone band.
 */
export function resample(input: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (!(fromRate > 0) || !(toRate > 0)) throw new Error(`Invalid sample rates ${fromRate} -> ${toRate}`);
  if (fromRate === toRate) return input.slice();
  const ratio = fromRate / toRate;
  const outLen = Math.floor(input.length / ratio);
  const out = new Float32Array(outLen);
  const cutoff = Math.min(1, 1 / ratio) * 0.95; // fraction of input Nyquist
  const halfWidth = Math.max(1, ratio) * 8; // taps on each side, in input samples
  const lim = Math.ceil(halfWidth);
  for (let i = 0; i < outLen; i++) {
    const t = i * ratio;
    const c = Math.floor(t);
    let acc = 0;
    let norm = 0;
    for (let j = c - lim + 1; j <= c + lim; j++) {
      if (j < 0 || j >= input.length) continue;
      const d = j - t;
      const x = Math.PI * cutoff * d;
      const sinc = Math.abs(x) < 1e-9 ? 1 : Math.sin(x) / x;
      const w = 0.5 + 0.5 * Math.cos((Math.PI * d) / (lim + 0.5));
      const k = cutoff * sinc * w;
      acc += input[j] * k;
      norm += k;
    }
    out[i] = norm !== 0 ? acc / norm : 0;
  }
  return out;
}

// ── Signal quality ───────────────────────────────────────────────────────────

export interface SignalStats {
  rms: number;
  rmsDbfs: number;
  peak: number;
  clipFraction: number;
  nonFinite: number;
}

export function analyzeSignal(samples: ArrayLike<number>): SignalStats {
  let sum = 0;
  let peak = 0;
  let clipped = 0;
  let nonFinite = 0;
  const n = samples.length;
  for (let i = 0; i < n; i++) {
    const v = samples[i];
    if (!Number.isFinite(v)) {
      nonFinite++;
      continue;
    }
    sum += v * v;
    const a = Math.abs(v);
    if (a > peak) peak = a;
    if (a >= 0.999) clipped++;
  }
  const rms = n > 0 ? Math.sqrt(sum / n) : 0;
  return {
    rms,
    rmsDbfs: rms > 0 ? 20 * Math.log10(rms) : -Infinity,
    peak,
    clipFraction: n > 0 ? clipped / n : 0,
    nonFinite,
  };
}
