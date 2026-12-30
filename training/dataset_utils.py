"""
dataset_utils.py — manifest handling, leakage checks, windowing and metrics (numpy/scipy only).

Manifest CSV columns:  path,label,split,group
  path   audio file (WAV). Relative paths are resolved against --root.
  label  class name (must be in the label list you train with)
  split  train | val | test
  group  recording/session id. Windows cut from the same recording MUST share a group, and a group may
         appear in only ONE split — otherwise near-identical windows leak between train and test.
"""
from __future__ import annotations

import csv
import os
from collections import Counter, defaultdict

import numpy as np
from scipy.io import wavfile
from scipy.signal import resample_poly

from audio_frontend import PARAMS, log_mel, patch_samples


class ManifestError(ValueError):
    pass


def read_manifest(path: str, root: str | None = None):
    rows = []
    with open(path, newline="") as f:
        for i, r in enumerate(csv.DictReader(f), start=2):
            for k in ("path", "label", "split", "group"):
                if not r.get(k):
                    raise ManifestError(f"{path}:{i}: missing '{k}'")
            if r["split"] not in ("train", "val", "test"):
                raise ManifestError(f"{path}:{i}: split must be train|val|test, got {r['split']!r}")
            p = r["path"] if os.path.isabs(r["path"]) or root is None else os.path.join(root, r["path"])
            rows.append(dict(path=p, label=r["label"], split=r["split"], group=r["group"]))
    if not rows:
        raise ManifestError("manifest is empty")
    return rows


def check_leakage(rows) -> None:
    """Raise if any group (recording) appears in more than one split, or a file appears twice."""
    splits = defaultdict(set)
    for r in rows:
        splits[r["group"]].add(r["split"])
    leaked = {g: sorted(s) for g, s in splits.items() if len(s) > 1}
    if leaked:
        raise ManifestError(f"DATA LEAKAGE: {len(leaked)} group(s) span several splits, e.g. {list(leaked.items())[:3]}")
    dup = [p for p, c in Counter(r["path"] for r in rows).items() if c > 1]
    if dup:
        raise ManifestError(f"duplicate files in manifest, e.g. {dup[:3]}")


def class_counts(rows, split: str):
    return Counter(r["label"] for r in rows if r["split"] == split)


def class_weights(labels: list[str], counts: Counter) -> np.ndarray:
    """Inverse-frequency weights, normalised to mean 1. Missing classes raise (cannot train on them)."""
    missing = [l for l in labels if counts.get(l, 0) == 0]
    if missing:
        raise ManifestError(f"no training examples for classes: {missing}")
    freq = np.array([counts[l] for l in labels], dtype=np.float64)
    w = freq.sum() / (len(labels) * freq)
    return (w / w.mean()).astype(np.float32)


def load_wav_mono(path: str, target_sr: int = PARAMS["sample_rate"]) -> np.ndarray:
    sr, x = wavfile.read(path)
    if x.dtype == np.int16:
        x = x.astype(np.float32) / 32768.0
    elif x.dtype == np.int32:
        x = x.astype(np.float32) / 2147483648.0
    elif x.dtype == np.uint8:
        x = (x.astype(np.float32) - 128.0) / 128.0
    else:
        x = x.astype(np.float32)
    if x.ndim > 1:
        x = x.mean(axis=1)
    if sr != target_sr:
        g = np.gcd(sr, target_sr)
        x = resample_poly(x, target_sr // g, sr // g).astype(np.float32)
    return x


def windows(x: np.ndarray, hop: int | None = None):
    n = patch_samples()
    hop = hop or n // 2
    if len(x) < n:
        x = np.pad(x, (0, n - len(x)))
    for s in range(0, len(x) - n + 1, hop):
        yield x[s:s + n]


def make_patches(rows, labels: list[str], hop: int | None = None):
    """Returns X [N,96,64] log-mel, y [N] class index, g [N] group id (str)."""
    X, y, g = [], [], []
    for r in rows:
        if r["label"] not in labels:
            raise ManifestError(f"label {r['label']!r} not in {labels}")
        for w in windows(load_wav_mono(r["path"]), hop):
            X.append(log_mel(w).astype(np.float32))
            y.append(labels.index(r["label"]))
            g.append(r["group"])
    return np.stack(X), np.array(y), np.array(g)


# ── metrics ──────────────────────────────────────────────────────────────────

def confusion_matrix(y_true, y_pred, n: int) -> np.ndarray:
    m = np.zeros((n, n), dtype=np.int64)
    for t, p in zip(y_true, y_pred):
        m[int(t), int(p)] += 1
    return m


def binary_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict:
    """Positive = 1 (drone). Safe divisions: undefined values are reported as None, never 0 or 1."""
    y_true, y_pred = np.asarray(y_true).astype(bool), np.asarray(y_pred).astype(bool)
    tp = int((y_true & y_pred).sum()); fp = int((~y_true & y_pred).sum())
    fn = int((y_true & ~y_pred).sum()); tn = int((~y_true & ~y_pred).sum())
    d = lambda a, b: (a / b) if b else None
    precision, recall = d(tp, tp + fp), d(tp, tp + fn)
    f1 = d(2 * precision * recall, precision + recall) if precision is not None and recall is not None and (precision + recall) else None
    return dict(tp=tp, fp=fp, fn=fn, tn=tn, precision=precision, recall=recall, f1=f1,
                false_positive_rate=d(fp, fp + tn), false_negative_rate=d(fn, fn + tp), n=int(len(y_true)),
                n_pos=int(y_true.sum()), n_neg=int((~y_true).sum()))


def threshold_sweep(scores: np.ndarray, y_true: np.ndarray, thresholds=None) -> list[dict]:
    thresholds = thresholds if thresholds is not None else np.round(np.arange(0.05, 1.0, 0.05), 2)
    out = []
    for t in thresholds:
        m = binary_metrics(y_true, scores >= t)
        m["threshold"] = float(t)
        out.append(m)
    return out


def pick_threshold(sweep: list[dict], min_precision: float = 0.95) -> dict | None:
    """Highest-recall threshold whose precision >= min_precision (None if the target is unreachable)."""
    ok = [m for m in sweep if m["precision"] is not None and m["precision"] >= min_precision and m["recall"] is not None]
    return max(ok, key=lambda m: (m["recall"], -m["threshold"])) if ok else None
