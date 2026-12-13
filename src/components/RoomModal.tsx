import { useEffect, useState } from 'react';
import { X, Users, Wifi, Copy, Check, Smartphone } from 'lucide-react';
import { GameMode } from '../engine/gameRules';

interface RoomModalProps {
  open: boolean;
  onClose: () => void;
  defaultNickname: string;
  initialRoomCode?: string;
  onStartLocal2P: (mode: GameMode, p1Name: string, p2Name: string) => void;
  onCreateRemote: (mode: GameMode, nickname: string) => Promise<string>;
  onJoinRemote: (code: string, nickname: string) => Promise<void>;
}

export function RoomModal({
  open,
  onClose,
  defaultNickname,
  initialRoomCode,
  onStartLocal2P,
  onCreateRemote,
  onJoinRemote,
}: RoomModalProps) {
  const [tab, setTab] = useState<'menu' | 'remoteHost' | 'remoteJoin' | 'local2p'>(
    initialRoomCode ? 'remoteJoin' : 'menu'
  );
  const [mode, setMode] = useState<GameMode>('classic');
  const [nick1, setNick1] = useState(defaultNickname || '나');
  const [nick2, setNick2] = useState('친구');
  const [roomCode, setRoomCode] = useState(initialRoomCode ?? '');
  const [createdCode, setCreatedCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (initialRoomCode) {
      setRoomCode(initialRoomCode);
      setTab('remoteJoin');
      setErr('');
    }
  }, [initialRoomCode]);

  useEffect(() => {
    if (!open && tab !== 'remoteHost') {
      setErr('');
    }
  }, [open, tab]);

  if (!open) return null;

  const handleHost = async () => {
    setErr('');
    setBusy(true);
    try {
      const code = await onCreateRemote(mode, nick1.trim() || '방장');
      setCreatedCode(code);
      setTab('remoteHost');
    } catch (e) {
      setErr(e instanceof Error ? e.message : '방 생성에 실패했습니다.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async () => {
    setErr('');
    setBusy(true);
    try {
      await onJoinRemote(roomCode, nick1.trim() || '도전자');
    } catch (e) {
      setErr(e instanceof Error ? e.message : '방 참가에 실패했습니다.');
    } finally {
      setBusy(false);
    }
  };

  const copyInvite = async () => {
    const url = `${window.location.origin}${window.location.pathname}?room=${createdCode}`;
    const text = `[히든 워드] 1:1 대결 초대!\n방 코드: ${createdCode}\n바로 참가하기: ${url}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // fallback
    }
  };

  return (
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
      onClick={() => {
        if (tab !== 'remoteHost') onClose();
      }}
    >
      <div
        className="card"
        style={{
          width: '100%',
          maxWidth: 460,
          padding: 20,
          backgroundColor: '#14191F',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 14,
          }}
        >
          <div style={{ fontSize: 18, fontWeight: 800 }}>친구와 1:1 대결</div>
          <button
            onClick={() => {
              if (tab === 'remoteHost') setTab('menu');
              onClose();
            }}
            className="btn-dark"
            style={{ padding: '6px 10px', borderRadius: 10 }}
          >
            <X size={18} />
          </button>
        </div>

        {tab === 'menu' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', gap: 8, marginBottom: 4 }}>
              <button
                type="button"
                onClick={() => setMode('classic')}
                style={{
                  flex: 1,
                  padding: '10px 8px',
                  borderRadius: 12,
                  border: mode === 'classic' ? '1.5px solid #B4F05E' : '1px solid #26303B',
                  backgroundColor: mode === 'classic' ? 'rgba(180,240,94,0.12)' : '#101419',
                  color: mode === 'classic' ? '#B4F05E' : '#CBD5E1',
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                기본판 (30단어)
              </button>
              <button
                type="button"
                onClick={() => setMode('expansion')}
                style={{
                  flex: 1,
                  padding: '10px 8px',
                  borderRadius: 12,
                  border: mode === 'expansion' ? '1.5px solid #A78BFA' : '1px solid #26303B',
                  backgroundColor: mode === 'expansion' ? 'rgba(167,139,250,0.14)' : '#101419',
                  color: mode === 'expansion' ? '#DDD6FE' : '#CBD5E1',
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                확장판 (186단어)
              </button>
            </div>

            <button
              type="button"
              onClick={handleHost}
              disabled={busy}
              className="btn-lime"
              style={{
                padding: '14px 16px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: 15,
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Wifi size={18} />
                원격 방 만들기 (4자리 코드)
              </span>
              <span style={{ fontSize: 12, opacity: 0.8 }}>{busy ? '생성 중...' : '초대 →'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setErr('');
                setTab('remoteJoin');
              }}
              className="btn-dark"
              style={{
                padding: '14px 16px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: 15,
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Users size={18} color="#38BDF8" />
                방 코드로 참가하기
              </span>
              <span style={{ fontSize: 12, color: '#8B98A8' }}>입장 →</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setErr('');
                setTab('local2p');
              }}
              className="btn-dark"
              style={{
                padding: '14px 16px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: 15,
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Smartphone size={18} color="#FBBF24" />
                같은 폰으로 2인 대전 (오프라인)
              </span>
              <span style={{ fontSize: 12, color: '#8B98A8' }}>돌려쓰기 →</span>
            </button>

            {err && <div style={{ color: '#FF6B6B', fontSize: 13, marginTop: 4 }}>{err}</div>}
          </div>
        )}

        {tab === 'remoteHost' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, textAlign: 'center' }}>
            <div style={{ fontSize: 13, color: '#8B98A8' }}>
              친구에게 아래 4자리 방 코드를 알려주거나 초대 링크를 복사해 보내세요.
            </div>
            <div
              style={{
                fontSize: 40,
                fontWeight: 900,
                letterSpacing: 8,
                color: '#B4F05E',
                padding: '14px 0',
                backgroundColor: '#0E1217',
                borderRadius: 14,
                border: '1px solid #283340',
              }}
            >
              {createdCode}
            </div>
            <button
              type="button"
              onClick={copyInvite}
              className="btn-lime"
              style={{
                padding: '13px 16px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                fontSize: 15,
              }}
            >
              {copied ? <Check size={18} /> : <Copy size={18} />}
              {copied ? '카톡용 초대 문구 복사 완료!' : '초대 링크 복사하기'}
            </button>
            <div style={{ fontSize: 12, color: '#CBD5E1', lineHeight: 1.5 }}>
              카카오톡으로 링크를 복사해 보내고 돌아오셔도 방은 20분간 유지됩니다.
              <br />
              <span style={{ color: '#8B98A8' }}>친구가 입장하면 자동으로 게임이 시작됩니다...</span>
            </div>
          </div>
        )}

        {tab === 'remoteJoin' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label style={{ fontSize: 12, color: '#8B98A8', display: 'block', marginBottom: 6 }}>
                내 닉네임
              </label>
              <input
                type="text"
                value={nick1}
                onChange={(e) => setNick1(e.target.value)}
                maxLength={10}
                style={{
                  width: '100%',
                  padding: '11px 12px',
                  borderRadius: 12,
                  border: '1px solid #26303B',
                  backgroundColor: '#0E1217',
                  color: '#F3F6FA',
                  fontSize: 15,
                }}
              />
            </div>
            <div>
              <label style={{ fontSize: 12, color: '#8B98A8', display: 'block', marginBottom: 6 }}>
                방 코드 4자리
              </label>
              <input
                type="tel"
                inputMode="numeric"
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="예: 4829"
                style={{
                  width: '100%',
                  padding: '12px',
                  borderRadius: 12,
                  border: '1px solid #26303B',
                  backgroundColor: '#0E1217',
                  color: '#B4F05E',
                  fontSize: 22,
                  fontWeight: 800,
                  letterSpacing: 6,
                  textAlign: 'center',
                }}
              />
            </div>
            {err && <div style={{ color: '#FF6B6B', fontSize: 13 }}>{err}</div>}
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                onClick={() => {
                  setErr('');
                  setTab('menu');
                }}
                className="btn-dark"
                style={{ flex: 1, padding: '12px' }}
              >
                뒤로
              </button>
              <button
                type="button"
                onClick={handleJoin}
                disabled={busy || roomCode.length !== 4}
                className="btn-lime"
                style={{ flex: 2, padding: '12px', fontSize: 15 }}
              >
                {busy ? '연결 중...' : '방 참가하기'}
              </button>
            </div>
          </div>
        )}

        {tab === 'local2p' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontSize: 13, color: '#8B98A8' }}>
              매 차례마다 가림막 화면이 떠서 서로의 히든 워드가 보이지 않습니다.
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <div style={{ flex: 1 }}>
                <label style={{ fontSize: 12, color: '#8B98A8', display: 'block', marginBottom: 4 }}>
                  플레이어 1
                </label>
                <input
                  type="text"
                  value={nick1}
                  onChange={(e) => setNick1(e.target.value)}
                  maxLength={10}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: '1px solid #26303B',
                    backgroundColor: '#0E1217',
                    color: '#F3F6FA',
                    fontSize: 14,
                  }}
                />
              </div>
              <div style={{ flex: 1 }}>
                <label style={{ fontSize: 12, color: '#8B98A8', display: 'block', marginBottom: 4 }}>
                  플레이어 2
                </label>
                <input
                  type="text"
                  value={nick2}
                  onChange={(e) => setNick2(e.target.value)}
                  maxLength={10}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: '1px solid #26303B',
                    backgroundColor: '#0E1217',
                    color: '#F3F6FA',
                    fontSize: 14,
                  }}
                />
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                onClick={() => {
                  setErr('');
                  setTab('menu');
                }}
                className="btn-dark"
                style={{ flex: 1, padding: '12px' }}
              >
                뒤로
              </button>
              <button
                type="button"
                onClick={() => {
                  onStartLocal2P(mode, nick1.trim() || '플레이어 1', nick2.trim() || '플레이어 2');
                  onClose();
                }}
                className="btn-lime"
                style={{ flex: 2, padding: '12px', fontSize: 15 }}
              >
                2인 대전 시작
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
