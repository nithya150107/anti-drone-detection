// Browser entry for the headless-Chromium end-to-end check (bundled by build.mjs). Not part of the app bundle.
import { AudioClassifier, type AudioInferenceBackend, type AudioModelConfig } from '../../src/services/audio/audioClassifier';
import { AudioDetectionService, browserAudioPlatform } from '../../src/services/audio/audioDetectionService';
import { DroneYoloDetector } from '../../src/services/droneYoloService';
import { loadOrtSession } from '../../src/services/ortRuntime';
import { buildDetectionConfig } from '../../src/config/detectionConfig';

const cfg = buildDetectionConfig({});
const model: AudioModelConfig = { modelFile: 'stub.onnx', inputType: 'log_mel', inputShape: [1, 1, 96, 64], labels: ['background', 'drone'], droneLabels: ['drone'], outputActivation: 'none' };

(window as any).E2E = {
  /** Real getUserMedia (fake device) + real AudioContext/AudioWorklet + real DSP; STUB model (no audio model exists). */
  async audio(seconds: number) {
    const patches: number[][] = [];
    const backend: AudioInferenceBackend = {
      async run(input) { patches.push(Array.from(input)); return Float32Array.from([0.05, 0.95]); },
      async dispose() {},
    };
    const states: any[] = [];
    const classifier = new AudioClassifier({ config: () => cfg.audio, loadBackend: async () => ({ backend, model }) });
    const svc = new AudioDetectionService({ platform: browserAudioPlatform, classifier, config: () => cfg.audio, onSensorState: (s) => states.push(s) });
    await svc.start();
    const started = svc.getState();
    await new Promise((r) => setTimeout(r, seconds * 1000));
    const live = svc.getState();
    const tracks = (navigator.mediaDevices as any);
    await svc.stop();
    return {
      started: { status: started.status, message: started.message, rate: started.nativeSampleRate },
      live: { status: live.status, processed: live.windowsProcessed, dropped: live.windowsDropped, level: live.levelDbfs, confirmed: states.some((s) => s.confirmed) },
      after: svc.getState().status,
      patchCount: patches.length,
      meanPerBand: patches.length ? Array.from({ length: 64 }, (_, m) => { let a = 0, n = 0; for (const p of patches.slice(1)) for (let f = 0; f < 96; f++) { a += p[f * 64 + m]; n++; } return a / n; }) : [],
      usedWorklet: !!(window as any).AudioWorkletNode,
    };
  },
  /** Real best.onnx on real onnxruntime-web WASM, real canvas letterbox preprocessing. */
  async yolo(imgUrl: string) {
    const img = new Image(); img.src = imgUrl; await img.decode();
    const det = new DroneYoloDetector({ config: () => cfg.camera, loadSession: () => loadOrtSession('/models/best.onnx') });
    const out = await det.detect(img);
    const t = performance.now(); await det.detect(img); const ms = performance.now() - t;
    return { status: out.status, error: out.error, boxes: out.boxes, latencyMs: out.latencyMs, steadyMs: ms, w: out.frameWidth, h: out.frameHeight };
  },
};
