"""
Compress 384-dim raw Float32 embeddings into 96-dim Int8 quantized vectors
after removing global mean anisotropy and applying SVD projection.
Outputs:
- public/data/vocab-meta.json  ({ dim, count, words })
- public/data/vocab-vectors.bin (Int8 array [count, dim])
"""
import json
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
VOCAB_PATH = ROOT / "scripts" / "vocab_list.json"
RAW_BIN = ROOT / "scripts" / "raw_embeddings.bin"
OUT_DIR = ROOT / "public" / "data"
OUT_META = OUT_DIR / "vocab-meta.json"
OUT_VEC = OUT_DIR / "vocab-vectors.bin"

TARGET_DIM = 96


def main() -> None:
    words = json.loads(VOCAB_PATH.read_text(encoding="utf-8"))
    n = len(words)
    raw = np.fromfile(RAW_BIN, dtype=np.float32)
    assert raw.size % n == 0, f"Raw embedding size {raw.size} not divisible by {n}"
    raw_dim = raw.size // n
    print(f"Inferred raw_dim = {raw_dim} for {n} words")
    X = raw.reshape((n, raw_dim)).astype(np.float64)

    # 1. Remove global mean vector to fix multilingual-e5 anisotropy
    mean_vec = X.mean(axis=0, keepdims=True)
    X_centered = X - mean_vec

    # 2. SVD projection to TARGET_DIM
    U, S, Vt = np.linalg.svd(X_centered, full_matrices=False)
    explained = (S[:TARGET_DIM] ** 2).sum() / (S ** 2).sum()
    print(f"SVD {TARGET_DIM} dims explains {explained * 100:.2f}% of centered variance")

    X_proj = X_centered @ Vt[:TARGET_DIM].T

    # 3. L2-normalize each projected vector
    norms = np.linalg.norm(X_proj, axis=1, keepdims=True)
    norms = np.maximum(norms, 1e-12)
    X_norm = X_proj / norms

    # 4. Quantize each row independently to Int8 [-127, 127]
    # Because cosine similarity is scale-invariant, per-row max scaling
    # preserves full Int8 precision without needing extra scale tables!
    row_max = np.max(np.abs(X_norm), axis=1, keepdims=True)
    row_max = np.maximum(row_max, 1e-12)
    X_q = np.clip(np.round((X_norm / row_max) * 127.0), -127, 127).astype(np.int8)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    X_q.tofile(OUT_VEC)

    meta = {
        "dim": TARGET_DIM,
        "count": n,
        "words": words,
    }
    OUT_META.write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")

    vec_kb = OUT_VEC.stat().st_size / 1024
    meta_kb = OUT_META.stat().st_size / 1024
    print(f"Saved {OUT_VEC} ({vec_kb:.1f} KB) and {OUT_META} ({meta_kb:.1f} KB)")
    print(f"Total payload: {vec_kb + meta_kb:.1f} KB")


if __name__ == "__main__":
    main()
