export interface VocabMeta {
  dim: number;
  count: number;
  words: string[];
}

export interface ScoreResult {
  valid: boolean;
  similarity: number;
  reason?: 'INVALID_CHARS' | 'NOT_IN_DICT' | 'EXACT_MATCH' | 'SUBSTRING_MATCH' | 'DUPLICATE';
  resolvedAs?: string;
}

const HANGUL_ONLY = /^[가-힣]+$/;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export class TargetSimilarityContext {
  readonly target: string;
  readonly targetVec: Float32Array;
  readonly targetIndex: number;
  readonly rawCosines: Float32Array;
  readonly cMin: number;
  readonly q50: number;
  readonly q90: number;
  readonly r30: number;
  readonly r10: number;
  readonly r1: number;
  private readonly engine: SemanticEngine;

  constructor(engine: SemanticEngine, target: string) {
    this.engine = engine;
    this.target = target.trim();
    const resolved = engine.resolveVector(this.target);
    if (!resolved) {
      throw new Error(`Target word "${target}" could not be resolved in dictionary.`);
    }
    this.targetVec = resolved.vec;
    this.targetIndex = resolved.exactIndex;
    this.rawCosines = engine.computeAllCosines(this.targetVec);

    // Collect sorted descending cosines excluding self
    const others: number[] = [];
    others.length = this.targetIndex >= 0 ? engine.count - 1 : engine.count;
    let p = 0;
    for (let i = 0; i < engine.count; i++) {
      if (i === this.targetIndex) continue;
      others[p++] = this.rawCosines[i];
    }
    others.sort((a, b) => b - a);

    const n = others.length;
    this.r1 = others[0];
    this.r10 = others[Math.min(9, n - 1)];
    this.r30 = others[Math.min(29, n - 1)];
    this.q90 = others[Math.floor(n * 0.1)];
    this.q50 = others[Math.floor(n * 0.5)];
    this.cMin = others[n - 1];
  }

  calibrateCosine(c: number): number {
    if (c <= this.q50) {
      const denom = Math.max(this.q50 - this.cMin, 1e-9);
      return round1(5.0 + 30.0 * clamp((c - this.cMin) / denom, 0, 1));
    }
    if (c <= this.q90) {
      const denom = Math.max(this.q90 - this.q50, 1e-9);
      return round1(35.0 + 33.0 * ((c - this.q50) / denom));
    }
    if (c <= this.r30) {
      const denom = Math.max(this.r30 - this.q90, 1e-9);
      return round1(68.0 + 19.0 * ((c - this.q90) / denom));
    }
    if (c <= this.r10) {
      const denom = Math.max(this.r10 - this.r30, 1e-9);
      return round1(87.0 + 7.9 * ((c - this.r30) / denom));
    }
    const denom = Math.max(this.r1 - this.r10, 1e-9);
    return round1(95.0 + 4.6 * clamp((c - this.r10) / denom, 0, 1));
  }

  scoreIndex(idx: number): number {
    if (idx === this.targetIndex) return 100.0;
    return this.calibrateCosine(this.rawCosines[idx]);
  }

  scoreWord(rawWord: string): ScoreResult {
    const word = rawWord.trim();
    if (!word || !HANGUL_ONLY.test(word)) {
      return { valid: false, similarity: 0, reason: 'INVALID_CHARS' };
    }
    if (word === this.target) {
      return { valid: true, similarity: 100.0 };
    }
    const resolved = this.engine.resolveVector(word);
    if (!resolved) {
      return { valid: false, similarity: 0, reason: 'NOT_IN_DICT' };
    }
    const c =
      resolved.exactIndex >= 0
        ? this.rawCosines[resolved.exactIndex]
        : this.engine.dotProduct(this.targetVec, resolved.vec);
    return {
      valid: true,
      similarity: this.calibrateCosine(c),
      resolvedAs: resolved.resolvedAs,
    };
  }

  validateAndScoreHint(rawHint: string, usedHints: string[]): ScoreResult {
    const hint = rawHint.trim();
    if (!hint || !HANGUL_ONLY.test(hint)) {
      return { valid: false, similarity: 0, reason: 'INVALID_CHARS' };
    }
    if (hint === this.target) {
      return { valid: false, similarity: 0, reason: 'EXACT_MATCH' };
    }
    if (
      Math.min(hint.length, this.target.length) >= 2 &&
      (hint.includes(this.target) || this.target.includes(hint))
    ) {
      return { valid: false, similarity: 0, reason: 'SUBSTRING_MATCH' };
    }
    if (usedHints.includes(hint)) {
      return { valid: false, similarity: 0, reason: 'DUPLICATE' };
    }
    return this.scoreWord(hint);
  }

  /**
   * 힌트 5개를 모두 쓰거나 시간 초과 시 95% 이상 브릿지 힌트 자동 공개용
   */
  pickBridgeHint(usedHints: string[]): { word: string; similarity: number } {
    const candidates = this.getRankedNeighbors(usedHints, 95.0, 96.5);
    if (candidates.length > 0) {
      return candidates[candidates.length - 1]; // closest to 95.0%
    }
    const fallback = this.getRankedNeighbors(usedHints, 90.0, 99.6);
    if (fallback.length > 0) {
      return fallback[0];
    }
    return { word: this.engine.words[0], similarity: 95.0 };
  }

  getRankedNeighbors(
    excludeWords: string[],
    minSim = 0,
    maxSim = 99.6
  ): Array<{ word: string; similarity: number }> {
    const excluded = new Set(excludeWords);
    excluded.add(this.target);
    const out: Array<{ word: string; similarity: number }> = [];
    for (let i = 0; i < this.engine.count; i++) {
      const w = this.engine.words[i];
      if (excluded.has(w)) continue;
      if (
        Math.min(w.length, this.target.length) >= 2 &&
        (w.includes(this.target) || this.target.includes(w))
      ) {
        continue;
      }
      const sim = this.scoreIndex(i);
      if (sim >= minSim && sim <= maxSim) {
        out.push({ word: w, similarity: sim });
      }
    }
    out.sort((a, b) => b.similarity - a.similarity);
    return out;
  }
}

export class SemanticEngine {
  readonly dim: number;
  readonly count: number;
  readonly words: string[];
  readonly wordToIndex: Map<string, number>;
  private readonly normalizedMatrix: Float32Array;
  private readonly contextCache = new Map<string, TargetSimilarityContext>();

  private constructor(meta: VocabMeta, int8Buffer: Int8Array) {
    this.dim = meta.dim;
    this.count = meta.count;
    this.words = meta.words;
    this.wordToIndex = new Map<string, number>();
    this.normalizedMatrix = new Float32Array(this.count * this.dim);

    for (let i = 0; i < this.count; i++) {
      this.wordToIndex.set(this.words[i], i);
      const offset = i * this.dim;
      let normSq = 0;
      for (let d = 0; d < this.dim; d++) {
        const v = int8Buffer[offset + d];
        normSq += v * v;
      }
      const invNorm = normSq > 0 ? 1 / Math.sqrt(normSq) : 0;
      for (let d = 0; d < this.dim; d++) {
        this.normalizedMatrix[offset + d] = int8Buffer[offset + d] * invNorm;
      }
    }
  }

  static fromBuffers(meta: VocabMeta, int8Buffer: Int8Array): SemanticEngine {
    return new SemanticEngine(meta, int8Buffer);
  }

  static async loadFromUrl(baseUrl = '/hidden-word/'): Promise<SemanticEngine> {
    const cleanBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    const [metaRes, vecRes] = await Promise.all([
      fetch(`${cleanBase}data/vocab-meta.json`),
      fetch(`${cleanBase}data/vocab-vectors.bin`),
    ]);
    if (!metaRes.ok || !vecRes.ok) {
      throw new Error('한국어 의미 사전을 불러오지 못했습니다.');
    }
    const meta = (await metaRes.json()) as VocabMeta;
    const vecBuf = await vecRes.arrayBuffer();
    return new SemanticEngine(meta, new Int8Array(vecBuf));
  }

  hasWord(word: string): boolean {
    return this.resolveVector(word.trim()) !== null;
  }

  resolveVector(
    word: string
  ): { vec: Float32Array; exactIndex: number; resolvedAs?: string } | null {
    const clean = word.trim();
    if (!clean || !HANGUL_ONLY.test(clean)) return null;

    const exact = this.wordToIndex.get(clean);
    if (exact !== undefined) {
      const start = exact * this.dim;
      return {
        vec: this.normalizedMatrix.subarray(start, start + this.dim),
        exactIndex: exact,
      };
    }

    // Compound fallback: split into 2 known dictionary nouns (prefer >=2 char parts)
    if (clean.length >= 2) {
      let bestPair: [number, number, string] | null = null;
      let bestScore = -1;
      for (let split = 1; split < clean.length; split++) {
        const left = clean.slice(0, split);
        const right = clean.slice(split);
        const idxL = this.wordToIndex.get(left);
        const idxR = this.wordToIndex.get(right);
        if (idxL !== undefined && idxR !== undefined) {
          const score =
            (left.length >= 2 ? 2 : 0) +
            (right.length >= 2 ? 2 : 0) +
            Math.min(left.length, right.length) * 0.1;
          if (score > bestScore) {
            bestScore = score;
            bestPair = [idxL, idxR, `${left}+${right}`];
          }
        }
      }
      if (bestPair) {
        const [idxL, idxR, label] = bestPair;
        const offL = idxL * this.dim;
        const offR = idxR * this.dim;
        const vec = new Float32Array(this.dim);
        let normSq = 0;
        for (let d = 0; d < this.dim; d++) {
          const v = this.normalizedMatrix[offL + d] + this.normalizedMatrix[offR + d];
          vec[d] = v;
          normSq += v * v;
        }
        const inv = normSq > 0 ? 1 / Math.sqrt(normSq) : 0;
        for (let d = 0; d < this.dim; d++) {
          vec[d] *= inv;
        }
        return { vec, exactIndex: -1, resolvedAs: label };
      }
    }

    return null;
  }

  dotProduct(a: Float32Array, b: Float32Array): number {
    let sum = 0;
    for (let d = 0; d < this.dim; d++) {
      sum += a[d] * b[d];
    }
    return sum;
  }

  computeAllCosines(vec: Float32Array): Float32Array {
    const out = new Float32Array(this.count);
    for (let i = 0; i < this.count; i++) {
      const off = i * this.dim;
      let sum = 0;
      for (let d = 0; d < this.dim; d++) {
        sum += this.normalizedMatrix[off + d] * vec[d];
      }
      out[i] = sum;
    }
    return out;
  }

  getContext(target: string): TargetSimilarityContext {
    let ctx = this.contextCache.get(target);
    if (!ctx) {
      ctx = new TargetSimilarityContext(this, target);
      this.contextCache.set(target, ctx);
    }
    return ctx;
  }

  pairSimilarity(target: string, word: string): ScoreResult {
    try {
      return this.getContext(target).scoreWord(word);
    } catch {
      return { valid: false, similarity: 0, reason: 'NOT_IN_DICT' };
    }
  }
}
