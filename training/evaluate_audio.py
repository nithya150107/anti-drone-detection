"""
evaluate_audio.py — evaluate an installed audio model (public/models/audio/audio-model.json) on a manifest split.

    python training/evaluate_audio.py --manifest data/audio_manifest.csv --root data/audio --split test

Runs the SAME front-end + normalisation + ONNX file the browser uses (onnxruntime), then prints the confusion
matrix, drone-vs-rest precision / recall / F1 / FPR / FNR and a threshold sweep.
"""
import argparse, json, os, sys
import numpy as np
import onnxruntime as ort

sys.path.insert(0, os.path.dirname(__file__))
from dataset_utils import (binary_metrics, check_leakage, confusion_matrix, make_patches, pick_threshold, read_manifest, threshold_sweep)  # noqa: E402


def softmax(z):
    z = z - z.max(1, keepdims=True); e = np.exp(z); return e / e.sum(1, keepdims=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--manifest", required=True); ap.add_argument("--root"); ap.add_argument("--split", default="test")
    ap.add_argument("--model-dir", default="public/models/audio"); ap.add_argument("--min-precision", type=float, default=0.95)
    a = ap.parse_args()
    cfg = json.load(open(os.path.join(a.model_dir, "audio-model.json")))
    assert cfg["inputType"] == "log_mel", "this evaluator handles log_mel models"
    labels, drone = cfg["labels"], cfg["droneLabels"]; didx = [labels.index(d) for d in drone]
    rows = read_manifest(a.manifest, a.root); check_leakage(rows)
    X, y, _ = make_patches([r for r in rows if r["split"] == a.split], labels)
    if cfg.get("normalization"): X = (X - cfg["normalization"]["mean"]) / cfg["normalization"]["std"]
    sess = ort.InferenceSession(os.path.join(a.model_dir, cfg["modelFile"])); name = sess.get_inputs()[0].name
    raw = np.concatenate([sess.run(None, {name: X[i:i + 1, None].astype(np.float32)})[0] for i in range(len(X))])
    p = softmax(raw) if cfg["outputActivation"] == "softmax" else (1 / (1 + np.exp(-raw)) if cfg["outputActivation"] == "sigmoid" else raw)
    cm = confusion_matrix(y, p.argmax(1), len(labels)); print("labels:", labels); print(cm)
    dp = p[:, didx].sum(1) if cfg["outputActivation"] != "sigmoid" else p[:, didx].max(1)
    yt = np.isin(y, didx)
    sweep = threshold_sweep(dp, yt)
    for m in sweep:
        print({k: (round(v, 3) if isinstance(v, float) else v) for k, v in m.items() if k in ("threshold", "precision", "recall", "f1", "false_positive_rate", "false_negative_rate")})
    pick = pick_threshold(sweep, a.min_precision)
    print("suggested droneThreshold:", pick["threshold"] if pick else f"none reaches precision >= {a.min_precision}")


if __name__ == "__main__":
    main()
