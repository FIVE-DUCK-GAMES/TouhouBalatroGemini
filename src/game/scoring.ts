import { HAND_DEFINITIONS, JOKERS_BY_ID, rankBaseChips, rankLabel } from './data';
import type {
  CharacterId,
  EvalResult,
  HandType,
  OwnedJoker,
  PlayingCard,
  ScoreStep,
} from './types';

export interface ScoringInput {
  evalResult: EvalResult;
  heldCards: PlayingCard[];
  jokers: OwnedJoker[];
  characterId: CharacterId;
  money: number;
  roundGraze: number;
  roundDiscardedCount: number;
  handsLeftAfterPlay: number;
  lastHandType: HandType | null;
  cardsDestroyedTotal: number;
  bossDisabledThisTurn: boolean;
}

export interface ScoringOutput {
  steps: ScoreStep[];
  finalScore: number;
  finalChips: number;
  finalMult: number;
  grazeAfter: number;
  grazeGainedThisHand: number;
  hitsThisHand: number;
  moneyEarned: number;
  brokenCardIds: string[];
  updatedJokerCounters: Record<string, number>;
}

const FIVE_CARD_HANDS = new Set<HandType>([
  'straight',
  'flush',
  'full_house',
  'straight_flush',
  'royal_flush',
  'five_kind',
  'flush_house',
  'flush_five',
]);

export function buildScoringTimeline(input: ScoringInput): ScoringOutput {
  const {
    evalResult,
    heldCards,
    jokers,
    characterId,
    money,
    roundDiscardedCount,
    handsLeftAfterPlay,
    lastHandType,
    cardsDestroyedTotal,
  } = input;

  const steps: ScoreStep[] = [];
  const grazeMultiplier = characterId === 'marisa' ? 2 : 1;
  const hasSplash = jokers.some((j) => j.defId === 'reimu_fantasy');
  const hasCirno = jokers.some((j) => j.defId === 'cirno_nine');
  const hasYukari = jokers.some((j) => j.defId === 'yukari_gap');

  const updatedCounters: Record<string, number> = {};
  for (const j of jokers) updatedCounters[j.uid] = j.counter;

  let chips = evalResult.baseChips;
  let mult = evalResult.baseMult;
  let graze = input.roundGraze;
  let grazeGained = 0;
  let hits = 0;
  let moneyEarned = 0;
  const brokenCardIds: string[] = [];

  // Reimu passive grants 1 free graze-dodge per hand, plus each reimu_hitbox joker grants +1
  let passiveDodges = characterId === 'reimu' ? 1 : 0;
  const hitboxJokerUids = jokers.filter((j) => j.defId === 'reimu_hitbox').map((j) => j.uid);
  let hitboxJokerIdx = 0;

  const handDef = HAND_DEFINITIONS[evalResult.handType];
  steps.push({
    kind: 'hand_base',
    label: `${handDef.nameKo} Lv.${evalResult.level}`,
    badgeColor: 'purple',
    chipsAfter: chips,
    multAfter: mult,
    grazeAfter: graze,
    sound: 'chip',
  });

  // Track Remilia hearts grazed
  let scarletHeartGrazed = 0;

  // 1) GRAZE Phase — held danmaku cards spark before shots fire!
  const heldDanmaku = heldCards.filter((c) => c.danmaku);
  for (const card of heldDanmaku) {
    const add = 1 * grazeMultiplier;
    graze += add;
    grazeGained += add;
    if (card.suit === 'hearts') scarletHeartGrazed += 1;
    steps.push({
      kind: 'graze_hold',
      cardId: card.id,
      label: `GRAZE +${add}`,
      badgeColor: 'cyan',
      deltaGraze: add,
      chipsAfter: chips,
      multAfter: mult,
      grazeAfter: graze,
      sound: 'graze',
    });
  }

  // Non-scoring played danmaku kickers also count as bold close-range GRAZE!
  for (const card of evalResult.kickerCards) {
    if (card.danmaku) {
      const add = 1 * grazeMultiplier;
      graze += add;
      grazeGained += add;
      if (card.suit === 'hearts') scarletHeartGrazed += 1;
      steps.push({
        kind: 'graze_kicker',
        cardId: card.id,
        label: `스침 GRAZE +${add}`,
        badgeColor: 'cyan',
        deltaGraze: add,
        chipsAfter: chips,
        multAfter: mult,
        grazeAfter: graze,
        sound: 'graze',
      });
    }
  }

  // Remilia permanent scaling on heart graze
  if (scarletHeartGrazed > 0) {
    for (const j of jokers) {
      if (j.defId === 'remilia_fate') {
        const gain = scarletHeartGrazed * 0.2;
        updatedCounters[j.uid] = Number(((updatedCounters[j.uid] || 0) + gain).toFixed(2));
        steps.push({
          kind: 'joker_trigger',
          jokerUid: j.uid,
          label: `운명 +×${gain.toFixed(1)}`,
          badgeColor: 'red',
          chipsAfter: chips,
          multAfter: mult,
          grazeAfter: graze,
          sound: 'mult',
        });
      }
    }
  }

  // 2) Active Scoring Cards (left → right)
  const activeCards = hasSplash ? evalResult.allPlayedCards : evalResult.scoringCards;
  const actuallyScoredCards: PlayingCard[] = [];

  for (const card of activeCards) {
    const isKicker = !evalResult.scoringIds.has(card.id);
    const lbl = card.faceDown ? '?' : rankLabel(card.rank);

    // Check danmaku collision on true scoring cards (splash kickers already dodged/grazed safely!)
    let tookHit = false;
    if (card.danmaku && !isKicker) {
      if (hasCirno && card.rank === 9) {
        // Cirno freezes the bullet!
        steps.push({
          kind: 'card_reimu_dodge',
          cardId: card.id,
          label: '빙결 무효!',
          badgeColor: 'cyan',
          chipsAfter: chips,
          multAfter: mult,
          grazeAfter: graze,
          sound: 'graze',
        });
      } else if (hitboxJokerIdx < hitboxJokerUids.length) {
        const uid = hitboxJokerUids[hitboxJokerIdx++];
        const add = 1 * grazeMultiplier;
        graze += add;
        grazeGained += add;
        chips += 25;
        if (card.suit === 'hearts') {
          for (const j of jokers) {
            if (j.defId === 'remilia_fate') {
              updatedCounters[j.uid] = Number(((updatedCounters[j.uid] || 0) + 0.2).toFixed(2));
            }
          }
        }
        steps.push({
          kind: 'card_reimu_dodge',
          cardId: card.id,
          jokerUid: uid,
          label: `간발 회피! +25`,
          badgeColor: 'cyan',
          deltaChips: 25,
          deltaGraze: add,
          chipsAfter: chips,
          multAfter: mult,
          grazeAfter: graze,
          sound: 'graze',
        });
      } else if (passiveDodges > 0) {
        passiveDodges -= 1;
        const add = 1 * grazeMultiplier;
        graze += add;
        grazeGained += add;
        steps.push({
          kind: 'card_reimu_dodge',
          cardId: card.id,
          label: `피탄판정 회피!`,
          badgeColor: 'cyan',
          deltaGraze: add,
          chipsAfter: chips,
          multAfter: mult,
          grazeAfter: graze,
          sound: 'graze',
        });
      } else {
        tookHit = true;
        hits += 1;
        const lostGraze = Math.ceil(graze * 0.45);
        graze = Math.max(0, graze - lostGraze);
        steps.push({
          kind: 'card_hit',
          cardId: card.id,
          label: lostGraze > 0 ? `피탄! 그레이즈 -${lostGraze}` : `피탄! (${lbl} 무효)`,
          badgeColor: 'danger',
          deltaGraze: -lostGraze,
          chipsAfter: chips,
          multAfter: mult,
          grazeAfter: graze,
          sound: 'hit',
        });

        // Mokou self-damage scaling!
        for (const j of jokers) {
          if (j.defId === 'mokou_phoenix') {
            updatedCounters[j.uid] = (updatedCounters[j.uid] || 0) + 7;
            steps.push({
              kind: 'joker_trigger',
              jokerUid: j.uid,
              label: `불사조 영구 +7 배율!`,
              badgeColor: 'red',
              chipsAfter: chips,
              multAfter: mult,
              grazeAfter: graze,
              sound: 'mult',
            });
          }
        }
      }
    }

    if (tookHit) continue;

    // Suit debuff (Meiling)
    if (card.debuffed && !input.bossDisabledThisTurn) {
      steps.push({
        kind: 'card_score',
        cardId: card.id,
        label: '속성 약화',
        badgeColor: 'danger',
        chipsAfter: chips,
        multAfter: mult,
        grazeAfter: graze,
        sound: 'chip',
      });
      continue;
    }

    actuallyScoredCards.push(card);

    // Base card chips
    const cardChips =
      rankBaseChips(card.rank) + card.bonusChips + (card.enhancement === 'bonus' ? 30 : 0);
    chips += cardChips;
    steps.push({
      kind: 'card_score',
      cardId: card.id,
      label: isKicker ? `유도 +${cardChips}` : `+${cardChips}`,
      badgeColor: 'blue',
      deltaChips: cardChips,
      chipsAfter: chips,
      multAfter: mult,
      grazeAfter: graze,
      sound: 'chip',
      fireProjectile: true,
      projectileSuit: card.suit,
      projectilePower: 1,
    });

    // Enhancements
    if (card.enhancement === 'mult') {
      mult += 4;
      steps.push({
        kind: 'card_score',
        cardId: card.id,
        label: `+4 배율`,
        badgeColor: 'red',
        deltaMult: 4,
        chipsAfter: chips,
        multAfter: mult,
        grazeAfter: graze,
        sound: 'mult',
      });
    } else if (card.enhancement === 'offering') {
      moneyEarned += 3;
      steps.push({
        kind: 'card_score',
        cardId: card.id,
        label: `봉납 +¥3`,
        badgeColor: 'gold',
        deltaMoney: 3,
        chipsAfter: chips,
        multAfter: mult,
        grazeAfter: graze,
        sound: 'coin',
      });
    } else if (card.enhancement === 'faith') {
      if (Math.random() < 0.35) {
        mult += 15;
        steps.push({
          kind: 'card_score',
          cardId: card.id,
          label: `신앙! +15 배율`,
          badgeColor: 'red',
          deltaMult: 15,
          chipsAfter: chips,
          multAfter: mult,
          grazeAfter: graze,
          sound: 'mult',
        });
      }
    } else if (card.enhancement === 'crystal') {
      mult = Math.round(mult * 2 * 10) / 10;
      steps.push({
        kind: 'card_score',
        cardId: card.id,
        label: `수정 ×2`,
        badgeColor: 'cyan',
        xMult: 2,
        chipsAfter: chips,
        multAfter: mult,
        grazeAfter: graze,
        sound: 'xmult',
        fireProjectile: true,
        projectileSuit: card.suit,
        projectilePower: 2,
      });
      if (Math.random() < 0.25) {
        brokenCardIds.push(card.id);
        steps.push({
          kind: 'card_crystal_break',
          cardId: card.id,
          label: '수정 파손!',
          badgeColor: 'danger',
          chipsAfter: chips,
          multAfter: mult,
          grazeAfter: graze,
          sound: 'break',
        });
      }
    }

    // Editions on playing card
    if (card.edition === 'foil') {
      chips += 50;
      steps.push({
        kind: 'card_score',
        cardId: card.id,
        label: `박 +50`,
        badgeColor: 'blue',
        deltaChips: 50,
        chipsAfter: chips,
        multAfter: mult,
        grazeAfter: graze,
        sound: 'chip',
      });
    } else if (card.edition === 'holo') {
      mult += 10;
      steps.push({
        kind: 'card_score',
        cardId: card.id,
        label: `환상 +10`,
        badgeColor: 'red',
        deltaMult: 10,
        chipsAfter: chips,
        multAfter: mult,
        grazeAfter: graze,
        sound: 'mult',
      });
    } else if (card.edition === 'polychrome') {
      mult = Math.round(mult * 1.5 * 10) / 10;
      steps.push({
        kind: 'card_score',
        cardId: card.id,
        label: `칠요 ×1.5`,
        badgeColor: 'purple',
        xMult: 1.5,
        chipsAfter: chips,
        multAfter: mult,
        grazeAfter: graze,
        sound: 'xmult',
      });
    }

    // Per-card joker triggers (left to right)
    for (const j of jokers) {
      if (j.defId === 'cirno_nine' && card.rank === 9) {
        chips += 99;
        mult += 9;
        steps.push({
          kind: 'joker_trigger',
          cardId: card.id,
          jokerUid: j.uid,
          label: `⑨ +99 / +9`,
          badgeColor: 'cyan',
          deltaChips: 99,
          deltaMult: 9,
          chipsAfter: chips,
          multAfter: mult,
          grazeAfter: graze,
          sound: 'mult',
          fireProjectile: true,
          projectileSuit: 'spades',
          projectilePower: 2,
        });
      }
      if (j.defId === 'remilia_fate' && card.suit === 'hearts') {
        mult += 4;
        steps.push({
          kind: 'joker_trigger',
          cardId: card.id,
          jokerUid: j.uid,
          label: `홍 +4 배율`,
          badgeColor: 'red',
          deltaMult: 4,
          chipsAfter: chips,
          multAfter: mult,
          grazeAfter: graze,
          sound: 'mult',
        });
      }
      if (j.defId === 'koishi_id' && card.faceDown) {
        mult = Math.round(mult * 1.8 * 10) / 10;
        steps.push({
          kind: 'joker_trigger',
          cardId: card.id,
          jokerUid: j.uid,
          label: `무의식 ×1.8`,
          badgeColor: 'purple',
          xMult: 1.8,
          chipsAfter: chips,
          multAfter: mult,
          grazeAfter: graze,
          sound: 'xmult',
        });
      }
    }
  }

  // 3) Held-in-hand Barrier (Steel) cards trigger ×1.5
  for (const card of heldCards) {
    if (card.enhancement === 'barrier') {
      mult = Math.round(mult * 1.5 * 10) / 10;
      steps.push({
        kind: 'card_hold_steel',
        cardId: card.id,
        label: `결계 ×1.5`,
        badgeColor: 'purple',
        xMult: 1.5,
        chipsAfter: chips,
        multAfter: mult,
        grazeAfter: graze,
        sound: 'xmult',
      });
    }
  }

  // 4) Built-in Graze Resonance (+1.5 rounded -> +2 Mult per Graze stack if graze > 0)
  if (graze > 0) {
    const grazeMult = graze * 2;
    mult += grazeMult;
    steps.push({
      kind: 'graze_bonus',
      label: `그레이즈 공명 +${grazeMult} 배율`,
      badgeColor: 'cyan',
      deltaMult: grazeMult,
      chipsAfter: chips,
      multAfter: mult,
      grazeAfter: graze,
      sound: 'mult',
    });
  }

  // 5) Joker Left-to-Right Main Triggers (order matters!)
  const distinctSuits = new Set(actuallyScoredCards.map((c) => c.suit)).size;
  const totalDestroyedAfter = cardsDestroyedTotal + brokenCardIds.length;

  for (const j of jokers) {
    const def = JOKERS_BY_ID[j.defId];
    if (!def) continue;

    // Joker's own edition (Foil/Holo before main, Poly after)
    if (j.edition === 'foil') {
      chips += 50;
      steps.push({
        kind: 'joker_trigger',
        jokerUid: j.uid,
        label: `박 +50 점`,
        badgeColor: 'blue',
        deltaChips: 50,
        chipsAfter: chips,
        multAfter: mult,
        grazeAfter: graze,
        sound: 'chip',
      });
    } else if (j.edition === 'holo') {
      mult += 10;
      steps.push({
        kind: 'joker_trigger',
        jokerUid: j.uid,
        label: `환상 +10 배율`,
        badgeColor: 'red',
        deltaMult: 10,
        chipsAfter: chips,
        multAfter: mult,
        grazeAfter: graze,
        sound: 'mult',
      });
    }

    switch (j.defId) {
      case 'marisa_star': {
        if (graze > 0) {
          const add = graze * 22;
          chips += add;
          steps.push({
            kind: 'joker_trigger',
            jokerUid: j.uid,
            label: `+${add} 점`,
            badgeColor: 'blue',
            deltaChips: add,
            chipsAfter: chips,
            multAfter: mult,
            grazeAfter: graze,
            sound: 'chip',
            fireProjectile: true,
            projectileSuit: 'diamonds',
            projectilePower: 2,
          });
        }
        break;
      }
      case 'sakuya_world': {
        if (roundDiscardedCount > 0) {
          const isFinal = handsLeftAfterPlay === 0;
          const perCard = isFinal ? 6 : 3;
          const add = roundDiscardedCount * perCard;
          mult += add;
          steps.push({
            kind: 'joker_trigger',
            jokerUid: j.uid,
            label: isFinal ? `시간해방! +${add}` : `+${add} 배율`,
            badgeColor: 'red',
            deltaMult: add,
            chipsAfter: chips,
            multAfter: mult,
            grazeAfter: graze,
            sound: isFinal ? 'xmult' : 'mult',
            fireProjectile: true,
            projectileSuit: 'spades',
            projectilePower: isFinal ? 3 : 2,
          });
        }
        break;
      }
      case 'mokou_phoenix': {
        const val = updatedCounters[j.uid] || 0;
        if (val > 0) {
          mult += val;
          steps.push({
            kind: 'joker_trigger',
            jokerUid: j.uid,
            label: `+${val} 배율`,
            badgeColor: 'red',
            deltaMult: val,
            chipsAfter: chips,
            multAfter: mult,
            grazeAfter: graze,
            sound: 'mult',
            fireProjectile: true,
            projectileSuit: 'hearts',
            projectilePower: 2,
          });
        }
        break;
      }
      case 'koishi_id': {
        if (heldDanmaku.length > 0) {
          const add = heldDanmaku.length * 6;
          mult += add;
          steps.push({
            kind: 'joker_trigger',
            jokerUid: j.uid,
            label: `잔류탄 +${add} 배율`,
            badgeColor: 'red',
            deltaMult: add,
            chipsAfter: chips,
            multAfter: mult,
            grazeAfter: graze,
            sound: 'mult',
          });
        }
        break;
      }
      case 'rinnosuke_abacus': {
        const stacks = Math.floor((money + moneyEarned) / 5);
        if (stacks > 0) {
          const add = stacks * 4;
          mult += add;
          steps.push({
            kind: 'joker_trigger',
            jokerUid: j.uid,
            label: `주판 +${add} 배율`,
            badgeColor: 'gold',
            deltaMult: add,
            chipsAfter: chips,
            multAfter: mult,
            grazeAfter: graze,
            sound: 'mult',
          });
        }
        break;
      }
      case 'meiling_dragon': {
        if (lastHandType === null || lastHandType !== evalResult.handType) {
          const next = Math.min(2.0, Number(((updatedCounters[j.uid] || 0) + 0.25).toFixed(2)));
          updatedCounters[j.uid] = next;
          const x = Number((1 + next).toFixed(2));
          mult = Math.round(mult * x * 10) / 10;
          steps.push({
            kind: 'joker_trigger',
            jokerUid: j.uid,
            label: `기공 ×${x}`,
            badgeColor: 'red',
            xMult: x,
            chipsAfter: chips,
            multAfter: mult,
            grazeAfter: graze,
            sound: 'xmult',
            fireProjectile: true,
            projectileSuit: 'clubs',
            projectilePower: 2,
          });
        } else {
          updatedCounters[j.uid] = 0;
          steps.push({
            kind: 'joker_trigger',
            jokerUid: j.uid,
            label: '연속 리셋!',
            badgeColor: 'danger',
            chipsAfter: chips,
            multAfter: mult,
            grazeAfter: graze,
            sound: 'chip',
          });
        }
        break;
      }
      case 'patchouli_prism': {
        if (distinctSuits >= 3) {
          const x = distinctSuits >= 4 ? 3.2 : 2.2;
          mult = Math.round(mult * x * 10) / 10;
          steps.push({
            kind: 'joker_trigger',
            jokerUid: j.uid,
            label: `칠요 ×${x}`,
            badgeColor: 'purple',
            xMult: x,
            chipsAfter: chips,
            multAfter: mult,
            grazeAfter: graze,
            sound: 'xmult',
            fireProjectile: true,
            projectileSuit: 'clubs',
            projectilePower: 3,
          });
        }
        break;
      }
      case 'flandre_four': {
        const ht = evalResult.handType;
        if (ht === 'four_kind' || ht === 'five_kind' || ht === 'flush_five') {
          mult = Math.round(mult * 4 * 10) / 10;
          steps.push({
            kind: 'joker_trigger',
            jokerUid: j.uid,
            label: '4분신 ×4!',
            badgeColor: 'red',
            xMult: 4,
            chipsAfter: chips,
            multAfter: mult,
            grazeAfter: graze,
            sound: 'xmult',
            fireProjectile: true,
            projectileSuit: 'hearts',
            projectilePower: 4,
          });
        } else if (ht === 'three_kind' || ht === 'full_house' || ht === 'flush_house') {
          mult = Math.round(mult * 2 * 10) / 10;
          steps.push({
            kind: 'joker_trigger',
            jokerUid: j.uid,
            label: '분신 ×2!',
            badgeColor: 'red',
            xMult: 2,
            chipsAfter: chips,
            multAfter: mult,
            grazeAfter: graze,
            sound: 'xmult',
            fireProjectile: true,
            projectileSuit: 'hearts',
            projectilePower: 3,
          });
        }
        break;
      }
      case 'remilia_fate': {
        const stack = updatedCounters[j.uid] || 0;
        if (stack > 0) {
          const x = Number((1 + stack).toFixed(2));
          mult = Math.round(mult * x * 10) / 10;
          steps.push({
            kind: 'joker_trigger',
            jokerUid: j.uid,
            label: `궁니르 ×${x}`,
            badgeColor: 'red',
            xMult: x,
            chipsAfter: chips,
            multAfter: mult,
            grazeAfter: graze,
            sound: 'xmult',
            fireProjectile: true,
            projectileSuit: 'hearts',
            projectilePower: 3,
          });
        }
        break;
      }
      case 'yuyuko_butterfly': {
        const x = Number((1.3 + totalDestroyedAfter * 0.35).toFixed(2));
        mult = Math.round(mult * x * 10) / 10;
        steps.push({
          kind: 'joker_trigger',
          jokerUid: j.uid,
          label: `반혼접 ×${x}`,
          badgeColor: 'purple',
          xMult: x,
          chipsAfter: chips,
          multAfter: mult,
          grazeAfter: graze,
          sound: 'xmult',
          fireProjectile: true,
          projectileSuit: 'clubs',
          projectilePower: 3,
        });
        break;
      }
      case 'marisa_spark': {
        if (FIVE_CARD_HANDS.has(evalResult.handType) && graze > 0) {
          const x = Number((1 + graze * 0.4).toFixed(2));
          const spent = graze;
          graze = 0;
          mult = Math.round(mult * x * 10) / 10;
          steps.push({
            kind: 'joker_trigger',
            jokerUid: j.uid,
            label: `극광포! ×${x}`,
            badgeColor: 'gold',
            xMult: x,
            deltaGraze: -spent,
            chipsAfter: chips,
            multAfter: mult,
            grazeAfter: graze,
            sound: 'xmult',
            fireProjectile: true,
            projectileSuit: 'diamonds',
            projectilePower: 5,
          });
        }
        break;
      }
      default:
        break;
    }

    if (j.edition === 'polychrome') {
      mult = Math.round(mult * 1.5 * 10) / 10;
      steps.push({
        kind: 'joker_trigger',
        jokerUid: j.uid,
        label: `칠요 ×1.5`,
        badgeColor: 'purple',
        xMult: 1.5,
        chipsAfter: chips,
        multAfter: mult,
        grazeAfter: graze,
        sound: 'xmult',
      });
    }
  }

  // 6) Yukari's boundary balance (Plasma effect!)
  if (hasYukari) {
    const yukariJoker = jokers.find((j) => j.defId === 'yukari_gap');
    const avg = Math.max(1, Math.round((chips + mult) / 2));
    if (avg * avg > chips * mult) {
      chips = avg;
      mult = avg;
      steps.push({
        kind: 'yukari_balance',
        jokerUid: yukariJoker?.uid,
        label: `경계 평균화! ${avg} × ${avg}`,
        badgeColor: 'purple',
        chipsAfter: chips,
        multAfter: mult,
        grazeAfter: graze,
        sound: 'balance',
        fireProjectile: true,
        projectileSuit: 'spades',
        projectilePower: 4,
      });
    }
  }

  const finalScore = Math.max(0, Math.round(chips * mult));
  steps.push({
    kind: 'final_total',
    label: `${finalScore.toLocaleString()}`,
    badgeColor: 'gold',
    chipsAfter: chips,
    multAfter: mult,
    grazeAfter: graze,
    sound: 'total',
  });

  return {
    steps,
    finalScore,
    finalChips: chips,
    finalMult: mult,
    grazeAfter: graze,
    grazeGainedThisHand: grazeGained,
    hitsThisHand: hits,
    moneyEarned,
    brokenCardIds,
    updatedJokerCounters: updatedCounters,
  };
}

export function getJokerDynamicHint(
  joker: OwnedJoker,
  ctx: {
    roundGraze: number;
    roundDiscardedCount: number;
    money: number;
    cardsDestroyed: number;
    handsLeft: number;
  },
): string {
  switch (joker.defId) {
    case 'marisa_star':
      return `현재 +${ctx.roundGraze * 22} 점`;
    case 'marisa_spark':
      return ctx.roundGraze > 0
        ? `발동 시 ×${(1 + ctx.roundGraze * 0.4).toFixed(2)}`
        : '그레이즈 필요';
    case 'sakuya_world': {
      const mul = ctx.handsLeft <= 1 ? 6 : 3;
      return `현재 +${ctx.roundDiscardedCount * mul} 배율${ctx.handsLeft <= 1 ? ' (2배!)' : ''}`;
    }
    case 'mokou_phoenix':
      return `현재 +${joker.counter || 0} 배율`;
    case 'remilia_fate':
      return `현재 ×${(1 + (joker.counter || 0)).toFixed(2)}`;
    case 'yuyuko_butterfly':
      return `현재 ×${(1.3 + ctx.cardsDestroyed * 0.35).toFixed(2)}`;
    case 'meiling_dragon':
      return `현재 ×${(1 + (joker.counter || 0)).toFixed(2)}`;
    case 'rinnosuke_abacus':
      return `현재 +${Math.floor(ctx.money / 5) * 4} 배율`;
    default:
      return '';
  }
}
