/**
 * audioClassifier.ts — real model inference for acoustic drone detection.
 *
 * The classifier never invents a result: if no model is installed, load() fails with
 * AudioModelError('model-missing') and the dashboard reports the audio sensor as unavailable.
 *
 * Model contract is described by public/models/audio/audio-model.json (see docs/AUDIO_MODEL.md):
 *   inputType 'log_mel'  -> input tensor = one log-mel patch (frames x mels), reshaped to inputShape
 *   inputType 'waveform' -> input tensor = raw mono samples at the model sample rate (YAMNet-style models)
 *   labels / droneLabels -> class order of the output vector and which classes mean "drone"
 *   outputActivation     -> 'softmax' | 'sigmoid' (model emits logits) | 'none' (already probabilities)
 */

import type { AudioDetectionConfig } from '../../config/detectionConfig';
import type { SensorStatus } from '../../types/detection';
import {
  analyzeSignal,
  type FrontEndParams,
  logMelSpectrogram,
  patchSamples,
  type SignalStats,
  YAMNET_STYLE_PARAMS,
} from './audioFeatures';
import { fetchModelBytes, loadOrtSession, type OrtSessionLike } from '../ortRuntime';

export type AudioErrorKind = 'model-missing' | 'model-invalid' | 'config-invalid' | 'inference-failed';

export class AudioModelError extends Error {
  readonly kind: AudioErrorKind;
  constructor(kind: AudioErrorKind, message: string) {
    super(message);
    this.name = 'AudioModelError';
    this.kind = kind;
  }
}

export interface AudioModelConfig {
  modelFile: string;
  description?: string;
  version?: string;
  trainedOn?: string;
  inputType: 'log_mel' | 'waveform';
  inputShape: number[];
  frontEnd?: Partial<FrontEndParams>;
  normalization?: { mean: number; std: number };
  labels: string[];
  droneLabels: string[];
  outputActivation: 'softmax' | 'sigmoid' | 'none';
  evaluation?: Record<string, unknown>;
}

export function validateAudioModelConfig(raw: unknown): AudioModelConfig {
  const bad = (m: string): never => {
    throw new AudioModelError('config-invalid', `audio-model.json: ${m}`);
  };
  if (!raw || typeof raw !== 'object') return bad('not an object');
  const c = raw as Record<string, unknown>;
  if (typeof c.modelFile !== 'string' || !c.modelFile) bad('modelFile is required');
  if (c.inputType !== 'log_mel' && c.inputType !== 'waveform') bad('inputType must be "log_mel" or "waveform"');
  if (!Array.isArray(c.inputShape) || c.inputShape.length === 0 || !c.inputShape.every((n) => Number.isInteger(n) && n > 0)) {
    bad('inputShape must be an array of positive integers');
  }
  if (!Array.isArray(c.labels) || c.labels.length < 2 || !c.labels.every((l) => typeof l === 'string' && l)) {
    bad('labels must list at least two class names');
  }
  if (!Array.isArray(c.droneLabels) || c.droneLabels.length === 0) bad('droneLabels must list at least one drone class');
  const labels = c.labels as string[];
  const droneLabels = c.droneLabels as string[];
  for (const d of droneLabels) if (!labels.includes(d)) bad(`droneLabels entry "${d}" is not in labels`);
  if (droneLabels.length === labels.length) bad('every label is a drone label; the model could never report "not drone"');
  if (!['softmax', 'sigmoid', 'none'].includes(c.outputActivation as string)) bad('outputActivation must be softmax | sigmoid | none');
  if (c.normalization !== undefined) {
    const n = c.normalization as { mean?: unknown; std?: unknown };
    if (typeof n.mean !== 'number' || typeof n.std !== 'number' || !(n.std > 0)) bad('normalization needs numeric mean and std > 0');
  }
  return raw as AudioModelConfig;
}

export interface AudioInferenceBackend {
  /** Run the model on a flat float32 input with the given shape; return the flat output vector. */
  run(input: Float32Array, shape: number[]): Promise<Float32Array>;
  dispose(): Promise<void>;
}

export interface LoadedAudioModel {
  backend: AudioInferenceBackend;
  model: AudioModelConfig;
}

export interface AudioClassification {
  status: SensorStatus;
  label: string;
  /** Probability of `label` from model output; null when no inference ran. */
  confidence: number | null;
  /** P(drone) from model output; null when no inference ran. */
  droneProbability: number | null;
  probabilities: Array<{ label: string; probability: number }>;
  reason: string;
  signal: SignalStats | null;
  inferenceMs: number;
}

const NO_INFERENCE = (status: SensorStatus, label: string, reason: string, signal: SignalStats | null): AudioClassification => ({
  status,
  label,
  confidence: null,
  droneProbability: null,
  probabilities: [],
  reason,
  signal,
  inferenceMs: 0,
});

function activate(raw: Float32Array, kind: AudioModelConfig['outputActivation']): Float32Array {
  const out = new Float32Array(raw.length);
  if (kind === 'softmax') {
    let max = -Infinity;
    for (const v of raw) if (v > max) max = v;
    let sum = 0;
    for (let i = 0; i < raw.length; i++) {
      out[i] = Math.exp(raw[i] - max);
      sum += out[i];
    }
    for (let i = 0; i < raw.length; i++) out[i] /= sum;
  } else if (kind === 'sigmoid') {
    for (let i = 0; i < raw.length; i++) out[i] = 1 / (1 + Math.exp(-raw[i]));
  } else {
    out.set(raw);
  }
  return out;
}

export interface AudioClassifierDeps {
  config: () => AudioDetectionConfig;
  loadBackend: () => Promise<LoadedAudioModel>;
  now?: () => number;
}

export class AudioClassifier {
  private deps: AudioClassifierDeps;
  private loaded: LoadedAudioModel | null = null;
  private loading: Promise<void> | null = null;
  private error: AudioModelError | null = null;

  constructor(deps: AudioClassifierDeps) {
    this.deps = deps;
  }

  isReady(): boolean {
    return this.loaded !== null;
  }
  getError(): AudioModelError | null {
    return this.error;
  }
  getModelConfig(): AudioModelConfig | null {
    return this.loaded?.model ?? null;
  }
  /** Sample rate the loaded model expects. */
  getSampleRate(): number {
    return { ...YAMNET_STYLE_PARAMS, ...(this.loaded?.model.frontEnd ?? {}) }.sampleRate;
  }

  async load(): Promise<void> {
    if (this.loaded) return;
    if (!this.loading) {
      this.error = null;
      this.loading = this.deps
        .loadBackend()
        .then((l) => {
          this.loaded = l;
        })
        .catch((e: unknown) => {
          this.error = e instanceof AudioModelError ? e : new AudioModelError('model-invalid', e instanceof Error ? e.message : String(e));
          this.loading = null;
          throw this.error;
        });
    }
    return this.loading;
  }

  async dispose(): Promise<void> {
    const l = this.loaded;
    this.loaded = null;
    this.loading = null;
    if (l) await l.backend.dispose().catch(() => undefined);
  }

  /** Classify one window of mono samples that are ALREADY at the model sample rate. */
  async classifyWindow(samples: Float32Array, sampleRate: number): Promise<AudioClassification> {
    if (!this.loaded) throw new AudioModelError('model-missing', 'Audio model is not loaded');
    const { backend, model } = this.loaded;
    const cfg = this.deps.config();
    const fe: FrontEndParams = { ...YAMNET_STYLE_PARAMS, ...(model.frontEnd ?? {}) };

    if (sampleRate !== fe.sampleRate) {
      return NO_INFERENCE('uncertain', 'unknown', `Sample rate ${sampleRate} Hz does not match model rate ${fe.sampleRate} Hz`, null);
    }
    const needed = model.inputType === 'log_mel' ? patchSamples(fe) : model.inputShape.reduce((a, b) => a * b, 1);
    if (!(samples instanceof Float32Array) || samples.length < needed) {
      return NO_INFERENCE('uncertain', 'unknown', `Insufficient audio: need ${needed} samples, got ${samples?.length ?? 0}`, null);
    }
    const window = samples.subarray(samples.length - needed);
    const signal = analyzeSignal(window);
    if (signal.nonFinite > 0) {
      return NO_INFERENCE('uncertain', 'invalid-input', `Audio contains ${signal.nonFinite} NaN/Infinity samples`, signal);
    }
    if (signal.clipFraction > cfg.maxClipFraction) {
      return NO_INFERENCE('uncertain', 'clipping', `Input is clipping (${(signal.clipFraction * 100).toFixed(1)}% of samples at full scale)`, signal);
    }
    if (signal.rmsDbfs < cfg.silenceDbfs) {
      return NO_INFERENCE('negative', 'silence', `Level ${signal.rmsDbfs.toFixed(1)} dBFS is below the silence gate (${cfg.silenceDbfs} dBFS)`, signal);
    }

    // ── features -> tensor ──
    let input: Float32Array;
    if (model.inputType === 'log_mel') {
      const mel = logMelSpectrogram(window, fe);
      input = mel.data;
      if (model.normalization) {
        const { mean, std } = model.normalization;
        input = new Float32Array(mel.data.length);
        for (let i = 0; i < input.length; i++) input[i] = (mel.data[i] - mean) / std;
      }
    } else {
      input = window.slice();
    }
    const want = model.inputShape.reduce((a, b) => a * b, 1);
    if (input.length !== want) {
      throw new AudioModelError('model-invalid', `Feature tensor has ${input.length} values but audio-model.json inputShape [${model.inputShape.join(',')}] needs ${want}`);
    }

    // ── inference ──
    const now = this.deps.now ?? (() => performance.now());
    const t0 = now();
    let raw: Float32Array;
    try {
      raw = await backend.run(input, model.inputShape);
    } catch (e) {
      throw new AudioModelError('inference-failed', `Audio inference failed: ${e instanceof Error ? e.message : String(e)}`);
    }
    const inferenceMs = now() - t0;

    if (!(raw instanceof Float32Array) || raw.length !== model.labels.length) {
      throw new AudioModelError('model-invalid', `Model returned ${raw?.length ?? 'no'} outputs but audio-model.json lists ${model.labels.length} labels`);
    }
    for (const v of raw) if (!Number.isFinite(v)) throw new AudioModelError('model-invalid', 'Model output contains NaN/Infinity');
    const probs = activate(raw, model.outputActivation);
    if (model.outputActivation === 'none') {
      for (const v of probs) if (v < -1e-4 || v > 1.0001) throw new AudioModelError('model-invalid', 'outputActivation is "none" but outputs are outside [0, 1]');
    }

    const droneIdx = model.droneLabels.map((l) => model.labels.indexOf(l));
    const droneProb = model.outputActivation === 'sigmoid'
      ? Math.max(...droneIdx.map((i) => probs[i]))
      : Math.min(1, droneIdx.reduce((a, i) => a + probs[i], 0));
    let topIdx = 0;
    for (let i = 1; i < probs.length; i++) if (probs[i] > probs[topIdx]) topIdx = i;
    const topLabel = model.labels[topIdx];
    const topProb = probs[topIdx];
    const topIsDrone = model.droneLabels.includes(topLabel);
    const probabilities = model.labels.map((label, i) => ({ label, probability: probs[i] })).sort((a, b) => b.probability - a.probability);

    const base = { probabilities, signal, inferenceMs };
    if (droneProb >= cfg.droneThreshold && topIsDrone) {
      return { status: 'positive', label: topLabel, confidence: droneProb, droneProbability: droneProb, reason: `P(drone) ${(droneProb * 100).toFixed(1)}% >= ${(cfg.droneThreshold * 100).toFixed(0)}%`, ...base };
    }
    if (topProb < cfg.minReliableTopProbability) {
      return { status: 'uncertain', label: 'unknown', confidence: topProb, droneProbability: droneProb, reason: `Unreliable: best class "${topLabel}" only ${(topProb * 100).toFixed(1)}%`, ...base };
    }
    if (droneProb >= cfg.uncertainThreshold) {
      return { status: 'uncertain', label: topIsDrone ? topLabel : 'unknown', confidence: droneProb, droneProbability: droneProb, reason: `P(drone) ${(droneProb * 100).toFixed(1)}% is between ${(cfg.uncertainThreshold * 100).toFixed(0)}% and ${(cfg.droneThreshold * 100).toFixed(0)}% (top class "${topLabel}")`, ...base };
    }
    return { status: 'negative', label: topLabel, confidence: topProb, droneProbability: droneProb, reason: `Top class "${topLabel}" ${(topProb * 100).toFixed(1)}%, P(drone) ${(droneProb * 100).toFixed(1)}%`, ...base };
  }
}

// ── ORT-backed loader ────────────────────────────────────────────────────────

/** Load audio-model.json, then the ONNX file it points to (relative to the JSON's directory). */
export async function loadOrtAudioModel(configUrl: string): Promise<LoadedAudioModel> {
  let model: AudioModelConfig;
  try {
    const bytes = await fetchModelBytes(configUrl); // also detects 404 / HTML-fallback responses
    model = validateAudioModelConfig(JSON.parse(new TextDecoder().decode(bytes)));
  } catch (e) {
    if (e instanceof AudioModelError) throw e;
    const m = e instanceof Error ? e.message : String(e);
    // fetchModelBytes() throws ModelLoadError('missing') for 404 / HTML fallback
    throw new AudioModelError(
      (e as { kind?: string }).kind === 'missing' ? 'model-missing' : 'config-invalid',
      (e as { kind?: string }).kind === 'missing'
        ? `No audio model installed (${m}). Acoustic detection is unavailable until a trained model is added — see docs/AUDIO_MODEL.md.`
        : `Could not read audio model config: ${m}`,
    );
  }
  const base = configUrl.slice(0, configUrl.lastIndexOf('/') + 1);
  let session: OrtSessionLike;
  let createTensor: (d: Float32Array, dims: number[]) => unknown;
  try {
    ({ session, createTensor } = await loadOrtSession(base + model.modelFile));
  } catch (e) {
    const missing = (e as { kind?: string }).kind === 'missing';
    throw new AudioModelError(missing ? 'model-missing' : 'model-invalid', e instanceof Error ? e.message : String(e));
  }
  const inputName = session.inputNames[0];
  const outputName = session.outputNames[0];
  const backend: AudioInferenceBackend = {
    async run(input, shape) {
      const out = await session.run({ [inputName]: createTensor(input, shape) });
      const t = out[outputName];
      if (!t) throw new Error(`Model returned no output named "${outputName}"`);
      return Float32Array.from(t.data as ArrayLike<number>);
    },
    async dispose() {
      await session.release?.();
    },
  };
  return { backend, model };
}
