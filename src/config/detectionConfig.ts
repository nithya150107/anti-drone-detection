/**
 * detectionConfig.ts — single source of truth for every detection threshold.
 *
 * Nothing in the detection code should hard-code a threshold; read it from here.
 * Defaults are CONSERVATIVE STARTING POINTS, not validated operating points.
 * Pick final values from a precision/recall sweep on labeled data
 * (see training/evaluate_camera.py and training/evaluate_audio.py).
 *
 * Override at build/dev time with Vite env vars (e.g. in .env.local):
 *   VITE_CAM_DRONE_CONF=0.7   VITE_CAM_CONFIRM_FRAMES=4   VITE_AUDIO_DRONE_THRESHOLD=0.8 ...
 * (Only the keys listed in ENV_KEYS below are read.)
 */

export interface CameraDetectionConfig {
  /** Class names in the order of the YOLO model's class channels. Verified from best.onnx metadata. */
  yoloClassNames: string[];
  /** Model input side (square). best.onnx is exported at 640. */
  yoloInputSize: number;
  /** Frame-level POSITIVE if the dedicated drone model score is >= this (0..1). */
  droneConfidence: number;
  /** Scores in [uncertainConfidence, droneConfidence) are reported UNCERTAIN, never positive. */
  uncertainConfidence: number;
  /** A context conflict (e.g. COCO-SSD sees a bird on the same box) cannot demote a score >= this. */
  strongConfidence: number;
  /** IoU used for non-maximum suppression inside the drone detector. */
  nmsIou: number;
  /** Reject boxes smaller / larger than these fractions of the frame area (degenerate detections). */
  minBoxAreaFraction: number;
  maxBoxAreaFraction: number;
  /** Reject boxes with width/height outside [1/maxAspect, maxAspect]. */
  maxAspectRatio: number;
  /** Context-conflict test: COCO box overlap (IoU) and score needed to flag a conflict. */
  contextConflictIou: number;
  contextConflictScore: number;
  /** Positive frames needed (on the same track) before a drone is CONFIRMED. */
  confirmFrames: number;
  /** Max time between two positives for them to count as the same streak (ms). */
  gapResetMs: number;
  /** A confirmed/tracked object with no positive for this long is dropped (ms). */
  releaseMs: number;
  /** Track association: min IoU, or centre distance below this multiple of the larger box side. */
  trackIou: number;
  trackCentreDistance: number;
  /** Minimum gap between the START of two inferences (ms). Inference is also single-flight. */
  inferenceIntervalMs: number;
  /** Consecutive loop errors before the UI shows a warning (loop keeps running regardless). */
  errorWarnAfter: number;
}

export interface AudioDetectionConfig {
  /** Path (relative to site root) of the audio model descriptor JSON. */
  modelConfigUrl: string;
  /** Hop between classification windows (seconds). */
  hopSec: number;
  /** P(drone) >= this AND drone class is the argmax -> window POSITIVE. */
  droneThreshold: number;
  /** P(drone) in [uncertainThreshold, droneThreshold) -> window UNCERTAIN. */
  uncertainThreshold: number;
  /** If the best class probability is below this the prediction is unreliable -> UNCERTAIN. */
  minReliableTopProbability: number;
  /** RMS below this (dBFS) is treated as silence; the model is not run. */
  silenceDbfs: number;
  /** Windows with more than this fraction of clipped samples are rejected as invalid input. */
  maxClipFraction: number;
  /** Confirm when at least confirmK of the last confirmM windows are positive. */
  confirmK: number;
  confirmM: number;
  /** Release confirmation after this many consecutive non-positive windows. */
  releaseWindows: number;
}

export interface FusionConfig {
  /** Raise the alert for a camera-confirmed drone even without acoustic corroboration. */
  alertOnVisualOnly: boolean;
  /** Raise the alert for an audio-confirmed drone with no visual evidence. Off: audio is unvalidated by default. */
  alertOnAcousticOnly: boolean;
  /** A sensor result older than this is treated as stale (-> uncertain, never confirmed) (ms). */
  sensorStaleMs: number;
  /** Fused state must be non-alerting for this long before a new incident can alert again (ms). */
  rearmClearMs: number;
  /** Hard minimum time between two alarm sounds (ms). */
  alertCooldownMs: number;
  /** Audio top non-drone class probability that counts as a *strong* acoustic negative (flags a conflict). */
  strongAudioNegative: number;
  /** Number of recent events kept for the dashboard. */
  recentEventLimit: number;
}

export interface DetectionConfig {
  camera: CameraDetectionConfig;
  audio: AudioDetectionConfig;
  fusion: FusionConfig;
}

export const DEFAULT_DETECTION_CONFIG: DetectionConfig = {
  camera: {
    yoloClassNames: ['quadcopter', 'fixed-wing'],
    yoloInputSize: 640,
    droneConfidence: 0.65,
    uncertainConfidence: 0.35,
    strongConfidence: 0.85,
    nmsIou: 0.45,
    minBoxAreaFraction: 0.0002,
    maxBoxAreaFraction: 0.85,
    maxAspectRatio: 6,
    contextConflictIou: 0.5,
    contextConflictScore: 0.5,
    confirmFrames: 3,
    gapResetMs: 1500,
    releaseMs: 3000,
    trackIou: 0.2,
    trackCentreDistance: 1.5,
    inferenceIntervalMs: 400,
    errorWarnAfter: 3,
  },
  audio: {
    modelConfigUrl: '/models/audio/audio-model.json',
    hopSec: 0.48,
    droneThreshold: 0.7,
    uncertainThreshold: 0.4,
    minReliableTopProbability: 0.4,
    silenceDbfs: -60,
    maxClipFraction: 0.05,
    confirmK: 3,
    confirmM: 4,
    releaseWindows: 4,
  },
  fusion: {
    alertOnVisualOnly: true,
    alertOnAcousticOnly: false,
    sensorStaleMs: 6000,
    rearmClearMs: 8000,
    alertCooldownMs: 15000,
    strongAudioNegative: 0.8,
    recentEventLimit: 12,
  },
};

type EnvMap = Record<string, string | undefined>;

/** Env keys that may override defaults. Every override is range-checked; invalid values are ignored. */
const ENV_KEYS: Array<{
  key: string;
  apply: (c: DetectionConfig, v: number) => void;
  min: number;
  max: number;
  integer?: boolean;
}> = [
  { key: 'VITE_CAM_DRONE_CONF', min: 0.05, max: 0.99, apply: (c, v) => (c.camera.droneConfidence = v) },
  { key: 'VITE_CAM_UNCERTAIN_CONF', min: 0.01, max: 0.98, apply: (c, v) => (c.camera.uncertainConfidence = v) },
  { key: 'VITE_CAM_STRONG_CONF', min: 0.05, max: 1, apply: (c, v) => (c.camera.strongConfidence = v) },
  { key: 'VITE_CAM_CONFIRM_FRAMES', min: 1, max: 30, integer: true, apply: (c, v) => (c.camera.confirmFrames = v) },
  { key: 'VITE_CAM_GAP_RESET_MS', min: 100, max: 60000, apply: (c, v) => (c.camera.gapResetMs = v) },
  { key: 'VITE_CAM_INTERVAL_MS', min: 50, max: 10000, apply: (c, v) => (c.camera.inferenceIntervalMs = v) },
  { key: 'VITE_AUDIO_DRONE_THRESHOLD', min: 0.05, max: 0.99, apply: (c, v) => (c.audio.droneThreshold = v) },
  { key: 'VITE_AUDIO_UNCERTAIN_THRESHOLD', min: 0.01, max: 0.98, apply: (c, v) => (c.audio.uncertainThreshold = v) },
  { key: 'VITE_AUDIO_CONFIRM_K', min: 1, max: 20, integer: true, apply: (c, v) => (c.audio.confirmK = v) },
  { key: 'VITE_AUDIO_CONFIRM_M', min: 1, max: 20, integer: true, apply: (c, v) => (c.audio.confirmM = v) },
  { key: 'VITE_AUDIO_SILENCE_DBFS', min: -120, max: -10, apply: (c, v) => (c.audio.silenceDbfs = v) },
  { key: 'VITE_FUSION_ALERT_COOLDOWN_MS', min: 0, max: 600000, apply: (c, v) => (c.fusion.alertCooldownMs = v) },
];

function cloneDefaults(): DetectionConfig {
  return {
    camera: { ...DEFAULT_DETECTION_CONFIG.camera, yoloClassNames: [...DEFAULT_DETECTION_CONFIG.camera.yoloClassNames] },
    audio: { ...DEFAULT_DETECTION_CONFIG.audio },
    fusion: { ...DEFAULT_DETECTION_CONFIG.fusion },
  };
}

function parseBool(v: string | undefined): boolean | undefined {
  if (v === undefined) return undefined;
  const s = v.trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(s)) return true;
  if (['0', 'false', 'no', 'off'].includes(s)) return false;
  return undefined;
}

/** Validate cross-field invariants. Throws with a readable message if the config is incoherent. */
export function validateDetectionConfig(c: DetectionConfig): DetectionConfig {
  const { camera: cam, audio: au } = c;
  if (!(cam.uncertainConfidence < cam.droneConfidence)) {
    throw new Error(`Invalid camera config: uncertainConfidence (${cam.uncertainConfidence}) must be < droneConfidence (${cam.droneConfidence})`);
  }
  if (cam.strongConfidence < cam.droneConfidence) {
    throw new Error('Invalid camera config: strongConfidence must be >= droneConfidence');
  }
  if (!(au.uncertainThreshold < au.droneThreshold)) {
    throw new Error(`Invalid audio config: uncertainThreshold (${au.uncertainThreshold}) must be < droneThreshold (${au.droneThreshold})`);
  }
  if (au.confirmK > au.confirmM) {
    throw new Error(`Invalid audio config: confirmK (${au.confirmK}) cannot exceed confirmM (${au.confirmM})`);
  }
  return c;
}

/**
 * Build a config from defaults + optional env map + explicit overrides.
 * Invalid env values are ignored (with a console warning) rather than crashing the dashboard;
 * an incoherent *combination* falls back to defaults.
 */
export function buildDetectionConfig(
  env: EnvMap = {},
  overrides: { camera?: Partial<CameraDetectionConfig>; audio?: Partial<AudioDetectionConfig>; fusion?: Partial<FusionConfig> } = {},
): DetectionConfig {
  const cfg = cloneDefaults();
  for (const { key, apply, min, max, integer } of ENV_KEYS) {
    const raw = env[key];
    if (raw === undefined || raw === '') continue;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n))) {
      console.warn(`[HAADS] Ignoring invalid ${key}="${raw}" (expected ${integer ? 'integer ' : ''}number in [${min}, ${max}])`);
      continue;
    }
    apply(cfg, n);
  }
  const visOnly = parseBool(env.VITE_FUSION_ALERT_VISUAL_ONLY);
  if (visOnly !== undefined) cfg.fusion.alertOnVisualOnly = visOnly;
  const acOnly = parseBool(env.VITE_FUSION_ALERT_ACOUSTIC_ONLY);
  if (acOnly !== undefined) cfg.fusion.alertOnAcousticOnly = acOnly;
  if (env.VITE_YOLO_CLASSES) {
    const names = env.VITE_YOLO_CLASSES.split(',').map((s) => s.trim()).filter(Boolean);
    if (names.length > 0) cfg.camera.yoloClassNames = names;
  }
  Object.assign(cfg.camera, overrides.camera ?? {});
  Object.assign(cfg.audio, overrides.audio ?? {});
  Object.assign(cfg.fusion, overrides.fusion ?? {});
  try {
    return validateDetectionConfig(cfg);
  } catch (e) {
    console.warn(`[HAADS] ${(e as Error).message}. Falling back to default detection config.`);
    return cloneDefaults();
  }
}

function readViteEnv(): EnvMap {
  try {
    const meta = import.meta as unknown as { env?: EnvMap };
    return meta.env ?? {};
  } catch {
    return {};
  }
}

let active: DetectionConfig | null = null;

/** The app-wide config (env-aware). Memoised. */
export function getDetectionConfig(): DetectionConfig {
  if (!active) active = buildDetectionConfig(readViteEnv());
  return active;
}

/** Test helper / advanced use: replace the app-wide config. */
export function setDetectionConfig(cfg: DetectionConfig): void {
  active = validateDetectionConfig(cfg);
}
