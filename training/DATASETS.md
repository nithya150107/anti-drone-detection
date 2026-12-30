# Datasets (verify licence, labels and contents yourself before use)

I could not download or inspect any dataset in the build environment, so the following is guidance from memory, **not verified**.

**Audio — drone positives:** public drone-audio collections exist (e.g. the "DroneAudioDataset" GitHub project and academic
drone-noise sets). Check: number of distinct recordings (not clips), drone models, distances, environments, licence.
**Audio — negatives/confusers:** ESC-50 and UrbanSound8K contain many relevant negatives (rain, wind, engine, helicopter, airplane,
car horn, birds, speech-like classes) but **do not contain drones** and are licensed CC BY-NC / CC BY-NC-3.0 — non-commercial; check suitability.
Also record your own site noise (the best negatives are from the deployment location).

**Rules the scripts enforce/expect:** every recording has a `group` id; a group appears in exactly one split (`check_leakage` aborts otherwise);
cut windows *after* splitting; class imbalance handled by loss weights; augmentation on train only; thresholds chosen on validation, numbers
reported once on test. Aim for ≥ dozens of independent recordings per class and include hard negatives (RC planes, helicopters, leaf blowers,
fans, motorcycles, wind buffeting the microphone).

**Camera:** labelled drone images/video frames (e.g. public Anti-UAV / Drone-vs-Bird style sets — verify licences) **plus hard negatives**
(birds, kites, aircraft, helicopters, ceiling fans, power lines, clouds, indoor scenes, screens). Evaluate with
`training/evaluate_camera.py --data <dir with drone/ and negative/>`; fine-tune with Ultralytics, export via `convert_drone_model.py`,
copy to `public/models/best.onnx`, and keep `VITE_YOLO_CLASSES` in the model's class order.
