/**
 * cameraSensor.ts — maps a classification result (+ temporal confirmation) to the shared SensorState
 * consumed by the fusion layer. Pure.
 */

import type { SensorResult, SensorState } from '../../types/detection';
import type { ClassificationResult } from './classification';
import type { ConfirmationState } from './temporalConfirmer';

export function cameraSensorState(result: ClassificationResult, confirmation: ConfirmationState): SensorState {
  if (result.frameStatus === 'unavailable') {
    return {
      availability: 'error',
      reason: result.error ?? 'Drone detector unavailable',
      latest: null,
      confirmed: false,
    };
  }
  const best = result.boundingBoxes?.[0];
  const sensorResult: SensorResult = {
    source: 'camera',
    label: best ? best.label : 'no-drone',
    // Only the dedicated model's own score is reported; null for a frame where it found nothing.
    confidence: best ? best.score : null,
    timestamp: result.timestamp,
    status: result.frameStatus,
    details: {
      reasons: result.reasons,
      boxes: result.boundingBoxes ?? [],
      context: result.rawLabels.filter((l) => l.className.endsWith('(context)')).slice(0, 4),
      trackId: confirmation.primary?.id ?? null,
      latencyMs: result.latencyMs,
    },
  };
  return {
    availability: 'active',
    latest: sensorResult,
    confirmed: confirmation.confirmed,
    progress: confirmation.progress,
  };
}
