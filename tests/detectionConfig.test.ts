import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDetectionConfig, DEFAULT_DETECTION_CONFIG, validateDetectionConfig } from '../src/config/detectionConfig.ts';

test('defaults are conservative and coherent', () => {
  const c = buildDetectionConfig({});
  assert.equal(c.camera.droneConfidence, 0.65);
  assert.ok(c.camera.uncertainConfidence < c.camera.droneConfidence);
  assert.equal(c.camera.confirmFrames, 3);
  assert.equal(c.fusion.alertOnAcousticOnly, false);
});
test('env overrides apply, invalid values are ignored', () => {
  const warn = console.warn; console.warn = () => {};
  const c = buildDetectionConfig({ VITE_CAM_DRONE_CONF: '0.8', VITE_CAM_CONFIRM_FRAMES: '5', VITE_AUDIO_DRONE_THRESHOLD: 'abc', VITE_CAM_STRONG_CONF: '9', VITE_FUSION_ALERT_ACOUSTIC_ONLY: 'true', VITE_CAM_CONFIRM_FRAMES_X: '1' });
  console.warn = warn;
  assert.equal(c.camera.droneConfidence, 0.8);
  assert.equal(c.camera.confirmFrames, 5);
  assert.equal(c.audio.droneThreshold, DEFAULT_DETECTION_CONFIG.audio.droneThreshold);
  assert.equal(c.camera.strongConfidence, DEFAULT_DETECTION_CONFIG.camera.strongConfidence);
  assert.equal(c.fusion.alertOnAcousticOnly, true);
});
test('incoherent combination falls back to defaults', () => {
  const warn = console.warn; console.warn = () => {};
  const c = buildDetectionConfig({ VITE_CAM_UNCERTAIN_CONF: '0.9' });
  console.warn = warn;
  assert.equal(c.camera.uncertainConfidence, DEFAULT_DETECTION_CONFIG.camera.uncertainConfidence);
  assert.throws(() => validateDetectionConfig({ ...DEFAULT_DETECTION_CONFIG, audio: { ...DEFAULT_DETECTION_CONFIG.audio, confirmK: 9, confirmM: 3 } }));
});
test('configs are independent copies', () => {
  const a = buildDetectionConfig({}); a.camera.droneConfidence = 0.99;
  assert.equal(buildDetectionConfig({}).camera.droneConfidence, 0.65);
});
