/**
 * yoloDecode.ts — pure (DOM-free, ONNX-free) post-processing for the Ultralytics YOLOv8 drone model.
 *
 * Model contract (verified from public/models/best.onnx metadata + onnxruntime):
 *   input  "images"  float32 [1, 3, 640, 640], RGB, 0..1, LETTERBOX-resized (gray 114 padding)
 *   output "output0" float32 [1, 4 + nc, 8400]; rows 0..3 = cx, cy, w, h in INPUT pixels,
 *                    rows 4.. = per-class probabilities (already sigmoid'd, no objectness term)
 *   names  {0: 'quadcopter', 1: 'fixed-wing'}
 */

export class YoloOutputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'YoloOutputError';
  }
}

export interface LetterboxInfo {
  /** Resize factor applied to the source image. */
  scale: number;
  /** Padding added on the left/top, in input pixels. */
  padX: number;
  padY: number;
  srcW: number;
  srcH: number;
  inputSize: number;
  /** Size of the resized (un-padded) content inside the input square. */
  contentW: number;
  contentH: number;
}

export function computeLetterbox(srcW: number, srcH: number, inputSize: number): LetterboxInfo {
  if (!(srcW > 0) || !(srcH > 0) || !Number.isFinite(srcW) || !Number.isFinite(srcH)) {
    throw new YoloOutputError(`Invalid source size ${srcW}x${srcH}`);
  }
  const scale = Math.min(inputSize / srcW, inputSize / srcH);
  const contentW = Math.max(1, Math.round(srcW * scale));
  const contentH = Math.max(1, Math.round(srcH * scale));
  const padX = Math.floor((inputSize - contentW) / 2);
  const padY = Math.floor((inputSize - contentH) / 2);
  return { scale, padX, padY, srcW, srcH, inputSize, contentW, contentH };
}

export interface YoloDetection {
  /** Top-left corner and size in SOURCE image pixels. */
  x: number;
  y: number;
  width: number;
  height: number;
  classIndex: number;
  label: string;
  /** Model class probability, 0..1 (unmodified model output). */
  score: number;
}

export interface OutputLayout {
  numAnchors: number;
  channels: number;
  /** true: [1, C, N] (Ultralytics default). false: [1, N, C]. */
  channelsFirst: boolean;
}

/** Validate dims/length against the number of classes. Throws YoloOutputError on any mismatch. */
export function validateYoloOutput(dims: readonly number[], dataLength: number, numClasses: number): OutputLayout {
  if (!Array.isArray(dims) && !(dims as unknown as ArrayLike<number>).length) {
    throw new YoloOutputError('Model output has no shape');
  }
  if (dims.length !== 3 || dims[0] !== 1) {
    throw new YoloOutputError(`Unexpected output shape [${dims.join(', ')}]; expected [1, ${4 + numClasses}, N]`);
  }
  const channels = 4 + numClasses;
  let channelsFirst: boolean;
  let numAnchors: number;
  if (dims[1] === channels) {
    channelsFirst = true;
    numAnchors = dims[2];
  } else if (dims[2] === channels) {
    channelsFirst = false;
    numAnchors = dims[1];
  } else {
    throw new YoloOutputError(
      `Output shape [${dims.join(', ')}] does not match ${numClasses} configured classes ` +
        `(expected ${channels} channels). Wrong model or wrong class list (VITE_YOLO_CLASSES).`,
    );
  }
  if (!Number.isInteger(numAnchors) || numAnchors <= 0) {
    throw new YoloOutputError(`Invalid anchor count ${numAnchors}`);
  }
  if (dataLength !== channels * numAnchors) {
    throw new YoloOutputError(`Output length ${dataLength} != ${channels} x ${numAnchors}`);
  }
  return { numAnchors, channels, channelsFirst };
}

export interface DecodeOptions {
  classNames: string[];
  /** Candidates below this score are discarded before NMS. */
  scoreFloor: number;
  nmsIou: number;
}

/**
 * Decode raw output into source-pixel detections (one class per anchor = argmax), then class-aware NMS.
 * Throws YoloOutputError for malformed tensors (wrong layout, NaN, scores outside [0, 1]).
 */
export function decodeYolo(
  data: ArrayLike<number>,
  dims: readonly number[],
  lb: LetterboxInfo,
  opts: DecodeOptions,
): YoloDetection[] {
  const nc = opts.classNames.length;
  const { numAnchors, channelsFirst, channels } = validateYoloOutput(dims, data.length, nc);
  const at = (c: number, a: number): number => (channelsFirst ? data[c * numAnchors + a] : data[a * channels + c]);

  const out: YoloDetection[] = [];
  for (let a = 0; a < numAnchors; a++) {
    let best = -Infinity;
    let bestIdx = 0;
    for (let k = 0; k < nc; k++) {
      const s = at(4 + k, a);
      if (!Number.isFinite(s)) throw new YoloOutputError('Model output contains NaN/Infinity scores');
      if (s > 1.0001 || s < -0.0001) {
        throw new YoloOutputError(
          `Class score ${s.toFixed(3)} is outside [0, 1]: output is not post-sigmoid probabilities ` +
            '(raw logits or end-to-end NMS export?). Re-export with convert_drone_model.py.',
        );
      }
      if (s > best) {
        best = s;
        bestIdx = k;
      }
    }
    if (best < opts.scoreFloor) continue;

    const cx = at(0, a);
    const cy = at(1, a);
    const w = at(2, a);
    const h = at(3, a);
    if (![cx, cy, w, h].every(Number.isFinite)) throw new YoloOutputError('Model output contains NaN/Infinity box values');
    if (w <= 0 || h <= 0) continue;

    // Undo letterbox: subtract padding, divide by scale, clamp to the source frame.
    let x1 = (cx - w / 2 - lb.padX) / lb.scale;
    let y1 = (cy - h / 2 - lb.padY) / lb.scale;
    let x2 = (cx + w / 2 - lb.padX) / lb.scale;
    let y2 = (cy + h / 2 - lb.padY) / lb.scale;
    x1 = Math.min(Math.max(x1, 0), lb.srcW);
    y1 = Math.min(Math.max(y1, 0), lb.srcH);
    x2 = Math.min(Math.max(x2, 0), lb.srcW);
    y2 = Math.min(Math.max(y2, 0), lb.srcH);
    if (x2 - x1 < 1 || y2 - y1 < 1) continue;

    out.push({
      x: x1,
      y: y1,
      width: x2 - x1,
      height: y2 - y1,
      classIndex: bestIdx,
      label: opts.classNames[bestIdx],
      score: best,
    });
  }
  return nms(out, opts.nmsIou, true);
}

export function iou(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.width, b.x + b.width);
  const y2 = Math.min(a.y + a.height, b.y + b.height);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  if (inter <= 0) return 0;
  const union = a.width * a.height + b.width * b.height - inter;
  return union > 0 ? inter / union : 0;
}

/** Greedy NMS, highest score first. classAware: only suppress boxes of the same class. */
export function nms(dets: YoloDetection[], iouThreshold: number, classAware: boolean): YoloDetection[] {
  const sorted = [...dets].sort((a, b) => b.score - a.score);
  const kept: YoloDetection[] = [];
  for (const d of sorted) {
    let keep = true;
    for (const k of kept) {
      if (classAware && k.classIndex !== d.classIndex) continue;
      if (iou(d, k) > iouThreshold) {
        keep = false;
        break;
      }
    }
    if (keep) kept.push(d);
  }
  return kept;
}

export interface GeometryLimits {
  minBoxAreaFraction: number;
  maxBoxAreaFraction: number;
  maxAspectRatio: number;
}

/** Drop degenerate boxes (specks, full-frame boxes, extreme slivers). */
export function filterByGeometry(dets: YoloDetection[], frameW: number, frameH: number, g: GeometryLimits): YoloDetection[] {
  const frameArea = frameW * frameH;
  return dets.filter((d) => {
    const areaFrac = (d.width * d.height) / frameArea;
    if (areaFrac < g.minBoxAreaFraction || areaFrac > g.maxBoxAreaFraction) return false;
    const aspect = d.width / d.height;
    return aspect <= g.maxAspectRatio && aspect >= 1 / g.maxAspectRatio;
  });
}

// ── Frame-level decision (single frame, before temporal confirmation) ────────

export interface ContextObject {
  /** COCO-SSD class name. COCO has NO drone class; these are never evidence FOR a drone. */
  className: string;
  score: number; // 0..1
  x: number;
  y: number;
  width: number;
  height: number;
}

export type FrameStatus = 'positive' | 'uncertain' | 'negative';

export interface FrameDecisionConfig {
  droneConfidence: number;
  uncertainConfidence: number;
  strongConfidence: number;
  contextConflictIou: number;
  contextConflictScore: number;
}

export interface FrameDecision {
  status: FrameStatus;
  /** The drone-model detection the decision is about (highest score), or null. */
  best: YoloDetection | null;
  reasons: string[];
  /** Context object that overlaps the drone box and argues against it, if any. */
  conflict: ContextObject | null;
}

/**
 * Decide one frame from DEDICATED-drone-model detections only.
 * Context objects (COCO-SSD) can only DEMOTE a positive to uncertain; they can never create a drone.
 * Shape/brightness/MobileNet heuristics are intentionally absent.
 */
export function decideFrame(
  detections: YoloDetection[],
  context: ContextObject[],
  cfg: FrameDecisionConfig,
): FrameDecision {
  const best = detections.reduce<YoloDetection | null>((m, d) => (m === null || d.score > m.score ? d : m), null);
  if (!best || best.score < cfg.uncertainConfidence) {
    return { status: 'negative', best: null, reasons: ['No detection from the dedicated drone model above the uncertain floor'], conflict: null };
  }
  const pct = (best.score * 100).toFixed(1);
  if (best.score < cfg.droneConfidence) {
    return {
      status: 'uncertain',
      best,
      reasons: [`Drone model score ${pct}% is below the confirm threshold ${(cfg.droneConfidence * 100).toFixed(0)}%`],
      conflict: null,
    };
  }
  // Score passes the threshold. Look for a context object that claims the same region.
  const conflict =
    context
      .filter((c) => c.score >= cfg.contextConflictScore && iou(best, c) >= cfg.contextConflictIou)
      .sort((a, b) => b.score - a.score)[0] ?? null;
  if (conflict && best.score < cfg.strongConfidence) {
    return {
      status: 'uncertain',
      best,
      reasons: [
        `Drone model ${pct}% but COCO-SSD labels the same region "${conflict.className}" (${(conflict.score * 100).toFixed(0)}%) ` +
          `and the drone score is below the override level ${(cfg.strongConfidence * 100).toFixed(0)}%`,
      ],
      conflict,
    };
  }
  return {
    status: 'positive',
    best,
    reasons: [
      `Dedicated drone model: ${best.label} ${pct}% (threshold ${(cfg.droneConfidence * 100).toFixed(0)}%)` +
        (conflict ? ` — overrides context label "${conflict.className}" because score >= ${(cfg.strongConfidence * 100).toFixed(0)}%` : ''),
    ],
    conflict,
  };
}
