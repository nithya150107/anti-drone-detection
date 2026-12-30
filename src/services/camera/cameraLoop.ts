/**
 * cameraLoop.ts — camera stream helpers and the inference loop.
 *
 * DetectionLoop guarantees:
 *  - at most ONE analysis in flight (the next tick is scheduled only after the previous finishes),
 *  - minimum spacing between inference starts (intervalMs),
 *  - results that finish after stop()/restart are discarded (generation token),
 *  - an exception inside analyze() never stops the loop (it is reported via onError and retried),
 *  - stop() is idempotent and start() after stop() works.
 */

export type CameraErrorKind = 'permission-denied' | 'no-device' | 'in-use' | 'insecure-context' | 'unsupported' | 'unknown';

export class CameraError extends Error {
  readonly kind: CameraErrorKind;
  constructor(kind: CameraErrorKind, message: string) {
    super(message);
    this.name = 'CameraError';
    this.kind = kind;
  }
}

export interface MediaDevicesLike {
  getUserMedia(constraints: MediaStreamConstraints): Promise<MediaStream>;
}

/** Translate a getUserMedia failure into a CameraError with an operator-readable message. */
export function mapCameraError(e: unknown, hadExactDevice: boolean): CameraError {
  const name = (e as { name?: string } | null)?.name ?? '';
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return new CameraError(
        'permission-denied',
        'Camera permission was denied. Allow camera access for this site in the browser address bar (lock icon → Site settings → Camera) and press Start again.',
      );
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return new CameraError('no-device', 'No camera was found. Connect a camera and press Start again.');
    case 'OverconstrainedError':
    case 'ConstraintNotSatisfiedError':
      return new CameraError(
        'no-device',
        hadExactDevice ? 'The selected camera is no longer available. Choose a different camera.' : 'The camera does not support the requested resolution.',
      );
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return new CameraError('in-use', 'The camera is in use by another application or could not be started. Close other apps using it and retry.');
    default:
      return new CameraError('unknown', `Camera could not be started: ${(e as Error | undefined)?.message ?? String(e)}`);
  }
}

export async function openCameraStream(
  mediaDevices: MediaDevicesLike | undefined,
  deviceId: string | undefined,
  isSecure: boolean,
): Promise<MediaStream> {
  if (!isSecure) {
    throw new CameraError('insecure-context', 'Camera access requires HTTPS (or http://localhost). Open the dashboard over HTTPS or localhost.');
  }
  if (!mediaDevices || typeof mediaDevices.getUserMedia !== 'function') {
    throw new CameraError('unsupported', 'This browser does not support camera capture (navigator.mediaDevices.getUserMedia).');
  }
  const video: MediaTrackConstraints = { width: { ideal: 1280 }, height: { ideal: 720 } };
  if (deviceId) video.deviceId = { exact: deviceId };
  try {
    return await mediaDevices.getUserMedia({ video });
  } catch (e) {
    throw mapCameraError(e, Boolean(deviceId));
  }
}

export function stopStream(stream: MediaStream | null | undefined): void {
  stream?.getTracks().forEach((t) => {
    try {
      t.stop();
    } catch {
      /* track already ended */
    }
  });
}

export interface DetectionLoopOptions<T> {
  intervalMs: number;
  /** Run one analysis. Throwing is allowed; the loop continues. */
  analyze: () => Promise<T>;
  /** Called with each completed result that belongs to the current run. */
  onResult: (result: T) => void;
  onError?: (error: unknown, consecutiveErrors: number) => void;
  /** Injected for tests. */
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

export class DetectionLoop<T> {
  private opts: DetectionLoopOptions<T>;
  private generation = 0;
  private running = false;
  private inFlight = false;
  private timer: unknown = null;
  private consecutiveErrors = 0;
  /** Number of analyses started; useful for tests/diagnostics. */
  started = 0;
  /** Results discarded because the loop was stopped/restarted mid-flight. */
  discarded = 0;

  constructor(opts: DetectionLoopOptions<T>) {
    this.opts = opts;
  }

  isRunning(): boolean {
    return this.running;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.generation += 1;
    this.consecutiveErrors = 0;
    this.schedule(0, this.generation);
  }

  stop(): void {
    this.running = false;
    this.generation += 1; // invalidates any in-flight result
    if (this.timer !== null) {
      (this.opts.clearTimer ?? ((h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>)))(this.timer);
      this.timer = null;
    }
  }

  private schedule(delay: number, gen: number): void {
    const set = this.opts.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
    this.timer = set(() => void this.tick(gen), delay);
  }

  private async tick(gen: number): Promise<void> {
    this.timer = null;
    if (!this.running || gen !== this.generation) return;
    if (this.inFlight) {
      // Defensive: should be impossible because we only schedule after completion.
      this.schedule(this.opts.intervalMs, gen);
      return;
    }
    const now = this.opts.now ?? (() => Date.now());
    const t0 = now();
    this.inFlight = true;
    this.started += 1;
    try {
      const result = await this.opts.analyze();
      if (gen === this.generation && this.running) {
        this.consecutiveErrors = 0;
        this.opts.onResult(result);
      } else {
        this.discarded += 1;
      }
    } catch (e) {
      if (gen === this.generation && this.running) {
        this.consecutiveErrors += 1;
        this.opts.onError?.(e, this.consecutiveErrors);
      }
    } finally {
      this.inFlight = false;
    }
    if (this.running && gen === this.generation) {
      const elapsed = now() - t0;
      // Back off a little when failing repeatedly so a broken model does not spin the CPU.
      const backoff = Math.min(this.consecutiveErrors * 250, 2000);
      this.schedule(Math.max(0, this.opts.intervalMs - elapsed) + backoff, gen);
    }
  }
}
