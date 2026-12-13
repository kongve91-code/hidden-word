import { X, Shield, Swords, Sparkles, Trophy } from 'lucide-react';

interface RulesModalProps {
  open: boolean;
  onClose: () => void;
}

export function RulesModal({ open, onClose }: RulesModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        backgroundColor: 'rgba(0,0,0,0.78)',
        padding: '12px',
      }}
      onClick={onClose}
    >
      <div
        className="card"
        style={{
          width: '100%',
          maxWidth: 480,
          maxHeight: '86dvh',
          overflowY: 'auto',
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
            marginBottom: 16,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                width: 4,
                height: 18,
                borderRadius: 4,
                backgroundColor: '#B4F05E',
                display: 'inline-block',
              }}
            />
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>핵심 규칙 &amp; 공략</h2>
          </div>
          <button
            onClick={onClose}
            className="btn-dark"
            style={{ padding: '6px 10px', borderRadius: 10, display: 'flex', alignItems: 'center' }}
            aria-label="닫기"
          >
            <X size={18} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 14, lineHeight: 1.55 }}>
          <div className="card" style={{ padding: 14, backgroundColor: '#101419' }}>
            <div style={{ fontWeight: 700, color: '#B4F05E', marginBottom: 4 }}>
              1. 봉투 선택 &amp; 히든 워드 지정
            </div>
            <div style={{ color: '#CBD5E1' }}>
              봉투 6개 중 하나를 골라 명사 5개를 받고, 1라운드와 2라운드마다 서로 다른 명사 1개를
              자신의 히든 워드로 정합니다.
            </div>
          </div>

          <div className="card" style={{ padding: 14, backgroundColor: '#101419' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, color: '#38BDF8', marginBottom: 4 }}>
              <Shield size={16} /> 2. 수비 (힌트 제시)
            </div>
            <div style={{ color: '#CBD5E1' }}>
              히든 워드와 관련된 한국어 명사를 힌트로 내면 의미 유사도(%)가 공개됩니다.{' '}
              <strong style={{ color: '#B4F05E' }}>95.0% 이상</strong>이 나오는 즉시 힌트 입력이
              끝나고 공격자가 답을 냅니다. 틀리면 수비자가 1차 1점·2차 2점·3차 3점을 차례로 얻습니다.
            </div>
          </div>

          <div className="card" style={{ padding: 14, backgroundColor: '#101419' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, color: '#FBBF24', marginBottom: 4 }}>
              <Swords size={16} /> 3. 공격 (정답 추리) &amp; 찬스
            </div>
            <div style={{ color: '#CBD5E1' }}>
              힌트와 유사도, 그리고 앞서 틀린 오답의 유사도까지 종합해 히든 워드를 맞힙니다.
              1차 성공 6점, 2차 3점, 3차 1점입니다. 경기당 2회 있는{' '}
              <strong style={{ color: '#B4F05E' }}>찬스</strong>를 켜면 답을 2개 동시에 적을 수 있습니다.
            </div>
          </div>

          <div className="card" style={{ padding: 14, backgroundColor: '#101419' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, color: '#9F7AEA', marginBottom: 4 }}>
              <Trophy size={16} /> 4. 2라운드 승점 2배 &amp; 랭킹
            </div>
            <div style={{ color: '#CBD5E1' }}>
              2라운드는 공격·수비 모든 승점이 2배가 됩니다. 챌린지 랭킹은 한 판 평균 승점에
              판수 보너스(판당 0.3점, 최대 20판)를 더해 계산합니다.
            </div>
          </div>

          <div className="card" style={{ padding: 14, backgroundColor: '#191529', borderColor: '#4C3575' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, color: '#D8B4FE', marginBottom: 4 }}>
              <Sparkles size={16} /> 실전 공략 팁
            </div>
            <div style={{ color: '#DDD6FE', fontSize: 13 }}>
              수비할 때는 첫 힌트부터 바로 95%를 주기보다 60∼80%대 연막 힌트를 섞은 뒤,
              다른 후보와 겹치는 경계선 단어(95.0∼96.5%)로 넘기는 것이 유리합니다.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
