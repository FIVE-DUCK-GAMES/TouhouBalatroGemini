import { getHandStats } from './data';
import type { EvalResult, HandLevelState, HandType, OwnedJoker, PlayingCard, Rank } from './types';

function hasJoker(jokers: OwnedJoker[], id: string): boolean {
  return jokers.some((j) => j.defId === id);
}

/**
 * Find straight cards.
 * Supports normal 5-card straight, A-2-3-4-5 wheel,
 * and when `yukari` is true: 4-card straight + cyclic wraparound (e.g. Q-K-A-2, K-A-2-3-4)!
 */
function findStraight(cards: PlayingCard[], yukari: boolean): PlayingCard[] | null {
  const minLen = yukari ? 4 : 5;
  if (cards.length < minLen) return null;

  // Deduplicate by rank (keep highest card value copy first)
  const byRank = new Map<Rank, PlayingCard>();
  for (const c of cards) {
    if (!byRank.has(c.rank)) byRank.set(c.rank, c);
  }
  const uniqueRanks = Array.from(byRank.keys());
  if (uniqueRanks.length < minLen) return null;

  // Map rank to 1..13 (A=1 or 14)
  const rankRing: Rank[] = [14, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
  const tryLens = cards.length >= 5 && yukari ? [5, 4] : [minLen];

  for (const len of tryLens) {
    if (!yukari) {
      // Standard contiguous check in [14, 2, 3, ..., 13, 14]
      for (let start = rankRing.length - len; start >= 0; start--) {
        const slice = rankRing.slice(start, start + len);
        if (new Set(slice).size === len && slice.every((r) => byRank.has(r))) {
          return slice.map((r) => byRank.get(r)!);
        }
      }
    } else {
      // Cyclic 13-rank ring: [2,3,4,5,6,7,8,9,10,11,12,13,14]
      const cycle: Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
      for (let start = cycle.length - 1; start >= 0; start--) {
        const slice: Rank[] = [];
        for (let i = 0; i < len; i++) {
          slice.push(cycle[(start + i) % cycle.length]);
        }
        if (slice.every((r) => byRank.has(r))) {
          return slice.map((r) => byRank.get(r)!);
        }
      }
    }
  }
  return null;
}

function findFlush(cards: PlayingCard[], yukari: boolean): PlayingCard[] | null {
  const bySuit = new Map<string, PlayingCard[]>();
  for (const c of cards) {
    const arr = bySuit.get(c.suit) ?? [];
    arr.push(c);
    bySuit.set(c.suit, arr);
  }
  const target = 5;
  for (const arr of bySuit.values()) {
    if (arr.length >= target) return arr.slice(0, 5);
  }
  void yukari;
  return null;
}

export function evaluatePokerHand(
  selected: PlayingCard[],
  handLevels: Record<HandType, HandLevelState>,
  jokers: OwnedJoker[],
): EvalResult | null {
  if (selected.length === 0) return null;

  const yukari = hasJoker(jokers, 'yukari_gap');
  const cards = [...selected];

  // Count by rank
  const rankGroups = new Map<Rank, PlayingCard[]>();
  for (const c of cards) {
    const arr = rankGroups.get(c.rank) ?? [];
    arr.push(c);
    rankGroups.set(c.rank, arr);
  }
  const groups = Array.from(rankGroups.values()).sort((a, b) => {
    if (b.length !== a.length) return b.length - a.length;
    return b[0].rank - a[0].rank;
  });

  const flushCards = findFlush(cards, yukari);
  const straightCards = findStraight(cards, yukari);

  let handType: HandType = 'high_card';
  let scoring: PlayingCard[] = [];

  if (groups[0].length >= 5 && flushCards) {
    handType = 'flush_five';
    scoring = groups[0].slice(0, 5);
  } else if (groups[0].length === 3 && groups[1]?.length === 2 && flushCards) {
    handType = 'flush_house';
    scoring = [...groups[0], ...groups[1]];
  } else if (groups[0].length >= 5) {
    handType = 'five_kind';
    scoring = groups[0].slice(0, 5);
  } else if (flushCards && straightCards) {
    const ranks = new Set(straightCards.map((c) => c.rank));
    const isRoyal =
      ranks.has(14) && ranks.has(13) && ranks.has(12) && ranks.has(11) && ranks.has(10);
    handType = isRoyal ? 'royal_flush' : 'straight_flush';
    const union = new Set<string>([...flushCards.map((c) => c.id), ...straightCards.map((c) => c.id)]);
    scoring = cards.filter((c) => union.has(c.id));
  } else if (groups[0].length === 4) {
    handType = 'four_kind';
    scoring = groups[0];
  } else if (groups[0].length === 3 && groups[1]?.length === 2) {
    handType = 'full_house';
    scoring = [...groups[0], ...groups[1]];
  } else if (flushCards) {
    handType = 'flush';
    scoring = flushCards;
  } else if (straightCards) {
    handType = 'straight';
    scoring = straightCards;
  } else if (groups[0].length === 3) {
    handType = 'three_kind';
    scoring = groups[0];
  } else if (groups[0].length === 2 && groups[1]?.length === 2) {
    handType = 'two_pair';
    scoring = [...groups[0], ...groups[1]];
  } else if (groups[0].length === 2) {
    handType = 'pair';
    scoring = groups[0];
  } else {
    handType = 'high_card';
    const highest = [...cards].sort((a, b) => b.rank - a.rank)[0];
    scoring = [highest];
  }

  const scoringIds = new Set(scoring.map((c) => c.id));
  const scoringCards = cards.filter((c) => scoringIds.has(c.id));
  const kickerCards = cards.filter((c) => !scoringIds.has(c.id));

  const level = handLevels[handType]?.level ?? 1;
  const { chips, mult } = getHandStats(handType, level);

  return {
    handType,
    scoringIds,
    scoringCards,
    kickerCards,
    allPlayedCards: cards,
    baseChips: chips,
    baseMult: mult,
    level,
  };
}

export type CardTagPreview = 'none' | 'score' | 'graze' | 'hit' | 'dodge' | 'cirno_ice';

/**
 * Computes crystal-clear live preview tag for every card in hand before pressing Play.
 */
export function computeCardPreviewTags(
  hand: PlayingCard[],
  selectedIds: string[],
  evalResult: EvalResult | null,
  jokers: OwnedJoker[],
  hasReimuPassive: boolean,
): Record<string, CardTagPreview> {
  const tags: Record<string, CardTagPreview> = {};
  const selectedSet = new Set(selectedIds);
  const hasCirno = hasJoker(jokers, 'cirno_nine');
  let dodgesLeft = (hasReimuPassive ? 1 : 0) + jokers.filter((j) => j.defId === 'reimu_hitbox').length;

  if (!evalResult || selectedIds.length === 0) {
    for (const c of hand) {
      tags[c.id] = 'none';
    }
    return tags;
  }

  for (const c of hand) {
    if (!selectedSet.has(c.id)) {
      tags[c.id] = c.danmaku ? 'graze' : 'none';
      continue;
    }

    const isScoring = evalResult.scoringIds.has(c.id);
    if (!isScoring) {
      tags[c.id] = c.danmaku ? 'graze' : 'none';
      continue;
    }

    if (c.danmaku) {
      if (hasCirno && c.rank === 9) {
        tags[c.id] = 'cirno_ice';
      } else if (dodgesLeft > 0) {
        dodgesLeft -= 1;
        tags[c.id] = 'dodge';
      } else {
        tags[c.id] = 'hit';
      }
    } else {
      tags[c.id] = 'score';
    }
  }

  return tags;
}
