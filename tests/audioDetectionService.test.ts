import test from 'node:test';
import assert from 'node:assert/strict';
import { AudioClassifier, AudioModelError, type AudioModelConfig } from '../src/services/audio/audioClassifier.ts';
import { AudioDetectionService, mapAudioError, type AudioPlatform } from '../src/services/audio/audioDetectionService.ts';
import type { SensorState } from '../src/types/detection.ts';
import { cfg, sleep } from './helpers.ts';

// Fakes for the browser: the real microphone/AudioContext path is exercised separately in headless Chromium
// (tests/browser/mic-e2e.mjs). The model here is a scripted stub.

const model: AudioModelConfig = { modelFile: 'm.onnx', inputType: 'log_mel', inputShape: [1, 1, 96, 64], labels: ['background', 'drone'], droneLabels: ['drone'], outputActivation: 'none' };

function rig(opts: { permission?: 'ok' | 'denied' | 'nodevice'; modelError?: AudioModelError; probs?: () => number[]; secure?: boolean; noMediaDevices?: boolean; rate?: number } = {}) {
  const log = { trackStops: 0, ctxClosed: 0, getUserMedia: 0, spDisconnected: 0, constraints: undefined as unknown };
  let sp: { onaudioprocess: ((e: unknown) => void) | null } | null = null;
  const track = { stop: () => { log.trackStops++; } };
  const stream = { getTracks: () => [track] } as unknown as MediaStream;
  const node = () => ({ connect: () => undefined, disconnect: () => { log.spDisconnected++; } });
  const platform: AudioPlatform = {
    isSecureContext: opts.secure ?? true,
    workletUrl: null,
    mediaDevices: opts.noMediaDevices ? undefined : {
      getUserMedia: async (c) => {
        log.getUserMedia++; log.constraints = c;
        if (opts.permission === 'denied') throw Object.assign(new Error('denied'), { name: 'NotAllowedError' });
        if (opts.permission === 'nodevice') throw Object.assign(new Error('none'), { name: 'NotFoundError' });
        return stream;
      },
    },
    createContext: () => ({
      sampleRate: opts.rate ?? 16000, state: 'running', destination: {},
      resume: async () => {}, close: async () => { log.ctxClosed++; },
      createMediaStreamSource: () => node(), createGain: () => ({ gain: { value: 1 }, ...node() }),
      createScriptProcessor: () => { const n = { onaudioprocess: null as ((e: unknown) => void) | null, ...node() }; sp = n; return n; },
    }),
  };
  const states: SensorState[] = [];
  const backend = { run: async () => Float32Array.from(opts.probs?.() ?? [0.05, 0.95]), dispose: async () => {} };
  const classifier = new AudioClassifier({
    config: () => cfg.audio,
    loadBackend: async () => { if (opts.modelError) throw opts.modelError; return { backend, model }; },
  });
  const svc = new AudioDetectionService({ platform: () => platform, classifier, config: () => cfg.audio, onSensorState: (s) => states.push(s) });
  const feed = async (seconds: number, amp = 0.2) => {
    const rate = opts.rate ?? 16000; const chunk = 2048; let i = 0;
    for (let n = 0; n < seconds * rate; n += chunk) {
      sp!.onaudioprocess?.({ inputBuffer: { getChannelData: () => Float32Array.from({ length: chunk }, () => amp * Math.sin((2 * Math.PI * 300 * i++) / rate)) } });
      await sleep(0);
    }
    await sleep(20);
  };
  return { svc, log, states, feed };
}

test('permission denied -> error state with instructions, nothing left open, sensor reported as error', async () => {
  const r = rig({ permission: 'denied' });
  await r.svc.start();
  const s = r.svc.getState();
  assert.equal(s.status, 'error');
  assert.equal(s.failure, 'permission-denied');
  assert.match(s.message!, /permission/i);
  assert.equal(r.states.at(-1)!.availability, 'error');
  assert.equal(r.log.ctxClosed, 0);
});
test('no microphone device, insecure context, unsupported browser', async () => {
  const a = rig({ permission: 'nodevice' }); await a.svc.start(); assert.equal(a.svc.getState().failure, 'no-device');
  const b = rig({ secure: false }); await b.svc.start(); assert.equal(b.svc.getState().failure, 'insecure-context'); assert.equal(b.log.getUserMedia, 0);
  const c = rig({ noMediaDevices: true }); await c.svc.start(); assert.equal(c.svc.getState().failure, 'unsupported');
  assert.equal(mapAudioError({ name: 'NotReadableError' }).failure, 'in-use');
});
test('model missing: microphone is NEVER opened and the sensor is "unavailable", not negative', async () => {
  const r = rig({ modelError: new AudioModelError('model-missing', 'No audio model installed') });
  await r.svc.start();
  assert.equal(r.svc.getState().failure, 'model-missing');
  assert.equal(r.log.getUserMedia, 0);
  assert.equal(r.states.at(-1)!.availability, 'unavailable');
  assert.equal(r.states.at(-1)!.latest, null);
});
test('model load failure (invalid model) is reported as model-error', async () => {
  const r = rig({ modelError: new AudioModelError('model-invalid', 'bad onnx') });
  await r.svc.start();
  assert.equal(r.svc.getState().failure, 'model-error');
  assert.equal(r.log.getUserMedia, 0);
});
test('mic is requested with speech processing disabled', async () => {
  const r = rig(); await r.svc.start();
  const a = (r.log.constraints as { audio: Record<string, unknown> }).audio;
  assert.equal(a.noiseSuppression, false); assert.equal(a.echoCancellation, false); assert.equal(a.autoGainControl, false);
  await r.svc.stop();
});
test('listening: repeated positive windows confirm; start/stop releases track, graph and context', async () => {
  const r = rig();
  await r.svc.start();
  assert.equal(r.svc.getState().status, 'listening');
  await r.feed(4);
  const confirmed = r.states.filter((s) => s.confirmed);
  assert.ok(confirmed.length > 0, 'confirmed after repeated positive windows');
  assert.equal(confirmed[0].latest?.status, 'positive');
  assert.equal(confirmed[0].latest?.source, 'audio');
  assert.ok(r.svc.getState().windowsProcessed >= 3);
  await r.svc.stop();
  assert.equal(r.svc.getState().status, 'idle');
  assert.equal(r.log.trackStops, 1);
  assert.equal(r.log.ctxClosed, 1);
  assert.ok(r.log.spDisconnected >= 2);
  assert.equal(r.states.at(-1)!.availability, 'unavailable');
  r.svc.ingest(new Float32Array(100000), 16000); // late samples after stop are ignored
  assert.equal(r.svc.getState().windowsProcessed, 0);
});
test('negative environmental audio never confirms', async () => {
  const r = rig({ probs: () => [0.97, 0.03] });
  await r.svc.start(); await r.feed(5);
  assert.ok(r.states.every((s) => !s.confirmed));
  assert.ok(r.states.some((s) => s.latest?.status === 'negative'));
  await r.svc.stop();
});
test('silent input -> negative "silence" with null confidence (model not consulted)', async () => {
  const r = rig();
  await r.svc.start(); await r.feed(3, 0);
  const last = r.states.filter((s) => s.latest).at(-1)!;
  assert.equal(last.latest!.label, 'silence');
  assert.equal(last.latest!.confidence, null);
  assert.equal(last.confirmed, false);
  await r.svc.stop();
});
test('native 48 kHz capture is resampled to the model rate', async () => {
  const r = rig({ rate: 48000 });
  await r.svc.start();
  assert.equal(r.svc.getState().nativeSampleRate, 48000);
  await r.feed(4);
  assert.ok(r.svc.getState().windowsProcessed >= 3);
  assert.ok(r.states.some((s) => s.confirmed));
  await r.svc.stop();
});
test('restart after stop works and double start/stop are harmless', async () => {
  const r = rig();
  await Promise.all([r.svc.start(), r.svc.start()]);
  assert.equal(r.log.getUserMedia, 1);
  await r.svc.stop(); await r.svc.stop();
  await r.svc.start();
  assert.equal(r.svc.getState().status, 'listening');
  assert.equal(r.log.getUserMedia, 2);
  await r.svc.stop();
  assert.equal(r.log.trackStops, 2);
});
test('stop() while the permission prompt is open releases the late stream', async () => {
  let release!: () => void;
  const r = rig();
  const orig = r.svc as unknown as { deps: { platform: () => AudioPlatform } };
  const p = orig.deps.platform();
  const slow: AudioPlatform = { ...p, mediaDevices: { getUserMedia: async (c) => { await new Promise<void>((res) => (release = res)); return p.mediaDevices!.getUserMedia(c); } } };
  orig.deps.platform = () => slow;
  const starting = r.svc.start();
  await sleep(20);
  await r.svc.stop();
  release();
  await starting;
  assert.equal(r.svc.getState().status, 'idle');
  assert.equal(r.log.trackStops, 1);
});
test('a model that keeps failing stops the pipeline and releases the microphone', async () => {
  const r = rig({ probs: () => [0.5, 0.5, 0.5] }); // wrong length for 2 labels -> model-invalid
  await r.svc.start(); await r.feed(3);
  assert.equal(r.svc.getState().status, 'error');
  assert.equal(r.svc.getState().failure, 'model-error');
  assert.equal(r.log.trackStops, 1);
  assert.equal(r.states.at(-1)!.availability, 'error');
});
