import React from 'react';
import type { CutInState } from '../game/types';

interface Props {
  cutIn: CutInState | null;
  onDismiss: () => void;
}

export const CutInOverlay: React.FC<Props> = ({ cutIn, onDismiss }) => {
  if (!cutIn || !cutIn.active) return null;

  const badgeText =
    cutIn.kind === 'boss_spell'
      ? 'SPELL CARD!!'
      : cutIn.kind === 'player_bomb'
        ? '영격 · BOMB!!'
        : cutIn.kind === 'border_bomb'
          ? '결사봄 · BORDER!!'
          : 'SPELL BREAK!!';

  return (
    <div
      className={`cutin-overlay kind-${cutIn.kind}`}
      style={{ '--cutin-accent': cutIn.accent } as React.CSSProperties}
      onClick={onDismiss}
      role="button"
      tabIndex={0}
      aria-label="컷인 닫기"
    >
      <div className="cutin-band">
        <div className="cutin-stripes" />
        <div className="cutin-dots" />

        <div className="cutin-portrait-wrap">
          <img
            src={cutIn.portrait}
            alt={cutIn.title}
            draggable={false}
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.opacity = '0';
            }}
          />
        </div>

        <div className="cutin-text">
          <span className="cutin-kicker">{badgeText}</span>
          <h2 className="cutin-title">{cutIn.title}</h2>
          <p className="cutin-sub">{cutIn.subtitle}</p>
        </div>
      </div>
    </div>
  );
};
