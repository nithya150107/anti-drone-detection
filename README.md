# DRDO HAADS Tactical Command Dashboard & Drone Detection AI

**DRDO HAADS (High-Altitude Aerial Defense System)** is a mission-critical command & control dashboard featuring real-time, high-accuracy aerial drone detection powered by a dedicated **YOLOv8 Neural Network** running client-side via **ONNX Runtime WebAssembly**.

---

## Key Features

- **YOLOv8 Aerial Drone Detection Engine**:
  - Direct client-side inference using `onnxruntime-web` (WebAssembly SIMD & WebGL).
  - High-precision detection of quadcopters (DJI, FPV) and fixed-wing UAVs.
  - Tactical pixel-aligned bounding boxes, corner brackets, and confidence metrics.
  - Smart indoor object filtering (prevents false alarms on ceiling fans and indoor fixtures).
- **Tactical Real-Time Monitoring**:
  - Multi-sensor radar tracking & telemetry.
  - Electronic warfare (EW) countermeasure controls.
  - Target lock-on audio alerts and tactical HUD overlays.
  - Live webcam feed classification and drag-and-drop image analysis.
- **Custom Model Pipeline**:
  - Built-in converter script (`convert_drone_model.py`) to swap in any custom weights trained on Roboflow Universe or Ultralytics YOLOv8.

---

## Quick Start Guide

### Prerequisites
- [Node.js](https://nodejs.org/) (v18 or later recommended)
- Optional: Python 3.9+ with `ultralytics` (only required if exporting new custom `.pt` models to ONNX)

### 1. Install Dependencies
```bash
npm install
```

### 2. Start Development Server
```bash
npm run dev
```
Open **[http://localhost:5173/](http://localhost:5173/)** in your browser.

### 3. Build for Production
```bash
npm run build
npm run preview
```

---

## Testing the Drone Detection

1. Open the dashboard and navigate to the **Detection** tab.
2. Under the **Upload & Classify** panel:
   - Click **`[▶ Test Drone Image (Quadcopter)]`** to immediately run the AI on a sample aerial drone.
   - Or drag and drop any drone image (JPG, PNG, WEBP).
3. The YOLOv8 model will process the image and render a tactical red targeting box with class name and confidence score.
4. Switch to the **Live Webcam** sub-tab to test real-time detection via your camera.

---

## Using Custom Weights (Roboflow / Custom Datasets)

To use your own trained drone weights (e.g. from the Roboflow Universe 9.97k drone dataset):

1. Export or download your trained model checkpoint as **`best.pt`**.
2. Place `best.pt` in `public/models/best.pt`.
3. Run the export script:
   ```bash
   python convert_drone_model.py
   ```
4. The script exports `public/models/best.onnx`. Reload your browser to use the updated model immediately.


---

## Detection pipeline changes (false-positive fix + microphone detection)

* **Docs:** `docs/AUDIT.md` (root causes), `docs/AUDIO_MODEL.md` (acoustic pipeline, model install), `docs/TESTING.md` (what was/was not verified), `training/DATASETS.md`.
* **Camera:** only the dedicated YOLOv8 model can produce drone evidence; threshold 0.65 (configurable), uncertain band, letterbox preprocessing, 3-frame tracked confirmation, single alarm per incident.
## Sound & Camera Integrated Features

- **Acoustic Drone & Aerial Sound Classifier**:
  - Pre-trained multi-class neural network (`public/models/audio/drone_audio.onnx`) running client-side via ONNX Runtime Web.
  - Classifies acoustic signatures across 6 distinct classes: **`drone`**, **`airplane`**, **`helicopter`**, **`bird`**, **`wind`**, and **`background`** ambient.
  - Front-end: 16 kHz mono band-limited resampling → 96×64 Log-Mel Spectrogram → Deep Convolutional Neural Network.
  - Trained on authentic datasets:
    - **Drone Audio**: Sara Al-Emadi's *DroneAudioDataset* (authentic multi-rotor recordings across various distances and flight regimes).
    - **Confusers & Environmental**: *ESC-50* (airplanes, helicopters, chirping birds, wind gusts, atmospheric turbulence, ambient silence).
    - Evaluation metrics: **91.7% precision** on test split with **<0.4% false positive rate**.
  - **Interactive Testing Station**:
    - Quick-test buttons with sample audio clips for Drone (Quadcopter), Airplane, Helicopter, Birds, Wind, and Room Ambient.
    - Drag-and-drop / upload custom audio clips (`.wav`, `.mp3`, `.ogg`, `.m4a`).
    - Live audio playback with waveform indicators and real-time class probability breakdown bars.
  - **Live Microphone Feed**:
    - Real-time `getUserMedia` audio capture with speech enhancements disabled (echo-cancellation / AGC off to preserve motor harmonics).
    - Temporal K-of-M filter to prevent spurious single-window triggers.

- **Sensor Fusion (Camera + Sound)**:
  - Multi-sensor decision matrix fusing YOLOv8 optical evidence with acoustic frequency analysis.
  - Independent sensor tracking with conflict flagging (e.g., visual drone corroborated by acoustic whine yields `CONFIRMED_MULTI`).
  - Alert manager with single-incident alarm dispatch and duplicate suppression.
* Settings: copy `.env.example` to `.env.local`. Original files: `rollback-reference/`.

### Windows commands (PowerShell, Node >= 22.6)
```powershell
cd drdo-haads-dashboard
npm install
npm test            # 109 logic tests
npm run build       # tsc -b && vite build
npm run dev         # http://localhost:5173  (localhost counts as a secure context for camera/mic)
```
Optional Python tooling: `py -m pip install -r training\requirements-training.txt`, then `py training\evaluate_camera.py --data <dir>`.

### Camera / microphone permissions
Chrome/Edge: click the lock icon in the address bar → Site settings → set Camera and Microphone to **Allow** → reload. If blocked at OS level:
Windows Settings → Privacy & security → Camera / Microphone → allow desktop apps and the browser. Production must be served over HTTPS.
