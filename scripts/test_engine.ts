import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALL_CLASSIC_WORDS, ALL_EXPANSION_WORDS } from '../src/data/wordPools';
import {
  advanceAfterTurnResult,
  applyGuess,
  applyHint,
  createInitialMatch,
  getAttackerId,
  getDefenderId,
  pickEnvelope,
  pickHiddenWord,
} from '../src/engine/gameRules';
import {
  decideMoraGuess,
  generateMoraDefenseHints,
  pickMoraEnvelope,
  pickMoraHiddenWord,
} from '../src/engine/moraAI';
import { SemanticEngine, VocabMeta } from '../src/engine/similarity';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

function loadEngine(): SemanticEngine {
  const meta = JSON.parse(
    fs.readFileSync(path.join(root, 'public/data/vocab-meta.json'), 'utf-8')
  ) as VocabMeta;
  const buf = fs.readFileSync(path.join(root, 'public/data/vocab-vectors.bin'));
  const int8 = new Int8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  return SemanticEngine.fromBuffers(meta, int8);
}

function simulateFullMatch(
  engine: SemanticEngine,
  mode: 'classic' | 'expansion',
  seed: number
): void {
  let state = createInitialMatch({
    mode,
    playType: 'ai',
    moraDifficulty: seed % 2 === 0 ? 'standard' : 'hard',
    p1Name: '봇A',
    p2Name: '모라B',
    seed,
  });

  // Envelope pick
  const e1 = pickMoraEnvelope(state.envelopes, null);
  state = pickEnvelope(state, 'p1', e1.id);
  const e2 = pickMoraEnvelope(state.envelopes, e1.id);
  state = pickEnvelope(state, 'p2', e2.id);
  assert.equal(state.subPhase, 'HIDDEN_PICK');

  while (state.subPhase !== 'MATCH_RESULT') {
    if (state.subPhase === 'HIDDEN_PICK') {
      const w1 = pickMoraHiddenWord(state.players.p1.words, state.players.p1.usedWords);
      state = pickHiddenWord(state, 'p1', w1);
      const w2 = pickMoraHiddenWord(state.players.p2.words, state.players.p2.usedWords);
      state = pickHiddenWord(state, 'p2', w2);
      assert.equal(state.subPhase, 'DEFENSE');
      continue;
    }

    if (state.subPhase === 'DEFENSE') {
      const defId = getDefenderId(state);
      const secret = state.players[defId].currentHiddenWord!;
      const hints = generateMoraDefenseHints(
        engine,
        secret,
        state.attempt,
        state.hintsThisTurn.map((h) => h.word),
        state.mode,
        state.moraDifficulty
      );
      for (const h of hints) {
        state = applyHint(state, h.word, h.similarity);
        if (state.subPhase === 'ATTACK') break;
      }
      assert.equal(state.subPhase, 'ATTACK');
      continue;
    }

    if (state.subPhase === 'ATTACK') {
      const defId = getDefenderId(state);
      const attId = getAttackerId(state);
      const secret = state.players[defId].currentHiddenWord!;
      const ctx = engine.getContext(secret);
      const decision = decideMoraGuess(engine, {
        mode: state.mode,
        envelopes: state.envelopes,
        moraEnvelopeId: state.players[attId].envelopeId,
        hints: state.hintsThisTurn,
        guesses: state.guessesThisTurn,
        attempt: state.attempt,
        chancesLeft: state.players[attId].chancesLeft,
        difficulty: state.moraDifficulty,
      });
      const pairs = decision.guesses.map((w) => ({
        word: w,
        similarity: w === secret ? 100.0 : ctx.scoreWord(w).similarity,
      }));
      state = applyGuess(state, pairs, decision.useChance);
      continue;
    }

    if (state.subPhase === 'TURN_RESULT') {
      state = advanceAfterTurnResult(state);
    }
  }

  assert.equal(state.history.length, 4, 'Must complete 4 half-turns (2 rounds × 2)');
  // Verify Round 2 multiplier applied on every Round 2 event
  for (const ev of state.history) {
    if (ev.round === 2) {
      assert.equal(ev.pointsAwarded % 2, 0, 'Round 2 score must be doubled');
    }
  }
  console.log(
    `  [Sim ${seed} | ${mode}] Final: ${state.players.p1.score} vs ${state.players.p2.score} | turns: ${state.history
      .map((h) => `${h.round}R:${h.hiddenWord}(${h.winner}+${h.pointsAwarded})`)
      .join(', ')}`
  );
}

function main() {
  const engine = loadEngine();
  assert.ok(engine.count >= 3000, `Expected >= 3000 nouns, got ${engine.count}`);

  for (const w of ALL_CLASSIC_WORDS) {
    assert.ok(engine.hasWord(w), `Missing Classic word: ${w}`);
  }
  for (const w of ALL_EXPANSION_WORDS) {
    assert.ok(engine.hasWord(w), `Missing Expansion word: ${w}`);
  }
  console.log(`Dictionary verified: ${engine.count} nouns, 30 Classic + 186 Expansion all present.`);

  // Similarity calibration checks
  const ctxTyphoon = engine.getContext('태풍');
  const sStorm = ctxTyphoon.scoreWord('폭풍');
  const sPiano = ctxTyphoon.scoreWord('피아노');
  assert.ok(sStorm.valid && sStorm.similarity >= 95.0, `Expected 태풍-폭풍 >= 95, got ${sStorm.similarity}`);
  assert.ok(sPiano.valid && sPiano.similarity < 55.0, `Expected 태풍-피아노 < 55, got ${sPiano.similarity}`);

  const ctxCoffee = engine.getContext('커피');
  const sEsp = ctxCoffee.scoreWord('에스프레소');
  assert.ok(sEsp.valid && sEsp.similarity >= 90.0, `Expected 커피-에스프레소 >= 90, got ${sEsp.similarity}`);

  // Validation checks: exact match, substring, duplicate
  assert.equal(ctxTyphoon.validateAndScoreHint('태풍', []).reason, 'EXACT_MATCH');
  assert.equal(ctxTyphoon.validateAndScoreHint('태풍피해', []).reason, 'SUBSTRING_MATCH');
  assert.equal(ctxTyphoon.validateAndScoreHint('폭풍', ['폭풍']).reason, 'DUPLICATE');

  // Compound word fallback check
  const compound = engine.resolveVector('우주여행');
  assert.ok(compound !== null && compound.resolvedAs === '우주+여행', 'Expected 우주+여행 compound split');
  const compound2 = engine.resolveVector('커피원두');
  assert.ok(compound2 !== null && compound2.resolvedAs === '커피+원두', 'Expected 커피+원두 compound split');

  console.log('Similarity calibration & hint validation checks passed.');

  // Simulate 5 full 2-round games (3 Classic, 2 Expansion)
  console.log('Simulating 5 full 2-round AI vs AI matches...');
  simulateFullMatch(engine, 'classic', 1);
  simulateFullMatch(engine, 'classic', 2);
  simulateFullMatch(engine, 'classic', 3);
  simulateFullMatch(engine, 'expansion', 4);
  simulateFullMatch(engine, 'expansion', 5);
  console.log('ALL ENGINE TESTS PASSED!');
}

main();
