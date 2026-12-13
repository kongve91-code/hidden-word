"""
Verify semantic quality of compressed Int8 Korean word vectors across
10 diverse target words using the exact same target-relative calibration
as src/engine/similarity.ts.
"""
import json
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
META_PATH = ROOT / "public" / "data" / "vocab-meta.json"
VEC_PATH = ROOT / "public" / "data" / "vocab-vectors.bin"

TEST_TARGETS = [
    "태풍", "커피", "등대", "질투", "여권",
    "판결", "바이올린", "화산", "지하철", "그림자",
]


def calibrate_all(cos_vals: np.ndarray, target_idx: int) -> np.ndarray:
    mask = np.ones(len(cos_vals), dtype=bool)
    mask[target_idx] = False
    others = cos_vals[mask]
    sorted_desc = np.sort(others)[::-1]

    c_min = float(sorted_desc[-1])
    q50 = float(np.percentile(others, 50))
    q90 = float(np.percentile(others, 90))
    r30 = float(sorted_desc[min(29, len(sorted_desc) - 1)])
    r10 = float(sorted_desc[min(9, len(sorted_desc) - 1)])
    r1 = float(sorted_desc[0])

    out = np.zeros_like(cos_vals, dtype=np.float64)
    for i, c in enumerate(cos_vals):
        if i == target_idx:
            out[i] = 100.0
        elif c <= q50:
            denom = max(q50 - c_min, 1e-9)
            out[i] = 5.0 + 30.0 * np.clip((c - c_min) / denom, 0.0, 1.0)
        elif c <= q90:
            denom = max(q90 - q50, 1e-9)
            out[i] = 35.0 + 33.0 * (c - q50) / denom
        elif c <= r30:
            denom = max(r30 - q90, 1e-9)
            out[i] = 68.0 + 19.0 * (c - q90) / denom
        elif c <= r10:
            denom = max(r10 - r30, 1e-9)
            out[i] = 87.0 + 7.9 * (c - r30) / denom
        else:
            denom = max(r1 - r10, 1e-9)
            out[i] = 95.0 + 4.6 * np.clip((c - r10) / denom, 0.0, 1.0)
    return np.round(out, 1)


def main() -> None:
    meta = json.loads(META_PATH.read_text(encoding="utf-8"))
    words = meta["words"]
    dim = meta["dim"]
    count = meta["count"]

    raw = np.fromfile(VEC_PATH, dtype=np.int8).reshape((count, dim)).astype(np.float64)
    norms = np.linalg.norm(raw, axis=1, keepdims=True)
    mat = raw / np.maximum(norms, 1e-12)

    word_to_idx = {w: i for i, w in enumerate(words)}

    for target in TEST_TARGETS:
        if target not in word_to_idx:
            # Handle compound fallback check like 커피 -> 에스프레소
            print(f"[MISSING TARGET] {target}")
            continue
        idx = word_to_idx[target]
        cos_vals = mat @ mat[idx]
        sims = calibrate_all(cos_vals, idx)

        order = np.argsort(-cos_vals)
        order_no_self = [i for i in order if i != idx]

        top12 = [(words[i], float(sims[i])) for i in order_no_self[:12]]
        rank25 = (words[order_no_self[24]], float(sims[order_no_self[24]]))
        mid_i = order_no_self[len(order_no_self) // 2]
        median_w = (words[mid_i], float(sims[mid_i]))

        print(f"\n=== Target: {target} ===")
        print("  Top 12 (95%+ zone):", ", ".join(f"{w}({s}%)" for w, s in top12))
        print(f"  Rank 25 (~87%): {rank25[0]}({rank25[1]}%) | Median (~35%): {median_w[0]}({median_w[1]}%)")


if __name__ == "__main__":
    main()
