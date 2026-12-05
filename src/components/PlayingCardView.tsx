import React, { useRef } from 'react';
import { ENHANCEMENT_META, rankLabel, SUIT_META } from '../game/data';
import type { CardTagPreview } from '../game/poker';
import type { PlayingCard, Suit } from '../game/types';

export interface CardPopBadge {
  text: string;
  color: 'blue' | 'red' | 'gold' | 'cyan' | 'purple' | 'danger';
  key: number;
}

interface Props {
  card: PlayingCard;
  selected?: boolean;
  previewTag?: CardTagPreview;
  popBadge?: CardPopBadge | null;
  activePulse?: boolean;
  dimmed?: boolean;
  compact?: boolean;
  fanAngle?: number;
  fanOffsetY?: number;
  style?: React.CSSProperties;
  onPointerDown?: (e: React.PointerEvent) => void;
  onPointerEnter?: (e: React.PointerEvent) => void;
  onClick?: () => void;
  registerEl?: (id: string, el: HTMLElement | null) => void;
}

const SuitEmblem: React.FC<{ suit: Suit; size?: 'sm' | 'lg' }> = ({ suit, size = 'lg' }) => {
  const color = SUIT_META[suit].color;
  const cls = size === 'lg' ? 'suit-svg-lg' : 'suit-svg-sm';

  if (suit === 'hearts') {
    // Crimson heart infused with subtle Hakurei yin-yang dot glint
    return (
      <svg viewBox="0 0 64 64" className={cls} aria-hidden="true">
        <path
          d="M32 56 C32 56 8 40 8 22 C8 12.5 15.5 6 23.5 6 C28.2 6 31.2 8.8 32 11.5 C32.8 8.8 35.8 6 40.5 6 C48.5 6 56 12.5 56 22 C56 40 32 56 32 56 Z"
          fill={color}
        />
        {size === 'lg' && (
          <>
            <circle cx="32" cy="27" r="9.5" fill="rgba(255,255,255,0.22)" />
            <path
              d="M32 18.5 A8.5 8.5 0 0 1 32 35.5 A4.25 4.25 0 0 1 32 27 A4.25 4.25 0 0 0 32 18.5 Z"
              fill="rgba(255,255,255,0.82)"
            />
            <circle cx="32" cy="22.7" r="1.7" fill={color} />
            <circle cx="32" cy="31.3" r="1.7" fill="rgba(255,255,255,0.9)" />
          </>
        )}
      </svg>
    );
  }
  if (suit === 'spades') {
    // Indigo-slate spade with glowing Marisa/Sakuya 4-point star inside
    return (
      <svg viewBox="0 0 64 64" className={cls} aria-hidden="true">
        <path
          d="M32 6 C32 6 9 23 9 37 C9 44.8 15 50 22 50 C26.2 50 29.2 48 30.8 45.8 C30 50.8 27.6 54.8 24 58 L40 58 C36.4 54.8 34 50.8 33.2 45.8 C34.8 48 37.8 50 42 50 C49 50 55 44.8 55 37 C55 23 32 6 32 6 Z"
          fill={color}
        />
        {size === 'lg' && (
          <path
            d="M32 20 L34.6 29.4 L44 32 L34.6 34.6 L32 44 L29.4 34.6 L20 32 L29.4 29.4 Z"
            fill="rgba(191,219,254,0.88)"
          />
        )}
      </svg>
    );
  }
  if (suit === 'clubs') {
    // Jade club shaped cleanly with an inner sakura spirit blossom
    return (
      <svg viewBox="0 0 64 64" className={cls} aria-hidden="true">
        <circle cx="32" cy="20" r="12.5" fill={color} />
        <circle cx="19.5" cy="36.5" r="12" fill={color} />
        <circle cx="44.5" cy="36.5" r="12" fill={color} />
        <path d="M29 36 L23.5 58 L40.5 58 L35 36 Z" fill={color} />
        {size === 'lg' && (
          <circle cx="32" cy="32" r="5.2" fill="rgba(236,253,245,0.88)" />
        )}
      </svg>
    );
  }
  // Diamonds — golden shrine faith crystal
  return (
    <svg viewBox="0 0 64 64" className={cls} aria-hidden="true">
      <path d="M32 5 L55 32 L32 59 L9 32 Z" fill={color} />
      {size === 'lg' && (
        <path d="M32 16 L44 32 L32 48 L20 32 Z" fill="rgba(254,249,195,0.48)" stroke="rgba(255,255,255,0.85)" strokeWidth="1.5" />
      )}
    </svg>
  );
};

export const PlayingCardView: React.FC<Props> = ({
  card,
  selected = false,
  previewTag = 'none',
  popBadge = null,
  activePulse = false,
  dimmed = false,
  compact = false,
  fanAngle = 0,
  fanOffsetY = 0,
  style,
  onPointerDown,
  onPointerEnter,
  onClick,
  registerEl,
}) => {
  const innerRef = useRef<HTMLDivElement | null>(null);
  const meta = SUIT_META[card.suit];
  const rLabel = rankLabel(card.rank);
  const isCourt = card.rank >= 11;

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = innerRef.current;
    if (!el || window.matchMedia('(pointer: coarse)').matches) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    el.style.setProperty('--rx', `${(-py * 16).toFixed(2)}deg`);
    el.style.setProperty('--ry', `${(px * 18).toFixed(2)}deg`);
    el.style.setProperty('--mx', `${((px + 0.5) * 100).toFixed(1)}%`);
    el.style.setProperty('--my', `${((py + 0.5) * 100).toFixed(1)}%`);
  };

  const handleMouseLeave = () => {
    const el = innerRef.current;
    if (!el) return;
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
  };

  const tagLabel =
    card.frozen
      ? '동결'
      : card.debuffed
        ? '약화'
        : previewTag === 'hit'
          ? '피탄!'
          : previewTag === 'graze'
            ? 'GRAZE'
            : previewTag === 'dodge'
              ? '회피!'
              : previewTag === 'cirno_ice'
                ? '⑨빙결'
                : card.danmaku
                  ? '탄막'
                  : '';

  const tagClass =
    card.frozen
      ? 'tag-frozen'
      : card.debuffed
        ? 'tag-debuff'
        : previewTag === 'hit'
          ? 'tag-hit'
          : previewTag === 'graze'
            ? 'tag-graze'
            : previewTag === 'dodge' || previewTag === 'cirno_ice'
              ? 'tag-dodge'
              : card.danmaku
                ? 'tag-bullet'
                : '';

  const classes = [
    'pcard',
    selected ? 'is-selected' : '',
    card.danmaku ? 'is-danmaku' : '',
    card.faceDown ? 'is-facedown' : '',
    card.frozen ? 'is-frozen' : '',
    card.debuffed ? 'is-debuffed' : '',
    activePulse ? 'is-pulsing' : '',
    dimmed ? 'is-dimmed' : '',
    compact ? 'is-compact' : '',
    card.enhancement !== 'none' ? `enh-${card.enhancement}` : '',
    card.edition !== 'none' ? `ed-${card.edition}` : '',
    previewTag === 'hit' ? 'preview-hit' : '',
    previewTag === 'graze' ? 'preview-graze' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      ref={(el) => registerEl?.(card.id, el)}
      className={classes}
      data-card-id={card.id}
      style={
        {
          '--fan-rot': `${selected ? fanAngle * 0.25 : fanAngle}deg`,
          '--fan-y': `${fanOffsetY}px`,
          '--suit-color': meta.color,
          '--suit-glow': meta.glow,
          '--suit-tint': meta.bgTint,
          ...style,
        } as React.CSSProperties
      }
      onPointerDown={onPointerDown}
      onPointerEnter={onPointerEnter}
      onClick={onClick}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      role="button"
      tabIndex={card.frozen ? -1 : 0}
      aria-label={
        card.faceDown
          ? `뒤집힌 카드${card.danmaku ? ' (탄막)' : ''}`
          : `${meta.nameKo} ${rLabel}${card.danmaku ? ' (탄막)' : ''}${card.frozen ? ' (동결)' : ''}`
      }
      aria-pressed={selected}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !card.frozen && onClick) {
          e.preventDefault();
          onClick();
        }
      }}
    >
      {/* Floating Pop Score Badge during scoring playback */}
      {popBadge && (
        <div key={popBadge.key} className={`card-pop-badge pop-${popBadge.color}`}>
          {popBadge.text}
        </div>
      )}

      {/* Top micro status tag (GRAZE / 피탄! / 동결 / 회피!) */}
      {tagLabel && !popBadge && <div className={`card-status-tag ${tagClass}`}>{tagLabel}</div>}

      <div ref={innerRef} className="pcard-body">
        {card.faceDown ? (
          <div className="pcard-back">
            <img src="./assets/card-back.webp" alt="카드 뒷면" draggable={false} />
            <div className="darkness-veil">
              <span>闇</span>
            </div>
          </div>
        ) : (
          <div className="pcard-face">
            <div className="pcard-inner-frame" />

            {/* Top-left rank + suit */}
            <div className="pcard-corner top-left">
              <span className="pcard-rank">{rLabel}</span>
              <SuitEmblem suit={card.suit} size="sm" />
            </div>

            {/* Subtle Kanji watermark on top-right */}
            <div className="pcard-kanji">{meta.touhouKanji}</div>

            {/* Center artwork / emblem */}
            <div className="pcard-center">
              {isCourt && <div className="court-halo" />}
              <SuitEmblem suit={card.suit} size="lg" />
              {card.rank === 14 && <span className="court-crown">✦</span>}
              {card.rank === 13 && <span className="court-crown">王</span>}
              {card.rank === 12 && <span className="court-crown">姫</span>}
              {card.rank === 11 && <span className="court-crown">従</span>}
            </div>

            {/* Bottom-right inverted corner */}
            <div className="pcard-corner bot-right">
              <span className="pcard-rank">{rLabel}</span>
              <SuitEmblem suit={card.suit} size="sm" />
            </div>

            {/* Enhancement pill */}
            {card.enhancement !== 'none' && (
              <div className="pcard-enh-pill">{ENHANCEMENT_META[card.enhancement].label}</div>
            )}
          </div>
        )}

        {/* Holographic / Foil / Polychrome sheen */}
        {card.edition !== 'none' && <div className="pcard-edition-sheen" />}
        <div className="pcard-spec-glare" />

        {/* Spinning Touhou Danmaku Ring Overlay */}
        {card.danmaku && (
          <div className="danmaku-ring-wrap" aria-hidden="true">
            <div className="danmaku-ring" />
            <div className="danmaku-orb orb-a" />
            <div className="danmaku-orb orb-b" />
          </div>
        )}

        {/* Cirno Frozen Ice Overlay */}
        {card.frozen && (
          <div className="frozen-overlay" aria-hidden="true">
            <span>❄</span>
          </div>
        )}

        {/* Meiling Debuff X-Seal */}
        {card.debuffed && <div className="debuff-overlay" aria-hidden="true" />}
      </div>
    </div>
  );
};
