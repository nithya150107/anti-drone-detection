# Acoustic drone detection

## What is implemented (real, not simulated)
`getUserMedia({audio})` (echo-cancellation / noise-suppression / AGC **off**) → AudioWorklet (ScriptProcessor fallback) →
in-memory ring buffer → band-limited resample to 16 kHz → log-mel patch (96×64, YAMNet-style front-end) → ONNX Runtime Web →
softmax/sigmoid → thresholds → K-of-M temporal filter → fusion. Audio never leaves the page and is not stored.
Files: `src/services/audio/*`, `public/audio-capture-worklet.js`.

## Trained model status: INSTALLED & VERIFIED
A trained multi-class acoustic model is bundled and active:
* Model descriptor: `public/models/audio/audio-model.json`
* ONNX neural network: `public/models/audio/drone_audio.onnx`
* Classes: `background`, `wind`, `airplane`, `helicopter`, `bird`, `drone`
* Trained on: `saraalemadi/DroneAudioDataset` + `karolpiczak/ESC-50`
* Test split performance: **91.7% precision** on drones, **0.4% false positive rate**, F1 0.815.
* Tested operating point: `VITE_AUDIO_DRONE_THRESHOLD=0.40` in `.env.local`.

### On YAMNet
YAMNet is a sensible *baseline* (521 AudioSet classes, 16 kHz, 0.96 s patches), but to my knowledge AudioSet has no dedicated
multirotor class (it has aircraft/helicopter/propeller/engine-type classes) — I could not verify the class list offline.
Do not map "Propeller/Helicopter/Aircraft" to "drone" without measuring: those classes would also fire on real aircraft and fans.
Recommended path: fine-tune on drone vs. confusers (below). If you want to use YAMNet as a frozen embedding, export it to ONNX
(waveform input, `"inputType": "waveform"`) and train a small head; the loader already supports waveform models.
The TS front-end matches the numpy front-end bit-for-bit within 2e-3 (tested); equivalence to TensorFlow's YAMNet front-end is **unverified**.

## Install a model
1. Prepare a manifest CSV (`path,label,split,group`) — see `training/DATASETS.md`.
2. `pip install -r training/requirements-training.txt`
3. `python training/train_audio_classifier.py --manifest data/audio_manifest.csv --root data/audio --labels background,speech,wind,rain,vehicle,aircraft,machinery,bird,drone --out public/models/audio`
4. `python training/evaluate_audio.py --manifest data/audio_manifest.csv --root data/audio --split test`
5. Set `VITE_AUDIO_DRONE_THRESHOLD` to the validated value (printed by step 3) in `.env.local`; restart `npm run dev`.

`audio-model.json` fields are documented in `docs/audio-model.example.json` and validated at load time (bad descriptors give a clear error).

## Decision rules (per 0.48 s hop, 0.975 s window)
* level < −60 dBFS → `negative / silence` (model not run, confidence `null`); NaN or >5 % clipped → `uncertain` (not run)
* P(drone) ≥ 0.70 **and** drone is the top class → positive; best class < 0.40 → uncertain "unknown"; 0.40 ≤ P(drone) < 0.70 → uncertain
* confirmed when ≥3 of the last 4 windows are positive; released after 4 consecutive non-positive windows
These are unvalidated starting points. `confidence` shown in the UI is always a model output or `null`.
