/**
 * sensorFusion.ts — rule-based fusion of the camera and acoustic detectors.
 *
 * This is a DECISION POLICY, not a probability model. Camera and audio confidences come from different,
 * differently-calibrated models, so they are NEVER averaged or multiplied; the fused result carries
 * confidence = null. Each sensor's own label / confidence / timestamp stays visible in `camera` / `audio`.
 * Replace the policy with a calibrated model only after both sensors have been validated on labelled data.
 *
 * Evidence per sensor (after staleness handling):
 *   confirmed    — sensor's own temporal rule satisfied (camera: N positive frames on a track; audio: K of M windows)
 *   pending      — latest result positive but not yet confirmed
 *   uncertain    — below threshold / conflicting / unreliable / stale
 *   negative     — sensor ran and found no drone evidence
 *   unavailable  — sensor not running, still initialising, or failed. NEVER treated as negative.
 *
 * Policy table (camera × audio):
 *   confirmed  × confirmed                         -> CONFIRMED_MULTI     alert
 *   confirmed  × pending|uncertain|negative|n/a    -> CONFIRMED_VISUAL    alert if alertOnVisualOnly (default on)
 *   pending    × confirmed                         -> PROBABLE            no alert (camera confirms within a few frames)
 *   negative|uncertain|n/a × confirmed             -> POSSIBLE_ACOUSTIC   alert only if alertOnAcousticOnly (default off)
 *                                                     (CONFIRMED_ACOUSTIC when that option is on)
 *   pending    × anything else                     -> POSSIBLE_VISUAL     no alert
 *   any uncertain / audio pending                  -> UNCERTAIN           no alert
 *   active sensors all negative                    -> CLEAR
 *   nothing active                                 -> NO_SENSORS
 */

import type { FusionConfig } from '../../config/detectionConfig';
import type {
  DetectionSourceLabel,
  Evidence,
  FusedState,
  FusionLevel,
  SensorResult,
  SensorState,
} from '../../types/detection';

export function classifyEvidence(state: SensorState, now: number, staleMs: number): Evidence {
  if (state.availability !== 'active') return 'unavailable';
  const r = state.latest;
  if (!r) return 'uncertain'; // active but nothing observed yet: no evidence either way
  if (now - r.timestamp > staleMs) return 'uncertain'; // stalled sensor: cannot support OR refute a detection
  if (state.confirmed) return 'confirmed';
  if (r.status === 'positive') return 'pending';
  if (r.status === 'uncertain') return 'uncertain';
  return 'negative';
}

const levelLabel = (l: FusionLevel): string =>
  ({
    CONFIRMED_MULTI: 'CONFIRMED DRONE — camera and microphone agree',
    CONFIRMED_VISUAL: 'CONFIRMED DRONE — visual detection',
    CONFIRMED_ACOUSTIC: 'CONFIRMED DRONE — acoustic detection',
    PROBABLE: 'PROBABLE DRONE — acoustic confirmed, visual confirming',
    POSSIBLE_ACOUSTIC: 'POSSIBLE DRONE — acoustic only, no visual confirmation',
    POSSIBLE_VISUAL: 'POSSIBLE DRONE — visual candidate, not yet confirmed',
    UNCERTAIN: 'UNCERTAIN — low-confidence or conflicting evidence',
    CLEAR: 'NO CONFIRMED DRONE',
    NO_SENSORS: 'NO ACTIVE SENSORS',
  })[l];

function sourceOf(level: FusionLevel): DetectionSourceLabel {
  switch (level) {
    case 'CONFIRMED_MULTI':
    case 'PROBABLE':
      return 'both';
    case 'CONFIRMED_VISUAL':
    case 'POSSIBLE_VISUAL':
      return 'visual';
    case 'CONFIRMED_ACOUSTIC':
    case 'POSSIBLE_ACOUSTIC':
      return 'acoustic';
    default:
      return 'none';
  }
}

const sensorWord = (e: Evidence): string =>
  ({ confirmed: 'confirmed', pending: 'positive, unconfirmed', uncertain: 'uncertain', negative: 'negative', unavailable: 'unavailable' })[e];

export function fuse(camera: SensorState, audio: SensorState, cfg: FusionConfig, now: number): FusedState {
  const c = classifyEvidence(camera, now, cfg.sensorStaleMs);
  const a = classifyEvidence(audio, now, cfg.sensorStaleMs);
  const reasons: string[] = [];
  let level: FusionLevel;
  let alert = false;
  let conflict = false;

  const strongAudioNegative = (): boolean => {
    const r = audio.latest;
    if (!r || r.status !== 'negative' || r.confidence === null) return false;
    return r.confidence >= cfg.strongAudioNegative && r.label !== 'silence';
  };

  if (c === 'confirmed' && a === 'confirmed') {
    level = 'CONFIRMED_MULTI';
    alert = true;
    reasons.push('Camera confirmed over consecutive frames and the acoustic detector confirmed over consecutive windows.');
  } else if (c === 'confirmed') {
    level = 'CONFIRMED_VISUAL';
    alert = cfg.alertOnVisualOnly;
    if (a === 'unavailable') reasons.push('Microphone is unavailable — absence of acoustic evidence is NOT counted against the visual detection.');
    else if (a === 'negative') {
      reasons.push('No acoustic confirmation (a distant or quiet drone may be inaudible). The visual detection is kept.');
      if (strongAudioNegative()) {
        conflict = true;
        reasons.push(`Conflict: the audio model strongly recognises "${audio.latest?.label}" instead.`);
      }
    } else reasons.push(`Acoustic evidence is ${sensorWord(a)}.`);
    if (!cfg.alertOnVisualOnly) reasons.push('Visual-only alerts are disabled by configuration.');
  } else if (a === 'confirmed' && c === 'pending') {
    level = 'PROBABLE';
    reasons.push('Acoustic detection confirmed and the camera has a positive frame that is not yet confirmed.');
  } else if (a === 'confirmed') {
    level = cfg.alertOnAcousticOnly ? 'CONFIRMED_ACOUSTIC' : 'POSSIBLE_ACOUSTIC';
    alert = cfg.alertOnAcousticOnly;
    if (c === 'unavailable') reasons.push('Camera is unavailable — no visual confirmation possible.');
    else if (c === 'uncertain') {
      conflict = true;
      reasons.push('Camera reports uncertain evidence (low score or conflicting context) while audio is confirmed.');
    } else reasons.push('Camera sees no drone. No bounding box is shown because nothing was detected visually.');
    if (!cfg.alertOnAcousticOnly) reasons.push('Acoustic-only alerts are disabled by configuration.');
  } else if (c === 'pending') {
    level = 'POSSIBLE_VISUAL';
    reasons.push(`Camera has a positive frame awaiting confirmation; audio is ${sensorWord(a)}.`);
  } else if (c === 'uncertain' || a === 'uncertain' || a === 'pending') {
    level = 'UNCERTAIN';
    if (c === 'uncertain') reasons.push('Camera evidence is below threshold, conflicting or stale.');
    if (a === 'uncertain') reasons.push('Audio evidence is below threshold, unreliable or stale.');
    if (a === 'pending') reasons.push('Audio has a positive window that is not yet confirmed.');
  } else if (c === 'unavailable' && a === 'unavailable') {
    level = 'NO_SENSORS';
    reasons.push('Neither the camera nor the microphone is running.');
  } else {
    level = 'CLEAR';
    reasons.push(`Camera: ${sensorWord(c)}. Audio: ${sensorWord(a)}.`);
    if (c === 'unavailable') reasons.push('Camera unavailable — coverage is acoustic only.');
    if (a === 'unavailable') reasons.push('Microphone unavailable — coverage is visual only.');
  }

  const result: SensorResult = {
    source: 'fused',
    label: level,
    confidence: null, // deliberately uncalibrated — see header comment
    timestamp: now,
    status: alert || level.startsWith('CONFIRMED') ? 'positive' : level === 'CLEAR' || level === 'NO_SENSORS' ? 'negative' : 'uncertain',
    details: { cameraEvidence: c, audioEvidence: a, policy: 'rule-based' },
  };

  return {
    level,
    alert,
    source: sourceOf(level),
    headline: levelLabel(level),
    reasons,
    camera: { availability: camera.availability, evidence: c, result: camera.latest },
    audio: { availability: audio.availability, evidence: a, result: audio.latest },
    conflict,
    result,
    timestamp: now,
  };
}
