"""
download_dataset.py — Download real audio files from public datasets and generate audio_manifest.csv.

Sources:
  1. saraalemadi/DroneAudioDataset (GitHub) for authentic multi-rotor drone acoustic recordings.
  2. karolpiczak/ESC-50 (GitHub) for environmental confusers (airplane, helicopter, birds, wind, rain/ambient).

Produces:
  training/data/audio/<label>/<file.wav>
  training/data/audio_manifest.csv
  public/samples/audio/<sample_clips.wav>
"""
import os
import sys
import csv
import json
import random
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
import numpy as np
from scipy.io import wavfile

sys.path.insert(0, os.path.dirname(__file__))
from dataset_utils import read_manifest, check_leakage, class_counts

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(BASE_DIR, "data")
AUDIO_DIR = os.path.join(DATA_DIR, "audio")
MANIFEST_PATH = os.path.join(DATA_DIR, "audio_manifest.csv")
PUBLIC_SAMPLES_DIR = os.path.join(os.path.dirname(BASE_DIR), "public", "samples", "audio")

HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"}

def download_url(url: str, dest_path: str, retries: int = 3) -> bool:
    if os.path.exists(dest_path) and os.path.getsize(dest_path) > 1000:
        return True
    os.makedirs(os.path.dirname(dest_path), exist_ok=True)
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=20) as resp:
                data = resp.read()
            with open(dest_path, "wb") as f:
                f.write(data)
            return True
        except Exception as e:
            if attempt == retries - 1:
                print(f"Failed to download {url}: {e}")
                return False

def main():
    print("=== 1. Setting up directories ===")
    os.makedirs(AUDIO_DIR, exist_ok=True)
    os.makedirs(PUBLIC_SAMPLES_DIR, exist_ok=True)

    manifest_rows = []
    download_tasks = []

    # -------------------------------------------------------------
    # Step 1: ESC-50 Environmental Audio (Airplane, Helicopter, Bird, Wind, Background)
    # -------------------------------------------------------------
    print("=== 2. Fetching ESC-50 metadata ===")
    esc_meta_url = "https://raw.githubusercontent.com/karolpiczak/ESC-50/master/meta/esc50.csv"
    req = urllib.request.Request(esc_meta_url, headers=HEADERS)
    with urllib.request.urlopen(req) as resp:
        lines = resp.read().decode("utf-8").splitlines()

    reader = csv.DictReader(lines)
    esc_rows = list(reader)

    category_mapping = {
        "airplane": "airplane",
        "helicopter": "helicopter",
        "chirping_birds": "bird",
        "wind": "wind",
        "rain": "background",
        "sea_waves": "background"
    }

    fold_split = {
        "1": "train",
        "2": "train",
        "3": "train",
        "4": "val",
        "5": "test"
    }

    esc_base_url = "https://raw.githubusercontent.com/karolpiczak/ESC-50/master/audio/"

    for row in esc_rows:
        cat = row["category"]
        if cat in category_mapping:
            label = category_mapping[cat]
            fn = row["filename"]
            fold = row["fold"]
            split = fold_split[fold]
            # Use src_file as group to guarantee zero leakage
            group = f"esc_{cat}_{row['src_file']}"
            rel_path = os.path.join(label, fn)
            local_path = os.path.join(AUDIO_DIR, rel_path)
            url = esc_base_url + fn

            download_tasks.append((url, local_path))
            manifest_rows.append({
                "path": rel_path.replace("\\", "/"),
                "label": label,
                "split": split,
                "group": group,
                "local_path": local_path
            })

    # -------------------------------------------------------------
    # Step 2: Drone Audio Dataset (Sara Al-Emadi)
    # -------------------------------------------------------------
    print("=== 3. Querying DroneAudioDataset ===")
    drone_tree_url = "https://api.github.com/repos/saraalemadi/DroneAudioDataset/git/trees/master?recursive=1"
    req = urllib.request.Request(drone_tree_url, headers=HEADERS)
    with urllib.request.urlopen(req) as resp:
        tree_data = json.loads(resp.read().decode("utf-8"))

    drone_files = [
        item["path"] for item in tree_data.get("tree", [])
        if "yes_drone" in item["path"] and item["path"].endswith(".wav")
    ]
    print(f"Found {len(drone_files)} drone audio clips in repository.")

    # Group drone clips by recording session (e.g. B_S2_D1_067-bebop)
    drone_groups = {}
    for path in drone_files:
        fn = os.path.basename(path)
        # Name format: {group}_{chunk}_.wav
        parts = fn.rsplit("_", 2)
        group_id = parts[0] if len(parts) >= 2 else fn
        if group_id not in drone_groups:
            drone_groups[group_id] = []
        drone_groups[group_id].append(path)

    print(f"Found {len(drone_groups)} distinct drone recording sessions.")
    # Select ~25 sessions to balance against other classes (~80-120 clips total)
    random.seed(42)
    selected_groups = list(drone_groups.keys())
    random.shuffle(selected_groups)
    selected_groups = selected_groups[:28]

    # Split sessions: 60% train, 20% val, 20% test
    n_groups = len(selected_groups)
    train_end = int(n_groups * 0.60)
    val_end = int(n_groups * 0.80)

    drone_raw_base = "https://raw.githubusercontent.com/saraalemadi/DroneAudioDataset/master/"

    for idx, grp in enumerate(selected_groups):
        if idx < train_end:
            split = "train"
        elif idx < val_end:
            split = "val"
        else:
            split = "test"

        for clip_path in drone_groups[grp]:
            fn = os.path.basename(clip_path)
            rel_path = os.path.join("drone", fn)
            local_path = os.path.join(AUDIO_DIR, rel_path)
            url = drone_raw_base + clip_path

            download_tasks.append((url, local_path))
            manifest_rows.append({
                "path": rel_path.replace("\\", "/"),
                "label": "drone",
                "split": split,
                "group": f"drone_{grp}",
                "local_path": local_path
            })

    # -------------------------------------------------------------
    # Step 3: Synthetic Silence / Room Ambient Baseline for Background
    # -------------------------------------------------------------
    print("=== 4. Synthesizing ambient background baselines ===")
    bg_dir = os.path.join(AUDIO_DIR, "background")
    os.makedirs(bg_dir, exist_ok=True)
    rng = np.random.default_rng(1234)
    sample_rate = 16000
    duration_s = 5

    # 15 ambient silence / slight microphone hiss recordings
    for i in range(15):
        split = "train" if i < 9 else "val" if i < 12 else "test"
        fn = f"synthetic_ambient_{i:02d}.wav"
        rel_path = os.path.join("background", fn)
        local_path = os.path.join(AUDIO_DIR, rel_path)
        
        # Subtle pink/brownian noise level between -65 dB and -45 dB
        noise_level = rng.uniform(0.0005, 0.003)
        samples = (rng.normal(0, noise_level, size=sample_rate * duration_s) * 32767).astype(np.int16)
        wavfile.write(local_path, sample_rate, samples)

        manifest_rows.append({
            "path": rel_path.replace("\\", "/"),
            "label": "background",
            "split": split,
            "group": f"ambient_baseline_{i}",
            "local_path": local_path
        })

    # -------------------------------------------------------------
    # Step 4: Execute Parallel Downloads
    # -------------------------------------------------------------
    print(f"=== 5. Downloading {len(download_tasks)} audio files in parallel ===")
    with ThreadPoolExecutor(max_workers=12) as pool:
        future_map = {pool.submit(download_url, url, path): (url, path) for url, path in download_tasks}
        completed = 0
        failed = 0
        for f in as_completed(future_map):
            success = f.result()
            if success:
                completed += 1
            else:
                failed += 1
            if (completed + failed) % 30 == 0 or (completed + failed) == len(download_tasks):
                print(f"Progress: {completed + failed}/{len(download_tasks)} files (success: {completed}, failed: {failed})")

    # Filter out any files that failed to download
    valid_rows = []
    for r in manifest_rows:
        if os.path.exists(r["local_path"]) and os.path.getsize(r["local_path"]) > 100:
            valid_rows.append(r)
        else:
            print(f"Excluding missing/corrupt file: {r['path']}")

    # -------------------------------------------------------------
    # Step 5: Write audio_manifest.csv
    # -------------------------------------------------------------
    print("=== 6. Writing audio_manifest.csv ===")
    with open(MANIFEST_PATH, "w", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["path", "label", "split", "group"])
        for r in valid_rows:
            writer.writerow([r["path"], r["label"], r["split"], r["group"]])

    print(f"Wrote manifest with {len(valid_rows)} audio clips at {MANIFEST_PATH}")

    # Check leakage
    print("=== 7. Checking for group data leakage ===")
    parsed = read_manifest(MANIFEST_PATH, AUDIO_DIR)
    check_leakage(parsed)
    print("Leakage check PASSED cleanly! No group spans multiple splits.")
    for s in ("train", "val", "test"):
        print(f"{s.upper()} counts:", dict(class_counts(parsed, s)))

    # -------------------------------------------------------------
    # Step 6: Copy representative demo samples to public/samples/audio/
    # -------------------------------------------------------------
    print("=== 8. Exporting demo samples to public/samples/audio ===")
    demo_samples = {
        "drone": "drone_quadcopter.wav",
        "airplane": "airplane_flyby.wav",
        "helicopter": "helicopter_rotor.wav",
        "bird": "birds_chirping.wav",
        "wind": "wind_gusts.wav",
        "background": "background_ambient.wav"
    }

    import shutil
    for label, target_fn in demo_samples.items():
        candidates = [r["local_path"] for r in valid_rows if r["label"] == label and r["split"] == "test"]
        if not candidates:
            candidates = [r["local_path"] for r in valid_rows if r["label"] == label]
        if candidates:
            src = candidates[0]
            dst = os.path.join(PUBLIC_SAMPLES_DIR, target_fn)
            shutil.copyfile(src, dst)
            print(f"  Copied {label} demo clip -> {dst}")

    print("\nDataset preparation COMPLETE!")

if __name__ == "__main__":
    main()
