# Audit — root causes of false drone detections

Scope: `drdo-haads-dashboard/` (Vite + React 19 + TypeScript). The mounted UI path is
`App → DetectionTab → WebcamClassifier`; the Hardening/Radar/Neutralization tabs exist but are not mounted by `App.tsx`.
Originals of every replaced file are in `rollback-reference/`.

## Findings (original code)

| # | Root cause | Evidence | Fix |
|---|-----------|----------|-----|
| 1 | YOLO threshold **0.15** (`detectDronesYolo(..., 0.15)`) | Probe with the real `best.onnx`: a synthetic ceiling-fan scored 0.26–0.35 and would have alarmed | Configurable `camera.droneConfidence` (default 0.65) + uncertain band 0.35–0.65 that can never alert |
| 2 | Generic evidence could create a drone: MobileNet keywords (`helicopter`, `aircraft`, `missile`, `parachute`…), COCO `airplane`/`kite`, and a hand-made "shape analysis" (sky colour, symmetry, bright corners) were summed into `combined evidence >= 12 → DRONE DETECTED @ 65%` | `classifierService.ts` (see rollback copy) | Removed from the decision path. Only the dedicated drone model produces drone evidence; COCO can only *demote* a candidate; MobileNet is informational (stills only) |
| 3 | Everything that was not a drone was labelled **SAFE**, including "model failed to load" | `droneYoloService` returned `detected:false` on a missing model; UI showed `SAFE — NO THREAT` | Explicit states: DRONE DETECTED / DRONE CANDIDATE / UNCERTAIN / NO DRONE DETECTED / DETECTOR UNAVAILABLE |
| 4 | Preprocessing: image **stretched** to 640×640 (aspect distorted) while the model was trained/exported with Ultralytics **letterbox** (gray 114 padding) | `drawImage(el,0,0,640,640)` | Letterbox + exact inverse mapping (`yoloDecode.ts`, unit-tested) |
| 5 | Output decoding hard-coded (`8400`, 6 channels), no validation; logits/NaN/wrong-class-count would be silently decoded | | `validateYoloOutput` rejects shape/length/NaN/out-of-[0,1] outputs; layout derived from tensor dims; class list configurable |
| 6 | No temporal logic: one frame → alarm; `playAlert()` every 2 s for as long as it persisted; `playLockSound()` on every non-drone frame | `WebcamClassifier` `setInterval` + `applyResult` | `TemporalConfirmer` (IoU/centre tracking, 3 positives, gap reset, release) + single `AlertManager` (one alarm per incident, cooldown) |
| 7 | `setInterval(…, 2000)` could overlap a slow inference; stale results could land after Stop | | `DetectionLoop`: single-flight, generation token, errors don't stop the loop, restart-safe |
| 8 | `loadDroneModel` failure was retried on every frame; CDN WASM fallback pinned a different ORT version than the installed package | | Failure memoised (explicit retry only); WASM served from `/public` only |
| 9 | "Audio" = `soundEffects.ts` playing alarm tones. **No microphone analysis existed.** | | New acoustic pipeline (see AUDIO_MODEL.md) |
| 10 | Camera permission errors collapsed into one generic message; unplugging the camera was not detected | | `CameraError` kinds + `track.onended` handling |

## Finding about the model itself (important)
`public/models/best.onnx` (Ultralytics 8.4.142, classes `{0: quadcopter, 1: fixed-wing}`, input 1×3×640×640, output 1×6×8400, verified with onnxruntime) is a genuine dedicated drone detector and the class mapping/tensor layout in the original code was correct.
**However it produces confident false positives on its own**: the Vite template logo scored **0.78–0.84** (above any sensible threshold). A higher threshold, confirmation over frames and context checks reduce but cannot remove this; in the probe the logo was only rejected because its box covered 96.5 % of the frame (geometry filter). The durable fix is retraining/fine-tuning with hard negatives (`training/evaluate_camera.py` ranks your worst negatives). No improvement in precision is claimed here: **no labelled drone/negative test set was available**, so precision/recall of the camera model are unmeasured.
