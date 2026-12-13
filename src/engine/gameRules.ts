import {
  CLASSIC_ENVELOPES,
  Envelope,
  buildExpansionEnvelopes,
  shuffleClassicEnvelopes,
} from '../data/wordPools';

export type { Envelope } from '../data/wordPools';

export type GameMode = 'classic' | 'expansion';
export type PlayType = 'ai' | 'local2p' | 'remote';
export type MoraDifficulty = 'standard' | 'hard';
export type PlayerId = 'p1' | 'p2';
export type AttemptNum = 1 | 2 | 3;

export interface HintEntry {
  word: string;
  similarity: number;
  attempt: AttemptNum;
  autoBridge?: boolean;
}

export interface GuessEntry {
  word: string;
  similarity: number;
  correct: boolean;
  attempt: AttemptNum;
  usedChance?: boolean;
}

export interface TurnScoreEvent {
  round: 1 | 2;
  defender: PlayerId;
  attacker: PlayerId;
  hiddenWord: string;
  winner: 'attacker' | 'defender';
  attemptEnded: AttemptNum;
  pointsAwarded: number;
  hints: HintEntry[];
  guesses: GuessEntry[];
}

export type TurnSubPhase =
  | 'ENVELOPE_PICK'
  | 'HIDDEN_PICK'
  | 'DEFENSE'
  | 'ATTACK'
  | 'TURN_RESULT'
  | 'MATCH_RESULT';

export interface PlayerState {
  id: PlayerId;
  name: string;
  envelopeId: string | null;
  words: string[];
  usedWords: string[];
  currentHiddenWord: string | null;
  score: number;
  chancesLeft: number; // 찬스 (답 +1) 경기당 2회
}

export interface MatchState {
  mode: GameMode;
  playType: PlayType;
  moraDifficulty: MoraDifficulty;
  envelopes: Envelope[];
  round: 1 | 2;
  halfTurn: 1 | 2; // 1: P1 defends vs P2 attacks, 2: P2 defends vs P1 attacks
  subPhase: TurnSubPhase;
  attempt: AttemptNum; // 1차, 2차, 3차
  hintsThisTurn: HintEntry[];
  guessesThisTurn: GuessEntry[];
  hintsInCurrentAttempt: number;
  maxHintsPerAttempt: number;
  players: Record<PlayerId, PlayerState>;
  pickingPlayer: PlayerId; // used during ENVELOPE_PICK / HIDDEN_PICK
  history: TurnScoreEvent[];
}

export function createInitialMatch(options: {
  mode: GameMode;
  playType: PlayType;
  moraDifficulty?: MoraDifficulty;
  p1Name?: string;
  p2Name?: string;
  shuffleClassic?: boolean;
  seed?: number;
}): MatchState {
  const {
    mode,
    playType,
    moraDifficulty = 'standard',
    p1Name = '나',
    p2Name = playType === 'ai' ? '모라' : playType === 'local2p' ? '플레이어 2' : '상대',
    shuffleClassic = false,
    seed,
  } = options;

  const envelopes =
    mode === 'expansion'
      ? buildExpansionEnvelopes(seed)
      : shuffleClassic
      ? shuffleClassicEnvelopes()
      : CLASSIC_ENVELOPES;

  return {
    mode,
    playType,
    moraDifficulty,
    envelopes,
    round: 1,
    halfTurn: 1,
    subPhase: 'ENVELOPE_PICK',
    attempt: 1,
    hintsThisTurn: [],
    guessesThisTurn: [],
    hintsInCurrentAttempt: 0,
    maxHintsPerAttempt: 5,
    pickingPlayer: 'p1',
    history: [],
    players: {
      p1: {
        id: 'p1',
        name: p1Name,
        envelopeId: null,
        words: [],
        usedWords: [],
        currentHiddenWord: null,
        score: 0,
        chancesLeft: 2,
      },
      p2: {
        id: 'p2',
        name: p2Name,
        envelopeId: null,
        words: [],
        usedWords: [],
        currentHiddenWord: null,
        score: 0,
        chancesLeft: 2,
      },
    },
  };
}

export function getDefenderId(state: MatchState): PlayerId {
  return state.halfTurn === 1 ? 'p1' : 'p2';
}

export function getAttackerId(state: MatchState): PlayerId {
  return state.halfTurn === 1 ? 'p2' : 'p1';
}

export function getRoundMultiplier(round: 1 | 2): number {
  return round === 2 ? 2 : 1;
}

export function getAttackWinPoints(attempt: AttemptNum, round: 1 | 2): number {
  const base = attempt === 1 ? 6 : attempt === 2 ? 3 : 1;
  return base * getRoundMultiplier(round);
}

export function getDefenseHoldPoints(attempt: AttemptNum, round: 1 | 2): number {
  return attempt * getRoundMultiplier(round);
}

export function pickEnvelope(
  state: MatchState,
  playerId: PlayerId,
  envelopeId: string
): MatchState {
  const env = state.envelopes.find((e) => e.id === envelopeId);
  if (!env) return state;

  const otherId: PlayerId = playerId === 'p1' ? 'p2' : 'p1';
  if (state.players[otherId].envelopeId === envelopeId) {
    return state;
  }

  const nextPlayers = {
    ...state.players,
    [playerId]: {
      ...state.players[playerId],
      envelopeId: env.id,
      words: [...env.words],
    },
  };

  const bothPicked = nextPlayers.p1.envelopeId !== null && nextPlayers.p2.envelopeId !== null;
  return {
    ...state,
    players: nextPlayers,
    pickingPlayer: bothPicked ? 'p1' : otherId,
    subPhase: bothPicked ? 'HIDDEN_PICK' : 'ENVELOPE_PICK',
  };
}

export function pickHiddenWord(
  state: MatchState,
  playerId: PlayerId,
  word: string
): MatchState {
  const p = state.players[playerId];
  if (!p.words.includes(word) || p.usedWords.includes(word)) {
    return state;
  }
  const nextPlayers = {
    ...state.players,
    [playerId]: {
      ...p,
      currentHiddenWord: word,
      usedWords: [...p.usedWords, word],
    },
  };
  const otherId: PlayerId = playerId === 'p1' ? 'p2' : 'p1';
  const bothReady =
    nextPlayers.p1.currentHiddenWord !== null && nextPlayers.p2.currentHiddenWord !== null;

  return {
    ...state,
    players: nextPlayers,
    pickingPlayer: bothReady ? 'p1' : otherId,
    subPhase: bothReady ? 'DEFENSE' : 'HIDDEN_PICK',
    attempt: 1,
    hintsThisTurn: [],
    guessesThisTurn: [],
    hintsInCurrentAttempt: 0,
  };
}

export function applyHint(
  state: MatchState,
  hint: string,
  similarity: number,
  autoBridge = false
): MatchState {
  if (state.subPhase !== 'DEFENSE') return state;
  const entry: HintEntry = {
    word: hint,
    similarity,
    attempt: state.attempt,
    autoBridge,
  };
  const hintsThisTurn = [...state.hintsThisTurn, entry];
  const hintsInCurrentAttempt = state.hintsInCurrentAttempt + 1;

  // 95% 이상 나오거나 최대 힌트 수 도달 시 즉시 공격 페이즈로 전환
  const hit95 = similarity >= 95.0;
  const reachedLimit = hintsInCurrentAttempt >= state.maxHintsPerAttempt;

  return {
    ...state,
    hintsThisTurn,
    hintsInCurrentAttempt,
    subPhase: hit95 || reachedLimit ? 'ATTACK' : 'DEFENSE',
  };
}

export function applyGuess(
  state: MatchState,
  guesses: Array<{ word: string; similarity: number }>,
  useChance: boolean
): MatchState {
  if (state.subPhase !== 'ATTACK') return state;
  const defenderId = getDefenderId(state);
  const attackerId = getAttackerId(state);
  const defender = state.players[defenderId];
  const attacker = state.players[attackerId];
  const hiddenWord = defender.currentHiddenWord ?? '';

  const actualUseChance = useChance && attacker.chancesLeft > 0 && guesses.length === 2;
  const effectiveGuesses = actualUseChance ? guesses.slice(0, 2) : guesses.slice(0, 1);

  const newEntries: GuessEntry[] = effectiveGuesses.map((g) => ({
    word: g.word,
    similarity: g.similarity,
    correct: g.word === hiddenWord,
    attempt: state.attempt,
    usedChance: actualUseChance,
  }));

  const guessesThisTurn = [...state.guessesThisTurn, ...newEntries];
  const isCorrect = newEntries.some((e) => e.correct);
  const nextChancesLeft = actualUseChance ? attacker.chancesLeft - 1 : attacker.chancesLeft;

  if (isCorrect) {
    const pts = getAttackWinPoints(state.attempt, state.round);
    const nextPlayers = {
      ...state.players,
      [attackerId]: {
        ...attacker,
        score: attacker.score + pts,
        chancesLeft: nextChancesLeft,
      },
    };
    const event: TurnScoreEvent = {
      round: state.round,
      defender: defenderId,
      attacker: attackerId,
      hiddenWord,
      winner: 'attacker',
      attemptEnded: state.attempt,
      pointsAwarded: pts,
      hints: state.hintsThisTurn,
      guesses: guessesThisTurn,
    };
    return {
      ...state,
      players: nextPlayers,
      guessesThisTurn,
      subPhase: 'TURN_RESULT',
      history: [...state.history, event],
    };
  }

  // 오답: 수비자가 해당 차수 방어 점수 획득 (1차 1점, 2차 2점, 3차 3점 × 라운드 배수)
  const defPts = getDefenseHoldPoints(state.attempt, state.round);
  const nextPlayers = {
    ...state.players,
    [defenderId]: {
      ...defender,
      score: defender.score + defPts,
    },
    [attackerId]: {
      ...attacker,
      chancesLeft: nextChancesLeft,
    },
  };

  if (state.attempt < 3) {
    return {
      ...state,
      players: nextPlayers,
      guessesThisTurn,
      attempt: (state.attempt + 1) as AttemptNum,
      hintsInCurrentAttempt: 0,
      subPhase: 'DEFENSE',
    };
  }

  // 3차까지 모두 방어 성공 → 턴 종료
  const totalDefPts = (1 + 2 + 3) * getRoundMultiplier(state.round);
  const event: TurnScoreEvent = {
    round: state.round,
    defender: defenderId,
    attacker: attackerId,
    hiddenWord,
    winner: 'defender',
    attemptEnded: 3,
    pointsAwarded: totalDefPts,
    hints: state.hintsThisTurn,
    guesses: guessesThisTurn,
  };
  return {
    ...state,
    players: nextPlayers,
    guessesThisTurn,
    subPhase: 'TURN_RESULT',
    history: [...state.history, event],
  };
}

export function advanceAfterTurnResult(state: MatchState): MatchState {
  if (state.subPhase !== 'TURN_RESULT') return state;

  if (state.halfTurn === 1) {
    return {
      ...state,
      halfTurn: 2,
      attempt: 1,
      hintsThisTurn: [],
      guessesThisTurn: [],
      hintsInCurrentAttempt: 0,
      subPhase: 'DEFENSE',
    };
  }

  // Round 1 ended -> start Round 2 (pick new hidden words!)
  if (state.round === 1) {
    return {
      ...state,
      round: 2,
      halfTurn: 1,
      attempt: 1,
      hintsThisTurn: [],
      guessesThisTurn: [],
      hintsInCurrentAttempt: 0,
      pickingPlayer: 'p1',
      subPhase: 'HIDDEN_PICK',
      players: {
        p1: { ...state.players.p1, currentHiddenWord: null },
        p2: { ...state.players.p2, currentHiddenWord: null },
      },
    };
  }

  // Round 2 ended -> Match over!
  return {
    ...state,
    subPhase: 'MATCH_RESULT',
  };
}
