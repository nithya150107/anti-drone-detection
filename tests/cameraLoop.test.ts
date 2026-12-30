import test from 'node:test';
import assert from 'node:assert/strict';
import { CameraError, DetectionLoop, mapCameraError, openCameraStream, stopStream } from '../src/services/camera/cameraLoop.ts';
import { sleep } from './helpers.ts';

const fakeStream = () => {
  const stops: string[] = [];
  const tracks = [{ stop: () => stops.push('a') }, { stop: () => stops.push('b') }];
  return { stream: { getTracks: () => tracks } as unknown as MediaStream, stops };
};

test('permission denial is mapped to an operator-readable error', async () => {
  const md = { getUserMedia: async () => { throw Object.assign(new Error('x'), { name: 'NotAllowedError' }); } };
  await assert.rejects(openCameraStream(md, undefined, true), (e: unknown) => e instanceof CameraError && e.kind === 'permission-denied' && /permission/i.test(e.message));
});
test('no device / in use / unsupported / insecure are distinguished', async () => {
  assert.equal(mapCameraError({ name: 'NotFoundError' }, false).kind, 'no-device');
  assert.equal(mapCameraError({ name: 'NotReadableError' }, false).kind, 'in-use');
  assert.equal(mapCameraError({ name: 'WeirdError', message: 'boom' }, false).kind, 'unknown');
  await assert.rejects(openCameraStream(undefined, undefined, true), (e: unknown) => (e as CameraError).kind === 'unsupported');
  await assert.rejects(openCameraStream({ getUserMedia: async () => fakeStream().stream }, undefined, false), (e: unknown) => (e as CameraError).kind === 'insecure-context');
});
test('successful open passes the exact deviceId constraint', async () => {
  let seen: MediaStreamConstraints | undefined;
  const { stream } = fakeStream();
  const s = await openCameraStream({ getUserMedia: async (c) => { seen = c; return stream; } }, 'cam-1', true);
  assert.equal(s, stream);
  assert.deepEqual((seen!.video as MediaTrackConstraints).deviceId, { exact: 'cam-1' });
});
test('stopStream stops every track and tolerates null / throwing tracks', () => {
  const { stream, stops } = fakeStream();
  stopStream(stream);
  assert.deepEqual(stops, ['a', 'b']);
  stopStream(null);
  stopStream({ getTracks: () => [{ stop: () => { throw new Error('ended'); } }] } as unknown as MediaStream);
});

test('loop never overlaps analyses and respects the interval', async () => {
  let concurrent = 0, maxConcurrent = 0, results = 0;
  const loop = new DetectionLoop<number>({
    intervalMs: 5,
    analyze: async () => { concurrent++; maxConcurrent = Math.max(maxConcurrent, concurrent); await sleep(20); concurrent--; return 1; },
    onResult: () => { results++; },
  });
  loop.start();
  await sleep(150);
  loop.stop();
  assert.equal(maxConcurrent, 1);
  assert.ok(results >= 3 && results <= 8, `results=${results}`);
});

test('an exception in analyze() does not stop the loop', async () => {
  let n = 0, ok = 0, errs = 0, lastCount = 0;
  const loop = new DetectionLoop<number>({
    intervalMs: 1,
    analyze: async () => { n++; if (n % 2 === 1) throw new Error('inference blew up'); return n; },
    onResult: () => { ok++; },
    onError: (_e, c) => { errs++; lastCount = c; },
  });
  loop.start();
  await sleep(700);
  loop.stop();
  assert.ok(ok >= 2, `ok=${ok}`);
  assert.ok(errs >= 2, `errs=${errs}`);
  assert.equal(lastCount, 1, 'consecutive-error counter resets after a success');
});

test('a result that finishes after stop() is discarded (no stale results)', async () => {
  let delivered = 0;
  const loop = new DetectionLoop<number>({ intervalMs: 1, analyze: async () => { await sleep(40); return 1; }, onResult: () => { delivered++; } });
  loop.start();
  await sleep(10);
  loop.stop();
  await sleep(80);
  assert.equal(delivered, 0);
  assert.equal(loop.discarded, 1);
});

test('stop() then start() restarts cleanly; double start/stop are harmless', async () => {
  let delivered = 0;
  const loop = new DetectionLoop<number>({ intervalMs: 2, analyze: async () => 1, onResult: () => { delivered++; } });
  loop.start(); loop.start();
  await sleep(40);
  loop.stop(); loop.stop();
  const afterFirst = delivered;
  assert.ok(afterFirst > 0);
  await sleep(30);
  assert.equal(delivered, afterFirst, 'no callbacks after stop');
  loop.start();
  await sleep(40);
  loop.stop();
  assert.ok(delivered > afterFirst);
  assert.equal(loop.isRunning(), false);
});
