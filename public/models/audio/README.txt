Place the acoustic drone model here:

  audio-model.json   descriptor (see docs/audio-model.example.json and docs/AUDIO_MODEL.md)
  drone_audio.onnx   the model file named by "modelFile" in the descriptor

No trained audio model ships with this project. Until both files exist the dashboard reports the microphone
detector as "unavailable (no model installed)" and never produces an acoustic detection.
Produce them with:  python training/train_audio_classifier.py --help
