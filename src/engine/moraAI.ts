import { ALL_CLASSIC_WORDS, ALL_EXPANSION_WORDS } from '../data/wordPools';
import {
  AttemptNum,
  Envelope,
  GameMode,
  GuessEntry,
  HintEntry,
  MoraDifficulty,
} from './gameRules';
import { SemanticEngine } from './similarity';

/**
 * 모라 AI가 봉투를 선택 (플레이어가 고른 봉투 제외)
 */
export function pickMoraEnvelope(envelopes: Envelope[], takenEnvelopeId: string | null): Envelope {
  const avail = envelopes.filter((e) => e.id !== takenEnvelopeId);
  return avail[Math.floor(Math.random() * avail.length)];
}

/**
 * 모라 AI가 히든 워드를 선택 (방어하기 유리하거나 다의적 연상이 가능한 단어 선호)
 */
export function pickMoraHiddenWord(words: string[], usedWords: string[]): string {
  const avail = words.filter((w) => !usedWords.includes(w));
  return avail[Math.floor(Math.random() * avail.length)];
}

/**
 * 모라 수비: 1~2개의 연막/교란 힌트 후 95%+ 트리거 힌트 생성
 * - 95%+ 힌트는 후보 풀 내 다른 단어들과도 일정 수준 연관되어 추리를 어렵게 만드는 단어 우선
 */
export function generateMoraDefenseHints(
  engine: SemanticEngine,
  hiddenWord: string,
  attempt: AttemptNum,
  alreadyUsedHints: string[],
  mode: GameMode,
  difficulty: MoraDifficulty
): Array<{ word: string; similarity: number }> {
  const ctx = engine.getContext(hiddenWord);
  const used = new Set(alreadyUsedHints);
  const out: Array<{ word: string; similarity: number }> = [];

  // 1) 미끼 힌트 (1차에는 1~2개, 2차에는 1개, 3차에는 0~1개)
  const decoyCount = attempt === 1 ? 2 : attempt === 2 ? 1 : Math.random() < 0.5 ? 1 : 0;
  const decoyPool = ctx.getRankedNeighbors([...used], 56.0, 84.0);
  for (let i = 0; i < decoyCount && decoyPool.length > 0; i++) {
    const pickIdx = Math.floor(Math.random() * Math.min(decoyPool.length, 25));
    const chosen = decoyPool.splice(pickIdx, 1)[0];
    used.add(chosen.word);
    out.push(chosen);
  }

  // 2) 95%+ 종료 트리거 힌트 선택
  const minTrig = attempt === 3 && difficulty === 'standard' ? 96.0 : 95.0;
  const maxTrig = attempt === 1 ? 97.2 : attempt === 2 ? 98.2 : 99.6;
  const trigPool = ctx.getRankedNeighbors([...used], minTrig, maxTrig);
  const fallbackPool = trigPool.length > 0 ? trigPool : ctx.getRankedNeighbors([...used], 95.0, 99.6);

  if (fallbackPool.length > 0) {
    // 모라가 하드 모드일수록 다른 후보군과도 교집합이 큰 교란형 95% 힌트를 선호
    const candidates = mode === 'expansion' ? ALL_EXPANSION_WORDS : ALL_CLASSIC_WORDS;
    let bestTrigger = fallbackPool[fallbackPool.length - 1];
    if (difficulty === 'hard') {
      let bestAmbiguity = -1;
      for (const cand of fallbackPool.slice(0, 8)) {
        let confusers = 0;
        for (const w of candidates) {
          if (w === hiddenWord) continue;
          const res = engine.pairSimilarity(w, cand.word);
          if (res.valid && res.similarity >= 82) confusers += 1;
        }
        const score = confusers * 10 - (cand.similarity - 95.0);
        if (score > bestAmbiguity) {
          bestAmbiguity = score;
          bestTrigger = cand;
        }
      }
    } else {
      // Standard: pick among lower end of 95%+ zone (95.0 ~ 96.5) so clues aren't dead giveaways
      const tail = fallbackPool.slice(-Math.min(fallbackPool.length, 6));
      bestTrigger = tail[Math.floor(Math.random() * tail.length)];
    }
    out.push(bestTrigger);
  } else {
    const bridge = ctx.pickBridgeHint([...used]);
    out.push(bridge);
  }

  return out;
}

export interface MoraGuessDecision {
  guesses: string[];
  useChance: boolean;
  thought: string;
}

/**
 * 모라 공격: 공개된 모든 힌트·유사도 및 이전 오답·유사도를 교차 분석해 후보 순위 산출
 */
export function decideMoraGuess(
  engine: SemanticEngine,
  options: {
    mode: GameMode;
    envelopes: Envelope[];
    moraEnvelopeId: string | null;
    hints: HintEntry[];
    guesses: GuessEntry[];
    attempt: AttemptNum;
    chancesLeft: number;
    difficulty: MoraDifficulty;
  }
): MoraGuessDecision {
  const {
    mode,
    envelopes,
    moraEnvelopeId,
    hints,
    guesses,
    attempt,
    chancesLeft,
    difficulty,
  } = options;

  const moraWords = new Set(
    envelopes.find((e) => e.id === moraEnvelopeId)?.words ?? []
  );
  const triedWords = new Set(guesses.map((g) => g.word));

  // 후보군 구성: 모라 자신의 봉투 단어와 이미 틀린 단어 제외
  const basePool =
    mode === 'expansion'
      ? ALL_EXPANSION_WORDS
      : Array.from(new Set(envelopes.flatMap((e) => e.words)));

  const candidates = basePool.filter((w) => !moraWords.has(w) && !triedWords.has(w));

  const scored = candidates.map((cand) => {
    const ctx = engine.getContext(cand);
    let loss = 0;

    for (const h of hints) {
      const pred = ctx.scoreWord(h.word).similarity;
      // 95% 이상 힌트에 훨씬 높은 가중치 부여
      const weight = h.similarity >= 95 ? 4.0 : h.similarity >= 80 ? 1.8 : 0.7;
      const diff = pred - h.similarity;
      loss += weight * diff * diff;
    }

    for (const g of guesses) {
      const pred = ctx.scoreWord(g.word).similarity;
      const weight = 2.5;
      const diff = pred - g.similarity;
      loss += weight * diff * diff;
    }

    // Standard 모라는 1차에 약간의 노이즈를 두어 인간 플레이어가 수비할 여지를 남김
    const noiseScale = difficulty === 'hard' ? 8 : attempt === 1 ? 140 : attempt === 2 ? 55 : 15;
    const jitter = (Math.random() - 0.5) * noiseScale;

    return {
      word: cand,
      loss: loss + jitter,
      rawLoss: loss,
    };
  });

  scored.sort((a, b) => a.loss - b.loss);

  const top1 = scored[0]?.word ?? candidates[0] ?? '태풍';
  const top2 = scored[1]?.word ?? candidates[1] ?? top1;

  // 찬스 사용 판단: 2차 이상에서 1·2위 격차가 좁고 찬스가 남았을 때 전략적 사용
  const gap = (scored[1]?.rawLoss ?? 9999) - (scored[0]?.rawLoss ?? 0);
  const shouldUseChance =
    chancesLeft > 0 &&
    top2 !== top1 &&
    ((attempt === 2 && gap < 120) || (attempt === 3 && gap < 250));

  const topHints = hints.filter((h) => h.similarity >= 95).map((h) => h.word);
  const anchor = topHints[topHints.length - 1] ?? hints[hints.length - 1]?.word ?? '힌트';

  const thought = shouldUseChance
    ? `'${anchor}' 주변 유력 후보가 2개로 압축돼 찬스를 사용합니다.`
    : `'${anchor}' 유사도 패턴과 ${hints.length}개 단서를 대조 중입니다.`;

  return {
    guesses: shouldUseChance ? [top1, top2] : [top1],
    useChance: shouldUseChance,
    thought,
  };
}
