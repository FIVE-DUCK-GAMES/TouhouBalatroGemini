export type Suit = 'hearts' | 'spades' | 'clubs' | 'diamonds';

export type Rank = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14; // 11=J, 12=Q, 13=K, 14=A

export type CardEnhancement = 'none' | 'barrier' | 'crystal' | 'offering' | 'faith' | 'bonus' | 'mult';
export type CardEdition = 'none' | 'foil' | 'holo' | 'polychrome';

export interface PlayingCard {
  id: string;
  suit: Suit;
  rank: Rank;
  enhancement: CardEnhancement;
  edition: CardEdition;
  bonusChips: number;
  /** Temporary round state: marked by boss/stage danmaku ring */
  danmaku: boolean;
  /** Temporary round state: hidden face-down (e.g. Rumia darkness) */
  faceDown: boolean;
  /** Temporary round state: frozen / locked slot (e.g. Cirno ice) */
  frozen: boolean;
  /** Temporary round state: suit weakened (e.g. Meiling) */
  debuffed: boolean;
}

export type HandType =
  | 'high_card'
  | 'pair'
  | 'two_pair'
  | 'three_kind'
  | 'straight'
  | 'flush'
  | 'full_house'
  | 'four_kind'
  | 'straight_flush'
  | 'royal_flush'
  | 'five_kind'
  | 'flush_house'
  | 'flush_five';

export interface HandDefinition {
  id: HandType;
  nameKo: string;
  danmakuName: string;
  baseChips: number;
  baseMult: number;
  levelChips: number;
  levelMult: number;
  color: string;
  secret?: boolean;
}

export interface HandLevelState {
  level: number;
  played: number;
}

export type Rarity = 'common' | 'rare' | 'spell' | 'fantasy';

export interface JokerDefinition {
  id: string;
  nameKo: string;
  subtitleKo: string;
  character: string;
  rarity: Rarity;
  cost: number;
  image: string;
  accent: string;
  description: string;
  shortRule: string;
}

export interface OwnedJoker {
  uid: string;
  defId: string;
  edition: CardEdition;
  /** Persistent scaling counter (e.g. Mokou hits, Remilia graze xmult stacks, Meiling streak) */
  counter: number;
  /** Transient highlight timestamp/pulse */
  sellValue: number;
}

export type ConsumableKind = 'talisman' | 'grimoire';

export interface ConsumableDefinition {
  id: string;
  kind: ConsumableKind;
  nameKo: string;
  subtitleKo: string;
  cost: number;
  color: string;
  icon: string;
  description: string;
  targetCount?: { min: number; max: number };
  handType?: HandType;
}

export interface OwnedConsumable {
  uid: string;
  defId: string;
}

export type PackKind = 'ability' | 'talisman' | 'grimoire';

export interface ShopPack {
  uid: string;
  kind: PackKind;
  nameKo: string;
  subtitleKo: string;
  cost: number;
  image: string;
  chooseCount: number;
  totalCount: number;
  description: string;
}

export type ShopItem =
  | { type: 'joker'; uid: string; defId: string; edition: CardEdition; cost: number; sold: boolean }
  | { type: 'consumable'; uid: string; defId: string; cost: number; sold: boolean };

export type BlindKind = 'stage' | 'midboss' | 'boss';

export type BossGimmick =
  | 'none'
  | 'rumia_darkness'
  | 'cirno_freeze'
  | 'meiling_rotate'
  | 'remilia_scarlet'
  | 'extra_chaos';

export interface SkipTag {
  id: string;
  nameKo: string;
  description: string;
  color: string;
  kind: 'money' | 'bomb' | 'reroll' | 'joker' | 'levelup';
  value: number;
}

export interface BlindConfig {
  id: string;
  stage: number; // 1, 2, 3, 4+ (Extra)
  phase: 0 | 1 | 2;
  kind: BlindKind;
  nameKo: string;
  enemyName: string;
  spellName?: string;
  spellDesc?: string;
  portrait?: string;
  targetScore: number;
  reward: number;
  spellBonusReward: number;
  danmakuPerTurn: number;
  gimmick: BossGimmick;
  theme: 'twilight' | 'glacier' | 'scarlet' | 'kourindou' | 'extra';
  skipTag?: SkipTag;
}

export type CharacterId = 'reimu' | 'marisa' | 'sakuya';

export interface CharacterConfig {
  id: CharacterId;
  nameKo: string;
  shotTypeKo: string;
  spellCardKo: string;
  titleKo: string;
  portrait: string;
  accent: string;
  hands: number;
  discards: number;
  bombs: number;
  money: number;
  handSize: number;
  perkTitle: string;
  perkDesc: string;
  starterJokerId?: string;
  starterConsumableId?: string;
}

export type GameScreen =
  | 'title'
  | 'blind_select'
  | 'playing'
  | 'round_clear'
  | 'shop'
  | 'pack_open'
  | 'victory'
  | 'gameover';

export interface EvalResult {
  handType: HandType;
  scoringIds: Set<string>;
  scoringCards: PlayingCard[];
  kickerCards: PlayingCard[];
  allPlayedCards: PlayingCard[];
  baseChips: number;
  baseMult: number;
  level: number;
}

export type ScoreEventKind =
  | 'hand_base'
  | 'graze_hold'
  | 'graze_kicker'
  | 'graze_bonus'
  | 'card_score'
  | 'card_hit'
  | 'card_reimu_dodge'
  | 'card_hold_steel'
  | 'card_crystal_break'
  | 'joker_trigger'
  | 'yukari_balance'
  | 'final_total';

export interface ScoreStep {
  kind: ScoreEventKind;
  cardId?: string;
  jokerUid?: string;
  label: string;
  badgeColor: 'blue' | 'red' | 'gold' | 'cyan' | 'purple' | 'danger';
  deltaChips?: number;
  deltaMult?: number;
  xMult?: number;
  deltaMoney?: number;
  deltaGraze?: number;
  chipsAfter: number;
  multAfter: number;
  grazeAfter: number;
  sound: 'chip' | 'mult' | 'xmult' | 'graze' | 'hit' | 'coin' | 'break' | 'balance' | 'total';
  fireProjectile?: boolean;
  projectileSuit?: Suit;
  projectilePower?: number;
}

export interface RoundSummary {
  blind: BlindConfig;
  scoreAchieved: number;
  targetScore: number;
  overkill: boolean;
  baseReward: number;
  handsLeftBonus: number;
  interestBonus: number;
  grazeBonus: number;
  spellCardCaptured: boolean;
  spellCardBonus: number;
  bombShardEarned: number;
  totalEarned: number;
  grazeCount: number;
  maxHandScore: number;
  freePackPending: boolean;
}

export interface GameSettings {
  bgmVolume: number;
  sfxVolume: number;
  muted: boolean;
  speed: 1 | 2;
  crtOverlay: boolean;
  reducedMotion: boolean;
}

export interface RunStats {
  handsPlayed: number;
  discardsUsed: number;
  totalGraze: number;
  totalHits: number;
  bombsUsed: number;
  spellsCaptured: number;
  bestHandScore: number;
  bestHandName: string;
  cardsDestroyed: number;
  blindsCleared: number;
}

export interface CutInState {
  active: boolean;
  kind: 'boss_spell' | 'player_bomb' | 'border_bomb' | 'spell_break';
  title: string;
  subtitle: string;
  portrait: string;
  accent: string;
}

export interface PackOpenState {
  pack: ShopPack;
  remainingPicks: number;
  choices: Array<
    | { type: 'joker'; uid: string; defId: string; edition: CardEdition; picked: boolean }
    | { type: 'consumable'; uid: string; defId: string; picked: boolean }
  >;
  fromSpellBonus?: boolean;
}

export interface RunState {
  screen: GameScreen;
  characterId: CharacterId;
  stage: number;
  phase: 0 | 1 | 2;
  endless: boolean;
  blinds: BlindConfig[];
  currentBlind: BlindConfig;
  money: number;
  bombs: number;
  bombShards: number; // 3 shards = +1 bomb
  maxJokers: number;
  maxConsumables: number;
  handSize: number;
  jokers: OwnedJoker[];
  consumables: OwnedConsumable[];
  handLevels: Record<HandType, HandLevelState>;
  fullDeck: PlayingCard[];
  drawPile: PlayingCard[];
  hand: PlayingCard[];
  playedCards: PlayingCard[];
  discardPile: PlayingCard[];
  selectedIds: string[];
  sortMode: 'rank' | 'suit';
  /** Current blind counters */
  roundScore: number;
  handsLeft: number;
  discardsLeft: number;
  roundGraze: number;
  roundDiscardedCount: number;
  roundTurn: number;
  bombUsedThisBlind: boolean;
  bossDisabledThisTurn: boolean;
  cirnoFreezeParity: 0 | 1;
  meilingBlockedSuit: Suit | null;
  lastHandType: HandType | null;
  freeRerolls: number;
  rerollCost: number;
  pendingShopJokerBonus: boolean;
  /** Border Bomb rescue prompt */
  borderBombPrompt: boolean;
  /** Shop state */
  shopItems: ShopItem[];
  shopPacks: ShopPack[];
  shopRerollsUsed: number;
  shopDialogue: string;
  /** Pack opening state */
  packOpen: PackOpenState | null;
  /** Round clear breakdown */
  lastSummary: RoundSummary | null;
  /** Statistics */
  stats: RunStats;
  /** One-time subtle tutorial tip seen flags */
  seenGrazeTip: boolean;
}
