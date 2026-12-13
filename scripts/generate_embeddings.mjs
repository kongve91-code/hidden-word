import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline, env } from '@huggingface/transformers';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VOCAB_PATH = path.join(__dirname, 'vocab_list.json');
const OUT_BIN = path.join(__dirname, 'raw_embeddings.bin');
const CACHE_DIR = path.join(__dirname, '.cache');

env.cacheDir = CACHE_DIR;
env.allowLocalModels = true;

async function main() {
  const words = JSON.parse(fs.readFileSync(VOCAB_PATH, 'utf-8'));
  console.log(`Loaded ${words.length} words from ${VOCAB_PATH}`);

  console.log('Loading anpigon/ko-sroberta-multitask (q8)...');
  const extractor = await pipeline('feature-extraction', 'anpigon/ko-sroberta-multitask', {
    dtype: 'q8',
  });

  const BATCH_SIZE = 64;
  const DIM = 768;
  const allVectors = new Float32Array(words.length * DIM);

  const t0 = Date.now();
  for (let i = 0; i < words.length; i += BATCH_SIZE) {
    const slice = words.slice(i, i + BATCH_SIZE);
    const p1 = slice.map((w) => `단어 ${w}`);
    const p2 = slice.map((w) => `${w}의 의미`);

    const [out1, out2] = await Promise.all([
      extractor(p1, { pooling: 'mean', normalize: true }),
      extractor(p2, { pooling: 'mean', normalize: true }),
    ]);

    const d1 = out1.data;
    const d2 = out2.data;

    for (let j = 0; j < slice.length; j++) {
      const base = j * DIM;
      const outBase = (i + j) * DIM;
      let normSq = 0;
      for (let d = 0; d < DIM; d++) {
        const avg = 0.5 * (d1[base + d] + d2[base + d]);
        allVectors[outBase + d] = avg;
        normSq += avg * avg;
      }
      const invNorm = normSq > 0 ? 1 / Math.sqrt(normSq) : 0;
      for (let d = 0; d < DIM; d++) {
        allVectors[outBase + d] *= invNorm;
      }
    }

    if ((i / BATCH_SIZE) % 10 === 0 || i + BATCH_SIZE >= words.length) {
      const done = Math.min(i + BATCH_SIZE, words.length);
      const sec = ((Date.now() - t0) / 1000).toFixed(1);
      console.log(`Embedded ${done}/${words.length} (${sec}s)`);
    }
  }

  fs.writeFileSync(OUT_BIN, Buffer.from(allVectors.buffer));
  console.log(
    `Saved raw embeddings (${(allVectors.byteLength / 1024 / 1024).toFixed(2)} MB) to ${OUT_BIN}`
  );
}

main().catch((err) => {
  console.error('Embedding generation failed:', err);
  process.exit(1);
});
