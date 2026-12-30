/**
 * alertManager.ts — the ONLY place that decides when the operator alarm sounds.
 *
 * Camera frames and audio windows update many times per second; this class turns the fused policy
 * output (`FusedState.alert`) into at most one alarm per incident:
 *   - an incident starts when fused.alert becomes true while no incident is active,
 *   - it stays active (no further alarms) while fused.alert remains true,
 *   - it ends after fused.alert has been false for `rearmClearMs` continuously,
 *   - independent of incidents, two alarms are never closer than `alertCooldownMs`.
 */

import type { FusionConfig } from '../../config/detectionConfig';
import type { FusedState } from '../../types/detection';

export type AlertPhase = 'idle' | 'active' | 'cooldown-suppressed';

export interface AlertStatus {
  phase: AlertPhase;
  /** Epoch ms of the last alarm actually sounded. */
  lastAlertAt: number | null;
  alertsFired: number;
  alertsSuppressed: number;
}

export interface AlertDecision {
  fired: boolean;
  suppressedReason?: 'incident-active' | 'cooldown';
}

export class AlertManager {
  private cfg: Pick<FusionConfig, 'rearmClearMs' | 'alertCooldownMs'>;
  private notify: (fused: FusedState) => void;
  private incidentActive = false;
  private lastTrue = 0;
  private lastAlertAt: number | null = null;
  private fired = 0;
  private suppressed = 0;
  private phase: AlertPhase = 'idle';

  constructor(cfg: Pick<FusionConfig, 'rearmClearMs' | 'alertCooldownMs'>, notify: (fused: FusedState) => void) {
    this.cfg = cfg;
    this.notify = notify;
  }

  getStatus(): AlertStatus {
    return { phase: this.phase, lastAlertAt: this.lastAlertAt, alertsFired: this.fired, alertsSuppressed: this.suppressed };
  }

  reset(): void {
    this.incidentActive = false;
    this.phase = 'idle';
  }

  evaluate(fused: FusedState, now: number): AlertDecision {
    if (fused.alert) {
      this.lastTrue = now;
      if (this.incidentActive) {
        this.suppressed += 1;
        this.phase = 'active';
        return { fired: false, suppressedReason: 'incident-active' };
      }
      this.incidentActive = true;
      if (this.lastAlertAt !== null && now - this.lastAlertAt < this.cfg.alertCooldownMs) {
        this.suppressed += 1;
        this.phase = 'cooldown-suppressed';
        return { fired: false, suppressedReason: 'cooldown' };
      }
      this.lastAlertAt = now;
      this.fired += 1;
      this.phase = 'active';
      this.notify(fused);
      return { fired: true };
    }
    if (this.incidentActive && now - this.lastTrue >= this.cfg.rearmClearMs) {
      this.incidentActive = false;
      this.phase = 'idle';
    }
    return { fired: false };
  }
}
