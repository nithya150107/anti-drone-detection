/**
 * Shared detection types used by the camera pipeline, audio pipeline and the fusion layer.
 * (The pre-existing dashboard types live in ./haads.ts and are unchanged.)
 */

export type SensorSource = 'camera' | 'audio' | 'fused';

/**
 * positive  — the sensor's model produced a drone-positive window/frame that passed its threshold.
 * negative  — the sensor ran and found no drone evidence.
 * uncertain — the sensor ran but the evidence is below threshold, conflicting, or the input was unreliable.
 *
 * A sensor that is not running does NOT produce a result with status "negative";
 * it is reported through SensorAvailability instead.
 */
export type SensorStatus = 'positive' | 'negative' | 'uncertain';

export type SensorAvailability = 'unavailable' | 'initializing' | 'active' | 'error';

export interface SensorResult {
  source: SensorSource;
  /** Predicted class label as produced by the model (or a fixed token such as "silence"). */
  label: string;
  /**
   * Confidence in [0, 1] of `label`, taken directly from model output.
   * null when no model inference produced it (e.g. silence gate, invalid input, fused result).
   */
  confidence: number | null;
  /** Epoch milliseconds when the observation was made. */
  timestamp: number;
  status: SensorStatus;
  /** Model / inference details (thresholds used, boxes, probabilities, reasons...). */
  details: Record<string, unknown>;
}

/** Live state of one sensor as seen by the fusion layer. */
export interface SensorState {
  availability: SensorAvailability;
  /** Human-readable reason when availability is 'unavailable' or 'error'. */
  reason?: string;
  /** Most recent per-frame / per-window result, if any. */
  latest: SensorResult | null;
  /** True once the sensor's own temporal confirmation rule is satisfied. */
  confirmed: boolean;
  /** Progress toward confirmation, for display (e.g. 2 of 3 frames). */
  progress?: { current: number; required: number };
}

export const EMPTY_SENSOR_STATE: SensorState = {
  availability: 'unavailable',
  reason: 'Not started',
  latest: null,
  confirmed: false,
};

/** How one sensor looks to the fusion policy after staleness handling. */
export type Evidence = 'confirmed' | 'pending' | 'uncertain' | 'negative' | 'unavailable';

export type FusionLevel =
  | 'CONFIRMED_MULTI' // camera confirmed + audio confirmed
  | 'CONFIRMED_VISUAL' // camera confirmed, no acoustic corroboration
  | 'CONFIRMED_ACOUSTIC' // audio confirmed, no visual evidence, and acoustic-only alerts are enabled
  | 'PROBABLE' // audio confirmed + camera positive but not yet temporally confirmed
  | 'POSSIBLE_ACOUSTIC' // audio confirmed, camera negative/uncertain/unavailable
  | 'POSSIBLE_VISUAL' // camera positive frame(s) not yet confirmed, no acoustic support
  | 'UNCERTAIN' // low-confidence or conflicting evidence only
  | 'CLEAR' // at least one sensor active, none reports drone evidence
  | 'NO_SENSORS'; // nothing is running

export type DetectionSourceLabel = 'visual' | 'acoustic' | 'both' | 'none';

export interface FusedState {
  level: FusionLevel;
  /** True when the alert policy says the operator alarm should be raised for this state. */
  alert: boolean;
  source: DetectionSourceLabel;
  headline: string;
  /** Plain-language explanation of why the policy chose this level (shown in the dashboard). */
  reasons: string[];
  camera: { availability: SensorAvailability; evidence: Evidence; result: SensorResult | null };
  audio: { availability: SensorAvailability; evidence: Evidence; result: SensorResult | null };
  /** True when sensors disagree in a way the operator should know about. */
  conflict: boolean;
  /** Fused result in the shared SensorResult shape. confidence is always null: it is not calibrated. */
  result: SensorResult;
  timestamp: number;
}

export interface DetectionEvent {
  id: number;
  timestamp: number;
  level: FusionLevel;
  source: DetectionSourceLabel;
  headline: string;
  alerted: boolean;
  cameraLabel?: string;
  cameraConfidence?: number | null;
  audioLabel?: string;
  audioConfidence?: number | null;
}
