import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronRight,
  Copy,
  Download,
  Eye,
  EyeOff,
  HelpCircle,
  MessageCircle,
  Play,
  RotateCcw,
  Send,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  Users,
  WifiOff,
  Zap,
} from 'lucide-react';
import {
  AttemptNum,
  GameMode,
  MatchState,
  MoraDifficulty,
  PlayerId,
  advanceAfterTurnResult,
  applyGuess,
  applyHint,
  createInitialMatch,
  getAttackerId,
  getDefenderId,
  getRoundMultiplier,
  pickEnvelope,
  pickHiddenWord,
} from './engine/gameRules';
import {
  decideMoraGuess,
  generateMoraDefenseHints,
  pickMoraEnvelope,
  pickMoraHiddenWord,
} from './engine/moraAI';
import { SemanticEngine } from './engine/similarity';
import {
  AllStats,
  computeChallengeScore,
  getLeaderboard,
  loadStats,
  recordMatchResult,
  saveNickname,
} from './engine/storage';
import { P2PMessage, RemoteRoomClient } from './net/p2p';
import { RulesModal } from './components/RulesModal';
import { VocabDrawer } from './components/VocabDrawer';
import { RoomModal } from './components/RoomModal';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface ChatItem {
  sender: string;
  text: string;
  ts: number;
  mine: boolean;
}

const VALIDATION_MESSAGES: Record<string, string> = {
  INVALID_CHARS: '공백이나 기호 없이 한글 명사만 입력해주세요.',
  NOT_IN_DICT: '사전에 없는 단어입니다. 다른 한국어 명사를 입력해주세요.',
  EXACT_MATCH: '정답 단어 자체는 힌트로 낼 수 없습니다.',
  SUBSTRING_MATCH: '정답 단어가 직접 포함된 힌트는 사용할 수 없습니다.',
  DUPLICATE: '이미 이번 차례에 제출한 힌트입니다.',
};

function getSimColor(sim: number): string {
  if (sim >= 95) return '#B4F05E';
  if (sim >= 85) return '#38BDF8';
  if (sim >= 65) return '#FBBF24';
  return '#64748B';
}

export default function App() {
  const [engine, setEngine] = useState<SemanticEngine | null>(null);
  const [engineError, setEngineError] = useState<string>('');
  const [stats, setStats] = useState<AllStats>(() => loadStats());
  const [rankingTab, setRankingTab] = useState<GameMode>('classic');
  const [nickInput, setNickInput] = useState(stats.nickname);
  const [editingNick, setEditingNick] = useState(false);

  const [rulesOpen, setRulesOpen] = useState(false);
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [aiSheetOpen, setAiSheetOpen] = useState(false);
  const [vocabOpen, setVocabOpen] = useState(false);
  const [installGuideOpen, setInstallGuideOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  const [aiMode, setAiMode] = useState<GameMode>('classic');
  const [aiDiff, setAiDiff] = useState<MoraDifficulty>('standard');
  const [shuffleClassic, setShuffleClassic] = useState(false);

  const [match, setMatch] = useState<MatchState | null>(null);
  const [eliminated, setEliminated] = useState<Set<string>>(() => new Set());
  const [privacyCurtain, setPrivacyCurtain] = useState<string | null>(null);
  const [showSecretWord, setShowSecretWord] = useState(true);

  const [hintInput, setHintInput] = useState('');
  const [guessInput1, setGuessInput1] = useState('');
  const [guessInput2, setGuessInput2] = useState('');
  const [useChance, setUseChance] = useState(false);
  const [inputError, setInputError] = useState('');
  const [moraThought, setMoraThought] = useState('');
  const [moraBusy, setMoraBusy] = useState(false);

  // Remote P2P state
  const p2pRef = useRef<RemoteRoomClient | null>(null);
  const [remoteRole, setRemoteRole] = useState<'host' | 'guest' | null>(null);
  const [remoteDisconnected, setRemoteDisconnected] = useState(false);
  const [waitingRemoteGuess, setWaitingRemoteGuess] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [chatList, setChatList] = useState<ChatItem[]>([]);
  const [initialRoomCode, setInitialRoomCode] = useState('');

  const matchRef = useRef<MatchState | null>(null);
  matchRef.current = match;
  const remoteRoleRef = useRef<'host' | 'guest' | null>(null);
  remoteRoleRef.current = remoteRole;
  const recordedMatchRef = useRef(false);
  const boardEndRef = useRef<HTMLDivElement | null>(null);

  // 1. Load offline Korean semantic dictionary
  useEffect(() => {
    let active = true;
    SemanticEngine.loadFromUrl(import.meta.env.BASE_URL)
      .then((eng) => {
        if (active) setEngine(eng);
      })
      .catch((e) => {
        if (active) setEngineError(e instanceof Error ? e.message : '사전 로딩 실패');
      });
    return () => {
      active = false;
    };
  }, []);

  // 2. Check ?room=XXXX invite link & PWA install prompt
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const room = params.get('room');
    if (room && /^\d{4}$/.test(room)) {
      setInitialRoomCode(room);
      setRoomModalOpen(true);
    }

    const onInstallPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onInstallPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onInstallPrompt);
  }, []);

  // Auto-scroll clue board when hints/guesses arrive
  useEffect(() => {
    boardEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [match?.hintsThisTurn.length, match?.guessesThisTurn.length, match?.subPhase]);

  // Reset eliminated list & inputs on turn boundary
  useEffect(() => {
    setEliminated(new Set());
    setHintInput('');
    setGuessInput1('');
    setGuessInput2('');
    setUseChance(false);
    setInputError('');
    setMoraThought('');
    setWaitingRemoteGuess(false);
  }, [match?.round, match?.halfTurn]);

  // Record match stats when entering MATCH_RESULT
  useEffect(() => {
    if (!match || match.subPhase !== 'MATCH_RESULT' || recordedMatchRef.current) return;
    recordedMatchRef.current = true;

    const myId: PlayerId = remoteRole === 'guest' ? 'p2' : 'p1';
    const oppId: PlayerId = myId === 'p1' ? 'p2' : 'p1';
    const myScore = match.players[myId].score;
    const oppScore = match.players[oppId].score;

    const updated = recordMatchResult({
      mode: match.mode,
      playType: match.playType,
      myScore,
      oppScore,
      oppName: match.players[oppId].name,
      won: myScore > oppScore,
      draw: myScore === oppScore,
    });
    setStats(updated);
  }, [match, remoteRole]);

  // Cleanup P2P on unmount
  useEffect(() => {
    return () => {
      p2pRef.current?.destroy();
    };
  }, []);

  const myPlayerId: PlayerId = useMemo(() => {
    if (!match) return 'p1';
    if (match.playType === 'remote') return remoteRole === 'guest' ? 'p2' : 'p1';
    return 'p1';
  }, [match, remoteRole]);

  // Helper: mark remote player's hidden word locked without knowing its text
  function applyRemoteHiddenLock(state: MatchState, who: PlayerId): MatchState {
    const other: PlayerId = who === 'p1' ? 'p2' : 'p1';
    const nextPlayers = {
      ...state.players,
      [who]: {
        ...state.players[who],
        currentHiddenWord: '__REMOTE_SECRET__',
      },
    };
    const bothReady =
      nextPlayers.p1.currentHiddenWord !== null && nextPlayers.p2.currentHiddenWord !== null;
    return {
      ...state,
      players: nextPlayers,
      pickingPlayer: bothReady ? 'p1' : other,
      subPhase: bothReady ? 'DEFENSE' : 'HIDDEN_PICK',
      attempt: 1,
      hintsThisTurn: [],
      guessesThisTurn: [],
      hintsInCurrentAttempt: 0,
    };
  }

  // Handle incoming relay messages
  const attachP2PHandlers = (
    client: RemoteRoomClient,
    _role: 'host' | 'guest',
    pendingHostMatch?: MatchState
  ) => {
    let hostMatchSeed = pendingHostMatch ?? null;

    client.onClose(() => {
      setRemoteDisconnected(true);
    });
    client.onConnectionState((ok) => {
      setRemoteDisconnected(!ok);
    });
    client.onMessage((msg: P2PMessage) => {
      if (msg.type === 'HELLO') {
        if (hostMatchSeed && !matchRef.current) {
          recordedMatchRef.current = false;
          const started: MatchState = {
            ...hostMatchSeed,
            players: {
              ...hostMatchSeed.players,
              p2: {
                ...hostMatchSeed.players.p2,
                name: msg.name || '친구',
              },
            },
          };
          hostMatchSeed = null;
          setMatch(started);
          setRoomModalOpen(false);
          setRemoteDisconnected(false);
        } else {
          setMatch((prev) =>
            prev
              ? {
                  ...prev,
                  players: {
                    ...prev.players,
                    p2: { ...prev.players.p2, name: msg.name || prev.players.p2.name },
                  },
                }
              : prev
          );
        }
        return;
      }
      if (msg.type === 'REMATCH') {
        recordedMatchRef.current = false;
        setMatch((prev) => {
          const p1n = prev?.players.p1.name ?? '방장';
          const p2n = prev?.players.p2.name ?? '친구';
          const m = createInitialMatch({
            mode: msg.mode,
            playType: 'remote',
            p1Name: p1n,
            p2Name: p2n,
          });
          m.envelopes = msg.envelopes;
          return m;
        });
        return;
      }
      if (msg.type === 'CHAT') {
        setChatList((prev) => [...prev, { sender: msg.sender, text: msg.text, ts: msg.ts, mine: false }]);
        return;
      }

      const cur = matchRef.current;
      if (!cur) return;
      const myId: PlayerId = remoteRoleRef.current === 'guest' ? 'p2' : 'p1';
      const oppId: PlayerId = myId === 'p1' ? 'p2' : 'p1';

      if (msg.type === 'ENVELOPE_PICK') {
        setMatch((prev) => (prev ? pickEnvelope(prev, oppId, msg.envelopeId) : prev));
        return;
      }
      if (msg.type === 'HIDDEN_WORD_LOCK') {
        setMatch((prev) => (prev ? applyRemoteHiddenLock(prev, oppId) : prev));
        return;
      }
      if (msg.type === 'HINT_SENT') {
        setMatch((prev) => (prev ? applyHint(prev, msg.word, msg.similarity, msg.autoBridge) : prev));
        return;
      }
      if (msg.type === 'GUESS_SUBMIT') {
        if (!engine) return;
        const defenderId = getDefenderId(cur);
        if (defenderId !== myId) return;
        const secret = cur.players[myId].currentHiddenWord ?? '';
        const ctx = engine.getContext(secret);
        const results = msg.guesses.map((w) => ({
          word: w,
          similarity: w === secret ? 100.0 : ctx.scoreWord(w).similarity,
          correct: w === secret,
        }));
        const anyCorrect = results.some((r) => r.correct);
        const reveal = anyCorrect || cur.attempt === 3 ? secret : undefined;

        client.send({
          type: 'GUESS_RESULT',
          results,
          useChance: msg.useChance,
          hiddenWordReveal: reveal,
        });
        setMatch((prev) =>
          prev
            ? applyGuess(
                prev,
                results.map((r) => ({ word: r.word, similarity: r.similarity })),
                msg.useChance
              )
            : prev
        );
        return;
      }
      if (msg.type === 'GUESS_RESULT') {
        setWaitingRemoteGuess(false);
        setMatch((prev) => {
          if (!prev) return prev;
          let patched = prev;
          if (msg.hiddenWordReveal) {
            const defId = getDefenderId(prev);
            patched = {
              ...prev,
              players: {
                ...prev.players,
                [defId]: {
                  ...prev.players[defId],
                  currentHiddenWord: msg.hiddenWordReveal,
                },
              },
            };
          }
          return applyGuess(
            patched,
            msg.results.map((r) => ({ word: r.word, similarity: r.similarity })),
            msg.useChance
          );
        });
        return;
      }
      if (msg.type === 'NEXT_TURN') {
        setMatch((prev) => (prev && prev.subPhase === 'TURN_RESULT' ? advanceAfterTurnResult(prev) : prev));
      }
    });
  };

  // Start AI Match
  const startAiMatch = (mode: GameMode, diff: MoraDifficulty, shuffle: boolean) => {
    p2pRef.current?.destroy();
    setRemoteRole(null);
    setRemoteDisconnected(false);
    recordedMatchRef.current = false;
    const m = createInitialMatch({
      mode,
      playType: 'ai',
      moraDifficulty: diff,
      p1Name: stats.nickname || '나',
      p2Name: diff === 'hard' ? '모라 (고수)' : '모라',
      shuffleClassic: shuffle,
    });
    setMatch(m);
    setAiSheetOpen(false);
  };

  // Start Local 2P Match
  const startLocal2P = (mode: GameMode, p1Name: string, p2Name: string) => {
    p2pRef.current?.destroy();
    setRemoteRole(null);
    setRemoteDisconnected(false);
    recordedMatchRef.current = false;
    const m = createInitialMatch({
      mode,
      playType: 'local2p',
      p1Name,
      p2Name,
      shuffleClassic: mode === 'classic',
    });
    setMatch(m);
    setPrivacyCurtain(`${p1Name}님이 봉투를 선택할 차례입니다`);
  };

  // Create Remote Room (Host)
  const handleCreateRemote = async (mode: GameMode, nickname: string): Promise<string> => {
    const client = new RemoteRoomClient();
    p2pRef.current?.destroy();
    p2pRef.current = client;
    setRemoteRole('host');
    setChatList([]);

    const initialMatch = createInitialMatch({
      mode,
      playType: 'remote',
      p1Name: nickname,
      p2Name: '친구',
      shuffleClassic: mode === 'classic',
    });
    attachP2PHandlers(client, 'host', initialMatch);

    const code = await client.createHostRoom(nickname, mode, initialMatch.envelopes);
    return code;
  };

  // Join Remote Room (Guest)
  const handleJoinRemote = async (code: string, nickname: string): Promise<void> => {
    const client = new RemoteRoomClient();
    p2pRef.current?.destroy();
    p2pRef.current = client;
    setRemoteRole('guest');
    setChatList([]);
    attachP2PHandlers(client, 'guest');

    const roomInfo = await client.joinRoom(code, nickname);
    recordedMatchRef.current = false;
    const m = createInitialMatch({
      mode: roomInfo.mode,
      playType: 'remote',
      p1Name: roomInfo.hostName,
      p2Name: nickname,
    });
    m.envelopes = roomInfo.envelopes;
    setMatch(m);
    setRoomModalOpen(false);
    setRemoteDisconnected(false);
  };

  // Handle AI Mora automated actions (Defense & Attack)
  useEffect(() => {
    if (!match || !engine || match.playType !== 'ai') return;

    const defenderId = getDefenderId(match);
    const attackerId = getAttackerId(match);

    // AI Defense turn (Mora is p2)
    if (match.subPhase === 'DEFENSE' && defenderId === 'p2' && !moraBusy) {
      setMoraBusy(true);
      const hidden = match.players.p2.currentHiddenWord ?? '';
      const alreadyHints = match.hintsThisTurn.map((h) => h.word);
      const batch = generateMoraDefenseHints(
        engine,
        hidden,
        match.attempt,
        alreadyHints,
        match.mode,
        match.moraDifficulty
      );

      let cancelled = false;
      (async () => {
        setMoraThought('모라가 힌트 단어를 고르고 있습니다...');
        for (let i = 0; i < batch.length; i++) {
          await new Promise((r) => setTimeout(r, 750));
          if (cancelled) return;
          const item = batch[i];
          setMatch((prev) => (prev ? applyHint(prev, item.word, item.similarity) : prev));
        }
        if (!cancelled) {
          setMoraThought('');
          setMoraBusy(false);
        }
      })();

      return () => {
        cancelled = true;
      };
    }

    // AI Attack turn (Mora is p2)
    if (match.subPhase === 'ATTACK' && attackerId === 'p2' && !moraBusy) {
      setMoraBusy(true);
      const timer = window.setTimeout(() => {
        setMatch((prev) => {
          if (!prev || prev.subPhase !== 'ATTACK') return prev;
          const decision = decideMoraGuess(engine, {
            mode: prev.mode,
            envelopes: prev.envelopes,
            moraEnvelopeId: prev.players.p2.envelopeId,
            hints: prev.hintsThisTurn,
            guesses: prev.guessesThisTurn,
            attempt: prev.attempt,
            chancesLeft: prev.players.p2.chancesLeft,
            difficulty: prev.moraDifficulty,
          });
          setMoraThought(decision.thought);

          const secret = prev.players.p1.currentHiddenWord ?? '';
          const ctx = engine.getContext(secret);
          const guessPairs = decision.guesses.map((w) => ({
            word: w,
            similarity: w === secret ? 100.0 : ctx.scoreWord(w).similarity,
          }));
          return applyGuess(prev, guessPairs, decision.useChance);
        });
        setMoraBusy(false);
      }, 1150);

      return () => {
        window.clearTimeout(timer);
      };
    }
  }, [match, engine, moraBusy]);

  // Envelope pick handler
  const handleSelectEnvelope = (envelopeId: string) => {
    if (!match) return;
    if (match.playType === 'remote' && match.pickingPlayer !== myPlayerId) return;

    let next = pickEnvelope(match, match.pickingPlayer, envelopeId);
    if (match.playType === 'remote') {
      p2pRef.current?.send({ type: 'ENVELOPE_PICK', envelopeId });
    } else if (match.playType === 'ai') {
      const moraEnv = pickMoraEnvelope(next.envelopes, envelopeId);
      next = pickEnvelope(next, 'p2', moraEnv.id);
    } else if (match.playType === 'local2p' && next.subPhase === 'ENVELOPE_PICK') {
      setPrivacyCurtain(`${next.players[next.pickingPlayer].name}님이 봉투를 선택할 차례입니다`);
    } else if (match.playType === 'local2p' && next.subPhase === 'HIDDEN_PICK') {
      setPrivacyCurtain(`${next.players.p1.name}님이 1라운드 히든 워드를 고를 차례입니다`);
    }
    setMatch(next);
  };

  // Hidden word pick handler
  const handleSelectHiddenWord = (word: string) => {
    if (!match) return;
    if (match.playType === 'remote' && match.pickingPlayer !== myPlayerId) return;

    let next = pickHiddenWord(match, match.pickingPlayer, word);
    if (match.playType === 'remote') {
      p2pRef.current?.send({ type: 'HIDDEN_WORD_LOCK', round: match.round });
    } else if (match.playType === 'ai') {
      const moraWord = pickMoraHiddenWord(next.players.p2.words, next.players.p2.usedWords);
      next = pickHiddenWord(next, 'p2', moraWord);
    } else if (match.playType === 'local2p') {
      if (next.subPhase === 'HIDDEN_PICK') {
        setPrivacyCurtain(`${next.players.p2.name}님이 ${next.round}라운드 히든 워드를 고를 차례입니다`);
      } else if (next.subPhase === 'DEFENSE') {
        setPrivacyCurtain(`${next.players[getDefenderId(next)].name}님 수비 차례입니다 (힌트 입력)`);
      }
    }
    setMatch(next);
  };

  // Submit Defense hint
  const handleHintSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!match || !engine || match.subPhase !== 'DEFENSE') return;

    const defenderId = getDefenderId(match);
    if (match.playType === 'ai' && defenderId !== 'p1') return;
    if (match.playType === 'remote' && defenderId !== myPlayerId) return;

    const raw = hintInput.trim();
    if (!raw) return;

    const secret = match.players[defenderId].currentHiddenWord ?? '';
    const ctx = engine.getContext(secret);
    const usedHints = match.hintsThisTurn.map((h) => h.word);
    const res = ctx.validateAndScoreHint(raw, usedHints);

    if (!res.valid) {
      setInputError(VALIDATION_MESSAGES[res.reason ?? 'NOT_IN_DICT']);
      return;
    }

    setInputError('');
    setHintInput('');

    let next = applyHint(match, raw, res.similarity);
    if (match.playType === 'remote') {
      p2pRef.current?.send({ type: 'HINT_SENT', word: raw, similarity: res.similarity });
    }

    // 5개 힌트 소진 시 95% 이상이 아직 안 나왔으면 자동 브릿지 힌트 1개 공개
    if (
      next.subPhase === 'DEFENSE' &&
      next.hintsInCurrentAttempt >= next.maxHintsPerAttempt
    ) {
      const bridge = ctx.pickBridgeHint([...usedHints, raw]);
      next = applyHint(next, bridge.word, bridge.similarity, true);
      if (match.playType === 'remote') {
        p2pRef.current?.send({
          type: 'HINT_SENT',
          word: bridge.word,
          similarity: bridge.similarity,
          autoBridge: true,
        });
      }
    }

    if (match.playType === 'local2p' && next.subPhase === 'ATTACK') {
      setPrivacyCurtain(`${next.players[getAttackerId(next)].name}님 공격 차례입니다 (정답 추리)`);
    }
    setMatch(next);
  };

  // Submit Attack guess
  const handleGuessSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!match || !engine || match.subPhase !== 'ATTACK') return;

    const attackerId = getAttackerId(match);
    const defenderId = getDefenderId(match);
    if (match.playType === 'ai' && attackerId !== 'p1') return;
    if (match.playType === 'remote' && attackerId !== myPlayerId) return;

    const g1 = guessInput1.trim();
    const g2 = guessInput2.trim();
    const attacker = match.players[attackerId];
    const activeChance = useChance && attacker.chancesLeft > 0;

    if (!g1) {
      setInputError('정답 단어를 입력해주세요.');
      return;
    }
    if (activeChance && !g2) {
      setInputError('찬스를 사용하려면 두 번째 답도 입력해주세요.');
      return;
    }
    if (activeChance && g1 === g2) {
      setInputError('서로 다른 단어 두 개를 입력해주세요.');
      return;
    }

    const candidates = activeChance ? [g1, g2] : [g1];
    for (const w of candidates) {
      if (!engine.hasWord(w)) {
        setInputError(`'${w}'은(는) 사전에 없는 단어입니다.`);
        return;
      }
    }

    setInputError('');
    setGuessInput1('');
    setGuessInput2('');
    setUseChance(false);

    if (match.playType === 'remote') {
      setWaitingRemoteGuess(true);
      p2pRef.current?.send({
        type: 'GUESS_SUBMIT',
        guesses: candidates,
        useChance: activeChance,
      });
      return;
    }

    const secret = match.players[defenderId].currentHiddenWord ?? '';
    const ctx = engine.getContext(secret);
    const pairs = candidates.map((w) => ({
      word: w,
      similarity: w === secret ? 100.0 : ctx.scoreWord(w).similarity,
    }));

    const next = applyGuess(match, pairs, activeChance);
    if (match.playType === 'local2p' && next.subPhase === 'DEFENSE') {
      setPrivacyCurtain(`${next.players[getDefenderId(next)].name}님 ${next.attempt}차 수비 차례입니다`);
    }
    setMatch(next);
  };

  const handleAdvanceTurn = () => {
    if (!match) return;
    const next = advanceAfterTurnResult(match);
    if (match.playType === 'remote') {
      p2pRef.current?.send({ type: 'NEXT_TURN' });
    } else if (match.playType === 'local2p') {
      if (next.subPhase === 'HIDDEN_PICK') {
        setPrivacyCurtain(`${next.players.p1.name}님이 2라운드 히든 워드를 고를 차례입니다`);
      } else if (next.subPhase === 'DEFENSE') {
        setPrivacyCurtain(`${next.players[getDefenderId(next)].name}님 수비 차례입니다`);
      }
    }
    setMatch(next);
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const txt = chatInput.trim();
    if (!txt || !match) return;
    const sender = match.players[myPlayerId].name;
    const ts = Date.now();
    p2pRef.current?.send({ type: 'CHAT', sender, text: txt, ts });
    setChatList((prev) => [...prev, { sender, text: txt, ts, mine: true }]);
    setChatInput('');
  };

  const handlePwaInstall = async () => {
    if (installPrompt) {
      await installPrompt.prompt();
      setInstallPrompt(null);
    } else {
      setInstallGuideOpen((v) => !v);
    }
  };

  const leaveMatch = () => {
    p2pRef.current?.destroy();
    setRemoteRole(null);
    setRemoteDisconnected(false);
    setMatch(null);
    setPrivacyCurtain(null);
  };

  const currentStats = stats[rankingTab];
  const challengeInfo = computeChallengeScore(currentStats);
  const leaderboard = getLeaderboard(rankingTab, stats);

  // ==================== LOADING VIEW ====================
  if (!engine && !engineError) {
    return (
      <div
        className="app-shell"
        style={{ alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center' }}
      >
        <div
          style={{
            width: 56,
            height: 56,
            borderRadius: 16,
            backgroundColor: 'rgba(180,240,94,0.14)',
            border: '1px solid rgba(180,240,94,0.4)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 16,
          }}
        >
          <Zap size={28} color="#B4F05E" />
        </div>
        <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 6 }}>한국어 의미 AI 사전 준비 중</div>
        <div style={{ fontSize: 13, color: '#8B98A8' }}>
          오프라인 신경망 벡터(4,694개 명사)를 불러오고 있습니다...
        </div>
      </div>
    );
  }

  if (engineError) {
    return (
      <div
        className="app-shell"
        style={{ alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center' }}
      >
        <div style={{ fontSize: 18, fontWeight: 800, color: '#FF6B6B', marginBottom: 8 }}>
          사전 데이터를 불러오지 못했습니다
        </div>
        <div style={{ fontSize: 13, color: '#8B98A8', marginBottom: 16 }}>{engineError}</div>
        <button className="btn-lime" style={{ padding: '12px 24px' }} onClick={() => window.location.reload()}>
          다시 시도
        </button>
      </div>
    );
  }

  // ==================== LOBBY / HOME VIEW ====================
  if (!match) {
    return (
      <div className="app-shell">
        <div style={{ padding: '16px 16px 104px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Top Brand + Rules */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span
              style={{
                fontSize: 11,
                fontWeight: 800,
                letterSpacing: 1.2,
                color: '#B4F05E',
                backgroundColor: 'rgba(180,240,94,0.1)',
                border: '1px solid rgba(180,240,94,0.28)',
                padding: '5px 10px',
                borderRadius: 999,
              }}
            >
              HIDDEN WORD · OFFLINE AI
            </span>
            <button
              type="button"
              onClick={() => setRulesOpen(true)}
              className="btn-dark"
              style={{
                padding: '7px 12px',
                fontSize: 12,
                borderRadius: 10,
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                color: '#B4F05E',
                borderColor: 'rgba(180,240,94,0.3)',
              }}
            >
              <HelpCircle size={14} /> 공략 보기
            </button>
          </div>

          {/* Hero Title */}
          <div>
            <h1 style={{ margin: 0, fontSize: 32, fontWeight: 900, letterSpacing: -0.5 }}>히든 워드</h1>
            <p style={{ margin: '8px 0 0', fontSize: 14, color: '#9BA8B8', lineHeight: 1.5 }}>
              유사도 숫자만 보고 상대의 단어를 맞히는 단어 심리전. 내 히든 워드는 95% 힌트를
              내면서도 들키지 않게 지키세요.
            </p>
          </div>

          {/* Challenge Ranking Card */}
          <div className="card" style={{ padding: 16 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <Trophy size={17} color="#B4F05E" />
                <span style={{ fontWeight: 800, fontSize: 15 }}>랭킹</span>
                <span style={{ fontSize: 12, color: '#8B98A8' }}>챌린지 점수</span>
              </div>
              <div style={{ display: 'flex', gap: 4, backgroundColor: '#0E1217', padding: 3, borderRadius: 10 }}>
                {(['classic', 'expansion'] as GameMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setRankingTab(m)}
                    style={{
                      padding: '4px 10px',
                      borderRadius: 8,
                      border: 'none',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                      backgroundColor: rankingTab === m ? '#222B35' : 'transparent',
                      color: rankingTab === m ? '#F3F6FA' : '#7C8999',
                    }}
                  >
                    {m === 'classic' ? '기본판' : '확장판'}
                  </button>
                ))}
              </div>
            </div>

            {/* My Summary Strip */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 12px',
                borderRadius: 12,
                backgroundColor: '#101419',
                border: '1px solid #202832',
                marginBottom: 10,
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {editingNick ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        setStats(saveNickname(nickInput));
                        setEditingNick(false);
                      }}
                      style={{ display: 'flex', gap: 4 }}
                    >
                      <input
                        value={nickInput}
                        onChange={(e) => setNickInput(e.target.value)}
                        maxLength={10}
                        autoFocus
                        style={{
                          width: 96,
                          padding: '3px 7px',
                          borderRadius: 6,
                          border: '1px solid #B4F05E',
                          backgroundColor: '#0B0E11',
                          color: '#F3F6FA',
                          fontSize: 13,
                        }}
                      />
                      <button type="submit" className="btn-lime" style={{ padding: '3px 8px', fontSize: 11, borderRadius: 6 }}>
                        저장
                      </button>
                    </form>
                  ) : (
                    <>
                      <span style={{ fontWeight: 800, fontSize: 14 }}>{stats.nickname}</span>
                      <button
                        type="button"
                        onClick={() => setEditingNick(true)}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#8B98A8',
                          fontSize: 11,
                          textDecoration: 'underline',
                          cursor: 'pointer',
                          padding: 0,
                        }}
                      >
                        변경
                      </button>
                    </>
                  )}
                </div>
                <div style={{ fontSize: 11, color: '#8B98A8', marginTop: 2 }}>
                  {currentStats.games}판 ({currentStats.wins}승 {currentStats.draws}무 {currentStats.losses}패) · 평균{' '}
                  {challengeInfo.avgScore}점 + 보너스 {challengeInfo.gameBonus}점
                </div>
              </div>
              <div style={{ fontSize: 18, fontWeight: 900, color: '#B4F05E' }}>
                {challengeInfo.challengeScore}점
              </div>
            </div>

            {/* Top 4 Leaderboard */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {leaderboard.slice(0, 4).map((entry, idx) => (
                <div
                  key={`${entry.name}-${idx}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '9px 12px',
                    borderRadius: 12,
                    backgroundColor: entry.isUser ? 'rgba(180,240,94,0.09)' : '#101419',
                    border: entry.isUser ? '1px solid rgba(180,240,94,0.4)' : '1px solid #1C232B',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ width: 20, fontWeight: 800, fontSize: 13, color: idx === 0 ? '#FBBF24' : '#8B98A8' }}>
                      {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}`}
                    </span>
                    <span>{entry.badge}</span>
                    <span style={{ fontWeight: 700, fontSize: 14 }}>{entry.name}</span>
                  </div>
                  <span style={{ fontWeight: 800, fontSize: 13, color: '#B4F05E' }}>
                    {entry.score.toFixed(1)}점
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Match Info Rows */}
          <div className="card" style={{ padding: '4px 16px' }}>
            {[
              { label: '인원', val: '1명 (AI 모라 1:1) · 같은 폰 2인 · 친구 원격 1:1' },
              { label: '진행 시간', val: '2라운드 (2R 승점 2배) · 한 판 5∼8분' },
              { label: '의미 엔진', val: `내장 오프라인 AI (${engine?.count.toLocaleString()}개 한국어 명사)` },
            ].map((row, i) => (
              <div
                key={row.label}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '12px 0',
                  borderTop: i > 0 ? '1px solid #1F2630' : 'none',
                  fontSize: 13,
                }}
              >
                <span style={{ color: '#8B98A8', fontWeight: 600, flexShrink: 0 }}>{row.label}</span>
                <span style={{ fontWeight: 700, textAlign: 'right' }}>{row.val}</span>
              </div>
            ))}
          </div>

          {/* Expansion Banner Card */}
          <div
            className="card"
            style={{
              padding: 16,
              background: 'linear-gradient(135deg, #1E1734 0%, #141923 100%)',
              borderColor: '#483475',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 900,
                    backgroundColor: '#FACC15',
                    color: '#111',
                    padding: '2px 7px',
                    borderRadius: 999,
                  }}
                >
                  NEW
                </span>
                <span style={{ fontWeight: 800, fontSize: 16 }}>히든 워드 확장판</span>
              </div>
              <div style={{ fontSize: 12, color: '#C4B5FD' }}>
                186단어 · 닮은 단어 30묶음 · 랭킹 따로
              </div>
            </div>
            <button
              type="button"
              onClick={() => startAiMatch('expansion', aiDiff, false)}
              style={{
                backgroundColor: '#FACC15',
                color: '#111',
                border: 'none',
                borderRadius: 999,
                padding: '9px 14px',
                fontWeight: 800,
                fontSize: 12,
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              확장판 하러 가기 →
            </button>
          </div>

          {/* Install PWA Banner */}
          <div className="card" style={{ padding: 14, backgroundColor: '#11161C' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <div style={{ fontSize: 13 }}>
                <div style={{ fontWeight: 700 }}>갤럭시 홈 화면에 앱으로 설치</div>
                <div style={{ fontSize: 11, color: '#8B98A8', marginTop: 2 }}>
                  설치하면 인터넷이 없어도 AI 모라·2인 대전이 즉시 실행됩니다
                </div>
              </div>
              <button
                type="button"
                onClick={handlePwaInstall}
                className="btn-dark"
                style={{
                  padding: '8px 12px',
                  fontSize: 12,
                  borderRadius: 10,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  color: '#B4F05E',
                  flexShrink: 0,
                }}
              >
                <Download size={14} /> {installPrompt ? '앱 설치' : '설치 방법'}
              </button>
            </div>
            {installGuideOpen && (
              <div style={{ marginTop: 10, fontSize: 12, color: '#CBD5E1', lineHeight: 1.5, borderTop: '1px solid #1E252E', paddingTop: 10 }}>
                -크롬(Chrome): 우측 상단 ⋮ 메뉴 → &quot;홈 화면에 추가&quot; → &quot;설치&quot;<br />
                -삼성 인터넷: 우측 하단 ≡ 메뉴 → &quot;현재 페이지 추가&quot; → &quot;홈 화면&quot;
              </div>
            )}
          </div>
        </div>

        {/* Sticky Bottom Action Bar */}
        <div
          className="safe-bottom"
          style={{
            position: 'fixed',
            bottom: 0,
            left: '50%',
            transform: 'translateX(-50%)',
            width: '100%',
            maxWidth: 520,
            padding: '12px 16px',
            backgroundColor: 'rgba(11,14,17,0.92)',
            backdropFilter: 'blur(12px)',
            borderTop: '1px solid #1E252E',
            display: 'flex',
            gap: 10,
            zIndex: 30,
          }}
        >
          <button
            type="button"
            onClick={() => setRoomModalOpen(true)}
            className="btn-dark"
            style={{
              flex: 1,
              padding: '14px 12px',
              fontSize: 15,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 7,
            }}
          >
            <Users size={18} /> 친구와 하기
          </button>
          <button
            type="button"
            onClick={() => setAiSheetOpen(true)}
            className="btn-lime"
            style={{
              flex: 1.15,
              padding: '14px 12px',
              fontSize: 15,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 7,
            }}
          >
            <Play size={17} fill="#091004" /> 게임 시작
          </button>
        </div>

        {/* AI Match Option Sheet */}
        {aiSheetOpen && (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 50,
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'center',
              backgroundColor: 'rgba(0,0,0,0.78)',
              padding: 12,
            }}
            onClick={() => setAiSheetOpen(false)}
          >
            <div
              className="card"
              style={{ width: '100%', maxWidth: 460, padding: 20, backgroundColor: '#14191F' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 14 }}>AI 모라와 1:1 시작</div>

              <div style={{ fontSize: 12, color: '#8B98A8', marginBottom: 6 }}>모드 선택</div>
              <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
                <button
                  type="button"
                  onClick={() => setAiMode('classic')}
                  style={{
                    flex: 1,
                    padding: '11px 10px',
                    borderRadius: 12,
                    border: aiMode === 'classic' ? '1.5px solid #B4F05E' : '1px solid #26303B',
                    backgroundColor: aiMode === 'classic' ? 'rgba(180,240,94,0.12)' : '#101419',
                    color: aiMode === 'classic' ? '#B4F05E' : '#CBD5E1',
                    fontWeight: 800,
                    fontSize: 13,
                    cursor: 'pointer',
                  }}
                >
                  기본판 (30단어)
                </button>
                <button
                  type="button"
                  onClick={() => setAiMode('expansion')}
                  style={{
                    flex: 1,
                    padding: '11px 10px',
                    borderRadius: 12,
                    border: aiMode === 'expansion' ? '1.5px solid #A78BFA' : '1px solid #26303B',
                    backgroundColor: aiMode === 'expansion' ? 'rgba(167,139,250,0.14)' : '#101419',
                    color: aiMode === 'expansion' ? '#DDD6FE' : '#CBD5E1',
                    fontWeight: 800,
                    fontSize: 13,
                    cursor: 'pointer',
                  }}
                >
                  확장판 (186단어)
                </button>
              </div>

              <div style={{ fontSize: 12, color: '#8B98A8', marginBottom: 6 }}>모라 난이도</div>
              <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
                <button
                  type="button"
                  onClick={() => setAiDiff('standard')}
                  style={{
                    flex: 1,
                    padding: '10px',
                    borderRadius: 12,
                    border: aiDiff === 'standard' ? '1.5px solid #38BDF8' : '1px solid #26303B',
                    backgroundColor: aiDiff === 'standard' ? 'rgba(56,189,248,0.12)' : '#101419',
                    color: aiDiff === 'standard' ? '#38BDF8' : '#CBD5E1',
                    fontWeight: 700,
                    fontSize: 13,
                    cursor: 'pointer',
                  }}
                >
                  표준 모라
                </button>
                <button
                  type="button"
                  onClick={() => setAiDiff('hard')}
                  style={{
                    flex: 1,
                    padding: '10px',
                    borderRadius: 12,
                    border: aiDiff === 'hard' ? '1.5px solid #FBBF24' : '1px solid #26303B',
                    backgroundColor: aiDiff === 'hard' ? 'rgba(251,191,36,0.12)' : '#101419',
                    color: aiDiff === 'hard' ? '#FBBF24' : '#CBD5E1',
                    fontWeight: 700,
                    fontSize: 13,
                    cursor: 'pointer',
                  }}
                >
                  고수 모라 (하드)
                </button>
              </div>

              {aiMode === 'classic' && (
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: 13,
                    color: '#CBD5E1',
                    marginBottom: 16,
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={shuffleClassic}
                    onChange={(e) => setShuffleClassic(e.target.checked)}
                  />
                  새 봉투 조합으로 랜덤 셔플 (60단어 풀)
                </label>
              )}

              <button
                type="button"
                className="btn-lime"
                style={{ width: '100%', padding: '14px', fontSize: 16 }}
                onClick={() => startAiMatch(aiMode, aiDiff, shuffleClassic)}
              >
                지금 시작하기
              </button>
            </div>
          </div>
        )}

        <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
        <RoomModal
          open={roomModalOpen}
          onClose={() => setRoomModalOpen(false)}
          defaultNickname={stats.nickname}
          initialRoomCode={initialRoomCode}
          onStartLocal2P={startLocal2P}
          onCreateRemote={handleCreateRemote}
          onJoinRemote={handleJoinRemote}
        />
      </div>
    );
  }

  // ==================== PRIVACY CURTAIN (LOCAL 2P) ====================
  if (privacyCurtain) {
    return (
      <div
        className="app-shell"
        style={{ alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center' }}
      >
        <div className="card" style={{ padding: 28, width: '100%', maxWidth: 400 }}>
          <EyeOff size={36} color="#B4F05E" style={{ marginBottom: 14 }} />
          <div style={{ fontSize: 20, fontWeight: 900, marginBottom: 8 }}>{privacyCurtain}</div>
          <div style={{ fontSize: 13, color: '#8B98A8', marginBottom: 22, lineHeight: 1.5 }}>
            상대방에게 화면이 보이지 않도록 폰을 넘긴 뒤 아래 버튼을 눌러주세요.
          </div>
          <button
            type="button"
            className="btn-lime"
            style={{ width: '100%', padding: '14px', fontSize: 15 }}
            onClick={() => setPrivacyCurtain(null)}
          >
            확인 · 화면 열기
          </button>
        </div>
      </div>
    );
  }

  const defenderId = getDefenderId(match);
  const attackerId = getAttackerId(match);
  const mult = getRoundMultiplier(match.round);

  const activePickerId: PlayerId =
    match.playType === 'local2p' ? match.pickingPlayer : myPlayerId;
  const isMyPickTurn =
    match.playType !== 'remote' || match.pickingPlayer === myPlayerId;

  const isMyDefense =
    match.subPhase === 'DEFENSE' &&
    (match.playType === 'local2p' ? true : defenderId === myPlayerId);
  const isMyAttack =
    match.subPhase === 'ATTACK' &&
    (match.playType === 'local2p' ? true : attackerId === myPlayerId);

  const viewerRolePlayerId: PlayerId =
    match.playType === 'local2p'
      ? match.subPhase === 'DEFENSE'
        ? defenderId
        : attackerId
      : myPlayerId;

  const mySecretWord =
    match.players[viewerRolePlayerId].currentHiddenWord &&
    match.players[viewerRolePlayerId].currentHiddenWord !== '__REMOTE_SECRET__'
      ? match.players[viewerRolePlayerId].currentHiddenWord
      : null;

  // ==================== ACTIVE MATCH SHELL ====================
  return (
    <div className="app-shell">
      {/* Top Match HUD */}
      <div
        style={{
          padding: '12px 14px',
          borderBottom: '1px solid #1E252E',
          backgroundColor: 'rgba(11,14,17,0.92)',
          position: 'sticky',
          top: 0,
          zIndex: 20,
          backdropFilter: 'blur(10px)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span
              style={{
                padding: '3px 9px',
                borderRadius: 999,
                fontSize: 11,
                fontWeight: 900,
                backgroundColor: match.round === 2 ? 'rgba(250,204,21,0.18)' : 'rgba(180,240,94,0.14)',
                color: match.round === 2 ? '#FACC15' : '#B4F05E',
              }}
            >
              {match.round}R {mult === 2 ? '· 승점 2배' : ''}
            </span>
            <span style={{ fontSize: 12, color: '#8B98A8', fontWeight: 700 }}>
              {match.mode === 'expansion' ? '확장판' : '기본판'}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              onClick={() => setVocabOpen(true)}
              className="btn-dark"
              style={{
                padding: '5px 10px',
                fontSize: 12,
                borderRadius: 9,
                display: 'flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <BookOpen size={13} color="#B4F05E" /> 단어집
            </button>
            <button
              type="button"
              onClick={leaveMatch}
              className="btn-dark"
              style={{ padding: '5px 10px', fontSize: 12, borderRadius: 9, color: '#94A3B8' }}
            >
              나가기
            </button>
          </div>
        </div>

        {/* Scoreboard Bar */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr auto 1fr',
            alignItems: 'center',
            gap: 8,
            padding: '8px 12px',
            borderRadius: 12,
            backgroundColor: '#14191F',
            border: '1px solid #222B35',
          }}
        >
          <div>
            <div style={{ fontSize: 11, color: '#8B98A8', fontWeight: 700 }}>
              {match.players.p1.name} · 찬스 {match.players.p1.chancesLeft}
            </div>
            <div style={{ fontSize: 20, fontWeight: 900, color: '#B4F05E' }}>
              {match.players.p1.score}점
            </div>
          </div>

          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: '#CBD5E1' }}>
              {match.subPhase === 'DEFENSE'
                ? `${match.attempt}차 수비`
                : match.subPhase === 'ATTACK'
                ? `${match.attempt}차 공격`
                : match.subPhase === 'ENVELOPE_PICK'
                ? '봉투 선택'
                : match.subPhase === 'HIDDEN_PICK'
                ? '단어 지정'
                : '결과'}
            </div>
            <div style={{ fontSize: 10, color: '#64748B' }}>VS</div>
          </div>

          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 11, color: '#8B98A8', fontWeight: 700 }}>
              {match.players.p2.name} · 찬스 {match.players.p2.chancesLeft}
            </div>
            <div style={{ fontSize: 20, fontWeight: 900, color: '#38BDF8' }}>
              {match.players.p2.score}점
            </div>
          </div>
        </div>

        {remoteDisconnected && (
          <div
            style={{
              marginTop: 8,
              padding: '8px 10px',
              borderRadius: 10,
              backgroundColor: 'rgba(255,107,107,0.14)',
              border: '1px solid rgba(255,107,107,0.4)',
              color: '#FCA5A5',
              fontSize: 12,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <WifiOff size={14} /> 상대방과의 원격 연결이 끊어졌습니다.
          </div>
        )}
      </div>

      {/* ==================== PHASE 1: ENVELOPE PICK ==================== */}
      {match.subPhase === 'ENVELOPE_PICK' && (
        <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 900 }}>
              {isMyPickTurn
                ? `${match.players[activePickerId].name}님, 봉투를 하나 골라주세요`
                : `${match.players[match.pickingPlayer].name}님이 봉투를 고르는 중입니다...`}
            </h2>
            <p style={{ margin: '6px 0 0', fontSize: 13, color: '#8B98A8' }}>
              봉투마다 명사 5개가 들어있습니다. 1라운드와 2라운드에 각각 1개씩 사용합니다.
            </p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            {match.envelopes.map((env) => {
              const takenByP1 = match.players.p1.envelopeId === env.id;
              const takenByP2 = match.players.p2.envelopeId === env.id;
              const disabled = takenByP1 || takenByP2 || !isMyPickTurn;
              return (
                <button
                  key={env.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleSelectEnvelope(env.id)}
                  className="card card-hover"
                  style={{
                    padding: 16,
                    textAlign: 'left',
                    cursor: disabled ? 'not-allowed' : 'pointer',
                    opacity: takenByP1 || takenByP2 ? 0.45 : 1,
                    borderColor: takenByP1 || takenByP2 ? '#B4F05E' : '#26303B',
                  }}
                >
                  <div style={{ fontSize: 16, fontWeight: 900, color: '#B4F05E', marginBottom: 4 }}>
                    📩 {env.label}
                  </div>
                  <div style={{ fontSize: 12, color: '#8B98A8' }}>
                    {takenByP1
                      ? `${match.players.p1.name} 선택됨`
                      : takenByP2
                      ? `${match.players.p2.name} 선택됨`
                      : '봉인된 명사 5개'}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== PHASE 2: HIDDEN WORD PICK ==================== */}
      {match.subPhase === 'HIDDEN_PICK' && (
        <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 900 }}>
              {isMyPickTurn
                ? `${match.players[activePickerId].name}님, ${match.round}라운드 히든 워드 지정`
                : `${match.players[match.pickingPlayer].name}님이 히든 워드를 고르는 중입니다...`}
            </h2>
            <p style={{ margin: '6px 0 0', fontSize: 13, color: '#8B98A8' }}>
              방어하기 유리한 명사 1개를 선택하세요. 1라운드에 쓴 단어는 2라운드에 쓸 수 없습니다.
            </p>
          </div>

          {isMyPickTurn && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              {match.players[activePickerId].words.map((w) => {
                const alreadyUsed = match.players[activePickerId].usedWords.includes(w);
                return (
                  <button
                    key={w}
                    type="button"
                    disabled={alreadyUsed}
                    onClick={() => handleSelectHiddenWord(w)}
                    className="card card-hover"
                    style={{
                      padding: '15px 16px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      cursor: alreadyUsed ? 'not-allowed' : 'pointer',
                      opacity: alreadyUsed ? 0.35 : 1,
                    }}
                  >
                    <span style={{ fontSize: 17, fontWeight: 800 }}>{w}</span>
                    <span style={{ fontSize: 12, color: alreadyUsed ? '#64748B' : '#B4F05E', fontWeight: 700 }}>
                      {alreadyUsed ? '사용 완료' : '이 단어로 정하기 →'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== PHASE 3: DEFENSE / ATTACK BOARD ==================== */}
      {(match.subPhase === 'DEFENSE' || match.subPhase === 'ATTACK') && (
        <>
          <div
            style={{
              flex: 1,
              overflowY: 'auto',
              padding: '12px 14px 170px',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            {/* Role Banner + Secret Pill */}
            <div
              className="card"
              style={{
                padding: '10px 12px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                backgroundColor:
                  match.subPhase === 'DEFENSE' ? 'rgba(56,189,248,0.08)' : 'rgba(251,191,36,0.08)',
                borderColor:
                  match.subPhase === 'DEFENSE' ? 'rgba(56,189,248,0.28)' : 'rgba(251,191,36,0.28)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 700 }}>
                {match.subPhase === 'DEFENSE' ? (
                  <>
                    <Shield size={16} color="#38BDF8" />
                    <span>
                      {match.players[defenderId].name} 수비 ({match.hintsInCurrentAttempt}/
                      {match.maxHintsPerAttempt} 힌트)
                    </span>
                  </>
                ) : (
                  <>
                    <Swords size={16} color="#FBBF24" />
                    <span>
                      {match.players[attackerId].name} 공격 (성공 시{' '}
                      {(match.attempt === 1 ? 6 : match.attempt === 2 ? 3 : 1) * mult}점)
                    </span>
                  </>
                )}
              </div>

              {mySecretWord && (
                <button
                  type="button"
                  onClick={() => setShowSecretWord((v) => !v)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '4px 9px',
                    borderRadius: 8,
                    border: '1px solid #2A3542',
                    backgroundColor: '#101419',
                    color: '#CBD5E1',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {showSecretWord ? <Eye size={13} /> : <EyeOff size={13} />}
                  내 단어: {showSecretWord ? mySecretWord : '••••'}
                </button>
              )}
            </div>

            {moraThought && (
              <div
                style={{
                  padding: '9px 12px',
                  borderRadius: 12,
                  backgroundColor: 'rgba(159,122,234,0.12)',
                  border: '1px solid rgba(159,122,234,0.35)',
                  color: '#DDD6FE',
                  fontSize: 12,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Sparkles size={14} /> {moraThought}
              </div>
            )}

            {/* Clue History Grouped by Attempt 1..3 */}
            {([1, 2, 3] as AttemptNum[]).map((att) => {
              const attHints = match.hintsThisTurn.filter((h) => h.attempt === att);
              const attGuesses = match.guessesThisTurn.filter((g) => g.attempt === att);
              if (attHints.length === 0 && attGuesses.length === 0 && att !== match.attempt) return null;

              return (
                <div key={att} className="card" style={{ padding: 12, backgroundColor: '#11161C' }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: 8,
                    }}
                  >
                    <span style={{ fontSize: 12, fontWeight: 800, color: '#94A3B8' }}>
                      {att}차 공방
                    </span>
                    <span style={{ fontSize: 11, color: '#64748B' }}>
                      95.0% 이상 도달 시 공격 전환
                    </span>
                  </div>

                  {attHints.length === 0 && attGuesses.length === 0 ? (
                    <div style={{ fontSize: 13, color: '#64748B', padding: '6px 0' }}>
                      아직 제출된 힌트가 없습니다.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {attHints.map((h, i) => {
                        const is95 = h.similarity >= 95;
                        const color = getSimColor(h.similarity);
                        return (
                          <div
                            key={`${h.word}-${i}`}
                            className={is95 ? 'card glow-95' : 'card'}
                            style={{
                              padding: '9px 11px',
                              backgroundColor: '#161C24',
                              borderRadius: 11,
                            }}
                          >
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                marginBottom: 5,
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <span style={{ fontWeight: 800, fontSize: 15 }}>{h.word}</span>
                                {h.autoBridge && (
                                  <span style={{ fontSize: 10, color: '#38BDF8', fontWeight: 700 }}>
                                    자동 브릿지
                                  </span>
                                )}
                              </div>
                              <span style={{ fontWeight: 900, fontSize: 15, color }}>
                                {h.similarity.toFixed(1)}%
                              </span>
                            </div>
                            <div className="sim-bar-track">
                              <div
                                className="sim-bar-fill"
                                style={{ width: `${h.similarity}%`, backgroundColor: color }}
                              />
                            </div>
                          </div>
                        );
                      })}

                      {attGuesses.map((g, idx) => (
                        <div
                          key={`${g.word}-${idx}`}
                          style={{
                            padding: '8px 11px',
                            borderRadius: 10,
                            backgroundColor: g.correct
                              ? 'rgba(180,240,94,0.14)'
                              : 'rgba(255,107,107,0.1)',
                            border: g.correct
                              ? '1px solid rgba(180,240,94,0.5)'
                              : '1px solid rgba(255,107,107,0.32)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            fontSize: 13,
                          }}
                        >
                          <span>
                            공격 추리: <strong>{g.word}</strong>{' '}
                            {g.usedChance && (
                              <span style={{ fontSize: 11, color: '#FACC15' }}>(찬스)</span>
                            )}
                          </span>
                          <span style={{ fontWeight: 800, color: g.correct ? '#B4F05E' : '#FCA5A5' }}>
                            {g.correct ? '정답! 100%' : `오답 · ${g.similarity.toFixed(1)}%`}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            <div ref={boardEndRef} />
          </div>

          {/* Sticky Bottom Action / Input Bar */}
          <div
            className="safe-bottom"
            style={{
              position: 'fixed',
              bottom: 0,
              left: '50%',
              transform: 'translateX(-50%)',
              width: '100%',
              maxWidth: 520,
              padding: '10px 14px',
              backgroundColor: 'rgba(11,14,17,0.96)',
              borderTop: '1px solid #1E252E',
              backdropFilter: 'blur(12px)',
              zIndex: 30,
            }}
          >
            {/* Remote Chat Drawer */}
            {match.playType === 'remote' && chatOpen && (
              <div
                className="card"
                style={{
                  marginBottom: 8,
                  padding: 10,
                  backgroundColor: '#12171D',
                  maxHeight: 165,
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                <div style={{ overflowY: 'auto', flex: 1, fontSize: 12, display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 6 }}>
                  {chatList.length === 0 ? (
                    <div style={{ color: '#64748B' }}>친구와 가볍게 심리전 채팅을 나눠보세요.</div>
                  ) : (
                    chatList.map((c, i) => (
                      <div key={i} style={{ textAlign: c.mine ? 'right' : 'left' }}>
                        <span style={{ color: '#8B98A8' }}>{c.sender}: </span>
                        <span>{c.text}</span>
                      </div>
                    ))
                  )}
                </div>
                <form onSubmit={handleSendChat} style={{ display: 'flex', gap: 6 }}>
                  <input
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="채팅 입력..."
                    style={{
                      flex: 1,
                      padding: '7px 10px',
                      borderRadius: 9,
                      border: '1px solid #26303B',
                      backgroundColor: '#0B0E11',
                      color: '#F3F6FA',
                      fontSize: 13,
                    }}
                  />
                  <button type="submit" className="btn-lime" style={{ padding: '7px 12px', borderRadius: 9, fontSize: 12 }}>
                    전송
                  </button>
                </form>
              </div>
            )}

            {inputError && (
              <div style={{ fontSize: 12, color: '#FF6B6B', marginBottom: 6 }}>{inputError}</div>
            )}

            {isMyDefense ? (
              <form
                onSubmit={(e) => {
                  handleHintSubmit(e);
                }}
                style={{ display: 'flex', gap: 8, alignItems: 'center' }}
              >
                {match.playType === 'remote' && (
                  <button
                    type="button"
                    onClick={() => setChatOpen((v) => !v)}
                    className="btn-dark"
                    style={{ padding: '11px', borderRadius: 12 }}
                    aria-label="채팅"
                  >
                    <MessageCircle size={18} />
                  </button>
                )}
                <input
                  type="text"
                  value={hintInput}
                  onChange={(e) => setHintInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return;
                  }}
                  placeholder={`힌트 명사 입력 (${match.hintsInCurrentAttempt}/${match.maxHintsPerAttempt})`}
                  style={{
                    flex: 1,
                    padding: '12px 14px',
                    borderRadius: 12,
                    border: '1px solid #2A3542',
                    backgroundColor: '#14191F',
                    color: '#F3F6FA',
                    fontSize: 15,
                    outline: 'none',
                  }}
                />
                <button
                  type="submit"
                  className="btn-lime"
                  style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 5, fontSize: 14 }}
                >
                  <Send size={15} /> 제출
                </button>
              </form>
            ) : isMyAttack && !waitingRemoteGuess ? (
              <form onSubmit={handleGuessSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <button
                    type="button"
                    disabled={match.players[attackerId].chancesLeft <= 0}
                    onClick={() => setUseChance((v) => !v)}
                    style={{
                      padding: '6px 11px',
                      borderRadius: 9,
                      border: useChance ? '1.5px solid #B4F05E' : '1px solid #2A3542',
                      backgroundColor: useChance ? 'rgba(180,240,94,0.14)' : '#14191F',
                      color: useChance ? '#B4F05E' : '#CBD5E1',
                      fontSize: 12,
                      fontWeight: 800,
                      cursor: match.players[attackerId].chancesLeft > 0 ? 'pointer' : 'not-allowed',
                      opacity: match.players[attackerId].chancesLeft > 0 ? 1 : 0.4,
                    }}
                  >
                    ⚡ 찬스 (+1답) · 남은 횟수 {match.players[attackerId].chancesLeft}
                  </button>
                  <button
                    type="button"
                    onClick={() => setVocabOpen(true)}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#38BDF8',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    단어집에서 채우기 →
                  </button>
                </div>

                <div style={{ display: 'flex', gap: 8 }}>
                  {match.playType === 'remote' && (
                    <button
                      type="button"
                      onClick={() => setChatOpen((v) => !v)}
                      className="btn-dark"
                      style={{ padding: '11px', borderRadius: 12 }}
                    >
                      <MessageCircle size={18} />
                    </button>
                  )}
                  <input
                    type="text"
                    value={guessInput1}
                    onChange={(e) => setGuessInput1(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.nativeEvent.isComposing) return;
                    }}
                    placeholder={useChance ? '정답 1 입력' : '상대 히든 워드 입력'}
                    style={{
                      flex: 1,
                      padding: '12px 12px',
                      borderRadius: 12,
                      border: '1px solid #2A3542',
                      backgroundColor: '#14191F',
                      color: '#F3F6FA',
                      fontSize: 15,
                      outline: 'none',
                    }}
                  />
                  {useChance && (
                    <input
                      type="text"
                      value={guessInput2}
                      onChange={(e) => setGuessInput2(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.nativeEvent.isComposing) return;
                      }}
                      placeholder="정답 2 입력"
                      style={{
                        flex: 1,
                        padding: '12px 12px',
                        borderRadius: 12,
                        border: '1px solid rgba(180,240,94,0.5)',
                        backgroundColor: '#14191F',
                        color: '#F3F6FA',
                        fontSize: 15,
                        outline: 'none',
                      }}
                    />
                  )}
                  <button type="submit" className="btn-lime" style={{ padding: '12px 16px', fontSize: 14 }}>
                    정답!
                  </button>
                </div>
              </form>
            ) : (
              <div
                style={{
                  padding: '12px',
                  textAlign: 'center',
                  color: '#94A3B8',
                  fontSize: 13,
                  fontWeight: 700,
                }}
              >
                {waitingRemoteGuess
                  ? '상대방이 정답 여부를 판정 중입니다...'
                  : match.subPhase === 'DEFENSE'
                  ? `${match.players[defenderId].name}님이 힌트를 입력 중입니다...`
                  : `${match.players[attackerId].name}님이 정답을 추리 중입니다...`}
              </div>
            )}
          </div>
        </>
      )}

      {/* ==================== PHASE 4: TURN RESULT ==================== */}
      {match.subPhase === 'TURN_RESULT' && (
        <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
          {(() => {
            const last = match.history[match.history.length - 1];
            if (!last) return null;
            const winPlayer = last.winner === 'attacker' ? match.players[last.attacker] : match.players[last.defender];
            return (
              <div className="card" style={{ padding: 20, textAlign: 'center' }}>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    color: last.winner === 'attacker' ? '#FBBF24' : '#38BDF8',
                    marginBottom: 6,
                  }}
                >
                  {last.round}라운드 {last.winner === 'attacker' ? `${last.attemptEnded}차 공격 적중!` : '3차까지 완벽 방어!'}
                </div>
                <div style={{ fontSize: 14, color: '#8B98A8' }}>공개된 히든 워드</div>
                <div style={{ fontSize: 30, fontWeight: 900, color: '#B4F05E', margin: '6px 0 12px' }}>
                  {last.hiddenWord}
                </div>
                <div
                  style={{
                    display: 'inline-block',
                    padding: '8px 14px',
                    borderRadius: 999,
                    backgroundColor: '#101419',
                    border: '1px solid #26303B',
                    fontSize: 14,
                    fontWeight: 800,
                  }}
                >
                  {winPlayer.name} +{last.pointsAwarded}점 획득
                </div>
              </div>
            );
          })()}

          <button
            type="button"
            className="btn-lime"
            style={{ width: '100%', padding: '15px', fontSize: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
            onClick={handleAdvanceTurn}
          >
            {match.round === 2 && match.halfTurn === 2 ? '최종 결과 보기' : '다음 차례로'} <ChevronRight size={18} />
          </button>
        </div>
      )}

      {/* ==================== PHASE 5: MATCH RESULT ==================== */}
      {match.subPhase === 'MATCH_RESULT' && (
        <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
          {(() => {
            const p1 = match.players.p1;
            const p2 = match.players.p2;
            const myId: PlayerId = match.playType === 'remote' && remoteRole === 'guest' ? 'p2' : 'p1';
            const oppId: PlayerId = myId === 'p1' ? 'p2' : 'p1';
            const myWin = match.players[myId].score > match.players[oppId].score;
            const draw = p1.score === p2.score;

            return (
              <>
                <div className="card" style={{ padding: 22, textAlign: 'center' }}>
                  <Trophy
                    size={38}
                    color={draw ? '#38BDF8' : myWin ? '#B4F05E' : '#94A3B8'}
                    style={{ marginBottom: 8 }}
                  />
                  <div style={{ fontSize: 24, fontWeight: 900 }}>
                    {draw
                      ? '무승부!'
                      : match.playType === 'local2p'
                      ? `${p1.score > p2.score ? p1.name : p2.name} 승리!`
                      : myWin
                      ? '승리했습니다!'
                      : '아쉽게 패배했습니다'}
                  </div>
                  <div style={{ fontSize: 14, color: '#8B98A8', marginTop: 6 }}>
                    {p1.name} {p1.score}점 : {p2.score}점 {p2.name}
                  </div>
                </div>

                <div className="card" style={{ padding: 14 }}>
                  <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 10, color: '#CBD5E1' }}>
                    라운드별 기록
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {match.history.map((h, i) => (
                      <div
                        key={i}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 10,
                          backgroundColor: '#101419',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          fontSize: 13,
                        }}
                      >
                        <div>
                          <span style={{ color: '#8B98A8' }}>{h.round}R</span>{' '}
                          <strong>{h.hiddenWord}</strong>{' '}
                          <span style={{ fontSize: 11, color: '#64748B' }}>
                            (수비 {match.players[h.defender].name})
                          </span>
                        </div>
                        <span style={{ fontWeight: 800, color: '#B4F05E' }}>
                          {h.winner === 'attacker' ? match.players[h.attacker].name : match.players[h.defender].name}{' '}
                          +{h.pointsAwarded}점
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 10 }}>
                  <button
                    type="button"
                    className="btn-dark"
                    style={{ flex: 1, padding: '14px', fontSize: 15 }}
                    onClick={leaveMatch}
                  >
                    홈으로
                  </button>
                  <button
                    type="button"
                    className="btn-lime"
                    style={{ flex: 1.4, padding: '14px', fontSize: 15, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
                    onClick={() => {
                      if (match.playType === 'ai') {
                        startAiMatch(match.mode, match.moraDifficulty, shuffleClassic);
                      } else if (match.playType === 'local2p') {
                        startLocal2P(match.mode, p1.name, p2.name);
                      } else if (remoteRole === 'host') {
                        recordedMatchRef.current = false;
                        const nextM = createInitialMatch({
                          mode: match.mode,
                          playType: 'remote',
                          p1Name: p1.name,
                          p2Name: p2.name,
                          shuffleClassic: match.mode === 'classic',
                        });
                        p2pRef.current?.send({
                          type: 'REMATCH',
                          mode: match.mode,
                          envelopes: nextM.envelopes,
                        });
                        setMatch(nextM);
                      } else {
                        leaveMatch();
                      }
                    }}
                  >
                    <RotateCcw size={16} /> 다시 하기
                  </button>
                </div>
              </>
            );
          })()}
        </div>
      )}

      <VocabDrawer
        open={vocabOpen}
        onClose={() => setVocabOpen(false)}
        mode={match.mode}
        envelopes={match.envelopes}
        eliminated={eliminated}
        onToggleEliminate={(w) => {
          setEliminated((prev) => {
            const next = new Set(prev);
            if (next.has(w)) next.delete(w);
            else next.add(w);
            return next;
          });
        }}
        canPickForInput={isMyAttack && !waitingRemoteGuess}
        onPickWord={(w) => {
          if (useChance && guessInput1.trim() && !guessInput2.trim()) {
            setGuessInput2(w);
          } else {
            setGuessInput1(w);
          }
        }}
      />
    </div>
  );
}

// Keep unused icon warning suppressed if needed
void Copy;
