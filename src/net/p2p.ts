import { Envelope } from '../data/wordPools';
import { GameMode } from '../engine/gameRules';

export type P2PMessage =
  | { type: 'ROOM_OPEN'; hostName: string; mode: GameMode; envelopes: Envelope[] }
  | { type: 'HELLO'; name: string }
  | { type: 'ENVELOPE_PICK'; envelopeId: string }
  | { type: 'HIDDEN_WORD_LOCK'; round: 1 | 2 }
  | { type: 'HINT_SENT'; word: string; similarity: number; autoBridge?: boolean }
  | { type: 'GUESS_SUBMIT'; guesses: string[]; useChance: boolean }
  | {
      type: 'GUESS_RESULT';
      results: Array<{ word: string; similarity: number; correct: boolean }>;
      useChance: boolean;
      hiddenWordReveal?: string;
    }
  | { type: 'NEXT_TURN' }
  | { type: 'CHAT'; sender: string; text: string; ts: number }
  | { type: 'REMATCH'; mode: GameMode; envelopes: Envelope[] };

interface RelayEnvelope {
  sessionId: string;
  sender: 'host' | 'guest';
  msgId: string;
  payload: P2PMessage;
}

interface NtfyRecord {
  id: string;
  time: number;
  event: string;
  message?: string;
}

const RELAY_BASE = 'https://ntfy.sh';
const TOPIC_PREFIX = 'kjh-hw26-r-';

function makeId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function parseNtfyLines(text: string): NtfyRecord[] {
  const records: NtfyRecord[] = [];
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const obj = JSON.parse(trimmed) as NtfyRecord;
      if (obj && obj.event === 'message' && typeof obj.message === 'string') {
        records.push(obj);
      }
    } catch {
      // ignore malformed line
    }
  }
  return records;
}

function parseEnvelope(rawMessage: string): RelayEnvelope | null {
  try {
    const env = JSON.parse(rawMessage) as RelayEnvelope;
    if (
      env &&
      typeof env.sessionId === 'string' &&
      (env.sender === 'host' || env.sender === 'guest') &&
      typeof env.msgId === 'string' &&
      env.payload &&
      typeof env.payload.type === 'string'
    ) {
      return env;
    }
  } catch {
    // ignore non-relay messages
  }
  return null;
}

export class RemoteRoomClient {
  private topic = '';
  private sessionId = '';
  private role: 'host' | 'guest' = 'host';
  private es: EventSource | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private seenMsgIds = new Set<string>();
  private lastEventTime = 0;
  private destroyed = false;
  private connected = false;
  private pollingInFlight = false;

  private onMessageCb: ((msg: P2PMessage) => void) | null = null;
  private onCloseCb: (() => void) | null = null;
  private onStatusCb: ((ok: boolean) => void) | null = null;

  private visibilityHandler: (() => void) | null = null;
  private onlineHandler: (() => void) | null = null;

  onMessage(cb: (msg: P2PMessage) => void): void {
    this.onMessageCb = cb;
  }

  onClose(cb: () => void): void {
    this.onCloseCb = cb;
  }

  onConnectionState(cb: (ok: boolean) => void): void {
    this.onStatusCb = cb;
  }

  private async fetchRecords(topic: string, since: string): Promise<NtfyRecord[]> {
    const res = await fetch(`${RELAY_BASE}/${topic}/json?poll=1&since=${encodeURIComponent(since)}`, {
      cache: 'no-store',
    });
    if (!res.ok) {
      throw new Error(`릴레이 조회 실패 (${res.status})`);
    }
    const text = await res.text();
    return parseNtfyLines(text);
  }

  private async postEnvelope(envelope: RelayEnvelope): Promise<void> {
    const body = JSON.stringify(envelope);
    let lastErr: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      if (this.destroyed) return;
      try {
        const res = await fetch(`${RELAY_BASE}/${this.topic}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body,
        });
        if (res.ok) {
          this.onStatusCb?.(true);
          return;
        }
        lastErr = new Error(`전송 오류 (${res.status})`);
      } catch (err) {
        lastErr = err;
      }
      await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
    }
    this.onStatusCb?.(false);
    throw lastErr instanceof Error ? lastErr : new Error('메시지 전송에 실패했습니다.');
  }

  async createHostRoom(
    hostName: string,
    mode: GameMode,
    envelopes: Envelope[]
  ): Promise<string> {
    this.destroy();
    this.destroyed = false;
    this.role = 'host';

    for (let attempt = 0; attempt < 5; attempt++) {
      const code = String(Math.floor(1000 + Math.random() * 9000));
      const candidateTopic = `${TOPIC_PREFIX}${code}`;

      try {
        const existing = await this.fetchRecords(candidateTopic, 'all');
        const hasActiveRoom = existing.some((rec) => {
          const env = parseEnvelope(rec.message ?? '');
          return env?.payload.type === 'ROOM_OPEN';
        });
        if (hasActiveRoom && attempt < 4) {
          continue;
        }
      } catch {
        // Proceed if pre-check fails transiently; postEnvelope will verify connectivity
      }

      this.topic = candidateTopic;
      this.sessionId = makeId();
      this.seenMsgIds.clear();
      this.lastEventTime = 0;

      const openMsg: P2PMessage = {
        type: 'ROOM_OPEN',
        hostName,
        mode,
        envelopes,
      };
      const openEnv: RelayEnvelope = {
        sessionId: this.sessionId,
        sender: 'host',
        msgId: makeId(),
        payload: openMsg,
      };
      this.seenMsgIds.add(openEnv.msgId);

      await this.postEnvelope(openEnv);
      this.startListening('all');
      return code;
    }

    throw new Error('방 번호 생성에 실패했습니다. 잠시 후 다시 시도해주세요.');
  }

  async joinRoom(
    code: string,
    guestName: string
  ): Promise<{ hostName: string; mode: GameMode; envelopes: Envelope[] }> {
    this.destroy();
    this.destroyed = false;

    const cleanCode = code.replace(/\D/g, '').slice(0, 4);
    if (cleanCode.length !== 4) {
      throw new Error('4자리 방 코드를 입력해주세요.');
    }

    const targetTopic = `${TOPIC_PREFIX}${cleanCode}`;

    const findLatestOpen = (records: NtfyRecord[]) => {
      let found: {
        record: NtfyRecord;
        envelope: RelayEnvelope;
        payload: Extract<P2PMessage, { type: 'ROOM_OPEN' }>;
      } | null = null;
      for (const rec of records) {
        const env = parseEnvelope(rec.message ?? '');
        if (env && env.sender === 'host' && env.payload.type === 'ROOM_OPEN') {
          found = {
            record: rec,
            envelope: env,
            payload: env.payload,
          };
        }
      }
      return found;
    };

    let records = await this.fetchRecords(targetTopic, 'all');
    let latestOpen = findLatestOpen(records);

    if (!latestOpen) {
      await new Promise((r) => setTimeout(r, 600));
      records = await this.fetchRecords(targetTopic, 'all');
      latestOpen = findLatestOpen(records);
    }

    if (!latestOpen) {
      throw new Error(
        '해당 방 코드를 찾을 수 없습니다. 방장이 방을 만든 뒤 20분 이내의 4자리 코드를 입력해주세요.'
      );
    }

    this.topic = targetTopic;
    this.sessionId = latestOpen.envelope.sessionId;
    this.role = 'guest';
    this.seenMsgIds.clear();
    this.seenMsgIds.add(latestOpen.envelope.msgId);
    this.lastEventTime = latestOpen.record.time;
    this.connected = true;

    const helloEnv: RelayEnvelope = {
      sessionId: this.sessionId,
      sender: 'guest',
      msgId: makeId(),
      payload: { type: 'HELLO', name: guestName },
    };
    this.seenMsgIds.add(helloEnv.msgId);
    await this.postEnvelope(helloEnv);

    // Start listening slightly after returning so caller commits MatchState first
    setTimeout(() => {
      if (!this.destroyed) {
        this.startListening('all');
        void this.pollOnce();
      }
    }, 120);

    return {
      hostName: latestOpen.payload.hostName,
      mode: latestOpen.payload.mode,
      envelopes: latestOpen.payload.envelopes,
    };
  }

  private handleIncomingRecord(rec: NtfyRecord): void {
    if (rec.time > this.lastEventTime) {
      this.lastEventTime = rec.time;
    }
    if (!rec.message) return;
    const env = parseEnvelope(rec.message);
    if (!env) return;
    if (env.sessionId !== this.sessionId) return;
    if (env.sender === this.role) return;
    if (this.seenMsgIds.has(env.msgId)) return;

    this.seenMsgIds.add(env.msgId);
    this.connected = true;
    this.onStatusCb?.(true);
    this.onMessageCb?.(env.payload);
  }

  async pollOnce(): Promise<void> {
    if (this.destroyed || !this.topic || this.pollingInFlight) return;
    this.pollingInFlight = true;
    try {
      const records = await this.fetchRecords(this.topic, 'all');
      for (const rec of records) {
        this.handleIncomingRecord(rec);
      }
      this.onStatusCb?.(true);
    } catch {
      // Transient network hiccup; keep polling cleanly
    } finally {
      this.pollingInFlight = false;
    }
  }

  private openEventSource(since: string): void {
    if (this.destroyed || typeof EventSource === 'undefined') return;
    try {
      this.es?.close();
    } catch {
      // ignore
    }

    const es = new EventSource(
      `${RELAY_BASE}/${this.topic}/sse?since=${encodeURIComponent(since)}`
    );
    this.es = es;

    es.onmessage = (ev) => {
      if (this.destroyed || typeof ev.data !== 'string') return;
      try {
        const rec = JSON.parse(ev.data) as NtfyRecord;
        if (rec && rec.event === 'message') {
          this.handleIncomingRecord(rec);
        }
      } catch {
        // ignore
      }
    };

    es.onerror = () => {
      // EventSource automatically reconnects or fallback polling covers it
    };
  }

  private startListening(initialSince: string): void {
    this.openEventSource(initialSince);

    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = setInterval(() => {
      void this.pollOnce();
    }, 3000);

    if (typeof document !== 'undefined' && !this.visibilityHandler) {
      this.visibilityHandler = () => {
        if (document.visibilityState === 'visible' && !this.destroyed) {
          void this.pollOnce();
          if (!this.es || this.es.readyState === 2) {
            this.openEventSource('all');
          }
        }
      };
      document.addEventListener('visibilitychange', this.visibilityHandler);
    }

    if (typeof window !== 'undefined' && !this.onlineHandler) {
      this.onlineHandler = () => {
        if (!this.destroyed) {
          void this.pollOnce();
          this.openEventSource('all');
        }
      };
      window.addEventListener('online', this.onlineHandler);
    }
  }

  send(msg: P2PMessage): void {
    if (this.destroyed || !this.topic || !this.sessionId) return;
    const envelope: RelayEnvelope = {
      sessionId: this.sessionId,
      sender: this.role,
      msgId: makeId(),
      payload: msg,
    };
    this.seenMsgIds.add(envelope.msgId);
    void this.postEnvelope(envelope).catch(() => {
      // Status callback notifies UI if persistent offline failure occurs
    });
  }

  isConnected(): boolean {
    return this.connected && !this.destroyed;
  }

  destroy(): void {
    this.destroyed = true;
    this.connected = false;
    try {
      this.es?.close();
    } catch {
      // ignore
    }
    this.es = null;
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (typeof document !== 'undefined' && this.visibilityHandler) {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
    }
    if (typeof window !== 'undefined' && this.onlineHandler) {
      window.removeEventListener('online', this.onlineHandler);
      this.onlineHandler = null;
    }
    this.topic = '';
    this.sessionId = '';
    this.seenMsgIds.clear();
    void this.onCloseCb;
  }
}
