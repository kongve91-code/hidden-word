import { useState } from 'react';
import { X, Search, CheckCircle2 } from 'lucide-react';
import { EXPANSION_CLUSTERS } from '../data/wordPools';
import { Envelope, GameMode } from '../engine/gameRules';

interface VocabDrawerProps {
  open: boolean;
  onClose: () => void;
  mode: GameMode;
  envelopes: Envelope[];
  eliminated: Set<string>;
  onToggleEliminate: (word: string) => void;
  onPickWord?: (word: string) => void;
  canPickForInput: boolean;
}

export function VocabDrawer({
  open,
  onClose,
  mode,
  envelopes,
  eliminated,
  onToggleEliminate,
  onPickWord,
  canPickForInput,
}: VocabDrawerProps) {
  const [query, setQuery] = useState('');

  if (!open) return null;

  const q = query.trim();

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        backgroundColor: 'rgba(0,0,0,0.75)',
      }}
      onClick={onClose}
    >
      <div
        className="card"
        style={{
          width: '100%',
          maxWidth: 520,
          maxHeight: '78dvh',
          display: 'flex',
          flexDirection: 'column',
          borderBottomLeftRadius: 0,
          borderBottomRightRadius: 0,
          padding: 16,
          backgroundColor: '#14191F',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 10,
          }}
        >
          <div>
            <div style={{ fontSize: 16, fontWeight: 800 }}>
              {mode === 'expansion' ? '확장판 단어집 (186단어 · 30묶음)' : '기본판 봉투 단어집 (30단어)'}
            </div>
            <div style={{ fontSize: 12, color: '#8B98A8', marginTop: 2 }}>
              단어를 누르면 제외 표시됩니다{canPickForInput ? ' · 길게 또는 채우기로 입력' : ''}
            </div>
          </div>
          <button
            onClick={onClose}
            className="btn-dark"
            style={{ padding: '6px 10px', borderRadius: 10 }}
          >
            <X size={18} />
          </button>
        </div>

        <div style={{ position: 'relative', marginBottom: 12 }}>
          <Search
            size={15}
            style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#8B98A8' }}
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="단어 또는 묶음 검색..."
            style={{
              width: '100%',
              padding: '9px 12px 9px 34px',
              borderRadius: 10,
              border: '1px solid #26303B',
              backgroundColor: '#0E1217',
              color: '#F3F6FA',
              fontSize: 14,
              outline: 'none',
            }}
          />
        </div>

        <div style={{ overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {mode === 'classic'
            ? envelopes.map((env) => {
                const filtered = env.words.filter((w) => !q || w.includes(q));
                if (filtered.length === 0) return null;
                return (
                  <div key={env.id} className="card" style={{ padding: 12, backgroundColor: '#101419' }}>
                    <div style={{ fontSize: 12, color: '#8B98A8', fontWeight: 700, marginBottom: 8 }}>
                      {env.label}
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {filtered.map((w) => {
                        const off = eliminated.has(w);
                        return (
                          <div key={w} style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                            <button
                              type="button"
                              onClick={() => onToggleEliminate(w)}
                              style={{
                                padding: '6px 10px',
                                borderRadius: 8,
                                border: off ? '1px solid #2A323D' : '1px solid #354252',
                                backgroundColor: off ? '#0D1014' : '#1B232D',
                                color: off ? '#525E6D' : '#F3F6FA',
                                textDecoration: off ? 'line-through' : 'none',
                                fontSize: 13,
                                fontWeight: 600,
                                cursor: 'pointer',
                              }}
                            >
                              {w}
                            </button>
                            {canPickForInput && !off && onPickWord && (
                              <button
                                type="button"
                                onClick={() => {
                                  onPickWord(w);
                                  onClose();
                                }}
                                title="정답칸에 입력"
                                style={{
                                  padding: '5px 7px',
                                  borderRadius: 8,
                                  border: '1px solid rgba(180,240,94,0.4)',
                                  backgroundColor: 'rgba(180,240,94,0.12)',
                                  color: '#B4F05E',
                                  fontSize: 11,
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                }}
                              >
                                <CheckCircle2 size={13} />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            : EXPANSION_CLUSTERS.map((cl) => {
                const matchCluster = !q || cl.name.includes(q);
                const words = matchCluster ? cl.words : cl.words.filter((w) => w.includes(q));
                if (words.length === 0) return null;
                return (
                  <div key={cl.id} className="card" style={{ padding: 12, backgroundColor: '#101419' }}>
                    <div style={{ fontSize: 12, color: '#C4B5FD', fontWeight: 700, marginBottom: 8 }}>
                      {cl.name}
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {words.map((w) => {
                        const off = eliminated.has(w);
                        return (
                          <div key={w} style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                            <button
                              type="button"
                              onClick={() => onToggleEliminate(w)}
                              style={{
                                padding: '6px 10px',
                                borderRadius: 8,
                                border: off ? '1px solid #2A323D' : '1px solid #354252',
                                backgroundColor: off ? '#0D1014' : '#1B232D',
                                color: off ? '#525E6D' : '#F3F6FA',
                                textDecoration: off ? 'line-through' : 'none',
                                fontSize: 13,
                                fontWeight: 600,
                                cursor: 'pointer',
                              }}
                            >
                              {w}
                            </button>
                            {canPickForInput && !off && onPickWord && (
                              <button
                                type="button"
                                onClick={() => {
                                  onPickWord(w);
                                  onClose();
                                }}
                                title="정답칸에 입력"
                                style={{
                                  padding: '5px 7px',
                                  borderRadius: 8,
                                  border: '1px solid rgba(180,240,94,0.4)',
                                  backgroundColor: 'rgba(180,240,94,0.12)',
                                  color: '#B4F05E',
                                  fontSize: 11,
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                }}
                              >
                                <CheckCircle2 size={13} />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
        </div>
      </div>
    </div>
  );
}
