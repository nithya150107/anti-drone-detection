/**
 * audioDetectionService.ts — real microphone capture -> resample -> log-mel -> ONNX model -> temporal filter.
 *
 * Privacy / resource guarantees:
 *  - Audio stays in memory (a ring buffer of ~1 s). Nothing is recorded, stored or uploaded.
 *  - stop() stops every MediaStreamTrack, disconnects the graph, closes the AudioContext and drops the buffer.
 *  - The microphone is only opened AFTER the model loaded successfully, so a missing model never leaves
 *    the mic indicator on without any detection happening.
 *  - Browser echo-cancellation / noise-suppression / auto-gain are turned OFF: they are designed for speech
 *    and would attenuate the steady narrow-band hum that identifies a multirotor.
 *  - Inference is single-flight; windows that arrive while busy are dropped (counted), never queued.
 */

import type { AudioDetectionConfig } from '../../config/detectionConfig';
import type { SensorResult, SensorState } from '../../types/detection';
import { type AudioClassification, AudioClassifier, AudioModelError } from './audioClassifier';
import { resample, patchSamples, YAMNET_STYLE_PARAMS } from './audioFeatures';
import { type AudioConfirmationState, AudioTemporalFilter } from './audioTemporal';

export type AudioServiceStatus = 'idle' | 'loading-model' | 'requesting-permission' | 'listening' | 'error';

export type AudioFailure =
  | 'permission-denied'
  | 'no-device'
  | 'in-use'
  | 'insecure-context'
  | 'unsupported'
  | 'model-missing'
  | 'model-error'
  | 'unknown';

export interface AudioServiceState {
  status: AudioServiceStatus;
  failure?: AudioFailure;
  message?: string;
  /** RMS level of the most recent window in dBFS, null before the first window. */
  levelDbfs: number | null;
  nativeSampleRate: number | null;
  windowsProcessed: number;
  windowsDropped: number;
  lastInferenceMs: number | null;
  confirmation: AudioConfirmationState | null;
  last: AudioClassification | null;
}

// ── Platform abstraction (real browser objects in the app, fakes in tests) ───

export interface WorkletNodeLike {
  port: { onmessage: ((e: { data: Float32Array }) => void) | null; close?: () => void };
  connect(dest: unknown): unknown;
  disconnect(): void;
}
export interface AudioContextLike {
  readonly sampleRate: number;
  readonly state: string;
  readonly destination: unknown;
  resume(): Promise<void>;
  close(): Promise<void>;
  createMediaStreamSource(stream: MediaStream): { connect(d: unknown): unknown; disconnect(): void };
  createGain(): { gain: { value: number }; connect(d: unknown): unknown; disconnect(): void };
  audioWorklet?: { addModule(url: string): Promise<void> };
  createScriptProcessor?: (
    bufferSize: number,
    inCh: number,
    outCh: number,
  ) => {
    onaudioprocess: ((e: { inputBuffer: { getChannelData(ch: number): Float32Array } }) => void) | null;
    connect(d: unknown): unknown;
    disconnect(): void;
  };
}
export interface AudioPlatform {
  mediaDevices?: { getUserMedia(c: MediaStreamConstraints): Promise<MediaStream> };
  createContext(): AudioContextLike;
  createWorkletNode?: (ctx: AudioContextLike) => WorkletNodeLike;
  workletUrl: string | null;
  isSecureContext: boolean;
}

export function browserAudioPlatform(): AudioPlatform {
  const w = window as unknown as {
    AudioContext?: new (o?: AudioContextOptions) => AudioContext;
    webkitAudioContext?: new (o?: AudioContextOptions) => AudioContext;
  };
  return {
    mediaDevices: navigator.mediaDevices,
    isSecureContext: window.isSecureContext,
    workletUrl: '/audio-capture-worklet.js',
    createContext: () => {
      const Ctor = w.AudioContext ?? w.webkitAudioContext;
      if (!Ctor) throw new Error('Web Audio API is not supported by this browser');
      return new Ctor({ latencyHint: 'interactive' }) as unknown as AudioContextLike;
    },
    createWorkletNode: (ctx) =>
      new AudioWorkletNode(ctx as unknown as AudioContext, 'haads-capture', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] }) as unknown as WorkletNodeLike,
  };
}

export function mapAudioError(e: unknown): { failure: AudioFailure; message: string } {
  const name = (e as { name?: string } | null)?.name ?? '';
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return {
        failure: 'permission-denied',
        message:
          'Microphone permission was denied. Allow microphone access for this site in the browser address bar (lock icon → Site settings → Microphone) and press Start again.',
      };
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return { failure: 'no-device', message: 'No microphone was found. Connect an audio input device and press Start again.' };
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return { failure: 'in-use', message: 'The microphone is in use by another application or could not be started.' };
    default:
      return { failure: 'unknown', message: `Microphone could not be started: ${(e as Error | undefined)?.message ?? String(e)}` };
  }
}

export interface AudioServiceDeps {
  platform: () => AudioPlatform;
  classifier: AudioClassifier;
  config: () => AudioDetectionConfig;
  onSensorState: (s: SensorState) => void;
  now?: () => number;
}

const INITIAL_STATE: AudioServiceState = {
  status: 'idle',
  levelDbfs: null,
  nativeSampleRate: null,
  windowsProcessed: 0,
  windowsDropped: 0,
  lastInferenceMs: null,
  confirmation: null,
  last: null,
};

const MAX_INFERENCE_FAILURES = 3;

export class AudioDetectionService {
  private deps: AudioServiceDeps;
  private state: AudioServiceState = { ...INITIAL_STATE };
  private listeners = new Set<(s: AudioServiceState) => void>();
  private temporal: AudioTemporalFilter;
  private token = 0;
  private starting = false;

  // live resources
  private stream: MediaStream | null = null;
  private ctx: AudioContextLike | null = null;
  private source: { disconnect(): void } | null = null;
  private capture: { disconnect(): void; port?: { close?: () => void; onmessage: unknown } } | null = null;
  private sink: { disconnect(): void } | null = null;

  // ring buffer (native rate)
  private ring: Float32Array | null = null;
  private ringPos = 0;
  private ringFilled = 0;
  private sinceHop = 0;
  private neededNative = 0;
  private hopNative = 0;
  private busy = false;
  private inferenceFailures = 0;

  constructor(deps: AudioServiceDeps) {
    this.deps = deps;
    this.temporal = new AudioTemporalFilter(deps.config());
  }

  getState(): AudioServiceState {
    return this.state;
  }
  subscribe(fn: (s: AudioServiceState) => void): () => void {
    this.listeners.add(fn);
    fn(this.state);
    return () => this.listeners.delete(fn);
  }
  private now(): number {
    return (this.deps.now ?? Date.now)();
  }
  private setState(patch: Partial<AudioServiceState>): void {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l(this.state));
  }
  private emitSensor(s: SensorState): void {
    this.deps.onSensorState(s);
  }

  isRunning(): boolean {
    return this.state.status === 'listening';
  }

  /** Begin listening. Resolves when listening (or when startup failed — inspect getState()). */
  async start(): Promise<void> {
    if (this.starting || this.state.status === 'listening') return;
    this.starting = true;
    const token = ++this.token;
    this.temporal.reset();
    this.setState({ ...INITIAL_STATE, status: 'loading-model', message: 'Loading acoustic model...' });
    this.emitSensor({ availability: 'initializing', reason: 'Loading acoustic model', latest: null, confirmed: false });
    const platform = this.deps.platform();
    try {
      // 1) model first — never open the mic if there is nothing to analyse it with
      try {
        await this.deps.classifier.load();
      } catch (e) {
        const err = e instanceof AudioModelError ? e : new AudioModelError('model-invalid', String(e));
        return this.fail(token, err.kind === 'model-missing' ? 'model-missing' : 'model-error', err.message);
      }
      if (token !== this.token) return this.releaseModelIfStale(token);

      // 2) environment checks
      if (!platform.isSecureContext) {
        return this.fail(token, 'insecure-context', 'Microphone access requires HTTPS (or http://localhost). Open the dashboard over HTTPS or localhost.');
      }
      if (!platform.mediaDevices || typeof platform.mediaDevices.getUserMedia !== 'function') {
        return this.fail(token, 'unsupported', 'This browser does not support microphone capture (navigator.mediaDevices.getUserMedia).');
      }

      // 3) microphone permission
      this.setState({ status: 'requesting-permission', message: 'Waiting for microphone permission...' });
      let stream: MediaStream;
      try {
        stream = await platform.mediaDevices.getUserMedia({
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
        });
      } catch (e) {
        const m = mapAudioError(e);
        return this.fail(token, m.failure, m.message);
      }
      if (token !== this.token) {
        stream.getTracks().forEach((t) => t.stop()); // stop() was pressed while the permission prompt was open
        return;
      }
      this.stream = stream;

      // 4) audio graph
      let ctx: AudioContextLike;
      try {
        ctx = platform.createContext();
        this.ctx = ctx;
        if (ctx.state === 'suspended') await ctx.resume();
        const source = ctx.createMediaStreamSource(stream);
        this.source = source;
        const sink = ctx.createGain();
        sink.gain.value = 0; // keep the graph pulled without playing the microphone out of the speakers
        sink.connect(ctx.destination);
        this.sink = sink;

        let usedWorklet = false;
        if (platform.workletUrl && platform.createWorkletNode && ctx.audioWorklet) {
          try {
            await ctx.audioWorklet.addModule(platform.workletUrl);
            const node = platform.createWorkletNode(ctx);
            node.port.onmessage = (e) => this.ingest(e.data, ctx.sampleRate);
            source.connect(node);
            node.connect(sink); // output is silent; connecting keeps the node pulled in every browser
            this.capture = node;
            usedWorklet = true;
          } catch (e) {
            console.warn('[HAADS-AUDIO] AudioWorklet unavailable, falling back to ScriptProcessor:', e);
          }
        }
        if (!usedWorklet) {
          if (!ctx.createScriptProcessor) throw new Error('Neither AudioWorklet nor ScriptProcessor is available');
          const sp = ctx.createScriptProcessor(4096, 1, 1);
          sp.onaudioprocess = (e) => this.ingest(e.inputBuffer.getChannelData(0).slice(), ctx.sampleRate);
          source.connect(sp);
          sp.connect(sink);
          this.capture = sp;
        }
      } catch (e) {
        await this.releaseResources();
        return this.fail(token, 'unknown', `Audio pipeline could not be created: ${e instanceof Error ? e.message : String(e)}`);
      }
      if (token !== this.token) {
        await this.releaseResources();
        return;
      }

      // 5) sizes
      const cfg = this.deps.config();
      const modelRate = this.deps.classifier.getSampleRate();
      const needed = this.deps.classifier.getModelConfig()?.inputType === 'waveform'
        ? (this.deps.classifier.getModelConfig()?.inputShape.reduce((a, b) => a * b, 1) ?? patchSamples(YAMNET_STYLE_PARAMS))
        : patchSamples({ ...YAMNET_STYLE_PARAMS, ...(this.deps.classifier.getModelConfig()?.frontEnd ?? {}) });
      const ratio = ctx.sampleRate / modelRate;
      this.neededNative = Math.ceil(needed * ratio) + Math.ceil(ratio * 20);
      this.hopNative = Math.max(1, Math.round(cfg.hopSec * ctx.sampleRate));
      this.ring = new Float32Array(this.neededNative * 2);
      this.ringPos = 0;
      this.ringFilled = 0;
      this.sinceHop = 0;
      this.inferenceFailures = 0;

      this.setState({ status: 'listening', message: undefined, nativeSampleRate: ctx.sampleRate });
      this.emitSensor({ availability: 'active', latest: null, confirmed: false, progress: { current: 0, required: cfg.confirmK } });
    } finally {
      this.starting = false;
    }
  }

  private async releaseModelIfStale(token: number): Promise<void> {
    if (token !== this.token && this.state.status === 'idle') await this.deps.classifier.dispose();
  }

  private async fail(token: number, failure: AudioFailure, message: string): Promise<void> {
    if (token !== this.token) return;
    await this.releaseResources();
    this.setState({ status: 'error', failure, message });
    this.emitSensor({ availability: failure === 'model-missing' ? 'unavailable' : 'error', reason: message, latest: null, confirmed: false });
  }

  /** Stop listening and release the microphone, audio graph, buffer and model. Idempotent. */
  async stop(): Promise<void> {
    this.token++; // invalidates in-flight start() and in-flight inference results
    await this.releaseResources();
    await this.deps.classifier.dispose();
    this.temporal.reset();
    this.setState({ ...INITIAL_STATE });
    this.emitSensor({ availability: 'unavailable', reason: 'Microphone stopped', latest: null, confirmed: false });
  }

  private async releaseResources(): Promise<void> {
    try {
      if (this.capture && 'port' in this.capture && this.capture.port) {
        this.capture.port.onmessage = null;
        this.capture.port.close?.();
      }
      const sp = this.capture as { onaudioprocess?: unknown } | null;
      if (sp && 'onaudioprocess' in sp) sp.onaudioprocess = null;
      this.capture?.disconnect();
      this.source?.disconnect();
      this.sink?.disconnect();
    } catch {
      /* nodes may already be disconnected */
    }
    this.stream?.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch {
        /* already stopped */
      }
    });
    const ctx = this.ctx;
    this.stream = null;
    this.capture = null;
    this.source = null;
    this.sink = null;
    this.ctx = null;
    this.ring = null;
    this.ringFilled = 0;
    this.busy = false;
    if (ctx) await ctx.close().catch(() => undefined);
  }

  /**
   * Feed captured native-rate samples. Public so tests (and other capture back-ends) can drive the
   * pipeline deterministically; the worklet / script-processor callbacks call this.
   */
  ingest(chunk: Float32Array, nativeRate: number): void {
    const ring = this.ring;
    if (!ring || this.state.status !== 'listening') return;
    for (let i = 0; i < chunk.length; i++) {
      ring[this.ringPos] = chunk[i];
      this.ringPos = (this.ringPos + 1) % ring.length;
    }
    this.ringFilled = Math.min(ring.length, this.ringFilled + chunk.length);
    this.sinceHop += chunk.length;
    if (this.ringFilled >= this.neededNative && this.sinceHop >= this.hopNative) {
      this.sinceHop = 0;
      if (this.busy) {
        this.setState({ windowsDropped: this.state.windowsDropped + 1 });
        return;
      }
      void this.processWindow(nativeRate);
    }
  }

  private lastNative(n: number): Float32Array {
    const ring = this.ring!;
    const out = new Float32Array(n);
    let idx = (this.ringPos - n + ring.length) % ring.length;
    for (let i = 0; i < n; i++) {
      out[i] = ring[idx];
      idx = (idx + 1) % ring.length;
    }
    return out;
  }

  private async processWindow(nativeRate: number): Promise<void> {
    const token = this.token;
    this.busy = true;
    try {
      const cfg = this.deps.config();
      const modelRate = this.deps.classifier.getSampleRate();
      const native = this.lastNative(this.neededNative);
      const resampled = resample(native, nativeRate, modelRate);
      const result = await this.deps.classifier.classifyWindow(resampled, modelRate);
      if (token !== this.token) return; // stopped meanwhile — discard
      this.inferenceFailures = 0;
      const confirmation = this.temporal.push(result.status);
      const timestamp = this.now();
      const sensorResult: SensorResult = {
        source: 'audio',
        label: result.label,
        confidence: result.confidence,
        timestamp,
        status: result.status,
        details: {
          reason: result.reason,
          droneProbability: result.droneProbability,
          top: result.probabilities.slice(0, 3),
          levelDbfs: result.signal?.rmsDbfs ?? null,
          thresholds: { drone: cfg.droneThreshold, uncertain: cfg.uncertainThreshold },
          inferenceMs: result.inferenceMs,
          positivesInWindow: confirmation.positivesInWindow,
        },
      };
      this.setState({
        levelDbfs: result.signal && Number.isFinite(result.signal.rmsDbfs) ? result.signal.rmsDbfs : this.state.levelDbfs,
        windowsProcessed: this.state.windowsProcessed + 1,
        lastInferenceMs: result.inferenceMs || this.state.lastInferenceMs,
        confirmation,
        last: result,
      });
      this.emitSensor({
        availability: 'active',
        latest: sensorResult,
        confirmed: confirmation.confirmed,
        progress: { current: confirmation.positivesInWindow, required: cfg.confirmK },
      });
    } catch (e) {
      if (token !== this.token) return;
      const err = e instanceof AudioModelError ? e : new AudioModelError('inference-failed', String(e));
      this.inferenceFailures += 1;
      if (err.kind === 'model-invalid' || this.inferenceFailures >= MAX_INFERENCE_FAILURES) {
        // The pipeline cannot recover by itself — release the microphone and say so.
        await this.releaseResources();
        this.token++;
        this.setState({ status: 'error', failure: 'model-error', message: err.message });
        this.emitSensor({ availability: 'error', reason: err.message, latest: null, confirmed: false });
      }
    } finally {
      this.busy = false;
    }
  }
}
