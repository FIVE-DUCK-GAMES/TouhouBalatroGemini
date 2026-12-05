import {
  buildStageBlinds,
  CHARACTERS,
  CONSUMABLE_LIST,
  CONSUMABLES_BY_ID,
  createInitialHandLevels,
  EDITION_META,
  HAND_DEFINITIONS,
  JOKER_LIST,
  JOKERS_BY_ID,
  PACK_TEMPLATES,
  RINNOSUKE_QUOTES,
  SUIT_META,
} from './data';
import type {
  BlindConfig,
  CardEdition,
  CharacterId,
  ConsumableDefinition,
  HandType,
  OwnedConsumable,
  OwnedJoker,
  PackKind,
  PackOpenState,
  PlayingCard,
  Rank,
  RoundSummary,
  RunState,
  ShopItem,
  ShopPack,
  Suit,
} from './types';

const SAVE_KEY = 'gensokyo_ante_run_v1';

let idSeq = 1;
export function uid(prefix = 'id'): string {
  idSeq += 1;
  return `${prefix}_${Date.now().toString(36)}_${idSeq}_${Math.random().toString(36).slice(2, 6)}`;
}

export function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function createStandardDeck(): PlayingCard[] {
  const suits: Suit[] = ['hearts', 'spades', 'clubs', 'diamonds'];
  const ranks: Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
  const deck: PlayingCard[] = [];
  for (const suit of suits) {
    for (const rank of ranks) {
      deck.push({
        id: uid('c'),
        suit,
        rank,
        enhancement: 'none',
        edition: 'none',
        bonusChips: 0,
        danmaku: false,
        faceDown: false,
        frozen: false,
        debuffed: false,
      });
    }
  }
  return deck;
}

export function sortHand(cards: PlayingCard[], mode: 'rank' | 'suit'): PlayingCard[] {
  return [...cards].sort((a, b) => {
    if (mode === 'rank') {
      if (b.rank !== a.rank) return b.rank - a.rank;
      return SUIT_META[a.suit].order - SUIT_META[b.suit].order;
    }
    const so = SUIT_META[a.suit].order - SUIT_META[b.suit].order;
    if (so !== 0) return so;
    return b.rank - a.rank;
  });
}

function rollEdition(bonusChance = 0): CardEdition {
  const r = Math.random();
  if (r < 0.025 + bonusChance * 0.03) return 'polychrome';
  if (r < 0.075 + bonusChance * 0.05) return 'holo';
  if (r < 0.14 + bonusChance * 0.06) return 'foil';
  return 'none';
}

function editionCostBonus(ed: CardEdition): number {
  if (ed === 'polychrome') return 4;
  if (ed === 'holo') return 3;
  if (ed === 'foil') return 2;
  return 0;
}

export function makeOwnedJoker(defId: string, edition: CardEdition = 'none'): OwnedJoker {
  const def = JOKERS_BY_ID[defId];
  const baseCost = (def?.cost ?? 5) + editionCostBonus(edition);
  return {
    uid: uid('jk'),
    defId,
    edition,
    counter: 0,
    sellValue: Math.max(2, Math.floor(baseCost / 2)),
  };
}

export function createNewRun(characterId: CharacterId): RunState {
  const char = CHARACTERS[characterId];
  const seed = Math.floor(Math.random() * 100);
  const blinds = buildStageBlinds(1, seed);
  const fullDeck = createStandardDeck();

  const jokers: OwnedJoker[] = [];
  if (char.starterJokerId) {
    jokers.push(makeOwnedJoker(char.starterJokerId));
  }

  const consumables: OwnedConsumable[] = [];
  if (char.starterConsumableId) {
    consumables.push({ uid: uid('cs'), defId: char.starterConsumableId });
  }

  return {
    screen: 'blind_select',
    characterId,
    stage: 1,
    phase: 0,
    endless: false,
    blinds,
    currentBlind: blinds[0],
    money: char.money,
    bombs: char.bombs,
    bombShards: 0,
    maxJokers: 5,
    maxConsumables: 2,
    handSize: char.handSize,
    jokers,
    consumables,
    handLevels: createInitialHandLevels(),
    fullDeck,
    drawPile: [],
    hand: [],
    playedCards: [],
    discardPile: [],
    selectedIds: [],
    sortMode: 'rank',
    roundScore: 0,
    handsLeft: char.hands,
    discardsLeft: char.discards,
    roundGraze: 0,
    roundDiscardedCount: 0,
    roundTurn: 1,
    bombUsedThisBlind: false,
    bossDisabledThisTurn: false,
    cirnoFreezeParity: 0,
    meilingBlockedSuit: null,
    lastHandType: null,
    freeRerolls: characterId === 'sakuya' ? 1 : 0,
    rerollCost: 4,
    pendingShopJokerBonus: false,
    borderBombPrompt: false,
    shopItems: [],
    shopPacks: [],
    shopRerollsUsed: 0,
    shopDialogue: RINNOSUKE_QUOTES[0],
    packOpen: null,
    lastSummary: null,
    stats: {
      handsPlayed: 0,
      discardsUsed: 0,
      totalGraze: 0,
      totalHits: 0,
      bombsUsed: 0,
      spellsCaptured: 0,
      bestHandScore: 0,
      bestHandName: '-',
      cardsDestroyed: 0,
      blindsCleared: 0,
    },
    seenGrazeTip: false,
  };
}

/**
 * Applies stage danmaku rings + boss gimmick effects to the current hand.
 */
export function applyTurnDanmakuAndGimmick(
  hand: PlayingCard[],
  blind: BlindConfig,
  opts: {
    bossDisabled: boolean;
    cirnoParity: 0 | 1;
    meilingBlockedSuit: Suit | null;
    newlyDrawnIds?: Set<string>;
    isInitialDeal?: boolean;
  },
): PlayingCard[] {
  const next = hand.map((c) => ({
    ...c,
    frozen: false,
    faceDown: false,
    debuffed: false,
  }));

  if (opts.bossDisabled) {
    return next.map((c) => ({ ...c, danmaku: false }));
  }

  // Meiling blocks previous most-used suit
  if (blind.gimmick === 'meiling_rotate' && opts.meilingBlockedSuit) {
    for (const c of next) {
      if (c.suit === opts.meilingBlockedSuit) {
        c.debuffed = true;
      }
    }
  }

  // Remilia stains non-heart newly drawn cards with 42% chance (capped so hand stays playable!)
  if (blind.gimmick === 'remilia_scarlet') {
    const existingBullets = next.filter((c) => c.danmaku).length;
    let added = 0;
    const maxTotal = Math.max(4, Math.floor(next.length * 0.6));
    for (const c of next) {
      if (existingBullets + added >= maxTotal) break;
      const isNew = opts.isInitialDeal || !opts.newlyDrawnIds || opts.newlyDrawnIds.has(c.id);
      if (isNew && !c.danmaku && c.suit !== 'hearts' && Math.random() < 0.36) {
        c.danmaku = true;
        added += 1;
      }
    }
  }

  // Stage standard danmaku addition (always cap at hand.length - 2 so player retains tactical agency)
  const targetAdd = blind.danmakuPerTurn;
  if (targetAdd > 0) {
    const cleanPool = shuffle(next.filter((c) => !c.danmaku));
    const currentBullets = next.filter((c) => c.danmaku).length;
    const cap = Math.max(2, next.length - 3);
    const allowed = Math.max(0, Math.min(targetAdd, cap - currentBullets));
    for (let i = 0; i < allowed && i < cleanPool.length; i++) {
      cleanPool[i].danmaku = true;
    }
  }

  // Rumia darkness flips up to 2 cards face-down
  if (blind.gimmick === 'rumia_darkness') {
    const flipPool = shuffle(next.map((_, idx) => idx));
    const flipCount = Math.min(2, next.length);
    for (let i = 0; i < flipCount; i++) {
      next[flipPool[i]].faceDown = true;
    }
  }

  // Cirno freezes 2 slots alternating even/odd indices
  if (blind.gimmick === 'cirno_freeze') {
    const candidates = next
      .map((c, idx) => ({ c, idx }))
      .filter((x) => x.idx % 2 === opts.cirnoParity);
    const picked = shuffle(candidates).slice(0, 2);
    for (const p of picked) {
      p.c.frozen = true;
    }
  }

  return next;
}

export function drawCardsToHand(
  currentHand: PlayingCard[],
  drawPile: PlayingCard[],
  discardPile: PlayingCard[],
  targetSize: number,
  sortMode: 'rank' | 'suit',
): {
  hand: PlayingCard[];
  drawPile: PlayingCard[];
  discardPile: PlayingCard[];
  drawnIds: Set<string>;
} {
  const hand = [...currentHand];
  let dp = [...drawPile];
  let disc = [...discardPile];
  const drawnIds = new Set<string>();

  while (hand.length < targetSize) {
    if (dp.length === 0) {
      if (disc.length === 0) break;
      dp = shuffle(
        disc.map((c) => ({
          ...c,
          danmaku: false,
          faceDown: false,
          frozen: false,
          debuffed: false,
        })),
      );
      disc = [];
    }
    const card = dp.pop();
    if (!card) break;
    drawnIds.add(card.id);
    hand.push({
      ...card,
      danmaku: false,
      faceDown: false,
      frozen: false,
      debuffed: false,
    });
  }

  return {
    hand: sortHand(hand, sortMode),
    drawPile: dp,
    discardPile: disc,
    drawnIds,
  };
}

export function startBlind(state: RunState, blind: BlindConfig): RunState {
  const char = CHARACTERS[state.characterId];
  const freshDeck = shuffle(
    state.fullDeck.map((c) => ({
      ...c,
      danmaku: false,
      faceDown: false,
      frozen: false,
      debuffed: false,
    })),
  );

  const drawn = drawCardsToHand([], freshDeck, [], state.handSize, state.sortMode);
  const initialHand = applyTurnDanmakuAndGimmick(drawn.hand, blind, {
    bossDisabled: false,
    cirnoParity: 0,
    meilingBlockedSuit: null,
    isInitialDeal: true,
    newlyDrawnIds: drawn.drawnIds,
  });

  return {
    ...state,
    screen: 'playing',
    currentBlind: blind,
    phase: blind.phase,
    drawPile: drawn.drawPile,
    hand: initialHand,
    playedCards: [],
    discardPile: [],
    selectedIds: [],
    roundScore: 0,
    handsLeft: char.hands,
    discardsLeft: char.discards,
    roundGraze: 0,
    roundDiscardedCount: 0,
    roundTurn: 1,
    bombUsedThisBlind: false,
    bossDisabledThisTurn: false,
    cirnoFreezeParity: 0,
    meilingBlockedSuit: null,
    borderBombPrompt: false,
    lastSummary: null,
  };
}

export function applySkipBlind(state: RunState): { next: RunState; message: string } {
  const blind = state.currentBlind;
  const tag = blind.skipTag;
  let next: RunState = { ...state };
  let message = '고속 돌파 완료!';

  if (tag) {
    switch (tag.kind) {
      case 'money':
        next.money += tag.value;
        message = `${tag.nameKo}: +¥${tag.value} 획득!`;
        break;
      case 'bomb':
        next.bombs += tag.value;
        message = `${tag.nameKo}: 봄(영격) +${tag.value} 충전!`;
        break;
      case 'reroll':
        next.freeRerolls += tag.value;
        message = `${tag.nameKo}: 상점 무료 리롤 +${tag.value}!`;
        break;
      case 'joker':
        next.pendingShopJokerBonus = true;
        message = `${tag.nameKo}: 다음 상점 첫 어빌리티 무료!`;
        break;
      case 'levelup': {
        const pool: HandType[] = ['pair', 'two_pair', 'three_kind', 'straight', 'flush', 'full_house'];
        const picks = shuffle(pool).slice(0, tag.value);
        const lvls = { ...next.handLevels };
        for (const h of picks) {
          lvls[h] = { ...lvls[h], level: lvls[h].level + 1 };
        }
        next.handLevels = lvls;
        message = `${tag.nameKo}: ${picks.map((p) => HAND_DEFINITIONS[p].nameKo).join(', ')} Lv+1!`;
        break;
      }
    }
  }

  const nextPhase = Math.min(2, blind.phase + 1) as 0 | 1 | 2;
  next.phase = nextPhase;
  next.currentBlind = next.blinds[nextPhase];
  return { next, message };
}

export function buildRoundSummary(state: RunState, maxHandScore: number): RoundSummary {
  const blind = state.currentBlind;
  const overkill = state.roundScore >= blind.targetScore * 1.5;
  const baseReward = blind.reward;
  const handsLeftBonus = state.handsLeft * 1;
  const hasAbacus = state.jokers.some((j) => j.defId === 'rinnosuke_abacus');
  const interestCap = hasAbacus ? 8 : 5;
  const interestBonus = Math.min(interestCap, Math.floor(state.money / 5));
  const grazeBonus = Math.floor(state.roundGraze / 3);
  const spellCardCaptured = blind.kind === 'boss' && !state.bombUsedThisBlind;
  const spellCardBonus = spellCardCaptured ? blind.spellBonusReward : 0;
  const bombShardEarned = Math.floor(state.roundGraze / 6) + (spellCardCaptured ? 1 : 0);

  const totalEarned =
    baseReward + handsLeftBonus + interestBonus + grazeBonus + spellCardBonus;

  return {
    blind,
    scoreAchieved: state.roundScore,
    targetScore: blind.targetScore,
    overkill,
    baseReward,
    handsLeftBonus,
    interestBonus,
    grazeBonus,
    spellCardCaptured,
    spellCardBonus,
    bombShardEarned,
    totalEarned,
    grazeCount: state.roundGraze,
    maxHandScore,
    freePackPending: spellCardCaptured,
  };
}

function pickRandomJokers(count: number, ownedIds: Set<string>): string[] {
  const available = JOKER_LIST.filter((j) => !ownedIds.has(j.id));
  const pool = available.length >= count ? available : JOKER_LIST;
  // Weighted slightly toward common/rare early, spell/fantasy still excitingly reachable
  const weighted: string[] = [];
  for (const j of pool) {
    const w = j.rarity === 'common' ? 4 : j.rarity === 'rare' ? 3 : j.rarity === 'spell' ? 2 : 1;
    for (let i = 0; i < w; i++) weighted.push(j.id);
  }
  const picked: string[] = [];
  const used = new Set<string>();
  let guard = 0;
  while (picked.length < count && guard < 100) {
    guard += 1;
    const cand = weighted[Math.floor(Math.random() * weighted.length)];
    if (!used.has(cand)) {
      used.add(cand);
      picked.push(cand);
    }
  }
  return picked;
}

export function generateShopInventory(state: RunState): {
  items: ShopItem[];
  packs: ShopPack[];
  dialogue: string;
} {
  const ownedIds = new Set(state.jokers.map((j) => j.defId));
  const jokerIds = pickRandomJokers(2, ownedIds);

  const items: ShopItem[] = jokerIds.map((defId, idx) => {
    const def = JOKERS_BY_ID[defId];
    const edition = rollEdition(state.stage * 0.25);
    const isFree = idx === 0 && state.pendingShopJokerBonus;
    return {
      type: 'joker',
      uid: uid('si'),
      defId,
      edition,
      cost: isFree ? 0 : def.cost + editionCostBonus(edition),
      sold: false,
    };
  });

  // Add 1 random talisman + 1 random grimoire
  const talismans = shuffle(CONSUMABLE_LIST.filter((c) => c.kind === 'talisman'));
  const grimoires = shuffle(CONSUMABLE_LIST.filter((c) => c.kind === 'grimoire'));
  if (talismans[0]) {
    items.push({
      type: 'consumable',
      uid: uid('si'),
      defId: talismans[0].id,
      cost: talismans[0].cost,
      sold: false,
    });
  }
  if (grimoires[0]) {
    items.push({
      type: 'consumable',
      uid: uid('si'),
      defId: grimoires[0].id,
      cost: grimoires[0].cost,
      sold: false,
    });
  }

  const packKinds = shuffle<PackKind>(['ability', 'talisman', 'grimoire']).slice(0, 2);
  // Always ensure ability pack shows up frequently for juicy builds
  if (!packKinds.includes('ability') && Math.random() < 0.65) {
    packKinds[0] = 'ability';
  }
  const packs: ShopPack[] = packKinds.map((k) => ({
    ...PACK_TEMPLATES[k],
    uid: uid('pk'),
  }));

  const dialogue = RINNOSUKE_QUOTES[Math.floor(Math.random() * RINNOSUKE_QUOTES.length)];
  return { items, packs, dialogue };
}

export function rerollShopItems(state: RunState): ShopItem[] {
  const ownedIds = new Set(state.jokers.map((j) => j.defId));
  const jokerIds = pickRandomJokers(2, ownedIds);
  const items: ShopItem[] = jokerIds.map((defId) => {
    const def = JOKERS_BY_ID[defId];
    const edition = rollEdition(state.stage * 0.25);
    return {
      type: 'joker',
      uid: uid('si'),
      defId,
      edition,
      cost: def.cost + editionCostBonus(edition),
      sold: false,
    };
  });

  const cons = shuffle(CONSUMABLE_LIST).slice(0, 2);
  for (const c of cons) {
    items.push({
      type: 'consumable',
      uid: uid('si'),
      defId: c.id,
      cost: c.cost,
      sold: false,
    });
  }
  return items;
}

export function createPackOpenState(
  pack: ShopPack,
  ownedJokers: OwnedJoker[],
  stage: number,
  fromSpellBonus = false,
): PackOpenState {
  if (pack.kind === 'ability') {
    const ownedIds = new Set(ownedJokers.map((j) => j.defId));
    const picks = pickRandomJokers(pack.totalCount, ownedIds);
    return {
      pack,
      remainingPicks: pack.chooseCount,
      fromSpellBonus,
      choices: picks.map((defId) => ({
        type: 'joker',
        uid: uid('pc'),
        defId,
        edition: rollEdition(stage * 0.4 + (fromSpellBonus ? 0.5 : 0)),
        picked: false,
      })),
    };
  }

  const pool = CONSUMABLE_LIST.filter(
    (c) => c.kind === (pack.kind === 'talisman' ? 'talisman' : 'grimoire'),
  );
  const picks = shuffle(pool).slice(0, pack.totalCount);
  return {
    pack,
    remainingPicks: pack.chooseCount,
    fromSpellBonus,
    choices: picks.map((c) => ({
      type: 'consumable',
      uid: uid('pc'),
      defId: c.id,
      picked: false,
    })),
  };
}

export function applyConsumable(
  state: RunState,
  def: ConsumableDefinition,
  targetIds: string[],
): { ok: boolean; next: RunState; message: string } {
  // Grimoire levels up hand immediately
  if (def.kind === 'grimoire' && def.handType) {
    const ht = def.handType;
    const prev = state.handLevels[ht];
    const nextLv = prev.level + 1;
    const handDef = HAND_DEFINITIONS[ht];
    return {
      ok: true,
      next: {
        ...state,
        handLevels: {
          ...state.handLevels,
          [ht]: { ...prev, level: nextLv },
        },
      },
      message: `${handDef.nameKo} Lv.${nextLv} 달성!`,
    };
  }

  // Instant bomb talisman
  if (def.id === 'talisman_bomb') {
    return {
      ok: true,
      next: { ...state, bombs: state.bombs + 1 },
      message: '봄(영격) +1 충전 완료!',
    };
  }

  // Card-targeted talismans (must be in playing screen with valid card selection)
  const min = def.targetCount?.min ?? 1;
  const max = def.targetCount?.max ?? 1;
  if (state.screen !== 'playing') {
    return { ok: false, next: state, message: '전투 중 패의 카드를 선택한 뒤 사용하세요!' };
  }
  if (targetIds.length < min || targetIds.length > max) {
    return {
      ok: false,
      next: state,
      message: `패에서 카드를 ${min === max ? `${min}장` : `${min}~${max}장`} 선택하세요.`,
    };
  }

  const idSet = new Set(targetIds);
  let nextMoney = state.money;
  let destroyedCount = state.stats.cardsDestroyed;
  let message = `${def.nameKo} 발동!`;

  if (def.id === 'talisman_purify') {
    const nextDeck = state.fullDeck.filter((c) => !idSet.has(c.id));
    const nextHand = state.hand.filter((c) => !idSet.has(c.id));
    destroyedCount += targetIds.length;
    return {
      ok: true,
      next: {
        ...state,
        fullDeck: nextDeck,
        hand: nextHand,
        selectedIds: [],
        stats: { ...state.stats, cardsDestroyed: destroyedCount },
      },
      message: `카드 ${targetIds.length}장을 영구 정화(소멸)했습니다!`,
    };
  }

  const mutate = (c: PlayingCard): PlayingCard => {
    if (!idSet.has(c.id)) return c;
    switch (def.id) {
      case 'talisman_scarlet':
        return { ...c, suit: 'hearts' };
      case 'talisman_astral':
        return { ...c, suit: 'spades' };
      case 'talisman_barrier':
        return { ...c, enhancement: 'barrier' };
      case 'talisman_crystal':
        return { ...c, enhancement: 'crystal' };
      case 'talisman_offering':
        return { ...c, enhancement: 'offering' };
      case 'talisman_power': {
        const chosen: CardEdition = Math.random() < 0.45 ? 'holo' : 'foil';
        message = `${EDITION_META[chosen].label} 에디션 부여!`;
        return { ...c, edition: chosen };
      }
      default:
        return c;
    }
  };

  if (def.id === 'talisman_offering') {
    nextMoney += 2;
    message = '봉납 강화 부여 & 즉시 +¥2!';
  } else if (def.id === 'talisman_scarlet') {
    message = `${targetIds.length}장을 ♥(홍)으로 변환!`;
  } else if (def.id === 'talisman_astral') {
    message = `${targetIds.length}장을 ♠(창)으로 변환!`;
  } else if (def.id === 'talisman_barrier') {
    message = '[결계] 부여 (패 보유 시 ×1.5 배율)!';
  } else if (def.id === 'talisman_crystal') {
    message = '[수정] 부여 (득점 시 ×2 배율)!';
  }

  return {
    ok: true,
    next: {
      ...state,
      money: nextMoney,
      fullDeck: state.fullDeck.map(mutate),
      hand: sortHand(state.hand.map(mutate), state.sortMode),
      selectedIds: [],
    },
    message,
  };
}

export function advanceAfterShop(state: RunState): RunState {
  if (state.phase < 2) {
    const nextPhase = (state.phase + 1) as 0 | 1 | 2;
    return {
      ...state,
      screen: 'blind_select',
      phase: nextPhase,
      currentBlind: state.blinds[nextPhase],
    };
  }
  const nextStage = state.stage + 1;
  const nextBlinds = buildStageBlinds(nextStage, Math.floor(Math.random() * 100));
  return {
    ...state,
    screen: 'blind_select',
    stage: nextStage,
    phase: 0,
    blinds: nextBlinds,
    currentBlind: nextBlinds[0],
    freeRerolls: state.freeRerolls + (state.characterId === 'sakuya' ? 1 : 0),
  };
}

export function saveRun(state: RunState): void {
  try {
    if (state.screen === 'title' || state.screen === 'gameover') {
      localStorage.removeItem(SAVE_KEY);
      return;
    }
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota failures
  }
}

export function loadSavedRun(): RunState | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RunState;
    if (!parsed || !parsed.currentBlind || !Array.isArray(parsed.fullDeck)) return null;
    // Validate consumable IDs in case of updates
    parsed.consumables = (parsed.consumables ?? []).filter((c) => Boolean(CONSUMABLES_BY_ID[c.defId]));
    parsed.jokers = (parsed.jokers ?? []).filter((j) => Boolean(JOKERS_BY_ID[j.defId]));
    const fixPath = (p?: string) =>
      p ? p.replace(/^\/assets\//, './assets/').replace(/\.png$/, '.webp') : p;
    parsed.currentBlind.portrait = fixPath(parsed.currentBlind.portrait);
    parsed.blinds = (parsed.blinds ?? []).map((b) => ({ ...b, portrait: fixPath(b.portrait) }));
    parsed.shopPacks = (parsed.shopPacks ?? []).map((pk) => ({ ...pk, image: fixPath(pk.image) ?? pk.image }));
    const handIds = new Set((parsed.hand ?? []).map((c) => c.id));
    parsed.selectedIds = (parsed.selectedIds ?? []).filter((id) => handIds.has(id));
    return parsed;
  } catch {
    return null;
  }
}

export function clearSavedRun(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // ignore
  }
}
