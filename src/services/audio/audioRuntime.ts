/**
 * audioRuntime.ts — app-wide wiring of the acoustic detector (classifier + mic service + fusion).
 */

import { getDetectionConfig } from '../../config/detectionConfig';
import { fusionController } from '../fusion/fusionController';
import { AudioClassifier, loadOrtAudioModel } from './audioClassifier';
import { AudioDetectionService, browserAudioPlatform } from './audioDetectionService';

export const audioClassifier = new AudioClassifier({
  config: () => getDetectionConfig().audio,
  loadBackend: () => loadOrtAudioModel(getDetectionConfig().audio.modelConfigUrl),
});

export const audioDetector = new AudioDetectionService({
  platform: browserAudioPlatform,
  classifier: audioClassifier,
  config: () => getDetectionConfig().audio,
  onSensorState: (s) => fusionController.setAudioState(s),
});
