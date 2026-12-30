"""
train_audio_classifier.py — train the acoustic drone classifier and export it for the dashboard.

    python training/train_audio_classifier.py --manifest data/audio_manifest.csv --root data/audio \
        --labels background,speech,wind,rain,vehicle,aircraft,machinery,bird,drone --drone-labels drone \
        --out public/models/audio

Produces  <out>/drone_audio.onnx  and  <out>/audio-model.json  (with TEST-split metrics recorded in it).

STATUS: written against the documented torch / onnx APIs but NOT executed in the environment where it was
authored (no PyTorch, no audio dataset available there). Run it on your own data and read the printed
validation/test report before trusting the model. The data handling, front-end and metrics it uses
(dataset_utils.py, audio_frontend.py) ARE exercised by tests (training/test_dataset_utils.py and the Node
parity test).

Design notes
  * Input = one 96x64 log-mel patch, same front-end as the browser (audio_frontend.py <-> audioFeatures.ts).
  * Splits come from the manifest and are checked for group leakage before anything is computed.
  * Class imbalance: inverse-frequency class weights in the loss.
  * Augmentation (train split only): random gain, background-noise mixing at random SNR, circular time shift,
    light SpecAugment-style masks. No augmentation is applied to val/test.
  * Model selection on validation macro-F1; the drone threshold is chosen on VALIDATION as the highest-recall
    point with precision >= --min-precision; TEST is used once at the end for the reported numbers.
"""
import argparse, json, os, sys, time
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from dataset_utils import (binary_metrics, check_leakage, class_counts, class_weights, confusion_matrix,  # noqa: E402
                           make_patches, pick_threshold, read_manifest, threshold_sweep)
from audio_frontend import PARAMS  # noqa: E402


def build_model(n_classes: int):
    import torch.nn as nn

    def block(i, o):
        return nn.Sequential(nn.Conv2d(i, o, 3, padding=1, bias=False), nn.BatchNorm2d(o), nn.ReLU(inplace=True), nn.MaxPool2d(2))

    return nn.Sequential(block(1, 16), block(16, 32), block(32, 64), block(64, 64),  # 96x64 -> 6x4
                         nn.AdaptiveAvgPool2d(1), nn.Flatten(), nn.Dropout(0.3), nn.Linear(64, n_classes))


def augment(x: np.ndarray, rng: np.random.Generator, noise_bank: np.ndarray | None):
    """x: [B,96,64] log-mel (natural-log units). Gain = additive offset in log domain."""
    x = x + rng.uniform(-1.0, 1.0, size=(len(x), 1, 1)).astype(np.float32)
    if noise_bank is not None and len(noise_bank):
        pick = noise_bank[rng.integers(0, len(noise_bank), len(x))]
        mix = rng.uniform(0.0, 0.5, size=(len(x), 1, 1)).astype(np.float32)
        x = np.log((1 - mix) * np.exp(x) + mix * np.exp(pick))
    shift = int(rng.integers(0, x.shape[1]))
    x = np.roll(x, shift, axis=1)
    for i in range(len(x)):
        if rng.random() < 0.5:
            f0 = int(rng.integers(0, x.shape[2] - 8)); x[i, :, f0:f0 + int(rng.integers(1, 8))] = x[i].mean()
        if rng.random() < 0.5:
            t0 = int(rng.integers(0, x.shape[1] - 12)); x[i, t0:t0 + int(rng.integers(1, 12)), :] = x[i].mean()
    return x.astype(np.float32)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--manifest", required=True); ap.add_argument("--root")
    ap.add_argument("--labels", required=True); ap.add_argument("--drone-labels", default="drone")
    ap.add_argument("--out", default="public/models/audio"); ap.add_argument("--epochs", type=int, default=40)
    ap.add_argument("--batch", type=int, default=64); ap.add_argument("--lr", type=float, default=1e-3)
    ap.add_argument("--min-precision", type=float, default=0.95); ap.add_argument("--seed", type=int, default=0)
    a = ap.parse_args()

    import torch, torch.nn as nn  # lazy: everything above works without torch
    labels = [s.strip() for s in a.labels.split(",")]
    drone_labels = [s.strip() for s in a.drone_labels.split(",")]
    assert all(d in labels for d in drone_labels), "--drone-labels must be a subset of --labels"
    drone_idx = [labels.index(d) for d in drone_labels]
    rng = np.random.default_rng(a.seed); torch.manual_seed(a.seed)

    rows = read_manifest(a.manifest, a.root)
    check_leakage(rows)
    print("train counts:", dict(class_counts(rows, "train")), "\nval counts:", dict(class_counts(rows, "val")), "\ntest counts:", dict(class_counts(rows, "test")))
    data = {s: make_patches([r for r in rows if r["split"] == s], labels) for s in ("train", "val", "test")}
    mean, std = float(data["train"][0].mean()), float(data["train"][0].std() + 1e-6)   # scalar normalisation from TRAIN only
    norm = lambda x: (x - mean) / std
    w = torch.tensor(class_weights(labels, class_counts(rows, "train")))
    noise_bank = data["train"][0][np.isin(data["train"][1], [i for i, l in enumerate(labels) if l not in drone_labels])]

    dev = "cuda" if torch.cuda.is_available() else "cpu"
    model = build_model(len(labels)).to(dev)
    opt = torch.optim.AdamW(model.parameters(), lr=a.lr, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, a.epochs)
    loss_fn = nn.CrossEntropyLoss(weight=w.to(dev))

    def predict(x):
        model.eval(); out = []
        with torch.no_grad():
            for i in range(0, len(x), 256):
                xb = torch.tensor(norm(x[i:i + 256]))[:, None].to(dev)
                out.append(torch.softmax(model(xb), 1).cpu().numpy())
        return np.concatenate(out)

    def macro_f1(y, p):
        f = []
        for c in range(len(labels)):
            tp = ((y == c) & (p == c)).sum(); fp = ((y != c) & (p == c)).sum(); fn = ((y == c) & (p != c)).sum()
            f.append(2 * tp / (2 * tp + fp + fn) if (2 * tp + fp + fn) else 0.0)
        return float(np.mean(f))

    Xtr, ytr, _ = data["train"]; best, best_state, stale = -1.0, None, 0
    for ep in range(a.epochs):
        model.train(); perm = rng.permutation(len(Xtr)); tot = 0.0
        for i in range(0, len(perm), a.batch):
            idx = perm[i:i + a.batch]
            xb = torch.tensor(norm(augment(Xtr[idx], rng, noise_bank)))[:, None].to(dev); yb = torch.tensor(ytr[idx]).to(dev)
            opt.zero_grad(); loss = loss_fn(model(xb), yb); loss.backward(); opt.step(); tot += float(loss) * len(idx)
        sched.step()
        pv = predict(data["val"][0]); f1 = macro_f1(data["val"][1], pv.argmax(1))
        print(f"epoch {ep + 1:3d}  loss {tot / len(perm):.4f}  val macro-F1 {f1:.3f}")
        if f1 > best: best, stale, best_state = f1, 0, {k: v.clone() for k, v in model.state_dict().items()}
        else:
            stale += 1
            if stale >= 8: print("early stop"); break
    model.load_state_dict(best_state)

    # threshold on VALIDATION, report on TEST
    pv = predict(data["val"][0]); drone_p_val = pv[:, drone_idx].sum(1); yv = np.isin(data["val"][1], drone_idx)
    sweep = threshold_sweep(drone_p_val, yv); pick = pick_threshold(sweep, a.min_precision)
    thr = pick["threshold"] if pick else 0.7
    if not pick: print(f"WARNING: no validation threshold reaches precision >= {a.min_precision}; defaulting to 0.7. The model is not good enough for alerting.")
    pt = predict(data["test"][0]); yt = data["test"][1]
    drone_p_test = pt[:, drone_idx].sum(1)
    top_is_drone = np.isin(pt.argmax(1), drone_idx)
    bm = binary_metrics(np.isin(yt, drone_idx), (drone_p_test >= thr) & top_is_drone)
    cm = confusion_matrix(yt, pt.argmax(1), len(labels))
    print("\nTEST binary (drone vs not) at threshold", thr, json.dumps(bm, indent=1))
    print("TEST confusion matrix (rows=true, cols=pred), labels =", labels, "\n", cm)

    # export
    os.makedirs(a.out, exist_ok=True)
    onnx_path = os.path.join(a.out, "drone_audio.onnx")
    model.eval().cpu()
    torch.onnx.export(model, torch.zeros(1, 1, 96, 64), onnx_path, input_names=["log_mel"], output_names=["logits"], opset_version=17, dynamo=False)
    import onnxruntime as ort
    sess = ort.InferenceSession(onnx_path); probe = norm(data["test"][0][:8])[:, None].astype(np.float32)
    onnx_logits = np.concatenate([sess.run(None, {"log_mel": probe[i:i + 1]})[0] for i in range(len(probe))])
    with torch.no_grad(): torch_logits = model(torch.tensor(probe)).numpy()
    assert np.allclose(onnx_logits, torch_logits, atol=1e-3), "ONNX export does not match PyTorch output"
    cfg = dict(modelFile="drone_audio.onnx", version=time.strftime("%Y-%m-%d"), description="Acoustic drone classifier (log-mel CNN)",
               trainedOn=os.path.basename(a.manifest), inputType="log_mel", inputShape=[1, 1, 96, 64], labels=labels, droneLabels=drone_labels,
               outputActivation="softmax", normalization=dict(mean=mean, std=std),
               frontEnd=dict(sampleRate=PARAMS["sample_rate"], windowSamples=PARAMS["window"], hopSamples=PARAMS["hop"], fftSize=PARAMS["fft"], melBins=PARAMS["mel_bins"],
                             melMinHz=PARAMS["mel_min"], melMaxHz=PARAMS["mel_max"], logOffset=PARAMS["log_offset"], patchFrames=PARAMS["patch_frames"]),
               evaluation=dict(split="test", windows=int(len(yt)), droneThresholdChosenOnValidation=thr, binary=bm, confusionMatrix=cm.tolist(), labelsOrder=labels))
    json.dump(cfg, open(os.path.join(a.out, "audio-model.json"), "w"), indent=2)
    print(f"\nWrote {onnx_path} and audio-model.json.  Set VITE_AUDIO_DRONE_THRESHOLD={thr} to match the validated operating point.")


if __name__ == "__main__":
    main()
