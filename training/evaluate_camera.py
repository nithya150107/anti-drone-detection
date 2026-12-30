"""
evaluate_camera.py — measure the drone detector on a LABELLED image set and sweep the confidence threshold.

    python training/evaluate_camera.py --data path/to/images --model public/models/best.onnx

  <data>/drone/     images that contain a drone      (positive)
  <data>/negative/  images with NO drone: birds, planes, kites, helicopters, ceiling fans, clouds, power lines,
                    indoor scenes, people, ... (use HARD negatives; easy negatives make precision look better than it is)

Image-level decision (same rule as the app's frame decision): positive if any detection survives
letterbox -> decode -> NMS -> geometry filter with score >= threshold. Reports precision / recall / F1 /
FPR / FNR / confusion matrix for every threshold and suggests the highest-recall threshold meeting --min-precision.
Preprocessing and decoding mirror src/services/droneYoloService.ts + camera/yoloDecode.ts.
"""
import argparse, json, os, sys
import numpy as np
import onnxruntime as ort
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from dataset_utils import binary_metrics, pick_threshold, threshold_sweep  # noqa: E402

NAMES = ["quadcopter", "fixed-wing"]
SIZE = 640
EXT = (".jpg", ".jpeg", ".png", ".bmp", ".webp")


def letterbox(im: Image.Image):
    w, h = im.size
    s = min(SIZE / w, SIZE / h)
    nw, nh = max(1, round(w * s)), max(1, round(h * s))
    px, py = (SIZE - nw) // 2, (SIZE - nh) // 2
    canvas = Image.new("RGB", (SIZE, SIZE), (114, 114, 114))
    canvas.paste(im.resize((nw, nh), Image.BILINEAR), (px, py))
    x = (np.asarray(canvas, dtype=np.float32) / 255.0).transpose(2, 0, 1)[None]
    return x, s, px, py


def iou(a, b):
    x1, y1 = max(a[0], b[0]), max(a[1], b[1]); x2, y2 = min(a[0] + a[2], b[0] + b[2]), min(a[1] + a[3], b[1] + b[3])
    i = max(0, x2 - x1) * max(0, y2 - y1); u = a[2] * a[3] + b[2] * b[3] - i
    return i / u if u > 0 else 0


def best_score(sess, path, floor=0.05, nms_iou=0.45, min_area=0.0002, max_area=0.85, max_aspect=6):
    im = Image.open(path).convert("RGB")  # NOTE: transparent PNGs are flattened onto black; use opaque images
    x, s, px, py = letterbox(im)
    out = sess.run(None, {sess.get_inputs()[0].name: x})[0][0]
    if out.shape[0] != 4 + len(NAMES):
        raise SystemExit(f"model output {out.shape} does not match {len(NAMES)} classes")
    sc = out[4:].max(0); cls = out[4:].argmax(0)
    W, H = im.size
    dets = []
    for a in np.where(sc >= floor)[0]:
        cx, cy, w, h = out[:4, a]
        x1 = min(max((cx - w / 2 - px) / s, 0), W); y1 = min(max((cy - h / 2 - py) / s, 0), H)
        x2 = min(max((cx + w / 2 - px) / s, 0), W); y2 = min(max((cy + h / 2 - py) / s, 0), H)
        bw, bh = x2 - x1, y2 - y1
        if bw < 1 or bh < 1:
            continue
        dets.append((x1, y1, bw, bh, float(sc[a]), int(cls[a])))
    dets.sort(key=lambda d: -d[4]); kept = []
    for d in dets:
        if all(k[5] != d[5] or iou(d, k) <= nms_iou for k in kept):
            kept.append(d)
    kept = [d for d in kept if min_area <= d[2] * d[3] / (W * H) <= max_area and 1 / max_aspect <= d[2] / d[3] <= max_aspect]
    return max((d[4] for d in kept), default=0.0)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True); ap.add_argument("--model", default="public/models/best.onnx")
    ap.add_argument("--min-precision", type=float, default=0.95); ap.add_argument("--out")
    a = ap.parse_args()
    sess = ort.InferenceSession(a.model)
    scores, truth, files = [], [], []
    for label, name in ((1, "drone"), (0, "negative")):
        d = os.path.join(a.data, name)
        if not os.path.isdir(d):
            raise SystemExit(f"missing folder {d}")
        for fn in sorted(os.listdir(d)):
            if fn.lower().endswith(EXT):
                scores.append(best_score(sess, os.path.join(d, fn))); truth.append(label); files.append(os.path.join(name, fn))
    scores, truth = np.array(scores), np.array(truth)
    print(f"{int(truth.sum())} drone images, {int((1 - truth).sum())} negative images")
    sweep = threshold_sweep(scores, truth)
    f = lambda v: "  n/a" if v is None else f"{v:5.3f}"
    print("thr   prec   rec    F1     FPR    FNR    TP  FP  FN  TN")
    for m in sweep:
        print(f"{m['threshold']:.2f}  {f(m['precision'])}  {f(m['recall'])}  {f(m['f1'])}  {f(m['false_positive_rate'])}  {f(m['false_negative_rate'])}  {m['tp']:3d} {m['fp']:3d} {m['fn']:3d} {m['tn']:3d}")
    pick = pick_threshold(sweep, a.min_precision)
    print("suggested droneConfidence (VITE_CAM_DRONE_CONF):", pick["threshold"] if pick else f"none reaches precision >= {a.min_precision}")
    worst = sorted([(s, fn) for s, t, fn in zip(scores, truth, files) if t == 0], reverse=True)[:10]
    print("highest-scoring NEGATIVE images (hard false positives):", [(round(float(s), 3), fn) for s, fn in worst])
    if a.out:
        json.dump(dict(sweep=sweep, suggested=pick, files=files, scores=scores.tolist(), truth=truth.tolist()), open(a.out, "w"), indent=1)


if __name__ == "__main__":
    main()
