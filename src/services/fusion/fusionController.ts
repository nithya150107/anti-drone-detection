/**
 * fusionController.ts — holds the latest camera + audio SensorState, runs the fusion policy,
 * drives the AlertManager and keeps a short event log. React reads it through useSyncExternalStore
 * (see src/hooks/useFusion.ts).
 */

import { getDetectionConfig, type FusionConfig } from '../../config/detectionConfig';
import { tacticalAudio } from '../soundEffects';
import { type DetectionEvent, EMPTY_SENSOR_STATE, type FusedState, type SensorState } from '../../types/detection';
import { AlertManager, type AlertStatus } from './alertManager';
import { fuse } from './sensorFusion';

export interface FusionSnapshot {
  camera: SensorState;
  audio: SensorState;
  fused: FusedState;
  alert: AlertStatus;
  events: DetectionEvent[];
}

export interface FusionControllerDeps {
  config: () => FusionConfig;
  now?: () => number;
  /** Sound the operator alarm. Defaults to the existing tactical alarm sound. */
  notify?: (fused: FusedState) => void;
}

export class FusionController {
  private deps: FusionControllerDeps;
  private camera: SensorState = EMPTY_SENSOR_STATE;
  private audio: SensorState = EMPTY_SENSOR_STATE;
  private alerts: AlertManager;
  private events: DetectionEvent[] = [];
  private nextEventId = 1;
  private lastLevel: string | null = null;
  private listeners = new Set<() => void>();
  private snapshot: FusionSnapshot;
  private ticker: ReturnType<typeof setInterval> | null = null;

  constructor(deps: FusionControllerDeps) {
    this.deps = deps;
    const cfg = deps.config();
    this.alerts = new AlertManager(cfg, deps.notify ?? (() => tacticalAudio.playAlert()));
    this.snapshot = this.compute();
  }

  private now(): number {
    return (this.deps.now ?? Date.now)();
  }

  private compute(): FusionSnapshot {
    const now = this.now();
    const cfg = this.deps.config();
    const fused = fuse(this.camera, this.audio, cfg, now);
    const decision = this.alerts.evaluate(fused, now);

    // Event log: record level changes into any non-trivial state, and every alarm that actually sounded.
    const interesting = fused.level !== 'CLEAR' && fused.level !== 'NO_SENSORS';
    if ((interesting && fused.level !== this.lastLevel) || decision.fired) {
      this.events = [
        {
          id: this.nextEventId++,
          timestamp: now,
          level: fused.level,
          source: fused.source,
          headline: fused.headline,
          alerted: decision.fired,
          cameraLabel: fused.camera.result?.label,
          cameraConfidence: fused.camera.result?.confidence,
          audioLabel: fused.audio.result?.label,
          audioConfidence: fused.audio.result?.confidence,
        },
        ...this.events,
      ].slice(0, cfg.recentEventLimit);
    }
    this.lastLevel = fused.level;
    return { camera: this.camera, audio: this.audio, fused, alert: this.alerts.getStatus(), events: this.events };
  }

  private refresh(): void {
    this.snapshot = this.compute();
    this.listeners.forEach((l) => l());
  }

  setCameraState(s: SensorState): void {
    this.camera = s;
    this.refresh();
  }
  setAudioState(s: SensorState): void {
    this.audio = s;
    this.refresh();
  }

  /** Re-evaluate without new sensor input (lets staleness and alert re-arming progress with time). */
  tick(): void {
    this.refresh();
  }

  reset(): void {
    this.camera = EMPTY_SENSOR_STATE;
    this.audio = EMPTY_SENSOR_STATE;
    this.events = [];
    this.lastLevel = null;
    this.alerts.reset();
    this.refresh();
  }

  getSnapshot = (): FusionSnapshot => this.snapshot;

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    if (!this.ticker && typeof setInterval !== 'undefined') this.ticker = setInterval(() => this.tick(), 1000);
    return () => {
      this.listeners.delete(fn);
      if (this.listeners.size === 0 && this.ticker) {
        clearInterval(this.ticker);
        this.ticker = null;
      }
    };
  };
}

export const fusionController = new FusionController({ config: () => getDetectionConfig().fusion });
