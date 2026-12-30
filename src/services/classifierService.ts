/**
 * classifierService.ts — scene classifier used by the dashboard.
 *
 * Pipeline (see camera/classification.ts for the decision logic):
 *   Layer A  Dedicated YOLOv8 drone model     -> the ONLY source of drone evidence
 *   Layer B  COCO-SSD (80 classes)            -> context labels; can demote a drone candidate, never create one
 *   Layer C  MobileNetV2 (still images only)  -> informational labels; never used in the decision
 *
 * REMOVED from the decision path (root causes of false positives, see docs/AUDIT.md):
 *   - COCO 'airplane' / 'kite' / 'remote_control' treated as drone classes
 *   - handcrafted "shape analysis" (sky colour, symmetry, bright corners, X-arm streaks)
 *   - MobileNet keyword scoring ('helicopter', 'aircraft', 'missile', 'parachute', ...)
 *   - "combined evidence >= 12" -> DRONE DETECTED at a fixed 65% confidence
 *   - a 0.15 YOLO threshold
 *
 * Models are loaded lazily; a failed COCO/MobileNet load only removes context labels.
 * A failed drone-model load yields verdict 'DETECTOR UNAVAILABLE' (never "safe").
 */

import * as cocoSsd from '@tensorflow-models/coco-ssd';
import { getDetectionConfig } from '../config/detectionConfig';
import { detectDronesYolo, loadDroneModel, getYoloError, type DroneDetectionBox } from './droneYoloService';
import {
  applyConfirmation,
  buildFrameClassification,
  type ClassificationResult,
  finalizeStill,
  type ObjectCategory,
  type Verdict,
} from './camera/classification';
import type { ContextObject } from './camera/yoloDecode';

export type { DroneDetectionBox, ClassificationResult, ObjectCategory, Verdict };
export { applyConfirmation };

// ─── Context model singletons ────────────────────────────────────────────────
let cocoModel: cocoSsd.ObjectDetection | null = null;
let cocoError: string | null = null;
let cocoLoading: Promise<void> | null = null;

type MobileNetModule = typeof import('@tensorflow-models/mobilenet');
let mobileModel: Awaited<ReturnType<MobileNetModule['load']>> | null = null;
let mobileLoading: Promise<void> | null = null;

const loadContextModels = (onProgress?: (msg: string) => void): Promise<void> => {
  if (cocoModel || cocoError) return Promise.resolve();
  if (!cocoLoading) {
    cocoLoading = (async () => {
      try {
        onProgress?.('Initializing TensorFlow.js backend...');
        await import('@tensorflow/tfjs');
        onProgress?.('Loading COCO-SSD context detector (~5 MB)...');
        cocoModel = await cocoSsd.load({ base: 'lite_mobilenet_v2' });
      } catch (e) {
        cocoError = e instanceof Error ? e.message : String(e);
        console.warn('[HAADS-AI] COCO-SSD context model unavailable; continuing without context labels:', cocoError);
      }
    })();
  }
  return cocoLoading;
};

const loadMobileNet = (): Promise<void> => {
  if (mobileModel) return Promise.resolve();
  if (!mobileLoading) {
    mobileLoading = (async () => {
      try {
        await import('@tensorflow/tfjs');
        const mn = await import('@tensorflow-models/mobilenet');
        mobileModel = await mn.load({ version: 2, alpha: 0.5 });
      } catch (e) {
        console.warn('[HAADS-AI] MobileNet unavailable (informational only):', e);
      }
    })();
  }
  return mobileLoading;
};

/** Load the dedicated drone model and the COCO-SSD context model. Never rejects. */
export const loadModel = async (onProgress?: (msg: string) => void): Promise<void> => {
  await Promise.all([loadDroneModel(onProgress), loadContextModels(onProgress)]);
  if (!getYoloError()) onProgress?.('AI models ready');
};

export type FrameSourceEl = HTMLImageElement | HTMLVideoElement | HTMLCanvasElement;

export interface ClassifyOptions {
  /** 'frame' (live video; confirmation is applied by the caller) or 'still' (single uploaded image). */
  mode?: 'frame' | 'still';
}

const cocoToContext = async (el: FrameSourceEl): Promise<ContextObject[]> => {
  if (!cocoModel) return [];
  try {
    const dets = await cocoModel.detect(el as HTMLImageElement);
    return dets.map((d) => ({
      className: d.class,
      score: d.score,
      x: d.bbox[0],
      y: d.bbox[1],
      width: d.bbox[2],
      height: d.bbox[3],
    }));
  } catch (e) {
    console.warn('[HAADS-AI] COCO-SSD inference failed (context skipped):', e);
    return [];
  }
};

/**
 * Classify one frame / image. Returns a per-frame result: for live video the caller must pass it
 * through TemporalConfirmer + applyConfirmation before treating it as a confirmed drone.
 */
export const classifyImage = async (
  imageEl: FrameSourceEl,
  onProgress?: (msg: string) => void,
  options: ClassifyOptions = {},
): Promise<ClassificationResult> => {
  const mode = options.mode ?? 'still';
  const t0 = performance.now();
  await loadModel(onProgress);

  onProgress?.('Running YOLOv8 drone detector...');
  let yolo = await detectDronesYolo(imageEl);
  // The detector is single-flight. A still image uploaded while the webcam loop is mid-inference waits briefly;
  // a live frame is simply skipped (the loop schedules the next one).
  for (let attempt = 0; yolo.status === 'busy' && mode === 'still' && attempt < 25; attempt++) {
    await new Promise((r) => setTimeout(r, 120));
    yolo = await detectDronesYolo(imageEl);
  }
  if (yolo.status === 'busy') throw new Error('Drone detector busy');

  onProgress?.('Scanning scene context...');
  const context = await cocoToContext(imageEl);

  let informational: Array<{ className: string; probability: number }> | undefined;
  if (mode === 'still') {
    await loadMobileNet();
    if (mobileModel) {
      try {
        const preds = await mobileModel.classify(imageEl as HTMLImageElement, 3);
        informational = preds.map((p) => ({
          className: `${p.className.split(',')[0]} (generic classifier, informational)`,
          probability: parseFloat((p.probability * 100).toFixed(2)),
        }));
      } catch {
        /* informational only */
      }
    }
  }

  const cfg = getDetectionConfig().camera;
  const detections = yolo.boxes.map((b) => ({
    x: b.x,
    y: b.y,
    width: b.width,
    height: b.height,
    classIndex: cfg.yoloClassNames.indexOf(b.label),
    label: b.label,
    score: b.score,
  }));

  const result = buildFrameClassification(
    {
      detectorStatus: yolo.status === 'ok' ? 'ok' : yolo.status === 'model-unavailable' ? 'model-unavailable' : 'error',
      detectorError: yolo.error,
      detections,
      boxes: yolo.boxes,
      context,
      informational,
      latencyMs: parseFloat((performance.now() - t0).toFixed(1)),
      now: Date.now(),
    },
    cfg,
  );
  return mode === 'still' ? finalizeStill(result) : result;
};
