/**
 * audioTemporal.ts — window-level -> confirmed acoustic detection.
 *
 * Confirm when at least K of the last M windows are POSITIVE (tolerates one dropped window, rejects
 * isolated clicks / speech bursts, which produce at most a single positive). Release after
 * `releaseWindows` consecutive non-positive windows. Uncertain windows never count as positive.
 */

import type { AudioDetectionConfig } from '../../config/detectionConfig';
import type { SensorStatus } from '../../types/detection';

export interface AudioConfirmationState {
  confirmed: boolean;
  positivesInWindow: number;
  windowLength: number;
  required: { k: number; m: number };
  newlyConfirmed: boolean;
}

type TemporalConfig = Pick<AudioDetectionConfig, 'confirmK' | 'confirmM' | 'releaseWindows'>;

export class AudioTemporalFilter {
  private cfg: TemporalConfig;
  private recent: SensorStatus[] = [];
  private confirmed = false;
  private sinceLastPositive = 0;

  constructor(cfg: TemporalConfig) {
    this.cfg = cfg;
  }

  reset(): void {
    this.recent = [];
    this.confirmed = false;
    this.sinceLastPositive = 0;
  }

  push(status: SensorStatus): AudioConfirmationState {
    this.recent.push(status);
    if (this.recent.length > this.cfg.confirmM) this.recent.shift();
    this.sinceLastPositive = status === 'positive' ? 0 : this.sinceLastPositive + 1;

    const positives = this.recent.filter((s) => s === 'positive').length;
    let newly = false;
    if (!this.confirmed && positives >= this.cfg.confirmK) {
      this.confirmed = true;
      newly = true;
    } else if (this.confirmed && this.sinceLastPositive >= this.cfg.releaseWindows) {
      this.confirmed = false;
    }
    return {
      confirmed: this.confirmed,
      positivesInWindow: positives,
      windowLength: this.recent.length,
      required: { k: this.cfg.confirmK, m: this.cfg.confirmM },
      newlyConfirmed: newly,
    };
  }
}
