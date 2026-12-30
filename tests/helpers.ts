import { buildDetectionConfig } from '../src/config/detectionConfig';

export const cfg = buildDetectionConfig({});

/** Build a YOLO output tensor [1, 4+nc, N] (channels-first) with the given anchors; the rest are zeros. */
export function makeYoloOutput(
  anchors: Array<{ cx: number; cy: number; w: number; h: number; scores: number[] }>,
  numAnchors = 8400,
  nc = 2,
): { data: Float32Array; dims: number[] } {
  const data = new Float32Array((4 + nc) * numAnchors);
  anchors.forEach((a, i) => {
    data[0 * numAnchors + i] = a.cx;
    data[1 * numAnchors + i] = a.cy;
    data[2 * numAnchors + i] = a.w;
    data[3 * numAnchors + i] = a.h;
    a.scores.forEach((s, k) => (data[(4 + k) * numAnchors + i] = s));
  });
  return { data, dims: [1, 4 + nc, numAnchors] };
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
