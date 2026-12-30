# Test report (what was actually run, and what was not)

Environment used to author this change: Linux sandbox, Node 22.22, Python 3.12, headless Chromium 1194, **no network**
(`npm install` could not reach the registry, so `vite build`, `oxlint` and vitest were NOT run).

## Run and passing
| Check | Command | Result |
|---|---|---|
| Unit/integration tests (Node built-in runner, TS type-stripping) | `npm test` | **109 / 109 pass** |
| Python plumbing tests (manifest, leakage, metrics, front-end) | `npm run test:py` | 7 / 7 pass |
| Strict `tsc` over all of `src/` | see note | **0 errors** — against *ambient stubs* for react/lucide/onnxruntime-web/tfjs, because the real `@types` could not be installed. Run `npm run build` yourself for the authoritative check |
| Headless Chromium E2E (`tests/browser/e2e.mjs`) | needs Playwright | see below |

### Coverage of `npm test`
Camera: threshold boundaries (0.65 incl., 0.64 uncertain, old 0.15 rejected), ordinary/context objects never become drones, unknown class labels,
missing model (not retried per frame), malformed tensors (wrong shape/length/classes, NaN, logits), letterbox inverse mapping, NMS, geometry filter,
confirmation (3 frames), gap reset, release, separate tracks, restart, single-flight loop, stale-result discard, loop survives exceptions,
camera permission denied / no device / in use / unsupported / insecure, stream stop.
Audio: permission denied / no device / insecure / unsupported, **model missing ⇒ microphone never opened**, silence, NaN, clipping, wrong sample rate,
too-short input, wrong output length/NaN/range, tensor-shape mismatch, thresholds (positive/uncertain/flat/negative), K-of-M filter (isolated positives never confirm),
48 kHz capture resampled, start/stop releases track + graph + context, restart, stop during permission prompt, repeated model failure releases the mic,
TS log-mel vs numpy fixture (max abs diff < 2e-3), resampler anti-aliasing.
Fusion: all six required scenarios (+ variants: strong audio negative conflict, acoustic-only option, stale sensor, PROBABLE), alert de-duplication across sensors.

**Limitation:** audio tests use a *scripted stub model*; they verify logic and plumbing, not how well any model recognises drones.

### Headless-Chromium E2E (real browser APIs)
* Fake microphone fed from a WAV (stationary 4-tone hum, **not a drone recording**): real `getUserMedia`, `AudioContext` at 44.1 kHz, **AudioWorklet** path used,
  10 windows processed, 0 dropped, level −13.1 dBFS, K-of-M confirmation reached, `stop()` → idle, track/context released.
  Mean per-band log-mel difference to the numpy reference of the same signal: 0.098 (max 0.59, in the lowest-energy bands) — resampler/front-end behave consistently; not bit-exact.
* Real `best.onnx` on onnxruntime-web WASM through `DroneYoloDetector` (canvas letterbox): cartoon quadcopter 0.503 (Python reference 0.514, box correctly centred);
  ceiling-fan and flat sky: no box; Vite-logo: Python 0.836 but rejected here because the box is 96.5 % of the frame (geometry filter). ~270–410 ms/inference on this CPU.
This confirms the decode/preprocessing path; it is **4 images, not a validation set**.

## NOT run / not verifiable here
* `npm install`, `npm run build`, `npm run lint` (registry unreachable). The React components (`WebcamClassifier`, `DetectionTab`, `SensorFusionPanel`) were only type-checked against stubs and never rendered in a browser.
* Any real microphone or camera hardware; any real drone recording or video.
* **Precision / recall / F1 / FPR / FNR / confusion matrices on representative labelled data — none exist yet.** No claim is made that false positives improved on real-world data.
  The evidence of improvement is limited to: the ceiling-fan probe (was ≥0.15 ⇒ alarm; now rejected), and unit-tested policy.
* `training/train_audio_classifier.py` (needs PyTorch + dataset) — only `py_compile`d. Re-run `training/evaluate_*.py` on your data.
* The Vite logo scoring 0.84 shows the camera model needs hard-negative retraining.
