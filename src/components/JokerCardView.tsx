import React from 'react';
import { EDITION_META, JOKERS_BY_ID, RARITY_META } from '../game/data';
import type { CardEdition } from '../game/types';
import type { CardPopBadge } from './PlayingCardView';

interface Props {
  defId: string;
  edition?: CardEdition;
  dynamicHint?: string;
  popBadge?: CardPopBadge | null;
  activePulse?: boolean;
  price?: number;
  selected?: boolean;
  compact?: boolean;
  onClick?: () => void;
  registerEl?: (el: HTMLElement | null) => void;
}

export const JokerCardView: React.FC<Props> = ({
  defId,
  edition = 'none',
  dynamicHint,
  popBadge,
  activePulse = false,
  price,
  selected = false,
  compact = false,
  onClick,
  registerEl,
}) => {
  const def = JOKERS_BY_ID[defId];
  if (!def) return null;
  const rarity = RARITY_META[def.rarity];

  return (
    <button
      ref={registerEl}
      type="button"
      className={[
        'joker-card',
        `rarity-${def.rarity}`,
        edition !== 'none' ? `ed-${edition}` : '',
        activePulse ? 'is-pulsing' : '',
        selected ? 'is-selected' : '',
        compact ? 'is-compact' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={
        {
          '--joker-accent': def.accent,
          '--rarity-color': rarity.color,
          '--rarity-border': rarity.border,
        } as React.CSSProperties
      }
      onClick={onClick}
      title={`${def.nameKo} (${def.character}) — ${def.description}`}
    >
      {popBadge && (
        <div key={popBadge.key} className={`card-pop-badge pop-${popBadge.color}`}>
          {popBadge.text}
        </div>
      )}

      {price !== undefined && (
        <div className={`joker-price-tag ${price === 0 ? 'is-free' : ''}`}>
          {price === 0 ? 'FREE' : `¥${price}`}
        </div>
      )}

      <div className="joker-art-frame">
        <img
          src={def.image}
          alt={def.nameKo}
          loading="lazy"
          draggable={false}
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).src = './assets/card-back.webp';
          }}
        />
        <div className="joker-vignette" />
        {edition !== 'none' && <div className="pcard-edition-sheen" />}

        <div className="joker-top-badges">
          <span className="joker-rarity-dot" style={{ background: rarity.color }} />
          {edition !== 'none' && (
            <span className="joker-ed-pill" style={{ color: EDITION_META[edition].color }}>
              {EDITION_META[edition].label.split('(')[0]}
            </span>
          )}
        </div>

        {dynamicHint && !compact && <div className="joker-dynamic-pill">{dynamicHint}</div>}

        <div className="joker-nameplate">
          <span className="joker-name">{def.nameKo}</span>
          {!compact && <span className="joker-char">{def.character}</span>}
        </div>
      </div>
    </button>
  );
};
