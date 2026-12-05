import React from 'react';
import {
  CONSUMABLES_BY_ID,
  EDITION_META,
  ENHANCEMENT_META,
  getHandStats,
  HAND_DEFINITIONS,
  HAND_ORDER,
  JOKERS_BY_ID,
  rankLabel,
  RARITY_META,
  SUIT_META,
} from '../game/data';
import type {
  GameSettings,
  HandLevelState,
  HandType,
  OwnedConsumable,
  OwnedJoker,
  PlayingCard,
  Suit,
} from '../game/types';
import { ArrowLeft, ArrowRight, Trash2, Volume2, VolumeX, X, Zap } from 'lucide-react';

export const HandInfoModal: React.FC<{
  open: boolean;
  handLevels: Record<HandType, HandLevelState>;
  onClose: () => void;
}> = ({ open, handLevels, onClose }) => {
  if (!open) return null;
  const visible = HAND_ORDER.filter(
    (h) => !HAND_DEFINITIONS[h].secret || (handLevels[h]?.played ?? 0) > 0,
  );

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel modal-hands" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <span className="modal-kicker">DANMAKU CODEX</span>
            <h3>포커 족보 & 탄막 진형</h3>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="닫기">
            <X size={20} />
          </button>
        </div>
        <div className="hands-list">
          {visible.map((ht) => {
            const def = HAND_DEFINITIONS[ht];
            const st = handLevels[ht] ?? { level: 1, played: 0 };
            const { chips, mult } = getHandStats(ht, st.level);
            return (
              <div key={ht} className="hand-row">
                <span className="hand-lv-pill" style={{ background: def.color }}>
                  Lv.{st.level}
                </span>
                <div className="hand-row-names">
                  <strong>{def.nameKo}</strong>
                  <span>{def.danmakuName}</span>
                </div>
                <div className="hand-row-math">
                  <span className="math-chip">{chips}</span>
                  <span className="math-x">×</span>
                  <span className="math-mult">{mult}</span>
                </div>
                <span className="hand-played">#{st.played}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export const DeckModal: React.FC<{
  open: boolean;
  fullDeck: PlayingCard[];
  drawPile: PlayingCard[];
  onClose: () => void;
}> = ({ open, fullDeck, drawPile, onClose }) => {
  if (!open) return null;
  const remainSet = new Set(drawPile.map((c) => c.id));
  const suits: Suit[] = ['hearts', 'spades', 'clubs', 'diamonds'];

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel modal-deck" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <span className="modal-kicker">DECK VIEWER</span>
            <h3>
              덱 확인 ({drawPile.length} / {fullDeck.length}장 남음)
            </h3>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="닫기">
            <X size={20} />
          </button>
        </div>

        <div className="deck-suit-groups">
          {suits.map((suit) => {
            const meta = SUIT_META[suit];
            const cards = fullDeck
              .filter((c) => c.suit === suit)
              .sort((a, b) => b.rank - a.rank);
            const remainCount = cards.filter((c) => remainSet.has(c.id)).length;
            return (
              <div key={suit} className="deck-suit-row">
                <div className="deck-suit-label" style={{ color: meta.color }}>
                  <span className="deck-suit-sym">{meta.symbol}</span>
                  <span>
                    {meta.touhouKanji} ({remainCount}/{cards.length})
                  </span>
                </div>
                <div className="deck-chips-wrap">
                  {cards.map((c) => {
                    const inPile = remainSet.has(c.id) || drawPile.length === 0;
                    return (
                      <span
                        key={c.id}
                        className={[
                          'deck-mini-chip',
                          !inPile ? 'is-used' : '',
                          c.enhancement !== 'none' ? `enh-${c.enhancement}` : '',
                          c.edition !== 'none' ? `ed-${c.edition}` : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        style={{ '--suit-color': meta.color } as React.CSSProperties}
                        title={`${rankLabel(c.rank)}${meta.symbol}${
                          c.enhancement !== 'none' ? ` [${ENHANCEMENT_META[c.enhancement].label}]` : ''
                        }${c.edition !== 'none' ? ` [${EDITION_META[c.edition].label}]` : ''}`}
                      >
                        {rankLabel(c.rank)}
                        {c.enhancement !== 'none' && <i className="mini-dot" />}
                      </span>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
        <p className="modal-hint">흐릿한 카드는 현재 패 또는 버림 더미에 있는 카드입니다.</p>
      </div>
    </div>
  );
};

export const GuideModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  if (!open) return null;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel modal-guide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <span className="modal-kicker">HOW TO PLAY</span>
            <h3>탄막 포커 3줄 가이드</h3>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="닫기">
            <X size={20} />
          </button>
        </div>

        <div className="guide-cards">
          <div className="guide-item guide-blue">
            <div className="guide-num">01</div>
            <h4>포커 족보 = 탄막 발사!</h4>
            <p>
              패에서 1~5장을 골라 <strong>출격(PLAY)</strong>하면 <code>점 × 배율</code>만큼 보스
              결계를 타격합니다. 어빌리티 카드는 <strong>왼쪽 → 오른쪽</strong> 순서로 발동하므로{' '}
              <strong>+배율을 왼쪽, ×배율을 오른쪽</strong>에 배치하세요!
            </p>
          </div>
          <div className="guide-item guide-cyan">
            <div className="guide-num">02</div>
            <h4>탄막 카드 & 그레이즈 (GRAZE)</h4>
            <p>
              붉은 링이 도는 <strong>탄막 카드</strong>를 <strong>패에 안고</strong> 다른 족보를
              내면 <strong>GRAZE +1</strong>! (그레이즈 1당 <strong>+2 배율</strong> + 정산 보너스
              + 봄 조각 충전). 반대로 탄막 카드로 직접 득점하면 <strong>피탄</strong>되어 무효화 및
              그레이즈가 깎입니다. 위험하면 <strong>회피(DISCARD)</strong>로 지우세요!
            </p>
          </div>
          <div className="guide-item guide-red">
            <div className="guide-num">03</div>
            <h4>봄(영격) · 결사봄 · 노봄 보너스</h4>
            <p>
              <strong>봄(X키)</strong>을 쓰면 모든 탄막·동결·어둠을 일소하고 패를 무료 리롤합니다.
              마지막 핸드에서 패배 직전이라면 <strong>결사봄</strong>으로 추가 핸드 +1 기사회생!
              단, <strong>보스를 노봄(No-Bomb)으로 격파</strong>하면 거액 골드 + 무료 팩{' '}
              <strong>스펠 취득 보너스</strong>를 얻습니다.
            </p>
          </div>
        </div>
        <button type="button" className="pop-btn pop-btn-primary full-w" onClick={onClose}>
          알겠어요! 출격하기
        </button>
      </div>
    </div>
  );
};

export const SettingsModal: React.FC<{
  open: boolean;
  settings: GameSettings;
  inRun: boolean;
  onChange: (next: GameSettings) => void;
  onQuitToTitle: () => void;
  onClose: () => void;
}> = ({ open, settings, inRun, onChange, onQuitToTitle, onClose }) => {
  if (!open) return null;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel modal-settings" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <span className="modal-kicker">OPTIONS</span>
            <h3>환경 설정</h3>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="닫기">
            <X size={20} />
          </button>
        </div>

        <div className="settings-grid">
          <div className="setting-row">
            <span>전체 음소거</span>
            <button
              type="button"
              className={`pop-btn pop-btn-sm ${settings.muted ? 'pop-btn-danger' : 'pop-btn-cyan'}`}
              onClick={() => onChange({ ...settings, muted: !settings.muted })}
            >
              {settings.muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
              <span>{settings.muted ? 'OFF' : 'ON'}</span>
            </button>
          </div>

          <label className="setting-slider">
            <div>
              <span>BGM 볼륨 (Web Audio)</span>
              <strong>{Math.round(settings.bgmVolume * 100)}%</strong>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.bgmVolume}
              onChange={(e) => onChange({ ...settings, bgmVolume: Number(e.target.value) })}
            />
          </label>

          <label className="setting-slider">
            <div>
              <span>효과음 볼륨</span>
              <strong>{Math.round(settings.sfxVolume * 100)}%</strong>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.sfxVolume}
              onChange={(e) => onChange({ ...settings, sfxVolume: Number(e.target.value) })}
            />
          </label>

          <div className="setting-row">
            <span>연출 속도</span>
            <div className="segmented-btns">
              <button
                type="button"
                className={settings.speed === 1 ? 'active' : ''}
                onClick={() => onChange({ ...settings, speed: 1 })}
              >
                1× 기본
              </button>
              <button
                type="button"
                className={settings.speed === 2 ? 'active' : ''}
                onClick={() => onChange({ ...settings, speed: 2 })}
              >
                2× 쾌속
              </button>
            </div>
          </div>

          <div className="setting-row">
            <span>하프톤 / 필름 질감</span>
            <button
              type="button"
              className={`pop-btn pop-btn-sm ${settings.crtOverlay ? 'pop-btn-cyan' : 'pop-btn-ghost'}`}
              onClick={() => onChange({ ...settings, crtOverlay: !settings.crtOverlay })}
            >
              {settings.crtOverlay ? '켜짐' : '꺼짐'}
            </button>
          </div>

          <div className="setting-row">
            <span>배경 모션 최소화</span>
            <button
              type="button"
              className={`pop-btn pop-btn-sm ${settings.reducedMotion ? 'pop-btn-cyan' : 'pop-btn-ghost'}`}
              onClick={() => onChange({ ...settings, reducedMotion: !settings.reducedMotion })}
            >
              {settings.reducedMotion ? '켜짐' : '꺼짐'}
            </button>
          </div>
        </div>

        <div className="settings-footer">
          <div className="kbd-hint">
            PC 단축키: <code>Space</code> 출격 · <code>D</code> 회피 · <code>X</code> 봄 ·{' '}
            <code>S</code> 정렬 · <code>1~8</code> 카드 선택
          </div>
          {inRun && (
            <button
              type="button"
              className="pop-btn pop-btn-danger full-w"
              onClick={() => {
                onClose();
                onQuitToTitle();
              }}
            >
              타이틀로 돌아가기 (진행 자동 저장)
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export const JokerInspectSheet: React.FC<{
  joker: OwnedJoker | null;
  index: number;
  total: number;
  dynamicHint: string;
  canModify: boolean;
  onMove: (dir: -1 | 1) => void;
  onSell: () => void;
  onClose: () => void;
}> = ({ joker, index, total, dynamicHint, canModify, onMove, onSell, onClose }) => {
  if (!joker) return null;
  const def = JOKERS_BY_ID[joker.defId];
  if (!def) return null;
  const rarity = RARITY_META[def.rarity];

  return (
    <div className="modal-backdrop sheet-backdrop" onClick={onClose}>
      <div className="inspect-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="inspect-top">
          <img
            src={def.image}
            alt={def.nameKo}
            className="inspect-thumb"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = './assets/card-back.webp';
            }}
          />
          <div className="inspect-info">
            <div className="inspect-badges">
              <span className="pill-badge" style={{ background: rarity.color }}>
                {rarity.label}
              </span>
              <span className="pill-char">{def.character}</span>
              {joker.edition !== 'none' && (
                <span
                  className="pill-badge"
                  style={{ background: EDITION_META[joker.edition].color }}
                >
                  {EDITION_META[joker.edition].label}
                </span>
              )}
            </div>
            <h3>{def.nameKo}</h3>
            <p className="inspect-sub">{def.subtitleKo}</p>
            <p className="inspect-desc">{def.description}</p>
            {dynamicHint && <div className="inspect-live-val">{dynamicHint}</div>}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="닫기">
            <X size={18} />
          </button>
        </div>

        <div className="inspect-actions">
          <button
            type="button"
            className="pop-btn pop-btn-ghost"
            disabled={!canModify || index <= 0}
            onClick={() => onMove(-1)}
          >
            <ArrowLeft size={16} /> 왼쪽으로
          </button>
          <button
            type="button"
            className="pop-btn pop-btn-ghost"
            disabled={!canModify || index >= total - 1}
            onClick={() => onMove(1)}
          >
            오른쪽으로 <ArrowRight size={16} />
          </button>
          <button
            type="button"
            className="pop-btn pop-btn-gold"
            disabled={!canModify}
            onClick={onSell}
          >
            <Trash2 size={16} /> 판매 +¥{joker.sellValue}
          </button>
        </div>
      </div>
    </div>
  );
};

export const ConsumableInspectSheet: React.FC<{
  item: OwnedConsumable | null;
  canUse: boolean;
  useHint: string;
  onUse: () => void;
  onSell: () => void;
  onClose: () => void;
}> = ({ item, canUse, useHint, onUse, onSell, onClose }) => {
  if (!item) return null;
  const def = CONSUMABLES_BY_ID[item.defId];
  if (!def) return null;
  const sellVal = Math.max(1, Math.floor(def.cost / 2));

  return (
    <div className="modal-backdrop sheet-backdrop" onClick={onClose}>
      <div className="inspect-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="inspect-top">
          <div className="consumable-big-icon" style={{ background: def.color }}>
            <span>{def.icon}</span>
          </div>
          <div className="inspect-info">
            <div className="inspect-badges">
              <span className="pill-badge" style={{ background: def.color }}>
                {def.kind === 'talisman' ? '음양부' : '탄막 교본'}
              </span>
            </div>
            <h3>{def.nameKo}</h3>
            <p className="inspect-sub">{def.subtitleKo}</p>
            <p className="inspect-desc">{def.description}</p>
            {useHint && <div className="inspect-live-val">{useHint}</div>}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="닫기">
            <X size={18} />
          </button>
        </div>

        <div className="inspect-actions">
          <button
            type="button"
            className="pop-btn pop-btn-primary"
            disabled={!canUse}
            onClick={onUse}
          >
            <Zap size={16} /> 사용하기
          </button>
          <button type="button" className="pop-btn pop-btn-gold" onClick={onSell}>
            <Trash2 size={16} /> 판매 +¥{sellVal}
          </button>
        </div>
      </div>
    </div>
  );
};
