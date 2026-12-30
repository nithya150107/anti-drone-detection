import { getDetectionConfig, type CameraDetectionConfig } from '../config/detectionConfig';
import { loadOrtSession, type LoadedOrtSession, ModelLoadError } from './ortRuntime';
import {
  computeLetterbox,
  decodeYolo,
  filterByGeometry,
  type LetterboxInfo,
  type YoloDetection,
  YoloOutputError,
} from './camera/yoloDecode';

/** Box shown in the UI. `confidence` is PERCENT (0-100) for backwards compatibility; `score` is 0-1. */
export interface DroneDetectionBox {
  x: number; // top-left X, source-frame pixels
  y: number; // top-left Y, source-frame pixels
  width: number;
  height: number;
  label: string; // class name straight from the model's class list (e.g. 'quadcopter', 'fixed-wing')
  confidence: number; // 0 to 100
  score: number; // 0 to 1, unmodified model output
}

export type DroneDetectorStatus = 'ok' | 'model-unavailable' | 'error' | 'busy';

export interface DroneDetectionOutput {
  status: DroneDetectorStatus;
  error?: string;
  /** Detections at or above the *uncertain* floor (after NMS + geometry filtering). Not all are threats. */
  boxes: DroneDetectionBox[];
  bestBox: DroneDetectionBox | null;
  latencyMs: number;
  frameWidth: number;
  frameHeight: number;
  /** @deprecated kept for older callers: true when any box >= the drone confidence threshold exists. */
  detected: boolean;
}

export type FrameSource = HTMLImageElement | HTMLVideoElement | HTMLCanvasElement;

export interface DetectorDeps {
  loadSession: () => Promise<LoadedOrtSession>;
  config: () => CameraDetectionConfig;
}

const toBox = (d: YoloDetection): DroneDetectionBox => ({
  x: d.x,
  y: d.y,
  width: d.width,
  height: d.height,
  label: d.label,
  score: d.score,
  confidence: parseFloat((d.score * 100).toFixed(1)),
});

const emptyOutput = (status: DroneDetectorStatus, error: string | undefined, w = 0, h = 0, latencyMs = 0): DroneDetectionOutput => ({
  status,
  error,
  boxes: [],
  bestBox: null,
  latencyMs,
  frameWidth: w,
  frameHeight: h,
  detected: false,
});

/**
 * Dedicated YOLOv8 drone detector. Session loading is memoised (one in-flight load; a failure is
 * remembered and NOT retried every frame — call reset() / loadModel(true) to retry).
 */
export class DroneYoloDetector {
  private deps: DetectorDeps;
  private loaded: LoadedOrtSession | null = null;
  private loading: Promise<LoadedOrtSession | null> | null = null;
  private loadError: string | null = null;
  private busy = false;
  private inputBuffer: Float32Array | null = null;
  private scratch: HTMLCanvasElement | null = null;

  constructor(deps: DetectorDeps) {
    this.deps = deps;
  }

  isLoaded(): boolean {
    return this.loaded !== null;
  }
  getError(): string | null {
    return this.loadError;
  }

  reset(): void {
    this.loadError = null;
    this.loading = null;
  }

  async load(force = false): Promise<LoadedOrtSession | null> {
    if (this.loaded) return this.loaded;
    if (force) this.reset();
    if (this.loadError) return null;
    if (!this.loading) {
      this.loading = this.deps
        .loadSession()
        .then((s) => {
          this.loaded = s;
          return s;
        })
        .catch((e: unknown) => {
          this.loadError = e instanceof Error ? e.message : String(e);
          this.loading = null;
          return null;
        });
    }
    return this.loading;
  }

  /**
   * Run the model on an already-letterboxed NCHW float32 tensor. Exposed for tests and for
   * callers that do their own preprocessing. Never throws: failures are reported in `status`.
   */
  async detectFromInput(input: Float32Array, lb: LetterboxInfo): Promise<DroneDetectionOutput> {
    const t0 = performance.now();
    const cfg = this.deps.config();
    const loaded = await this.load();
    if (!loaded) return emptyOutput('model-unavailable', this.loadError ?? 'Drone model could not be loaded', lb.srcW, lb.srcH);
    const size = cfg.yoloInputSize;
    if (input.length !== 3 * size * size) {
      return emptyOutput('error', `Input tensor has ${input.length} values, expected ${3 * size * size}`, lb.srcW, lb.srcH);
    }
    try {
      const { session, createTensor } = loaded;
      const inputName = session.inputNames[0];
      const outputName = session.outputNames[0];
      if (!inputName || !outputName) throw new YoloOutputError('Model exposes no input/output names');
      const results = await session.run({ [inputName]: createTensor(input, [1, 3, size, size]) });
      const out = results[outputName];
      if (!out || !out.data) throw new YoloOutputError(`Model did not return output "${outputName}"`);
      const dets = decodeYolo(out.data as ArrayLike<number>, out.dims, lb, {
        classNames: cfg.yoloClassNames,
        scoreFloor: cfg.uncertainConfidence,
        nmsIou: cfg.nmsIou,
      });
      const filtered = filterByGeometry(dets, lb.srcW, lb.srcH, cfg);
      const boxes = filtered.map(toBox);
      const latencyMs = parseFloat((performance.now() - t0).toFixed(1));
      return {
        status: 'ok',
        boxes,
        bestBox: boxes[0] ?? null,
        latencyMs,
        frameWidth: lb.srcW,
        frameHeight: lb.srcH,
        detected: boxes.some((b) => b.score >= cfg.droneConfidence),
      };
    } catch (e) {
      return emptyOutput('error', e instanceof Error ? e.message : String(e), lb.srcW, lb.srcH);
    }
  }

  /** Letterbox a frame into the reusable NCHW buffer (gray 114 padding, RGB, 0..1). */
  private preprocess(source: FrameSource, size: number): { input: Float32Array; lb: LetterboxInfo } {
    const srcW =
      source instanceof HTMLVideoElement ? source.videoWidth : source instanceof HTMLImageElement ? source.naturalWidth : source.width;
    const srcH =
      source instanceof HTMLVideoElement ? source.videoHeight : source instanceof HTMLImageElement ? source.naturalHeight : source.height;
    const lb = computeLetterbox(srcW, srcH, size); // throws on 0x0 frames (camera not ready)

    if (!this.scratch) {
      this.scratch = document.createElement('canvas');
    }
    const canvas = this.scratch;
    if (canvas.width !== size) canvas.width = size;
    if (canvas.height !== size) canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('2D canvas context unavailable');
    ctx.fillStyle = 'rgb(114,114,114)';
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(source, 0, 0, srcW, srcH, lb.padX, lb.padY, lb.contentW, lb.contentH);
    const { data } = ctx.getImageData(0, 0, size, size);

    const plane = size * size;
    if (!this.inputBuffer || this.inputBuffer.length !== 3 * plane) this.inputBuffer = new Float32Array(3 * plane);
    const f = this.inputBuffer;
    for (let i = 0; i < plane; i++) {
      f[i] = data[i * 4] / 255;
      f[plane + i] = data[i * 4 + 1] / 255;
      f[2 * plane + i] = data[i * 4 + 2] / 255;
    }
    return { input: f, lb };
  }

  /** Run detection on an image / video / canvas. Single-flight: overlapping calls return status 'busy'. */
  async detect(source: FrameSource): Promise<DroneDetectionOutput> {
    if (this.busy) return emptyOutput('busy', 'Previous inference still running');
    this.busy = true;
    try {
      const size = this.deps.config().yoloInputSize;
      let prepared: { input: Float32Array; lb: LetterboxInfo };
      try {
        prepared = this.preprocess(source, size);
      } catch (e) {
        return emptyOutput('error', `Frame preprocessing failed: ${e instanceof Error ? e.message : String(e)}`);
      }
      return await this.detectFromInput(prepared.input, prepared.lb);
    } finally {
      this.busy = false;
    }
  }
}

// ── App-wide singleton + backwards-compatible function exports ───────────────

export const MODEL_URL = '/models/best.onnx';

export const droneDetector = new DroneYoloDetector({
  loadSession: () => loadOrtSession(MODEL_URL),
  config: () => getDetectionConfig().camera,
});

export const isYoloLoaded = (): boolean => droneDetector.isLoaded();
export const getYoloError = (): string | null => droneDetector.getError();

export const loadDroneModel = async (onProgress?: (msg: string) => void, force = false) => {
  onProgress?.('Loading YOLOv8 drone detector (~12 MB)...');
  const s = await droneDetector.load(force);
  if (s) onProgress?.('YOLOv8 drone detector ready');
  else onProgress?.(`Drone detector unavailable: ${droneDetector.getError()}`);
  return s;
};

/**
 * Run the dedicated drone model on a frame. The threshold is NOT a parameter any more:
 * it comes from detectionConfig (camera.droneConfidence / uncertainConfidence).
 */
export const detectDronesYolo = (source: FrameSource): Promise<DroneDetectionOutput> => droneDetector.detect(source);

export { ModelLoadError };
