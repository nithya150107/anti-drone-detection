import * as ort from 'onnxruntime-web';

// Configure ONNX Runtime Web WASM binary paths to public directory
ort.env.wasm.numThreads = 1;
if (typeof window !== 'undefined') {
  ort.env.wasm.wasmPaths = window.location.origin + '/';
}

export interface DroneDetectionBox {
  x: number; // Top-left X in canvas/source coordinates
  y: number; // Top-left Y in canvas/source coordinates
  width: number;
  height: number;
  label: 'quadcopter' | 'fixed-wing';
  confidence: number; // 0 to 100
}

export interface DroneDetectionOutput {
  detected: boolean;
  boxes: DroneDetectionBox[];
  bestBox: DroneDetectionBox | null;
  latencyMs: number;
}

let session: ort.InferenceSession | null = null;
let sessionLoading = false;
let sessionLoadError: string | null = null;
let sessionCallbacks: Array<(s: ort.InferenceSession | null) => void> = [];

export const isYoloLoaded = (): boolean => session !== null;
export const getYoloError = (): string | null => sessionLoadError;

export const loadDroneModel = async (onProgress?: (msg: string) => void): Promise<ort.InferenceSession | null> => {
  if (session) return session;

  if (sessionLoading) {
    return new Promise((resolve) => sessionCallbacks.push(resolve));
  }

  sessionLoading = true;
  sessionLoadError = null;
  onProgress?.('Loading YOLOv8 Drone Neural Network (~11 MB)...');

  // Try local wasm first, then webgl, then CDN wasm
  try {
    session = await ort.InferenceSession.create('/models/best.onnx', {
      executionProviders: ['wasm', 'webgl'],
      graphOptimizationLevel: 'all',
    });
    console.log('[HAADS-AI] YOLOv8 Drone model loaded successfully via wasm/webgl');
    onProgress?.('YOLOv8 Drone AI Ready');
  } catch (err) {
    console.warn('[HAADS-AI] Could not load ONNX model via local path, attempting CDN...', err);
    try {
      ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.21.0/dist/';
      session = await ort.InferenceSession.create('/models/best.onnx', {
        executionProviders: ['wasm'],
      });
      console.log('[HAADS-AI] YOLOv8 Drone model loaded via CDN wasm');
      onProgress?.('YOLOv8 Drone AI Ready');
    } catch (fallbackErr: unknown) {
      const errMsg = fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr);
      console.error('[HAADS-AI] Failed to load YOLOv8 Drone model:', errMsg);
      sessionLoadError = errMsg;
      session = null;
    }
  }

  sessionLoading = false;
  sessionCallbacks.forEach((cb) => cb(session));
  sessionCallbacks = [];
  return session;
};

/**
 * Preprocess image/video/canvas into 640x640 float32 planar NCHW tensor
 */
function preprocess(
  source: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement
): { tensor: ort.Tensor; scaleX: number; scaleY: number; srcW: number; srcH: number } {
  const srcW = 'videoWidth' in source ? (source.videoWidth || 640) : ('naturalWidth' in source ? (source.naturalWidth || source.width || 640) : (source.width || 640));
  const srcH = 'videoHeight' in source ? (source.videoHeight || 360) : ('naturalHeight' in source ? (source.naturalHeight || source.height || 360) : (source.height || 360));

  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 640;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(source, 0, 0, 640, 640);

  const imgData = ctx.getImageData(0, 0, 640, 640);
  const { data } = imgData;

  const float32Data = new Float32Array(3 * 640 * 640);
  const channelSize = 640 * 640;

  for (let i = 0; i < channelSize; i++) {
    float32Data[i] = data[i * 4] / 255.0;                   // Red
    float32Data[channelSize + i] = data[i * 4 + 1] / 255.0;   // Green
    float32Data[2 * channelSize + i] = data[i * 4 + 2] / 255.0; // Blue
  }

  const tensor = new ort.Tensor('float32', float32Data, [1, 3, 640, 640]);
  return {
    tensor,
    scaleX: srcW / 640,
    scaleY: srcH / 640,
    srcW,
    srcH,
  };
}

/**
 * Non-Maximum Suppression (NMS)
 */
function applyNMS(boxes: DroneDetectionBox[], iouThreshold = 0.45): DroneDetectionBox[] {
  boxes.sort((a, b) => b.confidence - a.confidence);
  const selected: DroneDetectionBox[] = [];

  for (const box of boxes) {
    let keep = true;
    for (const prev of selected) {
      const x1 = Math.max(box.x, prev.x);
      const y1 = Math.max(box.y, prev.y);
      const x2 = Math.min(box.x + box.width, prev.x + prev.width);
      const y2 = Math.min(box.y + box.height, prev.y + prev.height);

      const intersection = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
      if (intersection > 0) {
        const union = box.width * box.height + prev.width * prev.height - intersection;
        if (union > 0 && intersection / union > iouThreshold) {
          keep = false;
          break;
        }
      }
    }
    if (keep) selected.push(box);
  }
  return selected;
}

/**
 * Run real-time inference on source image/video/canvas
 */
export const detectDronesYolo = async (
  source: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement,
  confidenceThreshold = 0.15
): Promise<DroneDetectionOutput> => {
  const t0 = performance.now();
  const activeSession = await loadDroneModel();

  if (!activeSession) {
    return { detected: false, boxes: [], bestBox: null, latencyMs: 0 };
  }

  const { tensor, scaleX, scaleY } = preprocess(source);

  try {
    const feeds: Record<string, ort.Tensor> = {};
    const inputName = activeSession.inputNames[0] || 'images';
    feeds[inputName] = tensor;

    const results = await activeSession.run(feeds);
    const outputName = activeSession.outputNames[0] || 'output0';
    const outputTensor = results[outputName];
    const data = outputTensor.data as Float32Array;

    // Output shape: [1, 6, 8400]
    // 6 channels: [cx, cy, w, h, quadcopter_prob, fixedwing_prob]
    const numAnchors = 8400;
    const rawBoxes: DroneDetectionBox[] = [];

    for (let a = 0; a < numAnchors; a++) {
      const quadScore = data[4 * numAnchors + a];
      const fixedScore = data[5 * numAnchors + a];

      let maxScore = quadScore;
      let label: 'quadcopter' | 'fixed-wing' = 'quadcopter';
      if (fixedScore > maxScore) {
        maxScore = fixedScore;
        label = 'fixed-wing';
      }

      if (maxScore >= confidenceThreshold) {
        const cx = data[0 * numAnchors + a];
        const cy = data[1 * numAnchors + a];
        const w = data[2 * numAnchors + a];
        const h = data[3 * numAnchors + a];

        const x = Math.max(0, (cx - w / 2) * scaleX);
        const y = Math.max(0, (cy - h / 2) * scaleY);
        const width = w * scaleX;
        const height = h * scaleY;

        rawBoxes.push({
          x,
          y,
          width,
          height,
          label,
          confidence: parseFloat((maxScore * 100).toFixed(1)),
        });
      }
    }

    const filteredBoxes = applyNMS(rawBoxes, 0.45);
    const latencyMs = parseFloat((performance.now() - t0).toFixed(1));

    return {
      detected: filteredBoxes.length > 0,
      boxes: filteredBoxes,
      bestBox: filteredBoxes[0] ?? null,
      latencyMs,
    };
  } catch (err) {
    console.error('[HAADS-AI] Error during YOLO drone inference:', err);
    return { detected: false, boxes: [], bestBox: null, latencyMs: 0 };
  }
};
