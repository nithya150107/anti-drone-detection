/**
 * temporalConfirmer.ts — turns noisy per-frame camera decisions into a confirmed/not-confirmed state.
 *
 * Policy (all numbers from config.camera):
 *  - Only POSITIVE frames (dedicated drone model >= droneConfidence, no unresolved context conflict) count.
 *  - A positive frame is associated with an existing track by IoU, or by centre distance relative
 *    to the box size (drones can move several box-widths between frames at low frame rates).
 *    No match -> new track with 1 hit.
 *  - A track's streak continues while the gap between positives <= gapResetMs; a longer gap restarts the streak at 1.
 *  - confirmFrames hits in a streak -> track.confirmed = true (fires `newlyConfirmed` exactly once per track).
 *  - A track with no positive for releaseMs is dropped; its confirmation ends.
 *  - Uncertain / negative frames never add hits.
 */

import type { CameraDetectionConfig } from '../../config/detectionConfig';
import { iou } from './yoloDecode';

export interface TrackBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FrameObservation {
  timestamp: number;
  status: 'positive' | 'uncertain' | 'negative';
  box: TrackBox | null;
  label: string;
  score: number; // 0..1
}

export interface Track {
  id: number;
  box: TrackBox;
  label: string;
  hits: number; // positives in the current streak
  totalHits: number;
  firstSeen: number;
  lastPositive: number;
  lastScore: number;
  confirmed: boolean;
  confirmedAt: number | null;
}

export interface ConfirmationState {
  /** True while at least one confirmed track is alive. */
  confirmed: boolean;
  /** Track with the longest streak (the one to show), or null. */
  primary: Track | null;
  /** Set only on the update where a track first reached confirmation. */
  newlyConfirmed: Track | null;
  progress: { current: number; required: number };
  tracks: Track[];
}

type TrackingConfig = Pick<
  CameraDetectionConfig,
  'confirmFrames' | 'gapResetMs' | 'releaseMs' | 'trackIou' | 'trackCentreDistance'
>;

export class TemporalConfirmer {
  private cfg: TrackingConfig;
  private tracks: Track[] = [];
  private nextId = 1;

  constructor(cfg: TrackingConfig) {
    this.cfg = cfg;
  }

  reset(): void {
    this.tracks = [];
  }

  private matches(track: Track, box: TrackBox): boolean {
    if (iou(track.box, box) >= this.cfg.trackIou) return true;
    const tcx = track.box.x + track.box.width / 2;
    const tcy = track.box.y + track.box.height / 2;
    const bcx = box.x + box.width / 2;
    const bcy = box.y + box.height / 2;
    const dist = Math.hypot(tcx - bcx, tcy - bcy);
    const ref = Math.max(track.box.width, track.box.height, box.width, box.height);
    return dist <= this.cfg.trackCentreDistance * ref;
  }

  update(obs: FrameObservation): ConfirmationState {
    const { cfg } = this;
    // 1) expire stale tracks
    this.tracks = this.tracks.filter((t) => obs.timestamp - t.lastPositive <= cfg.releaseMs);

    let newlyConfirmed: Track | null = null;

    // 2) apply a positive observation
    if (obs.status === 'positive' && obs.box) {
      // nearest matching track (highest IoU, then closest centre)
      let target: Track | null = null;
      let bestIou = -1;
      for (const t of this.tracks) {
        if (!this.matches(t, obs.box)) continue;
        const v = iou(t.box, obs.box);
        if (v > bestIou) {
          bestIou = v;
          target = t;
        }
      }
      if (target) {
        const gap = obs.timestamp - target.lastPositive;
        target.hits = gap <= cfg.gapResetMs ? target.hits + 1 : 1;
        if (gap > cfg.gapResetMs && !target.confirmed) {
          target.firstSeen = obs.timestamp; // streak restarted
        }
        target.totalHits += 1;
        target.box = { ...obs.box };
        target.label = obs.label;
        target.lastPositive = obs.timestamp;
        target.lastScore = obs.score;
      } else {
        target = {
          id: this.nextId++,
          box: { ...obs.box },
          label: obs.label,
          hits: 1,
          totalHits: 1,
          firstSeen: obs.timestamp,
          lastPositive: obs.timestamp,
          lastScore: obs.score,
          confirmed: false,
          confirmedAt: null,
        };
        this.tracks.push(target);
      }
      if (!target.confirmed && target.hits >= cfg.confirmFrames) {
        target.confirmed = true;
        target.confirmedAt = obs.timestamp;
        newlyConfirmed = target;
      }
    }

    // 3) a streak that has gone quiet for longer than the gap is no longer "in progress"
    for (const t of this.tracks) {
      if (!t.confirmed && obs.timestamp - t.lastPositive > cfg.gapResetMs) t.hits = 0;
    }

    const alive = this.tracks.filter((t) => t.confirmed || t.hits > 0);
    const primary = alive.reduce<Track | null>((m, t) => (m === null || t.hits > m.hits ? t : m), null);
    const confirmed = this.tracks.some((t) => t.confirmed);
    return {
      confirmed,
      primary: confirmed ? (this.tracks.find((t) => t.confirmed) ?? primary) : primary,
      newlyConfirmed,
      progress: {
        current: confirmed ? cfg.confirmFrames : Math.min(primary?.hits ?? 0, cfg.confirmFrames),
        required: cfg.confirmFrames,
      },
      tracks: this.tracks.map((t) => ({ ...t })),
    };
  }
}
