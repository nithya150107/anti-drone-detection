"""Plumbing tests for dataset_utils / audio_frontend (synthetic tones — NOT a drone dataset, tests code paths only)."""
import csv, os, sys, tempfile, unittest
import numpy as np
from scipy.io import wavfile
sys.path.insert(0, os.path.dirname(__file__))
import audio_frontend as af
import dataset_utils as du


class T(unittest.TestCase):
    def manifest(self, rows):
        d = tempfile.mkdtemp(); p = os.path.join(d, "m.csv")
        with open(p, "w", newline="") as f:
            w = csv.writer(f); w.writerow(["path", "label", "split", "group"]); w.writerows(rows)
        return p, d

    def test_leakage_detected(self):
        p, d = self.manifest([("a.wav", "drone", "train", "rec1"), ("b.wav", "drone", "test", "rec1")])
        with self.assertRaises(du.ManifestError): du.check_leakage(du.read_manifest(p, d))

    def test_clean_split_passes_and_bad_split_rejected(self):
        p, d = self.manifest([("a.wav", "drone", "train", "r1"), ("b.wav", "bg", "test", "r2")]); du.check_leakage(du.read_manifest(p, d))
        p2, d2 = self.manifest([("a.wav", "drone", "dev", "r1")])
        with self.assertRaises(du.ManifestError): du.read_manifest(p2, d2)

    def test_class_weights(self):
        w = du.class_weights(["a", "b"], du.Counter({"a": 90, "b": 10}))
        self.assertGreater(w[1], w[0]); self.assertAlmostEqual(float(w.mean()), 1.0, places=5)
        with self.assertRaises(du.ManifestError): du.class_weights(["a", "b"], du.Counter({"a": 5}))

    def test_metrics(self):
        m = du.binary_metrics(np.array([1, 1, 0, 0, 0]), np.array([1, 0, 1, 0, 0]))
        self.assertEqual((m["tp"], m["fp"], m["fn"], m["tn"]), (1, 1, 1, 2))
        self.assertAlmostEqual(m["precision"], 0.5); self.assertAlmostEqual(m["false_positive_rate"], 1 / 3)
        self.assertIsNone(du.binary_metrics(np.array([0, 0]), np.array([0, 0]))["precision"])  # undefined, not 0/1
        cm = du.confusion_matrix([0, 1, 1], [0, 1, 0], 2); self.assertEqual(cm.tolist(), [[1, 0], [1, 1]])

    def test_pick_threshold(self):
        s = np.array([.9, .8, .7, .3, .2, .6]); y = np.array([1, 1, 0, 0, 0, 1])
        pick = du.pick_threshold(du.threshold_sweep(s, y), 0.99); self.assertIsNotNone(pick); self.assertGreaterEqual(pick["threshold"], 0.75)

    def test_wav_resample_and_patches(self):
        d = tempfile.mkdtemp(); t = np.arange(48000 * 3) / 48000
        wavfile.write(os.path.join(d, "t.wav"), 48000, (0.3 * np.sin(2 * np.pi * 440 * t) * 32767).astype(np.int16))
        x = du.load_wav_mono(os.path.join(d, "t.wav")); self.assertEqual(len(x), 16000 * 3)
        p, _ = self.manifest([("t.wav", "drone", "train", "g1")])
        X, y, g = du.make_patches(du.read_manifest(p, d), ["bg", "drone"])
        self.assertEqual(X.shape[1:], (96, 64)); self.assertTrue((y == 1).all()); self.assertGreaterEqual(len(X), 2)

    def test_frontend_shape_and_determinism(self):
        x = af.test_signal(af.patch_samples()); a = af.log_mel(x); b = af.log_mel(x)
        self.assertEqual(a.shape, (96, 64)); np.testing.assert_array_equal(a, b); self.assertTrue(np.isfinite(a).all())
        self.assertTrue((af.mel_filterbank()[0] == 0).all())


if __name__ == "__main__":
    unittest.main()
