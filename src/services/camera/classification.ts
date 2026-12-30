/**
 * classification.ts — pure (no TF.js / ONNX / DOM) frame classification logic.
 *
 * Separation of concerns (this is the fix for the "ordinary objects flagged as drones" problem):
 *   1. General object detection (COCO-SSD)  -> CONTEXT only. COCO has no drone class, so it can never create a drone.
 *   2. Dedicated drone model (YOLOv8)       -> the ONLY source of drone evidence.
 *   3. Confirmed drone threat               -> dedicated-model positive frames confirmed over time (temporalConfirmer).
 *   4. Unknown / uncertain                  -> explicit state; never silently mapped to "safe".
 */

import type { DroneDetectionBox } from '../droneYoloService';
import { decideFrame, type ContextObject, type FrameDecisionConfig, type FrameStatus, type YoloDetection } from './yoloDecode';
import type { ConfirmationState } from './temporalConfirmer';

export type ObjectCategory =
  | 'DRONE'
  | 'BIRD'
  | 'PERSON'
  | 'VEHICLE'
  | 'AIRCRAFT'
  | 'ANIMAL'
  | 'INDOOR'
  | 'OBJECT'
  | 'UNKNOWN';

export type Verdict =
  | 'DRONE DETECTED' // confirmed: dedicated model positive across the confirmation window (or a single still image above threshold)
  | 'DRONE CANDIDATE' // positive frame, awaiting temporal confirmation
  | 'UNCERTAIN' // below threshold or conflicting context
  | 'NO DRONE DETECTED' // the drone model found nothing above the uncertain floor
  | 'DETECTOR UNAVAILABLE'; // the drone model is missing / failed — this is NOT "safe"

export type ConfidenceSource = 'drone-model' | 'context-model' | 'none';

export interface ClassificationResult {
  verdict: Verdict;
  frameStatus: FrameStatus | 'unavailable';
  subClass: string;
  /** Percent 0-100. Meaning given by confidenceSource. */
  confidence: number;
  confidenceSource: ConfidenceSource;
  latencyMs: number;
  rawLabels: Array<{ className: string; probability: number }>;
  category: ObjectCategory;
  method: string;
  boundingBoxes?: DroneDetectionBox[];
  reasons: string[];
  error?: string;
  confirmation?: { confirmed: boolean; hits: number; required: number; trackId: number | null };
  timestamp: number;
}

// ─── COCO-SSD class mappings (context only) ──────────────────────────────────

// Category + readable label for COCO objects. Context only: COCO has no drone class.
export const COCO_CLASS_MAP: Record<string, { category: ObjectCategory; label: string }> = {
  // People
  person:           { category: 'PERSON',  label: 'Human Individual — Civilian / Personnel' },
  // Vehicles
  car:              { category: 'VEHICLE', label: 'Civilian Automobile' },
  truck:            { category: 'VEHICLE', label: 'Commercial Truck' },
  bus:              { category: 'VEHICLE', label: 'Passenger Bus' },
  motorcycle:       { category: 'VEHICLE', label: 'Motorcycle' },
  bicycle:          { category: 'VEHICLE', label: 'Bicycle' },
  boat:             { category: 'VEHICLE', label: 'Watercraft' },
  train:            { category: 'VEHICLE', label: 'Rail Vehicle' },
  // Animals
  bird:             { category: 'BIRD',    label: 'Avian Species — Bio-Signature Confirmed' },
  cat:              { category: 'ANIMAL',  label: 'Domestic Cat' },
  dog:              { category: 'ANIMAL',  label: 'Domestic Dog' },
  horse:            { category: 'ANIMAL',  label: 'Horse' },
  sheep:            { category: 'ANIMAL',  label: 'Sheep' },
  cow:              { category: 'ANIMAL',  label: 'Bovine / Cattle' },
  elephant:         { category: 'ANIMAL',  label: 'Elephant' },
  bear:             { category: 'ANIMAL',  label: 'Bear' },
  zebra:            { category: 'ANIMAL',  label: 'Zebra' },
  giraffe:          { category: 'ANIMAL',  label: 'Giraffe' },
  // Indoor objects
  chair:            { category: 'INDOOR',  label: 'Chair — Indoor Object' },
  couch:            { category: 'INDOOR',  label: 'Sofa / Couch — Indoor Object' },
  'potted plant':   { category: 'INDOOR',  label: 'Potted Plant' },
  bed:              { category: 'INDOOR',  label: 'Bed — Indoor Object' },
  'dining table':   { category: 'INDOOR',  label: 'Dining Table' },
  toilet:           { category: 'INDOOR',  label: 'Toilet — Indoor Fixture' },
  tv:               { category: 'INDOOR',  label: 'Television / Display' },
  laptop:           { category: 'INDOOR',  label: 'Laptop Computer' },
  mouse:            { category: 'INDOOR',  label: 'Computer Mouse' },
  remote:           { category: 'INDOOR',  label: 'Remote Control — Indoor Object' },
  keyboard:         { category: 'INDOOR',  label: 'Keyboard' },
  'cell phone':     { category: 'INDOOR',  label: 'Mobile Phone' },
  microwave:        { category: 'INDOOR',  label: 'Microwave Oven' },
  oven:             { category: 'INDOOR',  label: 'Oven' },
  toaster:          { category: 'INDOOR',  label: 'Toaster' },
  sink:             { category: 'INDOOR',  label: 'Sink — Indoor Fixture' },
  refrigerator:     { category: 'INDOOR',  label: 'Refrigerator' },
  book:             { category: 'INDOOR',  label: 'Book' },
  clock:            { category: 'INDOOR',  label: 'Clock' },
  vase:             { category: 'INDOOR',  label: 'Vase' },
  scissors:         { category: 'INDOOR',  label: 'Scissors' },
  'teddy bear':     { category: 'INDOOR',  label: 'Toy' },
  'hair drier':     { category: 'INDOOR',  label: 'Hair Dryer' },
  toothbrush:       { category: 'INDOOR',  label: 'Toothbrush' },
  // Outdoor objects
  'sports ball':    { category: 'OBJECT',  label: 'Sports Ball' },
  'baseball bat':   { category: 'OBJECT',  label: 'Baseball Bat' },
  'baseball glove': { category: 'OBJECT',  label: 'Baseball Glove' },
  skateboard:       { category: 'OBJECT',  label: 'Skateboard' },
  surfboard:        { category: 'OBJECT',  label: 'Surfboard' },
  'tennis racket':  { category: 'OBJECT',  label: 'Tennis Racket' },
  bottle:           { category: 'OBJECT',  label: 'Bottle' },
  'wine glass':     { category: 'OBJECT',  label: 'Wine Glass' },
  cup:              { category: 'OBJECT',  label: 'Cup / Mug' },
  fork:             { category: 'OBJECT',  label: 'Fork' },
  knife:            { category: 'OBJECT',  label: 'Knife' },
  spoon:            { category: 'OBJECT',  label: 'Spoon' },
  bowl:             { category: 'OBJECT',  label: 'Bowl' },
  banana:           { category: 'OBJECT',  label: 'Banana — Food' },
  apple:            { category: 'OBJECT',  label: 'Apple — Food' },
  sandwich:         { category: 'OBJECT',  label: 'Sandwich — Food' },
  orange:           { category: 'OBJECT',  label: 'Orange — Food' },
  broccoli:         { category: 'OBJECT',  label: 'Broccoli — Food' },
  carrot:           { category: 'OBJECT',  label: 'Carrot — Food' },
  'hot dog':        { category: 'OBJECT',  label: 'Hot Dog — Food' },
  pizza:            { category: 'OBJECT',  label: 'Pizza — Food' },
  donut:            { category: 'OBJECT',  label: 'Donut — Food' },
  cake:             { category: 'OBJECT',  label: 'Cake — Food' },
  backpack:         { category: 'OBJECT',  label: 'Backpack' },
  umbrella:         { category: 'OBJECT',  label: 'Umbrella' },
  handbag:          { category: 'OBJECT',  label: 'Handbag' },
  tie:              { category: 'OBJECT',  label: 'Tie' },
  suitcase:         { category: 'OBJECT',  label: 'Suitcase' },
  frisbee:          { category: 'OBJECT',  label: 'Frisbee' },
  skis:             { category: 'OBJECT',  label: 'Skis' },
  snowboard:        { category: 'OBJECT',  label: 'Snowboard' },
  'fire hydrant':   { category: 'OBJECT',  label: 'Fire Hydrant' },
  'stop sign':      { category: 'OBJECT',  label: 'Stop Sign' },
  'parking meter':  { category: 'OBJECT',  label: 'Parking Meter' },
  bench:            { category: 'OBJECT',  label: 'Bench' },
  'traffic light':  { category: 'OBJECT',  label: 'Traffic Light' },
};

export interface BuildInput {
  detectorStatus: 'ok' | 'model-unavailable' | 'error';
  detectorError?: string;
  detections: YoloDetection[];
  boxes: DroneDetectionBox[];
  context: ContextObject[];
  /** Optional informational MobileNet labels (still images only). Never used for the decision. */
  informational?: Array<{ className: string; probability: number }>;
  latencyMs: number;
  now: number;
}

const pct = (v: number): number => parseFloat((v * 100).toFixed(1));

function bestContext(context: ContextObject[]): ContextObject | null {
  return context.reduce<ContextObject | null>((m, c) => (m === null || c.score > m.score ? c : m), null);
}

/** Build the per-FRAME classification (pre-confirmation). */
export function buildFrameClassification(input: BuildInput, cfg: FrameDecisionConfig): ClassificationResult {
  const { context, boxes, now } = input;
  const ctxSorted = [...context].sort((a, b) => b.score - a.score);
  const ctxLabels = ctxSorted.slice(0, 6).map((c) => ({ className: `${c.className} (context)`, probability: pct(c.score) }));
  const info = input.informational ?? [];

  if (input.detectorStatus !== 'ok') {
    return {
      verdict: 'DETECTOR UNAVAILABLE',
      frameStatus: 'unavailable',
      subClass: 'Drone detector is not running — no drone assessment possible',
      confidence: 0,
      confidenceSource: 'none',
      latencyMs: input.latencyMs,
      rawLabels: [...ctxLabels, ...info],
      category: 'UNKNOWN',
      method: 'Dedicated drone model unavailable',
      reasons: [input.detectorError ?? 'Drone model could not be loaded'],
      error: input.detectorError,
      timestamp: now,
    };
  }

  const decision = decideFrame(input.detections, context, cfg);
  const droneLabels = boxes.map((b) => ({ className: `${b.label} (drone model)`, probability: b.confidence }));
  const rawLabels = [...droneLabels, ...ctxLabels, ...info];

  if (decision.status === 'positive' && decision.best) {
    return {
      verdict: 'DRONE CANDIDATE',
      frameStatus: 'positive',
      subClass:
        decision.best.label === 'quadcopter'
          ? 'Quadcopter / multi-rotor — drone model positive'
          : `${decision.best.label} — drone model positive`,
      confidence: pct(decision.best.score),
      confidenceSource: 'drone-model',
      latencyMs: input.latencyMs,
      rawLabels,
      category: 'DRONE',
      method: `YOLOv8 drone model: ${decision.best.label} ${pct(decision.best.score)}%`,
      boundingBoxes: boxes,
      reasons: decision.reasons,
      timestamp: now,
    };
  }

  if (decision.status === 'uncertain' && decision.best) {
    return {
      verdict: 'UNCERTAIN',
      frameStatus: 'uncertain',
      subClass: decision.conflict
        ? `Possible aerial object — context says "${decision.conflict.className}"`
        : 'Possible aerial object — below confirmation threshold',
      confidence: pct(decision.best.score),
      confidenceSource: 'drone-model',
      latencyMs: input.latencyMs,
      rawLabels,
      category: 'UNKNOWN',
      method: `YOLOv8 drone model: ${decision.best.label} ${pct(decision.best.score)}% (unconfirmed)`,
      boundingBoxes: boxes,
      reasons: decision.reasons,
      timestamp: now,
    };
  }

  // Negative: the drone model has no evidence. Describe the scene with context labels only.
  const top = bestContext(context);
  const mapping = top ? COCO_CLASS_MAP[top.className] : undefined;
  return {
    verdict: 'NO DRONE DETECTED',
    frameStatus: 'negative',
    subClass: mapping ? mapping.label : top ? `${top.className} (context object)` : 'No objects of interest identified',
    confidence: top ? pct(top.score) : 0,
    confidenceSource: top ? 'context-model' : 'none',
    latencyMs: input.latencyMs,
    rawLabels,
    category: mapping ? mapping.category : 'UNKNOWN',
    method: top
      ? `Drone model: no detection. Context (COCO-SSD): ${top.className} ${pct(top.score)}%`
      : 'Drone model: no detection above the uncertain floor',
    reasons: decision.reasons,
    timestamp: now,
  };
}

/** Merge temporal confirmation into a per-frame result (webcam path). */
export function applyConfirmation(result: ClassificationResult, state: ConfirmationState): ClassificationResult {
  const primary = state.primary;
  const confirmation = {
    confirmed: state.confirmed,
    hits: state.progress.current,
    required: state.progress.required,
    trackId: primary?.id ?? null,
  };
  if (state.confirmed) {
    // A confirmed track stays "DRONE DETECTED" even for a frame or two where the model dips,
    // until the track is released by the confirmer (releaseMs without a positive).
    return {
      ...result,
      verdict: 'DRONE DETECTED',
      category: 'DRONE',
      subClass: result.frameStatus === 'positive' ? result.subClass : `Confirmed track #${primary?.id ?? '?'} (current frame below threshold)`,
      method: `Confirmed: ${confirmation.required} positive frames — ${result.method}`,
      confirmation,
    };
  }
  if (result.verdict === 'DRONE CANDIDATE') {
    return {
      ...result,
      subClass: `${result.subClass} — confirming ${confirmation.hits}/${confirmation.required}`,
      confirmation,
    };
  }
  return { ...result, confirmation };
}

/** Still-image path: there is no temporal context, so a single above-threshold detection is reported as such. */
export function finalizeStill(result: ClassificationResult): ClassificationResult {
  if (result.verdict !== 'DRONE CANDIDATE') return result;
  return {
    ...result,
    verdict: 'DRONE DETECTED',
    method: `Single image (no temporal confirmation) — ${result.method}`,
  };
}
