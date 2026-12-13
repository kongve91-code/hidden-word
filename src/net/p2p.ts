import Peer, { DataConnection } from 'peerjs';
import { Envelope } from '../data/wordPools';
import { GameMode } from '../engine/gameRules';

export type P2PMessage =
  | { type: 'HELLO'; name: string }
  | { type: 'MATCH_INIT'; mode: GameMode; envelopes: Envelope[] }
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

const PEER_PREFIX = 'kjh-hiddenword-v1-';

export class RemoteRoomClient {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private onMessageCb: ((msg: P2PMessage) => void) | null = null;
  private onCloseCb: (() => void) | null = null;

  onMessage(cb: (msg: P2PMessage) => void): void {
    this.onMessageCb = cb;
  }

  onClose(cb: () => void): void {
    this.onCloseCb = cb;
  }

  async createHostRoom(hostName: string): Promise<string> {
    this.destroy();
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = String(Math.floor(1000 + Math.random() * 9000));
      try {
        const roomCode = await this.tryOpenHost(code, hostName);
        return roomCode;
      } catch (err) {
        if (attempt === 4) throw err;
      }
    }
    throw new Error('방 번호 생성에 실패했습니다. 잠시 후 다시 시도해주세요.');
  }

  private tryOpenHost(code: string, hostName: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const peer = new Peer(`${PEER_PREFIX}${code}`, {
        debug: 0,
      });
      this.peer = peer;
      let opened = false;

      const timer = window.setTimeout(() => {
        if (!opened) {
          peer.destroy();
          reject(new Error('서버 연결 시간이 초과되었습니다.'));
        }
      }, 15000);

      peer.on('open', () => {
        opened = true;
        window.clearTimeout(timer);
        resolve(code);
      });

      peer.on('connection', (conn) => {
        this.attachConnection(conn, () => {
          this.send({ type: 'HELLO', name: hostName });
        });
      });

      peer.on('error', (err) => {
        if (!opened) {
          window.clearTimeout(timer);
          peer.destroy();
          reject(err);
        }
      });
    });
  }

  async joinRoom(code: string, guestName: string): Promise<void> {
    this.destroy();
    const cleanCode = code.replace(/\D/g, '').slice(0, 4);
    if (cleanCode.length !== 4) {
      throw new Error('4자리 방 코드를 입력해주세요.');
    }

    return new Promise((resolve, reject) => {
      const peer = new Peer({ debug: 0 });
      this.peer = peer;
      let settled = false;

      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          this.destroy();
          reject(
            new Error(
              '15초 동안 상대방에 연결되지 않았습니다. 네트워크 방화벽 환경이라면 같은 폰 2인 대전을 이용해주세요.'
            )
          );
        }
      }, 15000);

      peer.on('open', () => {
        const conn = peer.connect(`${PEER_PREFIX}${cleanCode}`, {
          reliable: true,
        });
        this.attachConnection(conn, () => {
          if (!settled) {
            settled = true;
            window.clearTimeout(timer);
            this.send({ type: 'HELLO', name: guestName });
            resolve();
          }
        });
        conn.on('error', (err) => {
          if (!settled) {
            settled = true;
            window.clearTimeout(timer);
            reject(err);
          }
        });
      });

      peer.on('error', (err) => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          reject(
            new Error(
              err.type === 'peer-unavailable'
                ? '해당 방 코드를 찾을 수 없습니다. 방장 화면이 열려 있는지 확인해주세요.'
                : '원격 연결 중 오류가 발생했습니다.'
            )
          );
        }
      });
    });
  }

  private attachConnection(conn: DataConnection, onOpen?: () => void): void {
    this.conn = conn;
    conn.on('open', () => {
      onOpen?.();
    });
    conn.on('data', (raw) => {
      if (raw && typeof raw === 'object' && 'type' in raw) {
        this.onMessageCb?.(raw as P2PMessage);
      }
    });
    conn.on('close', () => {
      this.onCloseCb?.();
    });
  }

  waitForGuest(): Promise<void> {
    return new Promise((resolve) => {
      if (this.conn?.open) {
        resolve();
        return;
      }
      const check = window.setInterval(() => {
        if (this.conn?.open) {
          window.clearInterval(check);
          resolve();
        }
      }, 150);
    });
  }

  send(msg: P2PMessage): void {
    if (this.conn?.open) {
      this.conn.send(msg);
    }
  }

  isConnected(): boolean {
    return Boolean(this.conn?.open);
  }

  destroy(): void {
    try {
      this.conn?.close();
    } catch {
      // ignore
    }
    try {
      this.peer?.destroy();
    } catch {
      // ignore
    }
    this.conn = null;
    this.peer = null;
  }
}
