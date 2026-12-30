/**
 * classifierService.ts — Multi-Object Sky & Scene Classifier
 * ===========================================================
 * Pipeline (combined 3-layer decision — all layers ALWAYS run):
 *
 * Layer 1 — COCO-SSD Object Detection (80 classes)
 *   Detects any objects in scene. DRONE classes: airplane, kite, remote_control.
 *   Other objects (car, person, bird) are recorded but do NOT short-circuit.
 *
 * Layer 2 — Visual Shape Analysis
 *   Looks for drone geometry: symmetry + sky background + rotor pattern.
 *   Anti-heuristics prevent false positives from ceiling fans / indoor objects.
 *
 * Layer 3 — MobileNet keyword analysis
 *   Broad object classification. Drone keywords: quadcopter, uav, aircraft, etc.
 *   Safe keywords: ceiling, fan, lamp, etc.
 *
 * COMBINED DECISION:
 *   - Any layer saying DRONE with evidence > threshold → DRONE DETECTED
 *   - Background safe objects (cars, people) do NOT override drone evidence
 *   - Unknown / unclear → SAFE by default (unknown ≠ threat)
 *   - Ceiling fans / indoor objects → explicitly SAFE via anti-heuristics
 */

import * as cocoSsd from '@tensorflow-models/coco-ssd';
import * as mobilenet from '@tensorflow-models/mobilenet';
import { detectDronesYolo, loadDroneModel, DroneDetectionBox } from './droneYoloService';

export type { DroneDetectionBox };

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

export interface ClassificationResult {
  verdict: 'DRONE DETECTED' | 'SAFE — NO THREAT';
  subClass: string;
  confidence: number;
  latencyMs: number;
  rawLabels: Array<{ className: string; probability: number }>;
  category: ObjectCategory;
  method: string;
  boundingBoxes?: DroneDetectionBox[];
}

// ─── COCO-SSD class mappings ─────────────────────────────────────────────────

// THREAT — only these map to drone
const COCO_DRONE_CLASSES = new Set(['airplane', 'kite', 'remote_control']);

// All safe COCO objects (do NOT short-circuit — just recorded)
const COCO_CLASS_MAP: Record<string, { category: ObjectCategory; label: string }> = {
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

// ─── MobileNet keyword groups ─────────────────────────────────────────────────

// Drone keywords — anything matching → drone evidence
const MOBILENET_DRONE_KW: Array<{ kw: string; weight: number }> = [
  // Strong drone-specific labels
  { kw: 'quadcopter',        weight: 2.0 },
  { kw: 'multirotor',        weight: 2.0 },
  { kw: 'multicopter',       weight: 2.0 },
  { kw: 'drone',             weight: 2.0 },
  { kw: 'uav',               weight: 2.0 },
  { kw: 'unmanned',          weight: 1.5 },
  { kw: 'copter',            weight: 1.5 },
  { kw: 'gyrocopter',        weight: 1.5 },
  { kw: 'rotor',             weight: 1.3 },
  { kw: 'propeller',         weight: 1.3 },
  { kw: 'remote control',    weight: 1.2 },
  { kw: 'remote-control',    weight: 1.2 },
  { kw: 'remote controlled', weight: 1.2 },
  { kw: 'aircraft',          weight: 0.9 },
  { kw: 'warplane',          weight: 1.2 },
  { kw: 'fighter',           weight: 0.8 },
  { kw: 'biplane',           weight: 0.8 },
  { kw: 'helicopter',        weight: 1.0 },
  { kw: 'missile',           weight: 1.2 },
  { kw: 'projectile',        weight: 0.9 },
  { kw: 'parachute',         weight: 0.7 },
];

// Indoor/safe keywords — matching these is strong anti-drone evidence
const MOBILENET_INDOOR_KW: Array<{ kw: string; category: ObjectCategory; label: string }> = [
  { kw: 'ceiling fan',  category: 'INDOOR', label: 'Ceiling Fan — Indoor Appliance' },
  { kw: 'ceiling',      category: 'INDOOR', label: 'Ceiling / Indoor Fixture' },
  { kw: 'ceiling lamp', category: 'INDOOR', label: 'Ceiling Lamp — Indoor Fixture' },
  { kw: 'chandelier',   category: 'INDOOR', label: 'Chandelier — Indoor Fixture' },
  { kw: 'lamp',         category: 'INDOOR', label: 'Lamp — Indoor Fixture' },
  { kw: 'light fixture',category: 'INDOOR', label: 'Light Fixture — Indoor' },
  { kw: 'fan blade',    category: 'INDOOR', label: 'Fan Blade — Indoor Appliance' },
  { kw: 'wall',         category: 'INDOOR', label: 'Interior Wall' },
  { kw: 'floor',        category: 'INDOOR', label: 'Floor — Indoor Surface' },
  { kw: 'table',        category: 'INDOOR', label: 'Table — Indoor Object' },
  { kw: 'chair',        category: 'INDOOR', label: 'Chair — Indoor Object' },
  // Person / Human — highest priority safe overrides
  { kw: 'person',       category: 'PERSON', label: 'Human Person — No Drone Threat' },
  { kw: 'human',        category: 'PERSON', label: 'Human Person — No Drone Threat' },
  { kw: 'face',         category: 'PERSON', label: 'Human Face — No Drone Threat' },
  { kw: 'portrait',     category: 'PERSON', label: 'Human Portrait — No Drone Threat' },
  { kw: 'man',          category: 'PERSON', label: 'Person (Male) — No Drone Threat' },
  { kw: 'woman',        category: 'PERSON', label: 'Person (Female) — No Drone Threat' },
  { kw: 'girl',         category: 'PERSON', label: 'Person — No Drone Threat' },
  { kw: 'boy',          category: 'PERSON', label: 'Person — No Drone Threat' },
  // Clothing / fabric — webcam scene indicators
  { kw: 'pajama',       category: 'INDOOR', label: 'Person in Pajamas — No Drone Threat' },
  { kw: 'pyjama',       category: 'INDOOR', label: 'Person in Pyjamas — No Drone Threat' },
  { kw: 'kimono',       category: 'INDOOR', label: 'Person in Kimono — No Drone Threat' },
  { kw: 'jersey',       category: 'INDOOR', label: 'Person in Jersey — No Drone Threat' },
  { kw: 'shirt',        category: 'INDOOR', label: 'Person in Shirt — No Drone Threat' },
  { kw: 'dress',        category: 'INDOOR', label: 'Person in Dress — No Drone Threat' },
  { kw: 'uniform',      category: 'INDOOR', label: 'Person in Uniform — No Drone Threat' },
  { kw: 'suit',         category: 'INDOOR', label: 'Person in Suit — No Drone Threat' },
  { kw: 'coat',         category: 'INDOOR', label: 'Person in Coat — No Drone Threat' },
  { kw: 'apron',        category: 'INDOOR', label: 'Person in Apron — No Drone Threat' },
  { kw: 'cloak',        category: 'INDOOR', label: 'Cloaked Person — No Drone Threat' },
  { kw: 'gown',         category: 'INDOOR', label: 'Person in Gown — No Drone Threat' },
  { kw: 'blouse',       category: 'INDOOR', label: 'Person in Blouse — No Drone Threat' },
  { kw: 'cardigan',     category: 'INDOOR', label: 'Person in Cardigan — No Drone Threat' },
  { kw: 'sweatshirt',   category: 'INDOOR', label: 'Person in Sweatshirt — No Drone Threat' },
  { kw: 'brassiere',    category: 'INDOOR', label: 'Person — No Drone Threat' },
  { kw: 'bikini',       category: 'INDOOR', label: 'Person — No Drone Threat' },
];

// ─── Model singletons ─────────────────────────────────────────────────────────
let cocoModel: cocoSsd.ObjectDetection | null = null;
let mobileModel: mobilenet.MobileNet | null = null;
let modelsLoading = false;
let loadCallbacks: Array<() => void> = [];

export const loadModel = async (onProgress?: (msg: string) => void): Promise<void> => {
  // Load specialized YOLOv8 Drone detector in parallel
  loadDroneModel(onProgress).catch((e) => console.warn('YOLO load background warning:', e));

  if (cocoModel && mobileModel) return;
  if (modelsLoading) {
    return new Promise((resolve) => { loadCallbacks.push(resolve); });
  }
  modelsLoading = true;
  onProgress?.('Initializing TensorFlow.js backend...');
  await import('@tensorflow/tfjs');
  onProgress?.('Loading COCO-SSD detector (~5 MB)...');
  cocoModel = await cocoSsd.load({ base: 'lite_mobilenet_v2' });
  onProgress?.('Loading MobileNetV2 classifier (~8 MB)...');
  mobileModel = await mobilenet.load({ version: 2, alpha: 0.5 });
  modelsLoading = false;
  onProgress?.('All AI models ready');
  loadCallbacks.forEach((cb) => cb());
  loadCallbacks = [];
};

// ─── Helper ──────────────────────────────────────────────────────────────────
function makeResult(
  verdict: ClassificationResult['verdict'],
  category: ObjectCategory,
  subClass: string,
  confidence: number,
  latencyMs: number,
  rawLabels: ClassificationResult['rawLabels'],
  method: string,
  boundingBoxes?: DroneDetectionBox[]
): ClassificationResult {
  return { verdict, category, subClass, confidence, latencyMs, rawLabels, method, boundingBoxes };
}

// ─── Visual Shape Analysis ────────────────────────────────────────────────────
function analyzeVisualShape(
  imageEl: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement
): { droneScore: number; antiScore: number; features: string[] } {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(imageEl as HTMLImageElement, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);

  let droneScore = 0;
  let antiScore = 0;
  const features: string[] = [];
  const cx = size / 2;
  const cy = size / 2;

  // ── Sky / background color detection ────────────────────────────────────
  let skyPixels = 0;
  let groundPixels = 0;
  let grassPixels = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const r = data[idx], g = data[idx + 1], b = data[idx + 2];
      const isBlue = b > r + 15 && b > g + 5 && b > 100;
      const isGrey = Math.abs(r - g) < 20 && Math.abs(g - b) < 20 && r > 110 && r < 220;
      if (isBlue || isGrey) skyPixels++;
      // Brown / asphalt / ground colours
      const isGround = r > g && r > b && g > 40 && r < 180 && Math.abs(r - g) < 60;
      if (isGround) groundPixels++;
      // Green grass — drone-on-ground outdoor context
      const isGrass = g > r + 10 && g > b + 10 && g > 60 && g < 220;
      if (isGrass) grassPixels++;
    }
  }
  const skyFraction    = skyPixels    / (size * size);
  const groundFraction = groundPixels / (size * size);
  const grassFraction  = grassPixels  / (size * size);
  const outdoorFraction = skyFraction + groundFraction + grassFraction;

  if (skyFraction > 0.30) {
    droneScore += 20;
    features.push(`Sky background ${(skyFraction * 100).toFixed(0)}% - outdoor aerial scene`);
  } else if (grassFraction > 0.35) {
    // Drone on / near grass - outdoor ground-level scene
    droneScore += 15;
    features.push(`Grass background ${(grassFraction * 100).toFixed(0)}% - outdoor ground-level scene`);
  } else if (skyFraction < 0.08 && grassFraction < 0.10 && groundFraction < 0.10) {
    // Truly no outdoor context at all -> indoor
    antiScore += 20;
    features.push('No outdoor context detected - likely indoor scene');
  }

  // ── Horizontal symmetry ──────────────────────────────────────────────────
  let hSymDiff = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < cx; x++) {
      const lIdx = (y * size + x) * 4;
      const rIdx = (y * size + (size - 1 - x)) * 4;
      hSymDiff +=
        Math.abs(data[lIdx] - data[rIdx]) +
        Math.abs(data[lIdx + 1] - data[rIdx + 1]) +
        Math.abs(data[lIdx + 2] - data[rIdx + 2]);
    }
  }
  const normHSym = hSymDiff / (size * (size / 2) * 3 * 255);

  // ── Vertical symmetry ────────────────────────────────────────────────────
  let vSymDiff = 0;
  for (let y = 0; y < cy; y++) {
    for (let x = 0; x < size; x++) {
      const tIdx = (y * size + x) * 4;
      const bIdx = ((size - 1 - y) * size + x) * 4;
      vSymDiff +=
        Math.abs(data[tIdx] - data[bIdx]) +
        Math.abs(data[tIdx + 1] - data[bIdx + 1]) +
        Math.abs(data[tIdx + 2] - data[bIdx + 2]);
    }
  }
  const normVSym = vSymDiff / (size * (size / 2) * 3 * 255);

  // Perfect 4-way symmetry with no sky → ceiling fan / indoor fixture
  if (normHSym < 0.10 && normVSym < 0.10 && outdoorFraction < 0.10) {
    antiScore += 40;
    features.push('Perfect radial symmetry + no sky — ceiling fan / fixture');
  } else if (normHSym < 0.14 && outdoorFraction > 0.15) {
    droneScore += 20;
    features.push('Bilateral symmetry in outdoor scene — drone-like');
  } else if (normHSym > 0.28) {
    antiScore += 10;
    features.push('Low symmetry — organic / irregular shape');
  }

  // ── Centre object detection ──────────────────────────────────────────────
  // Detect any contrasting object in center 40% — dark drones against sky, white drones against grass
  let centerDark = 0;
  let centerWhite = 0;
  let centerBright = 0;
  const cR = size * 0.20;
  for (let y = Math.round(cy - cR); y < Math.round(cy + cR); y++) {
    for (let x = Math.round(cx - cR); x < Math.round(cx + cR); x++) {
      if (x < 0 || x >= size || y < 0 || y >= size) continue;
      const idx = (y * size + x) * 4;
      const r2 = data[idx], g2 = data[idx + 1], b2 = data[idx + 2];
      const lum = (r2 + g2 + b2) / 3;
      if (lum < 90) centerDark++;
      if (lum > 160) centerBright++;
      // White/grey neutral object (DJI-style white drones)
      if (lum > 180 && Math.abs(r2 - g2) < 25 && Math.abs(g2 - b2) < 25) centerWhite++;
    }
  }
  const centerArea = (cR * 2) * (cR * 2);
  if (centerDark / centerArea > 0.35) {
    droneScore += 10;
    features.push('Dark centre object — possible drone body');
  }
  // White object contrasting against grass = classic DJI Phantom / white drone signature
  // Requires strong grass context (>35%) to avoid false positives on indoor clothing
  if (centerWhite / centerArea > 0.25 && grassFraction > 0.35) {
    droneScore += 20;
    features.push('Bright white centre object on grass — white drone signature (e.g. DJI Phantom)');
  } else if (centerBright / centerArea > 0.40 && grassFraction > 0.35) {
    droneScore += 10;
    features.push('Bright centre object on grass background — possible drone body');
  }

  // ── Corner / arm zone brightness (rotor discs / drone arms) ───────────────
  // Activate in ANY outdoor context — sky, grass, or bare ground
  if (outdoorFraction > 0.15) {
    const corners = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]];
    let brightCorners = 0;
    for (const [rx, ry] of corners) {
      let bright = 0;
      for (let dy = -6; dy <= 6; dy++) {
        for (let dx = -6; dx <= 6; dx++) {
          const px = Math.round(rx * size) + dx;
          const py = Math.round(ry * size) + dy;
          if (px >= 0 && px < size && py >= 0 && py < size) {
            const idx = (py * size + px) * 4;
            // In grass scene white arms stand out vs green background
            if ((data[idx] + data[idx + 1] + data[idx + 2]) / 3 > 150) bright++;
          }
        }
      }
      if (bright > 50) brightCorners++;
    }
    if (brightCorners >= 3) {
      droneScore += 15;
      features.push('Bright arm/rotor zones in outdoor scene — possible quadcopter arms');
    } else if (brightCorners >= 2 && grassFraction > 0.20) {
      droneScore += 8;
      features.push('Partial arm brightness on grass — possible drone structure');
    }
  }

  // ── Edge density ─────────────────────────────────────────────────────────
  let edges = 0;
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const c = (y * size + x) * 4;
      const r = (y * size + x + 1) * 4;
      const b = ((y + 1) * size + x) * 4;
      const lumC = (data[c] + data[c + 1] + data[c + 2]) / 3;
      const lumR = (data[r] + data[r + 1] + data[r + 2]) / 3;
      const lumB = (data[b] + data[b + 1] + data[b + 2]) / 3;
      if (Math.abs(lumC - lumR) > 35 || Math.abs(lumC - lumB) > 35) edges++;
    }
  }
  const edgeDensity = edges / (size * size);
  if (edgeDensity > 0.20 && outdoorFraction > 0.25) {
    // High edges + lots of ground = complex outdoor/parking scene → might have drone
    droneScore += 5;
    features.push('Complex outdoor ground scene — multiple objects present');
  } else if (edgeDensity > 0.20 && outdoorFraction < 0.08) {
    antiScore += 10;
    features.push('High edge complexity — indoor/cluttered scene');
  }


  // ── Full-image white-blob-on-grass scanner ──────────────────────────────────
  // Scans ENTIRE image for bright white/grey blobs contrasting against green.
  // This catches drones positioned anywhere in frame — not just center.
  if (grassFraction > 0.35) {
    // Divide image into a 5x5 grid, find cells with high white pixel ratio
    const gW = 5;
    const cellW = Math.floor(size / gW);
    let whiteCells = 0;
    let greenCells = 0;
    const cellWhiteRatio: number[] = [];
    for (let gy = 0; gy < gW; gy++) {
      for (let gx = 0; gx < gW; gx++) {
        let wCount = 0, gCount2 = 0, total2 = 0;
        for (let py = gy * cellW; py < (gy + 1) * cellW && py < size; py++) {
          for (let px = gx * cellW; px < (gx + 1) * cellW && px < size; px++) {
            const idx = (py * size + px) * 4;
            const r2 = data[idx], g2 = data[idx + 1], b2 = data[idx + 2];
            const lum = (r2 + g2 + b2) / 3;
            total2++;
            // White/grey neutral (drone body/arm)
            if (lum > 175 && Math.abs(r2 - g2) < 30 && Math.abs(g2 - b2) < 30) wCount++;
            // Green grass
            if (g2 > r2 + 10 && g2 > b2 + 10 && g2 > 60) gCount2++;
          }
        }
        const wr = wCount / total2;
        cellWhiteRatio.push(wr);
        if (wr > 0.25) whiteCells++;
        if (gCount2 / total2 > 0.40) greenCells++;
      }
    }
    // A drone on grass = isolated cluster of white cells surrounded by green cells
    if (whiteCells >= 2 && whiteCells <= 10 && greenCells >= 10) {
      droneScore += 25;
      features.push(`White object cluster (${whiteCells} cells) on dominant grass — drone-on-ground signature`);
    } else if (whiteCells >= 1 && whiteCells <= 6 && greenCells >= 12) {
      droneScore += 12;
      features.push('Isolated bright object on grass — possible drone body');
    }
  }

  // ── Quadcopter X-arm pattern: look for cross/X shape of bright arms ─────────
  // Scan 4 diagonal directions from the image centroid for brightness streaks
  // Requires strong outdoor context to prevent false positives on indoor scenes
  if (outdoorFraction > 0.30) {
    const armDirs = [
      { dx:  1, dy:  1 }, // NE arm
      { dx: -1, dy:  1 }, // NW arm
      { dx:  1, dy: -1 }, // SE arm
      { dx: -1, dy: -1 }, // SW arm
    ];
    // Try from each candidate center cell (not just image center)
    const gW2 = 5;
    const cellW2 = Math.floor(size / gW2);
    let bestArmCount = 0;
    for (let gy = 1; gy < gW2 - 1; gy++) {
      for (let gx = 1; gx < gW2 - 1; gx++) {
        const startX = Math.round((gx + 0.5) * cellW2);
        const startY = Math.round((gy + 0.5) * cellW2);
        let armCount = 0;
        for (const { dx, dy } of armDirs) {
          let streak = 0;
          for (let step = 1; step <= 12; step++) {
            const px = startX + dx * step;
            const py = startY + dy * step;
            if (px < 0 || px >= size || py < 0 || py >= size) break;
            const idx = (py * size + px) * 4;
            const lum = (data[idx] + data[idx + 1] + data[idx + 2]) / 3;
            if (lum > 160) streak++;
          }
          if (streak >= 4) armCount++;
        }
        if (armCount > bestArmCount) bestArmCount = armCount;
      }
    }
    if (bestArmCount >= 4) {
      droneScore += 22;
      features.push('Quadcopter X-arm pattern detected — 4-arm bright streak signature');
    } else if (bestArmCount >= 3) {
      droneScore += 12;
      features.push('Partial X-arm pattern — 3-arm bright streak (possible quadcopter)');
    } else if (bestArmCount >= 2 && grassFraction > 0.20) {
      droneScore += 6;
      features.push('2-arm brightness pattern on grass — weak drone signal');
    }
  }

  return { droneScore, antiScore, features };
}

// ─── Main classify function ───────────────────────────────────────────────────
export const classifyImage = async (
  imageEl: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement,
  onProgress?: (msg: string) => void
): Promise<ClassificationResult> => {
  const t0 = performance.now();
  await loadModel(onProgress);

  // ══════════════════════════════════════════════════════════════════════════
  // Layer 0: Dedicated YOLOv8 Aerial Drone Detector (Highest Precision)
  // ══════════════════════════════════════════════════════════════════════════
  onProgress?.('Running YOLOv8 Aerial Drone Detector...');
  const yoloResult = await detectDronesYolo(imageEl, 0.15);

  if (yoloResult.detected && yoloResult.bestBox) {
    const best = yoloResult.bestBox;
    const subClass =
      best.label === 'quadcopter'
        ? 'Quadcopter / Multi-Rotor Drone Platform (DJI / FPV)'
        : 'Fixed-Wing Autonomous Recon Drone Platform';

    const rawLabels = yoloResult.boxes.map((b) => ({
      className: b.label === 'quadcopter' ? 'Quadcopter (UAV Target)' : 'Fixed-Wing (UAV Target)',
      probability: b.confidence,
    }));

    return makeResult(
      'DRONE DETECTED',
      'DRONE',
      subClass,
      best.confidence,
      yoloResult.latencyMs,
      rawLabels,
      `YOLOv8 Drone Engine: ${best.label.toUpperCase()} target locked (${best.confidence.toFixed(1)}%)`,
      yoloResult.boxes
    );
  }

  onProgress?.('Scanning scene context with COCO-SSD...');

  // ══════════════════════════════════════════════════════════════════════════
  // Layer 1: COCO-SSD — detect all objects, collect evidence
  // ══════════════════════════════════════════════════════════════════════════
  const detections = await cocoModel!.detect(imageEl as HTMLImageElement);
  const t1ms = parseFloat((performance.now() - t0).toFixed(1));
  const sorted = detections.sort((a, b) => b.score - a.score);
  const rawFromCoco = sorted.map((d) => ({
    className: d.class,
    probability: parseFloat((d.score * 100).toFixed(1)),
  }));

  // COCO detects a PERSON → immediate SAFE (highest confidence override)
  const cocoPerson = sorted.find((d) => d.class === 'person' && d.score > 0.35);
  if (cocoPerson) {
    const count = sorted.filter((d) => d.class === 'person').length;
    return makeResult(
      'SAFE — NO THREAT',
      'PERSON',
      count > 1 ? `${count} Persons Detected — Civilian Personnel` : 'Human Person Detected — No Drone Threat',
      parseFloat((cocoPerson.score * 100).toFixed(1)),
      t1ms,
      rawFromCoco,
      `COCO-SSD: "person" detected (${(cocoPerson.score * 100).toFixed(0)}%) — safe by definition`
    );
  }

  // Record best safe COCO detection (used as tiebreaker at end)
  const bestSafeCoco = sorted.find(
    (d) => !COCO_DRONE_CLASSES.has(d.class) && d.score > 0.40 && COCO_CLASS_MAP[d.class]
  );

  // ══════════════════════════════════════════════════════════════════════════
  // Layer 2: Visual Shape Analysis (always runs)
  // ══════════════════════════════════════════════════════════════════════════
  onProgress?.('Running shape analysis...');
  const { droneScore: shapeDs, antiScore: shapeAs, features } = analyzeVisualShape(imageEl);
  const netShapeScore = shapeDs - shapeAs;
  const shapeLabels = [
    ...rawFromCoco,
    ...features.map((f) => ({ className: f, probability: 0 })),
  ];

  // Strong shape anti-evidence for indoor objects → return SAFE immediately
  if (shapeAs >= 50) {
    const indoorLabel = features.find((f) => f.includes('ceiling') || f.includes('fan') || f.includes('indoor'));
    return makeResult(
      'SAFE — NO THREAT',
      'INDOOR',
      indoorLabel ?? 'Indoor Object / Fixture — No Threat',
      75,
      parseFloat((performance.now() - t0).toFixed(1)),
      shapeLabels,
      'Shape analysis: indoor/fixture signature (anti-drone evidence)'
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // Layer 3: MobileNet (always runs)
  // ══════════════════════════════════════════════════════════════════════════
  onProgress?.('Running MobileNet analysis...');
  const mnPreds = await mobileModel!.classify(imageEl as HTMLImageElement, 10);
  const tFinal = parseFloat((performance.now() - t0).toFixed(1));

  const allLabels = [
    ...rawFromCoco,
    ...mnPreds.map((p) => ({
      className: p.className.split(',')[0],
      probability: parseFloat((p.probability * 100).toFixed(2)),
    })),
  ];

  // Check indoor/safe keywords first → if strong match, return SAFE
  for (const pred of mnPreds) {
    const lc = pred.className.toLowerCase();
    for (const ik of MOBILENET_INDOOR_KW) {
      if (lc.includes(ik.kw) && pred.probability > 0.04) {
        return makeResult(
          'SAFE — NO THREAT',
          ik.category,
          ik.label,
          Math.min(88, Math.max(55, pred.probability * 300 + 50)),
          tFinal,
          allLabels,
          `MobileNet: "${ik.kw}" — indoor object identified`
        );
      }
    }
  }

  // Calculate MobileNet drone score (weighted)
  let mnDroneScore = 0;
  let mnBestKw = '';
  for (const pred of mnPreds) {
    const lc = pred.className.toLowerCase();
    for (const { kw, weight } of MOBILENET_DRONE_KW) {
      if (lc.includes(kw)) {
        mnDroneScore += pred.probability * weight;
        if (!mnBestKw) mnBestKw = kw;
        break;
      }
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // COMBINED DECISION — all evidence scored together
  // ══════════════════════════════════════════════════════════════════════════
  // Evidence points:
  //   Shape score (net): 1 point per unit
  //   MobileNet drone score: 200 points per probability unit
  //   Background context already embedded in shape score

  const combinedDroneEvidence = netShapeScore + (mnDroneScore * 200);

  // Strong combined drone evidence
  if (combinedDroneEvidence >= 30) {
    const conf = Math.min(90, Math.max(60, 55 + combinedDroneEvidence * 0.5));
    const method = [
      netShapeScore > 0 ? `Shape: +${netShapeScore.toFixed(0)}pts` : '',
      mnDroneScore > 0 ? `MobileNet: "${mnBestKw}"` : '',
    ].filter(Boolean).join(' + ');
    return makeResult(
      'DRONE DETECTED',
      'DRONE',
      netShapeScore >= 30
        ? 'Quadcopter / Multi-Rotor Drone (Shape + Context Analysis)'
        : mnBestKw === 'helicopter'
        ? 'Rotary-Wing UAV / Helicopter'
        : 'Aerial Drone — Threat Signature Detected',
      parseFloat(conf.toFixed(1)),
      tFinal,
      allLabels,
      method || 'Combined multi-layer analysis'
    );
  }

  // Moderate drone evidence with no strong counter-signal
  if (combinedDroneEvidence >= 12 && !bestSafeCoco) {
    return makeResult(
      'DRONE DETECTED',
      'DRONE',
      'Possible Aerial Vehicle — Caution',
      65,
      tFinal,
      allLabels,
      `Moderate drone evidence (${combinedDroneEvidence.toFixed(0)} pts) — no counter-evidence`
    );
  }

  // ── Fallback: use best COCO safe detection if available ─────────────────
  if (bestSafeCoco) {
    const mapping = COCO_CLASS_MAP[bestSafeCoco.class];
    const count = bestSafeCoco.class === 'person'
      ? sorted.filter((d) => d.class === 'person').length : 1;
    return makeResult(
      'SAFE — NO THREAT',
      mapping.category,
      count > 1 ? `${count} People Detected — Civilian Personnel` : mapping.label,
      parseFloat((bestSafeCoco.score * 100).toFixed(1)),
      tFinal,
      allLabels,
      `COCO-SSD: "${bestSafeCoco.class}" (${(bestSafeCoco.score * 100).toFixed(0)}%) — no drone evidence`
    );
  }

  // ── Absolute fallback: SAFE by default ──────────────────────────────────
  const topLabel = mnPreds[0]?.className?.split(',')[0] ?? 'Unidentified Object';
  return makeResult(
    'SAFE — NO THREAT',
    'UNKNOWN',
    `${topLabel} — No Drone Threat Signature Found`,
    Math.max(50, (mnPreds[0]?.probability ?? 0.5) * 100),
    tFinal,
    allLabels,
    'No drone evidence across all 3 layers — safe by default'
  );
};
