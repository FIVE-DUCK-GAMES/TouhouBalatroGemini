import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  Flame,
  HelpCircle,
  Layers,
  Play,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldAlert,
  Sparkles,
  Store,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { soundEngine } from './audio/soundEngine';
import { CutInOverlay } from './components/CutInOverlay';
import { DanmakuVfx, type DanmakuVfxHandle } from './components/DanmakuVfx';
import { JokerCardView } from './components/JokerCardView';
import {
  ConsumableInspectSheet,
  DeckModal,
  GuideModal,
  HandInfoModal,
  JokerInspectSheet,
  SettingsModal,
} from './components/Modals';
import { PlayingCardView, type CardPopBadge } from './components/PlayingCardView';
import { ShaderBackdrop, type BackdropTheme } from './components/ShaderBackdrop';
import {
  CHARACTERS,
  CONSUMABLES_BY_ID,
  EDITION_META,
  HAND_DEFINITIONS,
  JOKERS_BY_ID,
  PACK_TEMPLATES,
  RARITY_META,
  SUIT_META,
} from './game/data';
import {
  advanceAfterShop,
  applyConsumable,
  applySkipBlind,
  applyTurnDanmakuAndGimmick,
  buildRoundSummary,
  clearSavedRun,
  createNewRun,
  createPackOpenState,
  drawCardsToHand,
  generateShopInventory,
  loadSavedRun,
  makeOwnedJoker,
  rerollShopItems,
  saveRun,
  sortHand,
  startBlind,
  uid,
} from './game/engine';
import { computeCardPreviewTags, evaluatePokerHand } from './game/poker';
import { buildScoringTimeline, getJokerDynamicHint } from './game/scoring';
import type {
  CharacterId,
  CutInState,
  GameSettings,
  OwnedConsumable,
  OwnedJoker,
  PlayingCard,
  RunState,
  ShopItem,
  ShopPack,
  Suit,
} from './game/types';

const SETTINGS_KEY = 'gensokyo_ante_settings_v1';

const DEFAULT_SETTINGS: GameSettings = {
  bgmVolume: 0.34,
  sfxVolume: 0.72,
  muted: false,
  speed: 1,
  crtOverlay: false,
  reducedMotion: false,
};

function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<GameSettings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

const CHAR_ORDER: CharacterId[] = ['reimu', 'marisa', 'sakuya'];

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

export default function App() {
  const [settings, setSettings] = useState<GameSettings>(loadSettings);
  const [selectedChar, setSelectedChar] = useState<CharacterId>('reimu');
  const [run, setRun] = useState<RunState | null>(null);
  const [hasSaved, setHasSaved] = useState<boolean>(() => Boolean(loadSavedRun()));

  // Interactive scoring playback state
  const [isScoring, setIsScoring] = useState(false);
  const [liveChips, setLiveChips] = useState(0);
  const [liveMult, setLiveMult] = useState(0);
  const [liveGraze, setLiveGraze] = useState(0);
  const [liveHandBanner, setLiveHandBanner] = useState<{ title: string; sub: string; score?: number } | null>(null);
  const [cardPops, setCardPops] = useState<Record<string, CardPopBadge>>({});
  const [jokerPops, setJokerPops] = useState<Record<string, CardPopBadge>>({});
  const [pulsingCardId, setPulsingCardId] = useState<string | null>(null);
  const [pulsingJokerUid, setPulsingJokerUid] = useState<string | null>(null);
  const [bossHitShake, setBossHitShake] = useState(false);
  const [screenShake, setScreenShake] = useState<'none' | 'light' | 'heavy'>('none');
  const [comboHeat, setComboHeat] = useState(0);
  const [roundMaxHand, setRoundMaxHand] = useState(0);

  // Overlays & modals
  const [cutIn, setCutIn] = useState<CutInState | null>(null);
  const [toast, setToast] = useState<{ text: string; tone?: 'info' | 'gold' | 'danger' | 'cyan'; key: number } | null>(null);
  const [showHands, setShowHands] = useState(false);
  const [showDeck, setShowDeck] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [inspectJokerUid, setInspectJokerUid] = useState<string | null>(null);
  const [inspectConsumableUid, setInspectConsumableUid] = useState<string | null>(null);

  // Refs for DOM-anchored VFX projectiles & audio/timers
  const vfxRef = useRef<DanmakuVfxHandle | null>(null);
  const bossAnchorRef = useRef<HTMLDivElement | null>(null);
  const scoreAnchorRef = useRef<HTMLDivElement | null>(null);
  const grazeAnchorRef = useRef<HTMLDivElement | null>(null);
  const cardElsRef = useRef<Map<string, HTMLElement>>(new Map());
  const jokerElsRef = useRef<Map<string, HTMLElement>>(new Map());
  const popSeqRef = useRef(1);
  const cutInTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const swipeStateRef = useRef<{ active: boolean; mode: 'select' | 'deselect'; visited: Set<string> }>({
    active: false,
    mode: 'select',
    visited: new Set(),
  });
  const runRef = useRef<RunState | null>(run);
  runRef.current = run;
  const speedRef = useRef(settings.speed);
  speedRef.current = settings.speed;

  // Unlock Web Audio on first user interaction (essential for iOS/Android Safari & Chrome)
  useEffect(() => {
    const unlock = () => {
      soundEngine.unlock();
      soundEngine.configure(settings);
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [settings]);

  // Persist settings
  useEffect(() => {
    soundEngine.configure(settings);
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  // Persist run safely
  useEffect(() => {
    if (!run) return;
    if (!isScoring) {
      saveRun(run);
      setHasSaved(run.screen !== 'gameover' && run.screen !== 'title');
    }
  }, [run, isScoring]);

  // Adaptive BGM switching
  useEffect(() => {
    if (!run) {
      soundEngine.setBgm('title');
      return;
    }
    if (run.screen === 'shop' || run.screen === 'pack_open') {
      soundEngine.setBgm('shop');
    } else if (run.screen === 'playing' && run.currentBlind.kind === 'boss') {
      soundEngine.setBgm('boss');
    } else if (run.screen === 'playing' || run.screen === 'blind_select') {
      soundEngine.setBgm('stage');
    } else if (run.screen === 'round_clear' || run.screen === 'victory') {
      soundEngine.setBgm('shop');
    } else {
      soundEngine.setBgm('title');
    }
  }, [run?.screen, run?.currentBlind.kind]);

  const showToast = useCallback((text: string, tone: 'info' | 'gold' | 'danger' | 'cyan' = 'info') => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ text, tone, key: ++popSeqRef.current });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2400);
  }, []);

  const triggerCutIn = useCallback((data: Omit<CutInState, 'active'>, durationMs = 1450) => {
    if (cutInTimerRef.current) window.clearTimeout(cutInTimerRef.current);
    setCutIn({ ...data, active: true });
    cutInTimerRef.current = window.setTimeout(() => {
      setCutIn(null);
    }, durationMs / (speedRef.current === 2 ? 1.45 : 1));
  }, []);

  const triggerShake = useCallback((mode: 'light' | 'heavy') => {
    setScreenShake(mode);
    window.setTimeout(() => setScreenShake('none'), mode === 'heavy' ? 360 : 180);
  }, []);

  const registerCardEl = useCallback((id: string, el: HTMLElement | null) => {
    if (el) cardElsRef.current.set(id, el);
    else cardElsRef.current.delete(id);
  }, []);

  const getCenter = (el: HTMLElement | null | undefined, fallbackX: number, fallbackY: number) => {
    if (!el) return { x: fallbackX, y: fallbackY };
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return { x: fallbackX, y: fallbackY };
    return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.5 };
  };

  // Current backdrop theme
  const backdropTheme: BackdropTheme = useMemo(() => {
    if (!run) return 'title';
    if (run.screen === 'shop' || run.screen === 'pack_open') return 'kourindou';
    return run.currentBlind.theme;
  }, [run]);

  // Live poker hand evaluation of selected cards
  const selectedCards = useMemo(() => {
    if (!run || run.screen !== 'playing') return [];
    const set = new Set(run.selectedIds);
    return run.hand.filter((c) => set.has(c.id));
  }, [run?.screen, run?.hand, run?.selectedIds]);

  const liveEval = useMemo(() => {
    if (!run || selectedCards.length === 0) return null;
    // If any selected card is face-down, still evaluate accurately in scoring; show secret preview if hidden
    return evaluatePokerHand(selectedCards, run.handLevels, run.jokers);
  }, [run?.handLevels, run?.jokers, selectedCards]);

  const anySelectedFaceDown = useMemo(
    () => selectedCards.some((c) => c.faceDown),
    [selectedCards],
  );

  const previewTags = useMemo(() => {
    if (!run || run.screen !== 'playing' || isScoring) return {};
    return computeCardPreviewTags(
      run.hand,
      run.selectedIds,
      liveEval,
      run.jokers,
      run.characterId === 'reimu',
    );
  }, [run?.screen, run?.hand, run?.selectedIds, run?.jokers, run?.characterId, liveEval, isScoring]);

  // ---- ACTIONS ----
  const handleStartNewRun = (charId: CharacterId) => {
    soundEngine.unlock();
    soundEngine.sfxBuy();
    clearSavedRun();
    const fresh = createNewRun(charId);
    setRun(fresh);
    setRoundMaxHand(0);
    setComboHeat(0);
    setLiveChips(0);
    setLiveMult(0);
    setLiveGraze(0);
  };

  const handleContinueRun = () => {
    soundEngine.unlock();
    const saved = loadSavedRun();
    if (!saved) {
      showToast('저장된 진행 데이터가 없습니다.', 'danger');
      setHasSaved(false);
      return;
    }
    soundEngine.sfxSelect(3);
    setRun(saved);
    setLiveGraze(saved.roundGraze);
    setRoundMaxHand(0);
  };

  const handleEnterBlind = () => {
    if (!run) return;
    soundEngine.unlock();
    const blind = run.currentBlind;
    const next = startBlind(run, blind);
    setRun(next);
    setRoundMaxHand(0);
    setLiveChips(0);
    setLiveMult(0);
    setLiveGraze(0);
    setLiveHandBanner(null);
    setCardPops({});
    setJokerPops({});
    setComboHeat(blind.kind === 'boss' ? 0.32 : 0.08);

    if (blind.kind === 'boss' && blind.spellName && blind.portrait) {
      soundEngine.sfxSpellDeclare();
      triggerCutIn(
        {
          kind: 'boss_spell',
          title: blind.spellName,
          subtitle: `${blind.enemyName} — ${blind.spellDesc ?? ''}`,
          portrait: blind.portrait,
          accent: blind.theme === 'glacier' ? '#0ea5e9' : blind.theme === 'scarlet' ? '#e11d48' : '#6366f1',
        },
        1650,
      );
    } else {
      soundEngine.sfxPlay();
      if (blind.danmakuPerTurn > 0 && !run.seenGrazeTip) {
        showToast('탄막 카드를 패에 안고 족보를 내면 GRAZE +1! (+2 배율)', 'cyan');
        setRun((prev) => (prev ? { ...prev, seenGrazeTip: true } : prev));
      }
    }
  };

  const handleSkipBlind = () => {
    if (!run || run.currentBlind.kind === 'boss') return;
    soundEngine.sfxSort();
    const { next, message } = applySkipBlind(run);
    setRun(next);
    showToast(message, 'gold');
  };

  const toggleCardSelection = useCallback((card: PlayingCard, forceMode?: 'select' | 'deselect') => {
    if (isScoring) return;
    const cur = runRef.current;
    if (!cur || cur.screen !== 'playing' || cur.borderBombPrompt) return;
    if (card.frozen) {
      soundEngine.sfxError();
      showToast('동결된 카드입니다! 다음 턴에 해동되거나 봄으로 녹이세요.', 'cyan');
      return;
    }

    setRun((prev) => {
      if (!prev) return prev;
      const isSel = prev.selectedIds.includes(card.id);
      if (forceMode === 'select' && isSel) return prev;
      if (forceMode === 'deselect' && !isSel) return prev;
      if (isSel) {
        soundEngine.sfxDeselect();
        return { ...prev, selectedIds: prev.selectedIds.filter((id) => id !== card.id) };
      }
      if (prev.selectedIds.length >= 5) {
        soundEngine.sfxError();
        return prev;
      }
      const nextSel = [...prev.selectedIds, card.id];
      soundEngine.sfxSelect(nextSel.length);
      return { ...prev, selectedIds: nextSel };
    });
  }, [isScoring, showToast]);

  // Global pointerup to end swipe selection cleanly
  useEffect(() => {
    const endSwipe = () => {
      swipeStateRef.current.active = false;
      swipeStateRef.current.visited.clear();
    };
    window.addEventListener('pointerup', endSwipe);
    window.addEventListener('pointercancel', endSwipe);
    return () => {
      window.removeEventListener('pointerup', endSwipe);
      window.removeEventListener('pointercancel', endSwipe);
    };
  }, []);

  const handleHandTouchMove = (e: React.PointerEvent) => {
    if (!swipeStateRef.current.active || isScoring || !run) return;
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-card-id]') as HTMLElement | null;
    if (!el) return;
    const cid = el.dataset.cardId;
    if (!cid || swipeStateRef.current.visited.has(cid)) return;
    swipeStateRef.current.visited.add(cid);
    const card = run.hand.find((c) => c.id === cid);
    if (card && !card.frozen) {
      toggleCardSelection(card, swipeStateRef.current.mode);
    }
  };

  const handleToggleSort = useCallback(() => {
    if (!run || isScoring) return;
    soundEngine.sfxSort();
    setRun((prev) => {
      if (!prev) return prev;
      const nextMode = prev.sortMode === 'rank' ? 'suit' : 'rank';
      return { ...prev, sortMode: nextMode, hand: sortHand(prev.hand, nextMode) };
    });
  }, [run, isScoring]);

  const handleClearSelection = useCallback(() => {
    if (!run || isScoring || run.selectedIds.length === 0) return;
    soundEngine.sfxDeselect();
    setRun((prev) => (prev ? { ...prev, selectedIds: [] } : prev));
  }, [run, isScoring]);

  const handleDiscard = useCallback(() => {
    const cur = runRef.current;
    if (!cur || isScoring || cur.screen !== 'playing' || cur.borderBombPrompt) return;
    if (cur.discardsLeft <= 0) {
      soundEngine.sfxError();
      showToast('남은 회피(버리기) 횟수가 없습니다!', 'danger');
      return;
    }
    if (cur.selectedIds.length === 0) {
      soundEngine.sfxError();
      return;
    }

    soundEngine.sfxDiscard();
    const selSet = new Set(cur.selectedIds);
    const discarded = cur.hand.filter((c) => selSet.has(c.id));
    const clearedBullets = discarded.filter((c) => c.danmaku).length;
    const kept = cur.hand.filter((c) => !selSet.has(c.id));
    const nextDiscardPile = [...cur.discardPile, ...discarded];

    const drawn = drawCardsToHand(kept, cur.drawPile, nextDiscardPile, cur.handSize, cur.sortMode);
    // Keep existing flags on kept cards; apply Remilia stain only to newly drawn if not disabled
    let nextHand = drawn.hand.map((c) => {
      if (!drawn.drawnIds.has(c.id)) return c;
      const stained =
        !cur.bossDisabledThisTurn &&
        cur.currentBlind.gimmick === 'remilia_scarlet' &&
        c.suit !== 'hearts' &&
        Math.random() < 0.3;
      const debuffed =
        !cur.bossDisabledThisTurn &&
        cur.currentBlind.gimmick === 'meiling_rotate' &&
        cur.meilingBlockedSuit === c.suit;
      return { ...c, danmaku: stained, debuffed };
    });

    // Preserve Rumia darkness count subtly (don't blindly flip entire hand on discard)
    if (!cur.bossDisabledThisTurn && cur.currentBlind.gimmick === 'rumia_darkness') {
      const darkCount = nextHand.filter((c) => c.faceDown).length;
      if (darkCount < 2) {
        const newOnes = nextHand.filter((c) => drawn.drawnIds.has(c.id));
        for (let i = 0; i < Math.min(2 - darkCount, newOnes.length); i++) {
          newOnes[i].faceDown = true;
        }
      }
    }

    nextHand = sortHand(nextHand, cur.sortMode);

    if (clearedBullets > 0) {
      showToast(`탄막 ${clearedBullets}장 안전 회피!`, 'cyan');
    }

    setRun({
      ...cur,
      hand: nextHand,
      drawPile: drawn.drawPile,
      discardPile: drawn.discardPile,
      selectedIds: [],
      discardsLeft: cur.discardsLeft - 1,
      roundDiscardedCount: cur.roundDiscardedCount + discarded.length,
      stats: { ...cur.stats, discardsUsed: cur.stats.discardsUsed + 1 },
    });
  }, [isScoring, showToast]);

  const handleUseBomb = useCallback(
    (isBorderRescue = false) => {
      const cur = runRef.current;
      if (!cur || isScoring || cur.screen !== 'playing') return;
      if (cur.bombs <= 0) {
        soundEngine.sfxError();
        showToast('보유한 봄(영격)이 없습니다!', 'danger');
        return;
      }

      const char = CHARACTERS[cur.characterId];
      soundEngine.sfxBomb();
      vfxRef.current?.bombShockwave(char.accent);
      triggerShake('heavy');

      triggerCutIn(
        {
          kind: isBorderRescue ? 'border_bomb' : 'player_bomb',
          title: char.spellCardKo,
          subtitle: isBorderRescue
            ? '결사봄 발동!! 추가 핸드 +1 · 모든 탄막 일소!'
            : '모든 탄막·디버프 일소 · 패 무료 교체 · 결계 10% 직격!',
          portrait: char.portrait,
          accent: char.accent,
        },
        1350,
      );

      // Direct barrier damage (10% of target)
      const directDmg = Math.round(cur.currentBlind.targetScore * 0.1);
      const nextScore = cur.roundScore + directDmg;

      // Return current hand to discard, draw a fresh clean full hand!
      const cleanDisc = [...cur.discardPile, ...cur.hand];
      const drawn = drawCardsToHand([], cur.drawPile, cleanDisc, cur.handSize, cur.sortMode);
      const cleanHand = drawn.hand.map((c) => ({
        ...c,
        danmaku: false,
        faceDown: false,
        frozen: false,
        debuffed: false,
      }));

      const nextState: RunState = {
        ...cur,
        bombs: cur.bombs - 1,
        bombUsedThisBlind: true,
        bossDisabledThisTurn: true,
        borderBombPrompt: false,
        handsLeft: isBorderRescue ? cur.handsLeft + 1 : cur.handsLeft,
        roundScore: nextScore,
        hand: cleanHand,
        drawPile: drawn.drawPile,
        discardPile: drawn.discardPile,
        selectedIds: [],
        stats: { ...cur.stats, bombsUsed: cur.stats.bombsUsed + 1 },
      };

      setRun(nextState);

      if (cur.currentBlind.kind === 'boss' && !cur.bombUsedThisBlind) {
        showToast(`봄 사용! (결계 +${directDmg.toLocaleString()} / 노봄 스펠 보너스 해제)`, 'danger');
      } else {
        showToast(
          isBorderRescue
            ? `결사봄 기사회생! 추가 핸드 +1 (+${directDmg.toLocaleString()})`
            : `탄막 일소! 패 교체 & 결계 +${directDmg.toLocaleString()}`,
          'gold',
        );
      }

      // Check if bomb direct damage already broke the blind!
      if (nextScore >= cur.currentBlind.targetScore) {
        window.setTimeout(() => {
          finalizeRoundClear(nextState, Math.max(roundMaxHand, directDmg));
        }, 720);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isScoring, roundMaxHand, showToast, triggerCutIn, triggerShake],
  );

  const finalizeRoundClear = useCallback(
    (clearedState: RunState, maxHand: number) => {
      const summary = buildRoundSummary(clearedState, maxHand);
      soundEngine.sfxSpellBreak();

      const bossPos = getCenter(
        bossAnchorRef.current,
        window.innerWidth * 0.55,
        window.innerHeight * 0.25,
      );
      const scorePos = getCenter(scoreAnchorRef.current, 140, 140);
      vfxRef.current?.spellBreakShower(bossPos.x, bossPos.y, scorePos.x, scorePos.y);

      if (clearedState.currentBlind.kind === 'boss') {
        triggerCutIn(
          {
            kind: 'spell_break',
            title: summary.spellCardCaptured ? 'GET SPELL CARD BONUS!' : 'BOSS DEFEATED!',
            subtitle: summary.spellCardCaptured
              ? `노봄 완전 취득! 보너스 +¥${summary.spellCardBonus} & 무료 어빌리티 팩!`
              : `${clearedState.currentBlind.enemyName} 격파!`,
            portrait: clearedState.currentBlind.portrait ?? CHARACTERS[clearedState.characterId].portrait,
            accent: summary.spellCardCaptured ? '#f59e0b' : '#38bdf8',
          },
          1500,
        );
      }

      let nextShards = clearedState.bombShards + summary.bombShardEarned;
      let extraBombs = 0;
      while (nextShards >= 3) {
        nextShards -= 3;
        extraBombs += 1;
      }

      setComboHeat(0.12);
      setRun({
        ...clearedState,
        screen: 'round_clear',
        money: clearedState.money + summary.totalEarned,
        bombs: clearedState.bombs + extraBombs,
        bombShards: nextShards,
        playedCards: [],
        lastSummary: summary,
        stats: {
          ...clearedState.stats,
          blindsCleared: clearedState.stats.blindsCleared + 1,
          spellsCaptured: clearedState.stats.spellsCaptured + (summary.spellCardCaptured ? 1 : 0),
        },
      });
    },
    [triggerCutIn],
  );

  const handlePlayHand = useCallback(async () => {
    const cur = runRef.current;
    if (!cur || isScoring || cur.screen !== 'playing' || cur.borderBombPrompt) return;
    if (cur.selectedIds.length === 0 || cur.handsLeft <= 0) return;

    const selSet = new Set(cur.selectedIds);
    const played = cur.hand.filter((c) => selSet.has(c.id));
    const held = cur.hand.filter((c) => !selSet.has(c.id));
    const evalRes = evaluatePokerHand(played, cur.handLevels, cur.jokers);
    if (!evalRes) return;

    setIsScoring(true);
    soundEngine.sfxPlay();

    const handsLeftAfter = cur.handsLeft - 1;
    // Track play count immediately
    const nextHandLevels = {
      ...cur.handLevels,
      [evalRes.handType]: {
        ...cur.handLevels[evalRes.handType],
        played: (cur.handLevels[evalRes.handType]?.played ?? 0) + 1,
      },
    };

    // Move selected cards to center played staging zone
    setRun((prev) =>
      prev
        ? {
            ...prev,
            hand: held,
            playedCards: played,
            selectedIds: [],
            handsLeft: handsLeftAfter,
            handLevels: nextHandLevels,
          }
        : prev,
    );

    const scoring = buildScoringTimeline({
      evalResult: evalRes,
      heldCards: held,
      jokers: cur.jokers,
      characterId: cur.characterId,
      money: cur.money,
      roundGraze: cur.roundGraze,
      roundDiscardedCount: cur.roundDiscardedCount,
      handsLeftAfterPlay: handsLeftAfter,
      lastHandType: cur.lastHandType,
      cardsDestroyedTotal: cur.stats.cardsDestroyed,
      bossDisabledThisTurn: cur.bossDisabledThisTurn,
    });

    const handDef = HAND_DEFINITIONS[evalRes.handType];
    setLiveHandBanner({ title: `${handDef.nameKo} Lv.${evalRes.level}`, sub: handDef.danmakuName });
    setLiveChips(evalRes.baseChips);
    setLiveMult(evalRes.baseMult);
    setLiveGraze(cur.roundGraze);

    const delayUnit = () => (speedRef.current === 2 ? 125 : 235);
    await sleep(delayUnit());

    let combo = 0;
    const bossPos = getCenter(
      bossAnchorRef.current,
      window.innerWidth * 0.55,
      window.innerHeight * 0.22,
    );
    const grazePos = getCenter(grazeAnchorRef.current, 120, 260);

    for (const step of scoring.steps) {
      if (step.kind === 'hand_base') continue;

      if (step.kind === 'final_total') {
        const isBig = scoring.finalScore >= cur.currentBlind.targetScore * 0.55;
        soundEngine.sfxTotal(isBig);
        setLiveHandBanner({
          title: `${handDef.nameKo} Lv.${evalRes.level}`,
          sub: handDef.danmakuName,
          score: scoring.finalScore,
        });
        setBossHitShake(true);
        triggerShake(isBig ? 'heavy' : 'light');
        window.setTimeout(() => setBossHitShake(false), 320);
        await sleep(delayUnit() * 1.9);
        continue;
      }

      combo += 1;
      setComboHeat(Math.min(1, 0.18 + combo * 0.065));
      setLiveChips(step.chipsAfter);
      setLiveMult(step.multAfter);
      setLiveGraze(step.grazeAfter);

      const popKey = ++popSeqRef.current;
      if (step.cardId) {
        setPulsingCardId(step.cardId);
        setCardPops((prev) => ({
          ...prev,
          [step.cardId!]: { text: step.label, color: step.badgeColor, key: popKey },
        }));
      }
      if (step.jokerUid) {
        setPulsingJokerUid(step.jokerUid);
        setJokerPops((prev) => ({
          ...prev,
          [step.jokerUid!]: { text: step.label, color: step.badgeColor, key: popKey },
        }));
      }

      // Play sound synchronized with tick
      switch (step.sound) {
        case 'chip':
          soundEngine.sfxChip(combo);
          break;
        case 'mult':
          soundEngine.sfxMult(combo);
          break;
        case 'xmult':
          soundEngine.sfxXMult(combo);
          triggerShake('light');
          break;
        case 'graze':
          soundEngine.sfxGraze(combo);
          break;
        case 'hit':
          soundEngine.sfxHit();
          triggerShake('heavy');
          break;
        case 'coin':
          soundEngine.sfxCoin();
          break;
        case 'break':
          soundEngine.sfxBreak();
          break;
        case 'balance':
          soundEngine.sfxBalance();
          triggerShake('heavy');
          break;
        default:
          break;
      }

      // Fire visual projectiles / sparks
      const srcEl = step.cardId
        ? cardElsRef.current.get(step.cardId)
        : step.jokerUid
          ? jokerElsRef.current.get(step.jokerUid)
          : null;
      const srcPos = getCenter(srcEl, window.innerWidth * 0.5, window.innerHeight * 0.56);

      if (step.kind === 'graze_hold' || step.kind === 'graze_kicker' || step.kind === 'card_reimu_dodge') {
        vfxRef.current?.grazeSpark(srcPos.x, srcPos.y, grazePos.x, grazePos.y);
      } else if (step.kind === 'card_hit') {
        vfxRef.current?.hitBurst(srcPos.x, srcPos.y);
      } else if (step.fireProjectile && step.projectileSuit) {
        vfxRef.current?.fireProjectile({
          fromX: srcPos.x,
          fromY: srcPos.y,
          toX: bossPos.x,
          toY: bossPos.y,
          suit: step.projectileSuit,
          power: step.projectilePower ?? 1,
        });
        setBossHitShake(true);
        window.setTimeout(() => setBossHitShake(false), 120);
      }

      const pace = step.sound === 'xmult' || step.sound === 'hit' || step.sound === 'balance' ? 1.25 : 0.85;
      await sleep(delayUnit() * pace);
      setPulsingCardId(null);
      setPulsingJokerUid(null);
    }

    // Apply post-hand state update
    const brokenSet = new Set(scoring.brokenCardIds);
    const nextFullDeck =
      brokenSet.size > 0 ? cur.fullDeck.filter((c) => !brokenSet.has(c.id)) : cur.fullDeck;
    const survivingPlayed = played.filter((c) => !brokenSet.has(c.id));
    const nextDiscard = [...cur.discardPile, ...survivingPlayed];
    const nextJokers = cur.jokers.map((j) => ({
      ...j,
      counter: scoring.updatedJokerCounters[j.uid] ?? j.counter,
    }));

    const nextRoundScore = cur.roundScore + scoring.finalScore;
    const nextMaxHand = Math.max(roundMaxHand, scoring.finalScore);
    setRoundMaxHand(nextMaxHand);

    // Most played suit for Meiling gimmick
    const suitCounts: Record<Suit, number> = { hearts: 0, spades: 0, clubs: 0, diamonds: 0 };
    for (const c of played) suitCounts[c.suit] += 1;
    const topSuit = (Object.entries(suitCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'hearts') as Suit;

    const nextStats = {
      ...cur.stats,
      handsPlayed: cur.stats.handsPlayed + 1,
      totalGraze: cur.stats.totalGraze + scoring.grazeGainedThisHand,
      totalHits: cur.stats.totalHits + scoring.hitsThisHand,
      cardsDestroyed: cur.stats.cardsDestroyed + brokenSet.size,
      bestHandScore: Math.max(cur.stats.bestHandScore, scoring.finalScore),
      bestHandName:
        scoring.finalScore >= cur.stats.bestHandScore ? handDef.nameKo : cur.stats.bestHandName,
    };

    const baseUpdated: RunState = {
      ...cur,
      fullDeck: nextFullDeck,
      jokers: nextJokers,
      handLevels: nextHandLevels,
      money: cur.money + scoring.moneyEarned,
      roundScore: nextRoundScore,
      handsLeft: handsLeftAfter,
      roundGraze: scoring.grazeAfter,
      roundTurn: cur.roundTurn + 1,
      selectedIds: [],
      playedCards: [],
      discardPile: nextDiscard,
      lastHandType: evalRes.handType,
      bossDisabledThisTurn: false,
      cirnoFreezeParity: (cur.cirnoFreezeParity === 0 ? 1 : 0) as 0 | 1,
      meilingBlockedSuit: topSuit,
      stats: nextStats,
    };

    setCardPops({});
    setJokerPops({});
    setLiveHandBanner(null);
    setLiveChips(0);
    setLiveMult(0);
    setIsScoring(false);

    // Victory over blind?
    if (nextRoundScore >= cur.currentBlind.targetScore) {
      finalizeRoundClear(baseUpdated, nextMaxHand);
      return;
    }

    // Out of hands? Check Border Bomb (결사봄)!
    if (handsLeftAfter <= 0) {
      if (baseUpdated.bombs > 0) {
        soundEngine.sfxHit();
        setRun({ ...baseUpdated, hand: held, borderBombPrompt: true });
      } else {
        soundEngine.sfxHit();
        clearSavedRun();
        setRun({ ...baseUpdated, hand: held, screen: 'gameover' });
      }
      return;
    }

    // Draw back up to handSize and apply next turn's danmaku/boss gimmick
    const drawn = drawCardsToHand(
      held,
      baseUpdated.drawPile,
      baseUpdated.discardPile,
      baseUpdated.handSize,
      baseUpdated.sortMode,
    );
    const nextHand = applyTurnDanmakuAndGimmick(drawn.hand, baseUpdated.currentBlind, {
      bossDisabled: false,
      cirnoParity: baseUpdated.cirnoFreezeParity,
      meilingBlockedSuit: baseUpdated.meilingBlockedSuit,
      newlyDrawnIds: drawn.drawnIds,
    });

    setComboHeat(baseUpdated.currentBlind.kind === 'boss' ? 0.28 : 0.08);
    setRun({
      ...baseUpdated,
      hand: nextHand,
      drawPile: drawn.drawPile,
      discardPile: drawn.discardPile,
    });
  }, [finalizeRoundClear, isScoring, roundMaxHand, triggerShake]);

  // Keyboard shortcuts for snappy desktop play
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showHands || showDeck || showGuide || showSettings || inspectJokerUid || inspectConsumableUid) {
        if (e.key === 'Escape') {
          setShowHands(false);
          setShowDeck(false);
          setShowGuide(false);
          setShowSettings(false);
          setInspectJokerUid(null);
          setInspectConsumableUid(null);
        }
        return;
      }
      const cur = runRef.current;
      if (!cur || cur.screen !== 'playing' || isScoring || cur.borderBombPrompt) return;
      if (e.key === ' ' || e.key === 'Enter') {
        if (cur.selectedIds.length > 0) {
          e.preventDefault();
          void handlePlayHand();
        }
      } else if (e.key === 'd' || e.key === 'D') {
        handleDiscard();
      } else if (e.key === 'x' || e.key === 'X') {
        handleUseBomb(false);
      } else if (e.key === 's' || e.key === 'S') {
        handleToggleSort();
      } else if (e.key === 'Escape') {
        handleClearSelection();
      } else if (/^[1-9]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        const card = cur.hand[idx];
        if (card) toggleCardSelection(card);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleClearSelection,
    handleDiscard,
    handlePlayHand,
    handleToggleSort,
    handleUseBomb,
    inspectConsumableUid,
    inspectJokerUid,
    isScoring,
    showDeck,
    showGuide,
    showHands,
    showSettings,
    toggleCardSelection,
  ]);

  // ---- POST-ROUND & SHOP ----
  const handleProceedFromClear = () => {
    if (!run) return;
    soundEngine.sfxCoin();

    // If cleared Stage 3 final boss (first time) -> Victory!
    if (run.stage === 3 && run.phase === 2 && !run.endless) {
      setRun({ ...run, screen: 'victory' });
      return;
    }

    // If boss Spell Card was captured (No-Bomb!) -> open bonus free Ability Pack first!
    if (run.lastSummary?.freePackPending) {
      const freePack: ShopPack = {
        ...PACK_TEMPLATES.ability,
        uid: uid('bonus_pk'),
        nameKo: '스펠 취득 보너스 팩!',
        subtitleKo: '노봄 보상 · 무료 1장 영입',
        cost: 0,
      };
      const packState = createPackOpenState(freePack, run.jokers, run.stage, true);
      setRun({
        ...run,
        lastSummary: { ...run.lastSummary, freePackPending: false },
        screen: 'pack_open',
        packOpen: packState,
      });
      return;
    }

    openShop(run);
  };

  const openShop = (state: RunState) => {
    const inv = generateShopInventory(state);
    setRun({
      ...state,
      screen: 'shop',
      shopItems: inv.items,
      shopPacks: inv.packs,
      shopDialogue: inv.dialogue,
      shopRerollsUsed: 0,
      rerollCost: 4,
      pendingShopJokerBonus: false,
      packOpen: null,
    });
  };

  const handleBuyShopItem = (item: ShopItem) => {
    if (!run || item.sold) return;
    if (run.money < item.cost) {
      soundEngine.sfxError();
      showToast('보유 재화(¥)가 부족합니다!', 'danger');
      return;
    }

    if (item.type === 'joker') {
      if (run.jokers.length >= run.maxJokers) {
        soundEngine.sfxError();
        showToast(`어빌리티 슬롯(${run.maxJokers})이 가득 찼습니다! 기존 카드를 판매하세요.`, 'danger');
        return;
      }
      soundEngine.sfxBuy();
      const owned = makeOwnedJoker(item.defId, item.edition);
      setRun({
        ...run,
        money: run.money - item.cost,
        jokers: [...run.jokers, owned],
        shopItems: run.shopItems.map((si) => (si.uid === item.uid ? { ...si, sold: true } : si)),
        shopDialogue: `오, 「${JOKERS_BY_ID[item.defId]?.nameKo}」을(를) 고르다니 안목이 좋군!`,
      });
      return;
    }

    // Consumable: Grimoire applies immediately for fast smooth UX!
    const def = CONSUMABLES_BY_ID[item.defId];
    if (!def) return;
    if (def.kind === 'grimoire' || def.id === 'talisman_bomb') {
      const res = applyConsumable(run, def, []);
      if (res.ok) {
        soundEngine.sfxBuy();
        setRun({
          ...res.next,
          money: res.next.money - item.cost,
          shopItems: res.next.shopItems.map((si) => (si.uid === item.uid ? { ...si, sold: true } : si)),
          shopDialogue: res.message,
        });
        showToast(res.message, 'gold');
      }
      return;
    }

    if (run.consumables.length >= run.maxConsumables) {
      soundEngine.sfxError();
      showToast(`소지품 슬롯(${run.maxConsumables})이 가득 찼습니다!`, 'danger');
      return;
    }
    soundEngine.sfxBuy();
    setRun({
      ...run,
      money: run.money - item.cost,
      consumables: [...run.consumables, { uid: uid('cs'), defId: item.defId }],
      shopItems: run.shopItems.map((si) => (si.uid === item.uid ? { ...si, sold: true } : si)),
      shopDialogue: `「${def.nameKo}」은(는) 전투 중 패를 골라 사용하면 된다네.`,
    });
  };

  const handleBuyPack = (pack: ShopPack) => {
    if (!run) return;
    if (run.money < pack.cost) {
      soundEngine.sfxError();
      showToast('보유 재화(¥)가 부족합니다!', 'danger');
      return;
    }
    soundEngine.sfxBuy();
    const packState = createPackOpenState(pack, run.jokers, run.stage, false);
    setRun({
      ...run,
      money: run.money - pack.cost,
      shopPacks: run.shopPacks.filter((p) => p.uid !== pack.uid),
      screen: 'pack_open',
      packOpen: packState,
    });
  };

  const handlePickPackChoice = (choiceUid: string) => {
    if (!run || !run.packOpen) return;
    const choice = run.packOpen.choices.find((c) => c.uid === choiceUid);
    if (!choice || choice.picked) return;

    let next = { ...run };
    if (choice.type === 'joker') {
      if (next.jokers.length >= next.maxJokers) {
        soundEngine.sfxError();
        showToast(`어빌리티 슬롯(${next.maxJokers})이 가득 찼습니다! 상단 카드를 눌러 판매하거나 건너뛰세요.`, 'danger');
        return;
      }
      soundEngine.sfxBuy();
      next.jokers = [...next.jokers, makeOwnedJoker(choice.defId, choice.edition)];
      showToast(`「${JOKERS_BY_ID[choice.defId]?.nameKo}」 영입!`, 'gold');
    } else {
      const def = CONSUMABLES_BY_ID[choice.defId];
      if (!def) return;
      if (def.kind === 'grimoire' || def.id === 'talisman_bomb') {
        const res = applyConsumable(next, def, []);
        next = res.next;
        soundEngine.sfxBuy();
        showToast(res.message, 'gold');
      } else {
        if (next.consumables.length >= next.maxConsumables) {
          soundEngine.sfxError();
          showToast(`소지품 슬롯(${next.maxConsumables})이 가득 찼습니다!`, 'danger');
          return;
        }
        soundEngine.sfxBuy();
        next.consumables = [...next.consumables, { uid: uid('cs'), defId: choice.defId }];
        showToast(`「${def.nameKo}」 획득!`, 'cyan');
      }
    }

    const fromBonus = Boolean(run.packOpen.fromSpellBonus);
    if (fromBonus) {
      openShop(next);
    } else {
      setRun({ ...next, screen: 'shop', packOpen: null });
    }
  };

  const handleSkipPack = () => {
    if (!run || !run.packOpen) return;
    soundEngine.sfxDeselect();
    if (run.packOpen.fromSpellBonus) {
      openShop(run);
    } else {
      setRun({ ...run, screen: 'shop', packOpen: null });
    }
  };

  const handleRerollShop = () => {
    if (!run) return;
    const isFree = run.freeRerolls > 0;
    const cost = isFree ? 0 : run.rerollCost;
    if (run.money < cost) {
      soundEngine.sfxError();
      showToast('리롤할 ¥가 부족합니다!', 'danger');
      return;
    }
    soundEngine.sfxSort();
    const nextItems = rerollShopItems(run);
    setRun({
      ...run,
      money: run.money - cost,
      freeRerolls: isFree ? run.freeRerolls - 1 : run.freeRerolls,
      rerollCost: isFree ? run.rerollCost : run.rerollCost + 1,
      shopRerollsUsed: run.shopRerollsUsed + 1,
      shopItems: nextItems,
      shopDialogue: '창고 안쪽에서 새 물건을 꺼내왔네.',
    });
  };

  const handleMoveJoker = (uidToMove: string, dir: -1 | 1) => {
    if (!run || isScoring) return;
    const idx = run.jokers.findIndex((j) => j.uid === uidToMove);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= run.jokers.length) return;
    soundEngine.sfxSort();
    const copy = [...run.jokers];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    setRun({ ...run, jokers: copy });
  };

  const handleSellJoker = (uidToSell: string) => {
    if (!run || isScoring) return;
    const j = run.jokers.find((x) => x.uid === uidToSell);
    if (!j) return;
    soundEngine.sfxCoin();
    setRun({
      ...run,
      money: run.money + j.sellValue,
      jokers: run.jokers.filter((x) => x.uid !== uidToSell),
    });
    setInspectJokerUid(null);
    showToast(`판매 완료 +¥${j.sellValue}`, 'gold');
  };

  const handleUseOwnedConsumable = (item: OwnedConsumable) => {
    if (!run || isScoring) return;
    const def = CONSUMABLES_BY_ID[item.defId];
    if (!def) return;
    const res = applyConsumable(run, def, run.selectedIds);
    if (!res.ok) {
      soundEngine.sfxError();
      showToast(res.message, 'danger');
      return;
    }
    soundEngine.sfxBuy();
    setRun({
      ...res.next,
      consumables: res.next.consumables.filter((c) => c.uid !== item.uid),
    });
    setInspectConsumableUid(null);
    showToast(res.message, 'gold');
  };

  const handleSellOwnedConsumable = (item: OwnedConsumable) => {
    if (!run || isScoring) return;
    const def = CONSUMABLES_BY_ID[item.defId];
    const val = Math.max(1, Math.floor((def?.cost ?? 3) / 2));
    soundEngine.sfxCoin();
    setRun({
      ...run,
      money: run.money + val,
      consumables: run.consumables.filter((c) => c.uid !== item.uid),
    });
    setInspectConsumableUid(null);
    showToast(`판매 완료 +¥${val}`, 'gold');
  };

  // Currently inspected joker/consumable
  const inspectedJokerIdx = run && inspectJokerUid ? run.jokers.findIndex((j) => j.uid === inspectJokerUid) : -1;
  const inspectedJoker: OwnedJoker | null =
    run && inspectedJokerIdx >= 0 ? run.jokers[inspectedJokerIdx] : null;
  const inspectedConsumable: OwnedConsumable | null =
    run && inspectConsumableUid
      ? run.consumables.find((c) => c.uid === inspectConsumableUid) ?? null
      : null;

  const displayedChips = isScoring
    ? liveChips
    : liveEval
      ? anySelectedFaceDown
        ? 0
        : liveEval.baseChips
      : 0;
  const displayedMult = isScoring
    ? liveMult
    : liveEval
      ? anySelectedFaceDown
        ? 0
        : liveEval.baseMult
      : 0;
  const displayedGraze = isScoring ? liveGraze : run?.roundGraze ?? 0;

  const progressPct = run
    ? Math.min(100, Math.round((run.roundScore / Math.max(1, run.currentBlind.targetScore)) * 100))
    : 0;

  // Dynamic context for joker live counters
  const jokerCtx = run
    ? {
        roundGraze: displayedGraze,
        roundDiscardedCount: run.roundDiscardedCount,
        money: run.money,
        cardsDestroyed: run.stats.cardsDestroyed,
        handsLeft: run.handsLeft,
      }
    : { roundGraze: 0, roundDiscardedCount: 0, money: 0, cardsDestroyed: 0, handsLeft: 4 };

  // Shared top ability strip renderer (used in playing, shop, pack_open)
  const renderJokerAndConsumableBar = (compact = false) => {
    if (!run) return null;
    return (
      <div className={`loadout-bar ${compact ? 'is-compact' : ''}`}>
        <div className="joker-tray" aria-label="보유 어빌리티 카드">
          <div className="tray-label">
            <span>어빌리티</span>
            <strong>
              {run.jokers.length}/{run.maxJokers}
            </strong>
          </div>
          <div className="joker-slots">
            {run.jokers.map((j) => (
              <JokerCardView
                key={j.uid}
                defId={j.defId}
                edition={j.edition}
                dynamicHint={getJokerDynamicHint(j, jokerCtx)}
                popBadge={jokerPops[j.uid] ?? null}
                activePulse={pulsingJokerUid === j.uid}
                compact={compact}
                onClick={() => {
                  soundEngine.sfxHover();
                  setInspectJokerUid(j.uid);
                }}
                registerEl={(el) => {
                  if (el) jokerElsRef.current.set(j.uid, el);
                  else jokerElsRef.current.delete(j.uid);
                }}
              />
            ))}
            {Array.from({ length: Math.max(0, run.maxJokers - run.jokers.length) }).map((_, i) => (
              <div key={`empty-j-${i}`} className="empty-slot empty-joker-slot">
                <span>+</span>
              </div>
            ))}
          </div>
        </div>

        <div className="consumable-tray" aria-label="보유 음양부">
          <div className="tray-label">
            <span>부적</span>
            <strong>
              {run.consumables.length}/{run.maxConsumables}
            </strong>
          </div>
          <div className="consumable-slots">
            {run.consumables.map((c) => {
              const def = CONSUMABLES_BY_ID[c.defId];
              if (!def) return null;
              return (
                <button
                  key={c.uid}
                  type="button"
                  className="consumable-chip-card"
                  style={{ '--cons-color': def.color } as React.CSSProperties}
                  onClick={() => {
                    soundEngine.sfxHover();
                    setInspectConsumableUid(c.uid);
                  }}
                  title={`${def.nameKo}: ${def.description}`}
                >
                  <span className="cons-icon">{def.icon}</span>
                  <span className="cons-name">{def.nameKo}</span>
                </button>
              );
            })}
            {Array.from({ length: Math.max(0, run.maxConsumables - run.consumables.length) }).map(
              (_, i) => (
                <div key={`empty-c-${i}`} className="empty-slot empty-cons-slot">
                  <span>符</span>
                </div>
              ),
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      className={[
        'app-root',
        screenShake === 'light' ? 'shake-light' : '',
        screenShake === 'heavy' ? 'shake-heavy' : '',
        settings.crtOverlay ? 'with-halftone' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <ShaderBackdrop theme={backdropTheme} intensity={comboHeat} reducedMotion={settings.reducedMotion} />
      <DanmakuVfx ref={vfxRef} />

      {/* Toast Notification */}
      {toast && (
        <div key={toast.key} className={`pop-toast tone-${toast.tone ?? 'info'}`} role="status">
          {toast.text}
        </div>
      )}

      {/* ==================== TITLE SCREEN ==================== */}
      {!run && (
        <main className="title-screen">
          <div className="title-bg-art" aria-hidden="true">
            <img
              src="./assets/bg-title.webp"
              alt=""
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
          </div>

          <header className="title-topbar">
            <div className="version-pill">VERTICAL SLICE · 紅魔郷</div>
            <div className="title-top-actions">
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowGuide(true)}
                aria-label="게임 방법"
                title="게임 방법"
              >
                <HelpCircle size={19} />
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  soundEngine.unlock();
                  setSettings((s) => ({ ...s, muted: !s.muted }));
                }}
                aria-label="음소거 전환"
                title="사운드 ON/OFF"
              >
                {settings.muted ? <VolumeX size={19} /> : <Volume2 size={19} />}
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowSettings(true)}
                aria-label="설정"
                title="설정"
              >
                <Settings size={19} />
              </button>
            </div>
          </header>

          <div className="title-hero-grid">
            <section className="title-brand-col">
              <div className="title-sticker-row">
                <span className="sticker-tag st-cyan">TOUHOU × BALATRO</span>
                <span className="sticker-tag st-lime">탄막 포커 로그라이크</span>
              </div>

              <h1 className="anime-logo">
                <span className="logo-main">동방패담록</span>
                <span className="logo-bang">!</span>
              </h1>
              <p className="logo-sub">~ GENSOKYO ANTE · 紅魔の逆転札 ~</p>

              <p className="title-lead">
                날아드는 <strong>탄막 카드</strong>를 패에 안고 <strong>GRAZE</strong>를 쌓아라!
                <br />
                <strong>노봄(No-Bomb)</strong>으로 보스의 스펠카드를 취득하는 초상쾌 덱빌딩 포커.
              </p>

              {/* Character Picker */}
              <div className="char-picker">
                <div className="char-picker-label">기체 & 샷 타입 선택</div>
                <div className="char-cards-row">
                  {CHAR_ORDER.map((cid) => {
                    const ch = CHARACTERS[cid];
                    const active = selectedChar === cid;
                    return (
                      <button
                        key={cid}
                        type="button"
                        className={`char-select-card ${active ? 'is-active' : ''}`}
                        style={{ '--char-accent': ch.accent } as React.CSSProperties}
                        onClick={() => {
                          soundEngine.unlock();
                          soundEngine.sfxSelect(CHAR_ORDER.indexOf(cid) + 1);
                          setSelectedChar(cid);
                        }}
                      >
                        <div className="char-thumb-wrap">
                          <img
                            src={ch.portrait}
                            alt={ch.nameKo}
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).src = './assets/card-back.webp';
                            }}
                          />
                        </div>
                        <div className="char-meta">
                          <strong>{ch.nameKo.split(' ')[1]}</strong>
                          <span>{ch.shotTypeKo.split('·')[0]}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
                <div className="char-perk-box">
                  <div className="char-perk-top">
                    <strong>{CHARACTERS[selectedChar].nameKo}</strong>
                    <span className="char-stats-inline">
                      핸드 {CHARACTERS[selectedChar].hands} · 회피 {CHARACTERS[selectedChar].discards}{' '}
                      · 봄 {CHARACTERS[selectedChar].bombs} · ¥{CHARACTERS[selectedChar].money}
                    </span>
                  </div>
                  <p>
                    <em style={{ color: CHARACTERS[selectedChar].accent }}>
                      [{CHARACTERS[selectedChar].perkTitle}]
                    </em>{' '}
                    {CHARACTERS[selectedChar].perkDesc}
                  </p>
                </div>
              </div>

              <div className="title-cta-row">
                <button
                  type="button"
                  className="pop-btn pop-btn-primary pop-btn-xl"
                  onClick={() => handleStartNewRun(selectedChar)}
                >
                  <Play size={22} fill="currentColor" />
                  <span>이변 해결 출격!</span>
                </button>
                {hasSaved && (
                  <button
                    type="button"
                    className="pop-btn pop-btn-cyan pop-btn-xl"
                    onClick={handleContinueRun}
                  >
                    <RotateCcw size={20} />
                    <span>이어하기</span>
                  </button>
                )}
              </div>
            </section>

            <section className="title-visual-col" aria-hidden="true">
              <div className="hero-card-showcase">
                <img
                  src="./assets/card-back.webp"
                  alt=""
                  className="showcase-back-card left"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.opacity = '0';
                  }}
                />
                <div
                  className="hero-portrait-frame"
                  style={{ '--char-accent': CHARACTERS[selectedChar].accent } as React.CSSProperties}
                >
                  <img
                    key={selectedChar}
                    src={CHARACTERS[selectedChar].portrait}
                    alt={CHARACTERS[selectedChar].nameKo}
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = './assets/card-back.webp';
                    }}
                  />
                  <div className="hero-portrait-badge">
                    {CHARACTERS[selectedChar].spellCardKo}
                  </div>
                </div>
                <img
                  src="./assets/boss-remilia.webp"
                  alt=""
                  className="showcase-back-card right"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.opacity = '0';
                  }}
                />
              </div>
            </section>
          </div>
        </main>
      )}

      {/* ==================== BLIND SELECT SCREEN ==================== */}
      {run && run.screen === 'blind_select' && (
        <main className="stage-select-screen">
          <div className="subscreen-header">
            <div className="subscreen-title-group">
              <span className="sticker-tag st-red">
                {run.stage <= 3 ? `STAGE ${run.stage} / 3` : `EXTRA STAGE ${run.stage - 3}`}
              </span>
              <h2>
                {run.stage === 1
                  ? '어둠의 호수'
                  : run.stage === 2
                    ? '안개의 호수'
                    : run.stage === 3
                      ? '홍마관 대홀'
                      : '환상향 엑스트라'}
              </h2>
            </div>
            <div className="subscreen-status">
              <span className="stat-pill pill-gold">¥{run.money}</span>
              <span className="stat-pill pill-red">봄 {run.bombs}</span>
              <button type="button" className="icon-btn" onClick={() => setShowHands(true)} title="족보">
                <BookOpen size={18} />
              </button>
              <button type="button" className="icon-btn" onClick={() => setShowDeck(true)} title="덱">
                <Layers size={18} />
              </button>
              <button type="button" className="icon-btn" onClick={() => setShowSettings(true)} title="설정">
                <Settings size={18} />
              </button>
            </div>
          </div>

          {renderJokerAndConsumableBar(true)}

          <div className="blinds-grid">
            {run.blinds.map((b) => {
              const isCurrent = b.phase === run.phase;
              const isDone = b.phase < run.phase;
              const isBoss = b.kind === 'boss';
              return (
                <article
                  key={b.id}
                  className={[
                    'blind-card',
                    isBoss ? 'is-boss' : '',
                    isCurrent ? 'is-current' : '',
                    isDone ? 'is-done' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  <div className="blind-card-head">
                    <span className={`blind-kind-tag kind-${b.kind}`}>{b.nameKo}</span>
                    {isDone && <span className="cleared-stamp">CLEAR!</span>}
                    {isCurrent && <span className="next-stamp">NEXT ▶</span>}
                  </div>

                  {b.portrait ? (
                    <div className="blind-portrait">
                      <img
                        src={b.portrait}
                        alt={b.enemyName}
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).style.display = 'none';
                        }}
                      />
                    </div>
                  ) : (
                    <div className="blind-emblem-placeholder">
                      <span>{b.stage === 1 ? '✦' : b.stage === 2 ? '❄' : '♦'}</span>
                    </div>
                  )}

                  <h3 className="blind-enemy">{b.enemyName}</h3>
                  {b.spellName && <div className="blind-spell-name">{b.spellName}</div>}

                  <div className="blind-target-box">
                    <span>목표 점수</span>
                    <strong>{b.targetScore.toLocaleString()}</strong>
                  </div>

                  <div className="blind-meta-row">
                    <span>보상 ¥{b.reward}</span>
                    <span>
                      탄막 {b.danmakuPerTurn > 0 ? `매 턴 +${b.danmakuPerTurn}` : '없음 (연습)'}
                    </span>
                  </div>

                  {b.spellDesc && <p className="blind-desc">{b.spellDesc}</p>}

                  {isBoss && (
                    <div className="nobomb-preview-badge">
                      <Award size={14} /> 노봄 취득 시 +¥{b.spellBonusReward} & 무료 팩!
                    </div>
                  )}

                  {isCurrent && (
                    <div className="blind-card-actions">
                      <button
                        type="button"
                        className={`pop-btn full-w ${isBoss ? 'pop-btn-primary' : 'pop-btn-cyan'}`}
                        onClick={handleEnterBlind}
                      >
                        <Play size={18} fill="currentColor" />
                        <span>{isBoss ? '스펠카드 도전!' : '출격하기'}</span>
                      </button>

                      {!isBoss && b.skipTag && (
                        <button
                          type="button"
                          className="skip-tag-btn"
                          style={{ '--tag-color': b.skipTag.color } as React.CSSProperties}
                          onClick={handleSkipBlind}
                        >
                          <span className="skip-kicker">고속 돌파 (SKIP)</span>
                          <strong>
                            {b.skipTag.nameKo} · {b.skipTag.description}
                          </strong>
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </main>
      )}

      {/* ==================== PLAYING SCREEN (DUAL DESKTOP + MOBILE 100dvh) ==================== */}
      {run && run.screen === 'playing' && (
        <main className="play-layout">
          {/* Desktop Left Sidebar / Mobile Top Compact HUD */}
          <aside className="hud-sidebar">
            <div className="hud-stage-banner">
              <div className="hud-stage-top">
                <span className={`blind-kind-tag kind-${run.currentBlind.kind}`}>
                  {run.currentBlind.nameKo}
                </span>
                <div className="hud-mini-icons">
                  <button type="button" className="icon-btn icon-btn-sm" onClick={() => setShowGuide(true)} title="가이드">
                    <HelpCircle size={15} />
                  </button>
                  <button type="button" className="icon-btn icon-btn-sm" onClick={() => setShowHands(true)} title="족보">
                    <BookOpen size={15} />
                  </button>
                  <button type="button" className="icon-btn icon-btn-sm" onClick={() => setShowDeck(true)} title="덱">
                    <Layers size={15} />
                  </button>
                  <button type="button" className="icon-btn icon-btn-sm" onClick={() => setShowSettings(true)} title="설정">
                    <Settings size={15} />
                  </button>
                </div>
              </div>
              <div className="hud-enemy-line">
                <strong>{run.currentBlind.enemyName}</strong>
                {run.currentBlind.spellName && <span>{run.currentBlind.spellName}</span>}
              </div>
              {run.currentBlind.gimmick === 'meiling_rotate' && run.meilingBlockedSuit && !run.bossDisabledThisTurn && (
                <div className="gimmick-alert">
                  약화 속성: <strong>{SUIT_META[run.meilingBlockedSuit].symbol} {SUIT_META[run.meilingBlockedSuit].nameKo}</strong>
                </div>
              )}
              {run.bossDisabledThisTurn && (
                <div className="gimmick-alert is-cleared">✦ 봄 효과: 이번 턴 보스 기믹 무효!</div>
              )}
            </div>

            {/* Score & Target Box */}
            <div className="hud-score-box" ref={scoreAnchorRef}>
              <div className="score-row">
                <span className="score-label">목표 점수</span>
                <span className="score-target">{run.currentBlind.targetScore.toLocaleString()}</span>
              </div>
              <div className="score-bar-track">
                <div
                  className={`score-bar-fill ${progressPct >= 100 ? 'is-full' : ''}`}
                  style={{ width: `${progressPct}%` }}
                />
                <span className="score-bar-pct">{progressPct}%</span>
              </div>
              <div className="score-current-row">
                <span>누적 점수</span>
                <strong className={progressPct >= 100 ? 'text-gold' : ''}>
                  {run.roundScore.toLocaleString()}
                </strong>
              </div>
            </div>

            {/* Iconic Balatro-style Chips × Mult Box */}
            <div className={`hud-math-box ${isScoring ? 'is-scoring' : ''}`}>
              <div className="math-hand-name">
                {liveHandBanner ? (
                  <>
                    <strong>{liveHandBanner.title}</strong>
                    {liveHandBanner.score !== undefined ? (
                      <span className="math-final-pop">+{liveHandBanner.score.toLocaleString()}!</span>
                    ) : (
                      <span>{liveHandBanner.sub}</span>
                    )}
                  </>
                ) : liveEval ? (
                  anySelectedFaceDown ? (
                    <>
                      <strong>??? (어둠 카드 포함)</strong>
                      <span>출격 시 정체 공개</span>
                    </>
                  ) : (
                    <>
                      <strong>
                        {HAND_DEFINITIONS[liveEval.handType].nameKo}{' '}
                        <em>Lv.{liveEval.level}</em>
                      </strong>
                      <span>{HAND_DEFINITIONS[liveEval.handType].danmakuName}</span>
                    </>
                  )
                ) : (
                  <>
                    <strong className="muted">카드를 선택하세요</strong>
                    <span>1~5장 · 드래그 다중 선택 지원</span>
                  </>
                )}
              </div>
              <div className="math-equation">
                <div className="eq-box eq-chips">
                  <small>점</small>
                  <span>{anySelectedFaceDown && !isScoring ? '?' : displayedChips}</span>
                </div>
                <div className="eq-times">×</div>
                <div className="eq-box eq-mult">
                  <small>배율</small>
                  <span>{anySelectedFaceDown && !isScoring ? '?' : displayedMult}</span>
                </div>
              </div>
            </div>

            {/* Touhou Signature: Graze & Counters */}
            <div className="hud-counters-grid">
              <div className="counter-tile tile-blue">
                <small>핸드</small>
                <strong>{run.handsLeft}</strong>
              </div>
              <div className="counter-tile tile-red">
                <small>회피</small>
                <strong>{run.discardsLeft}</strong>
              </div>
              <div className="counter-tile tile-cyan" ref={grazeAnchorRef}>
                <small>GRAZE</small>
                <strong>{displayedGraze}</strong>
                {displayedGraze > 0 && <em className="graze-sub">+{displayedGraze * 2}배율</em>}
              </div>
              <div className="counter-tile tile-gold">
                <small>소지금</small>
                <strong>¥{run.money}</strong>
              </div>
            </div>

            {/* Bomb & Shards + No-Bomb Seal */}
            <div className="hud-bomb-panel">
              <div className="bomb-info-row">
                <div>
                  <span className="bomb-label">봄 (영격)</span>
                  <div className="bomb-stars">
                    {Array.from({ length: Math.max(3, run.bombs) }).map((_, i) => (
                      <span key={i} className={`bomb-star ${i < run.bombs ? 'filled' : ''}`}>
                        ★
                      </span>
                    ))}
                  </div>
                </div>
                <div className="shard-meter" title="그레이즈 6당 봄 조각 +1 (3조각 = 봄 +1)">
                  <small>조각 {run.bombShards}/3</small>
                  <div className="shard-dots">
                    {[0, 1, 2].map((i) => (
                      <i key={i} className={i < run.bombShards ? 'on' : ''} />
                    ))}
                  </div>
                </div>
              </div>
              {run.currentBlind.kind === 'boss' && (
                <div className={`nobomb-seal ${run.bombUsedThisBlind ? 'is-broken' : ''}`}>
                  <Award size={14} />
                  <span>
                    {run.bombUsedThisBlind
                      ? '노봄 보너스 해제됨'
                      : `노봄 취득 +¥${run.currentBlind.spellBonusReward} & 팩`}
                  </span>
                </div>
              )}
            </div>

            {/* Desktop Utility Buttons */}
            <div className="hud-desktop-footer">
              <button type="button" className="pop-btn pop-btn-ghost pop-btn-sm" onClick={() => setShowHands(true)}>
                <BookOpen size={15} /> 족보 정보
              </button>
              <button type="button" className="pop-btn pop-btn-ghost pop-btn-sm" onClick={() => setShowDeck(true)}>
                <Layers size={15} /> 덱 ({run.drawPile.length}/{run.fullDeck.length})
              </button>
            </div>
          </aside>

          {/* Main Arena Column */}
          <section className="arena-main">
            {/* Top Loadout Strip: Ability Cards (5) + Consumables (2) */}
            {renderJokerAndConsumableBar(false)}

            {/* Center Danmaku Boss & Scoring Stage */}
            <div className="battle-stage">
              {/* Compact Boss Eyecatch Target */}
              <div
                ref={bossAnchorRef}
                className={`boss-target-badge ${bossHitShake ? 'is-hit' : ''} kind-${run.currentBlind.kind}`}
              >
                <div className="boss-avatar-ring">
                  {run.currentBlind.portrait ? (
                    <img
                      src={run.currentBlind.portrait}
                      alt={run.currentBlind.enemyName}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src = './assets/card-back.webp';
                      }}
                    />
                  ) : (
                    <div className="boss-avatar-glyph">
                      {run.stage === 1 ? '✦' : run.stage === 2 ? '❄' : '♦'}
                    </div>
                  )}
                </div>
                <div className="boss-badge-copy">
                  <div className="boss-badge-top">
                    <strong>{run.currentBlind.enemyName}</strong>
                    {run.currentBlind.kind === 'boss' && !run.bombUsedThisBlind && (
                      <span className="mini-seal">NO-BOMB</span>
                    )}
                  </div>
                  <span className="boss-badge-spell">
                    {run.currentBlind.spellName ??
                      (run.currentBlind.danmakuPerTurn > 0
                        ? `매 턴 탄막 +${run.currentBlind.danmakuPerTurn} · 패에 안고 GRAZE!`
                        : '자유 족보 연습 구간')}
                  </span>
                </div>
              </div>

              {/* Played Scoring Zone */}
              <div className="played-zone">
                {run.playedCards.length > 0 ? (
                  <div className="played-cards-row">
                    {run.playedCards.map((c) => (
                      <PlayingCardView
                        key={c.id}
                        card={c}
                        popBadge={cardPops[c.id] ?? null}
                        activePulse={pulsingCardId === c.id}
                        registerEl={registerCardEl}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="played-zone-hint">
                    {run.selectedIds.length > 0 ? (
                      <span className="hint-active">
                        <Sparkles size={15} />
                        {Object.values(previewTags).filter((t) => t === 'graze').length > 0 && (
                          <em className="hint-cyan">
                            GRAZE +{Object.values(previewTags).filter((t) => t === 'graze').length * (run.characterId === 'marisa' ? 2 : 1)} 예정
                          </em>
                        )}
                        {Object.values(previewTags).filter((t) => t === 'hit').length > 0 && (
                          <em className="hint-danger">
                            피탄 {Object.values(previewTags).filter((t) => t === 'hit').length}장 주의!
                          </em>
                        )}
                        {Object.values(previewTags).every((t) => t !== 'graze' && t !== 'hit') &&
                          '출격 버튼을 눌러 탄막을 발사하세요!'}
                      </span>
                    ) : (
                      <span className="hint-idle">
                        {run.hand.some((c) => c.danmaku)
                          ? '붉은 링 카드를 패에 남기면 GRAZE · 버리면 안전 회피!'
                          : '포커 족보(1~5장)를 선택해 보스 결계를 격파하세요'}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Player Hand + Tactile Action Bar */}
            <div className="hand-and-controls">
              <div
                className="hand-rail"
                onPointerMove={handleHandTouchMove}
                role="group"
                aria-label="플레이어 패"
              >
                {run.hand.map((card, idx) => {
                  const mid = (run.hand.length - 1) / 2;
                  const offset = idx - mid;
                  const fanAngle = offset * (run.hand.length > 6 ? 1.85 : 2.4);
                  const fanOffsetY = Math.abs(offset) * Math.abs(offset) * 1.4;
                  const isSel = run.selectedIds.includes(card.id);
                  return (
                    <PlayingCardView
                      key={card.id}
                      card={card}
                      selected={isSel}
                      previewTag={previewTags[card.id] ?? 'none'}
                      popBadge={cardPops[card.id] ?? null}
                      activePulse={pulsingCardId === card.id}
                      fanAngle={fanAngle}
                      fanOffsetY={fanOffsetY}
                      style={{ zIndex: isSel ? 20 + idx : idx + 1 }}
                      registerEl={registerCardEl}
                      onPointerDown={(e) => {
                        if (isScoring || card.frozen || e.button !== 0) return;
                        const mode = isSel ? 'deselect' : 'select';
                        swipeStateRef.current = {
                          active: true,
                          mode,
                          visited: new Set([card.id]),
                        };
                        toggleCardSelection(card, mode);
                      }}
                    />
                  );
                })}
              </div>

              <div className="action-bar">
                <button
                  type="button"
                  className="pop-btn pop-btn-primary btn-play"
                  disabled={isScoring || run.selectedIds.length === 0 || run.handsLeft <= 0}
                  onClick={() => void handlePlayHand()}
                >
                  <Flame size={19} />
                  <span>출격 ({run.selectedIds.length}/5)</span>
                </button>

                <button
                  type="button"
                  className="pop-btn pop-btn-ghost btn-sort"
                  disabled={isScoring}
                  onClick={handleToggleSort}
                  title="정렬 전환 (S)"
                >
                  <RefreshCw size={15} />
                  <span>{run.sortMode === 'rank' ? '숫자순' : '문양순'}</span>
                </button>

                <button
                  type="button"
                  className="pop-btn pop-btn-danger btn-discard"
                  disabled={isScoring || run.selectedIds.length === 0 || run.discardsLeft <= 0}
                  onClick={handleDiscard}
                >
                  <span>회피 ({run.discardsLeft})</span>
                </button>

                <button
                  type="button"
                  className="pop-btn pop-btn-gold btn-bomb"
                  disabled={isScoring || run.bombs <= 0}
                  onClick={() => handleUseBomb(false)}
                  title="봄(영격) 발동 (X)"
                >
                  <Zap size={17} fill="currentColor" />
                  <span>봄 {run.bombs}</span>
                </button>
              </div>
            </div>
          </section>

          {/* Border Bomb (결사봄) Dramatic Rescue Modal */}
          {run.borderBombPrompt && (
            <div className="modal-backdrop border-bomb-backdrop">
              <div className="modal-panel border-bomb-panel">
                <div className="border-alert-badge">
                  <ShieldAlert size={20} /> 피탄 직전!!
                </div>
                <h3>결사봄 발동 기회!</h3>
                <p>
                  목표까지{' '}
                  <strong>
                    {(run.currentBlind.targetScore - run.roundScore).toLocaleString()}점
                  </strong>{' '}
                  남았습니다!
                  <br />
                  <strong>봄 1개</strong>를 소모해 <strong>추가 핸드 +1 · 탄막 일소 · 결계 10% 직격</strong>으로 기사회생할까요?
                </p>
                <div className="border-bomb-actions">
                  <button
                    type="button"
                    className="pop-btn pop-btn-gold pop-btn-xl full-w"
                    onClick={() => handleUseBomb(true)}
                  >
                    <Zap size={20} fill="currentColor" /> 결사봄 발동! (남은 봄: {run.bombs})
                  </button>
                  <button
                    type="button"
                    className="pop-btn pop-btn-ghost full-w"
                    onClick={() => {
                      clearSavedRun();
                      setRun({ ...run, borderBombPrompt: false, screen: 'gameover' });
                    }}
                  >
                    그대로 포기하기
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>
      )}

      {/* ==================== ROUND CLEAR BREAKDOWN ==================== */}
      {run && run.screen === 'round_clear' && run.lastSummary && (
        <main className="center-screen">
          <div className="summary-card">
            <div className="summary-head">
              <span className="sticker-tag st-lime">
                {run.lastSummary.overkill ? 'OVERKILL CLEAR!!' : 'STAGE CLEAR!'}
              </span>
              <h2>{run.lastSummary.blind.enemyName} 격파!</h2>
              <p className="summary-score-line">
                {run.lastSummary.scoreAchieved.toLocaleString()} /{' '}
                {run.lastSummary.targetScore.toLocaleString()} 점
              </p>
            </div>

            {run.lastSummary.spellCardCaptured && (
              <div className="spell-capture-banner">
                <Award size={22} />
                <div>
                  <strong>GET SPELL CARD BONUS!</strong>
                  <span>노봄 완전 취득 — 보너스 ¥{run.lastSummary.spellCardBonus} & 무료 어빌리티 팩!</span>
                </div>
              </div>
            )}

            <div className="reward-rows">
              <div className="reward-row">
                <span>기본 격파 보상</span>
                <strong>+¥{run.lastSummary.baseReward}</strong>
              </div>
              <div className="reward-row">
                <span>남은 핸드 보너스 ({run.handsLeft} × ¥1)</span>
                <strong>+¥{run.lastSummary.handsLeftBonus}</strong>
              </div>
              <div className="reward-row">
                <span>향림당 이자 (보유 ¥5당 +¥1)</span>
                <strong>+¥{run.lastSummary.interestBonus}</strong>
              </div>
              <div className="reward-row">
                <span>그레이즈 정산 ({run.lastSummary.grazeCount}회)</span>
                <strong>+¥{run.lastSummary.grazeBonus}</strong>
              </div>
              {run.lastSummary.spellCardBonus > 0 && (
                <div className="reward-row is-gold">
                  <span>★ 노봄 스펠 취득 보너스</span>
                  <strong>+¥{run.lastSummary.spellCardBonus}</strong>
                </div>
              )}
              {run.lastSummary.bombShardEarned > 0 && (
                <div className="reward-row is-cyan">
                  <span>✦ 봄 조각 획득 (현재 {run.bombShards}/3 · 봄 {run.bombs})</span>
                  <strong>+{run.lastSummary.bombShardEarned} 조각</strong>
                </div>
              )}
              <div className="reward-total">
                <span>총 획득</span>
                <strong>+¥{run.lastSummary.totalEarned}</strong>
              </div>
            </div>

            <button
              type="button"
              className="pop-btn pop-btn-gold pop-btn-xl full-w"
              onClick={handleProceedFromClear}
            >
              {run.stage === 3 && run.phase === 2 && !run.endless ? (
                <>
                  <Trophy size={20} /> 이변 해결 결과 보기!
                </>
              ) : run.lastSummary.freePackPending ? (
                <>
                  <Sparkles size={20} /> 무료 스펠 보너스 팩 열기!
                </>
              ) : (
                <>
                  <Store size={20} /> 향림당(상점)으로 이동 <ArrowRight size={18} />
                </>
              )}
            </button>
          </div>
        </main>
      )}

      {/* ==================== SHOP: KOURINDOU ==================== */}
      {run && run.screen === 'shop' && (
        <main className="shop-screen">
          <div className="subscreen-header">
            <div className="subscreen-title-group">
              <span className="sticker-tag st-orange">KOURINDOU SHOP</span>
              <h2>고미술점 · 향림당</h2>
            </div>
            <div className="subscreen-status">
              <span className="stat-pill pill-gold">¥{run.money}</span>
              <span className="stat-pill pill-red">봄 {run.bombs}</span>
              <button type="button" className="icon-btn" onClick={() => setShowHands(true)} title="족보">
                <BookOpen size={18} />
              </button>
              <button type="button" className="icon-btn" onClick={() => setShowDeck(true)} title="덱">
                <Layers size={18} />
              </button>
              <button type="button" className="icon-btn" onClick={() => setShowSettings(true)} title="설정">
                <Settings size={18} />
              </button>
            </div>
          </div>

          {renderJokerAndConsumableBar(true)}

          <div className="shop-keeper-banner">
            <img
              src="./assets/shop-rinnosuke.webp"
              alt="모리치카 린노스케"
              className="keeper-avatar"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
            <div className="keeper-bubble">
              <span className="keeper-name">모리치카 린노스케</span>
              <p>“{run.shopDialogue}”</p>
            </div>
            <div className="shop-header-btns">
              <button
                type="button"
                className="pop-btn pop-btn-cyan"
                disabled={run.freeRerolls === 0 && run.money < run.rerollCost}
                onClick={handleRerollShop}
              >
                <RefreshCw size={16} />
                <span>{run.freeRerolls > 0 ? `무료 리롤 (${run.freeRerolls})` : `리롤 ¥${run.rerollCost}`}</span>
              </button>
              <button
                type="button"
                className="pop-btn pop-btn-primary"
                onClick={() => {
                  soundEngine.sfxPlay();
                  setRun(advanceAfterShop(run));
                }}
              >
                <span>다음 스테이지</span>
                <ArrowRight size={17} />
              </button>
            </div>
          </div>

          <div className="shop-shelves">
            <section className="shop-shelf">
              <h3>오늘의 진열품</h3>
              <div className="shop-items-grid">
                {run.shopItems.map((item) => {
                  if (item.sold) {
                    return (
                      <div key={item.uid} className="shop-sold-card">
                        <span>SOLD OUT</span>
                      </div>
                    );
                  }
                  const canAfford = run.money >= item.cost;
                  if (item.type === 'joker') {
                    const def = JOKERS_BY_ID[item.defId];
                    if (!def) return null;
                    return (
                      <div key={item.uid} className="shop-card-box">
                        <JokerCardView
                          defId={item.defId}
                          edition={item.edition}
                          price={item.cost}
                          onClick={() => handleBuyShopItem(item)}
                        />
                        <div className="shop-item-desc">
                          <span className="pill-badge" style={{ background: RARITY_META[def.rarity].color }}>
                            {RARITY_META[def.rarity].label}
                          </span>
                          {item.edition !== 'none' && (
                            <span className="pill-badge" style={{ background: EDITION_META[item.edition].color }}>
                              {EDITION_META[item.edition].label.split('(')[0]}
                            </span>
                          )}
                          <p>{def.shortRule}</p>
                        </div>
                        <button
                          type="button"
                          className={`pop-btn pop-btn-sm full-w ${canAfford ? 'pop-btn-gold' : 'pop-btn-ghost'}`}
                          disabled={!canAfford}
                          onClick={() => handleBuyShopItem(item)}
                        >
                          {item.cost === 0 ? '무료 영입!' : `영입 ¥${item.cost}`}
                        </button>
                      </div>
                    );
                  }
                  const cdef = CONSUMABLES_BY_ID[item.defId];
                  if (!cdef) return null;
                  return (
                    <div key={item.uid} className="shop-card-box shop-cons-box">
                      <div className="shop-cons-art" style={{ '--cons-color': cdef.color } as React.CSSProperties}>
                        <span className="shop-cons-kind">
                          {cdef.kind === 'talisman' ? '음양부' : '교본'}
                        </span>
                        <div className="shop-cons-glyph">{cdef.icon}</div>
                        <strong>{cdef.nameKo}</strong>
                        <small>{cdef.subtitleKo}</small>
                      </div>
                      <p className="shop-cons-desc">{cdef.description}</p>
                      <button
                        type="button"
                        className={`pop-btn pop-btn-sm full-w ${canAfford ? 'pop-btn-cyan' : 'pop-btn-ghost'}`}
                        disabled={!canAfford}
                        onClick={() => handleBuyShopItem(item)}
                      >
                        {cdef.kind === 'grimoire' ? `즉시 습득 ¥${item.cost}` : `구매 ¥${item.cost}`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="shop-shelf shelf-packs">
              <h3>부스터 팩</h3>
              <div className="shop-packs-grid">
                {run.shopPacks.length === 0 ? (
                  <div className="shop-sold-card full-h">
                    <span>이번 팩 모두 개봉 완료!</span>
                  </div>
                ) : (
                  run.shopPacks.map((pk) => {
                    const canAfford = run.money >= pk.cost;
                    return (
                      <div key={pk.uid} className="pack-card-box">
                        <div className="pack-img-wrap" onClick={() => canAfford && handleBuyPack(pk)}>
                          <img
                            src={pk.image}
                            alt={pk.nameKo}
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).src = './assets/card-back.webp';
                            }}
                          />
                          <span className="joker-price-tag">¥{pk.cost}</span>
                        </div>
                        <strong>{pk.nameKo}</strong>
                        <small>{pk.subtitleKo}</small>
                        <button
                          type="button"
                          className={`pop-btn pop-btn-sm full-w ${canAfford ? 'pop-btn-primary' : 'pop-btn-ghost'}`}
                          disabled={!canAfford}
                          onClick={() => handleBuyPack(pk)}
                        >
                          개봉 ¥{pk.cost}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          </div>
        </main>
      )}

      {/* ==================== PACK OPEN SCREEN ==================== */}
      {run && run.screen === 'pack_open' && run.packOpen && (
        <main className="center-screen pack-open-screen">
          <div className="pack-open-wrap">
            {renderJokerAndConsumableBar(true)}
            <div className="pack-open-head">
              <span className="sticker-tag st-lime">
                {run.packOpen.fromSpellBonus ? 'NO-BOMB SPELL BONUS!' : 'BOOSTER PACK'}
              </span>
              <h2>{run.packOpen.pack.nameKo}</h2>
              <p>마음에 드는 카드 1장을 선택하세요!</p>
            </div>

            <div className="pack-choices-row">
              {run.packOpen.choices.map((ch) => {
                if (ch.type === 'joker') {
                  const def = JOKERS_BY_ID[ch.defId];
                  if (!def) return null;
                  return (
                    <div key={ch.uid} className="pack-choice-col">
                      <JokerCardView
                        defId={ch.defId}
                        edition={ch.edition}
                        onClick={() => handlePickPackChoice(ch.uid)}
                      />
                      <div className="pack-choice-info">
                        <strong>{def.nameKo}</strong>
                        <p>{def.description}</p>
                      </div>
                      <button
                        type="button"
                        className="pop-btn pop-btn-primary full-w"
                        onClick={() => handlePickPackChoice(ch.uid)}
                      >
                        선택하기
                      </button>
                    </div>
                  );
                }
                const cdef = CONSUMABLES_BY_ID[ch.defId];
                if (!cdef) return null;
                return (
                  <div key={ch.uid} className="pack-choice-col">
                    <div
                      className="shop-cons-art is-large"
                      style={{ '--cons-color': cdef.color } as React.CSSProperties}
                      onClick={() => handlePickPackChoice(ch.uid)}
                    >
                      <span className="shop-cons-kind">
                        {cdef.kind === 'talisman' ? '음양부' : '탄막 교본'}
                      </span>
                      <div className="shop-cons-glyph">{cdef.icon}</div>
                      <strong>{cdef.nameKo}</strong>
                      <small>{cdef.subtitleKo}</small>
                    </div>
                    <div className="pack-choice-info">
                      <p>{cdef.description}</p>
                    </div>
                    <button
                      type="button"
                      className="pop-btn pop-btn-cyan full-w"
                      onClick={() => handlePickPackChoice(ch.uid)}
                    >
                      {cdef.kind === 'grimoire' ? '즉시 습득!' : '획득하기'}
                    </button>
                  </div>
                );
              })}
            </div>

            <button type="button" className="pop-btn pop-btn-ghost" onClick={handleSkipPack}>
              건너뛰기 (SKIP)
            </button>
          </div>
        </main>
      )}

      {/* ==================== VICTORY / GAME OVER ==================== */}
      {run && (run.screen === 'victory' || run.screen === 'gameover') && (
        <main className="center-screen">
          <div className={`summary-card result-card is-${run.screen}`}>
            <div className="summary-head">
              <span className={`sticker-tag ${run.screen === 'victory' ? 'st-lime' : 'st-red'}`}>
                {run.screen === 'victory' ? 'INCIDENT RESOLVED!!' : 'PI-CHUUN... GAME OVER'}
              </span>
              <h2>{run.screen === 'victory' ? '홍무 이변 해결!' : '결계가 무너졌습니다'}</h2>
              <p className="summary-score-line">
                {run.screen === 'victory'
                  ? '레밀리아 스칼렛을 격파하고 환상향에 평화를 되찾았습니다!'
                  : `${run.currentBlind.nameKo} · ${run.currentBlind.enemyName} 앞에서 패배`}
              </p>
            </div>

            <div className="result-stats-grid">
              <div>
                <small>최고 단발 점수</small>
                <strong>{run.stats.bestHandScore.toLocaleString()}</strong>
                <span>{run.stats.bestHandName}</span>
              </div>
              <div>
                <small>총 그레이즈</small>
                <strong>{run.stats.totalGraze}회</strong>
                <span>피탄 {run.stats.totalHits}회</span>
              </div>
              <div>
                <small>스펠 취득 (노봄)</small>
                <strong>{run.stats.spellsCaptured}개</strong>
                <span>봄 사용 {run.stats.bombsUsed}회</span>
              </div>
              <div>
                <small>돌파 페이즈</small>
                <strong>{run.stats.blindsCleared}</strong>
                <span>플레이 핸드 {run.stats.handsPlayed}</span>
              </div>
            </div>

            <div className="result-actions">
              {run.screen === 'victory' && (
                <button
                  type="button"
                  className="pop-btn pop-btn-gold pop-btn-xl full-w"
                  onClick={() => {
                    soundEngine.sfxSpellDeclare();
                    openShop({ ...run, endless: true });
                  }}
                >
                  <Sparkles size={20} /> EXTRA STAGE (무한 모드) 계속 도전!
                </button>
              )}
              <button
                type="button"
                className="pop-btn pop-btn-primary full-w"
                onClick={() => handleStartNewRun(run.characterId)}
              >
                <RotateCcw size={18} /> 같은 기체로 다시 출격
              </button>
              <button
                type="button"
                className="pop-btn pop-btn-ghost full-w"
                onClick={() => {
                  clearSavedRun();
                  setHasSaved(false);
                  setRun(null);
                }}
              >
                타이틀로 돌아가기
              </button>
            </div>
          </div>
        </main>
      )}

      {/* ==================== CUT-IN & MODALS ==================== */}
      <CutInOverlay cutIn={cutIn} onDismiss={() => setCutIn(null)} />

      <HandInfoModal
        open={showHands}
        handLevels={run?.handLevels ?? createNewRun('reimu').handLevels}
        onClose={() => setShowHands(false)}
      />
      <DeckModal
        open={showDeck}
        fullDeck={run?.fullDeck ?? []}
        drawPile={run?.drawPile ?? []}
        onClose={() => setShowDeck(false)}
      />
      <GuideModal open={showGuide} onClose={() => setShowGuide(false)} />
      <SettingsModal
        open={showSettings}
        settings={settings}
        inRun={Boolean(run)}
        onChange={setSettings}
        onQuitToTitle={() => {
          if (run) {
            saveRun(run);
            setHasSaved(true);
          }
          setRun(null);
        }}
        onClose={() => setShowSettings(false)}
      />

      <JokerInspectSheet
        joker={inspectedJoker}
        index={inspectedJokerIdx}
        total={run?.jokers.length ?? 0}
        dynamicHint={inspectedJoker ? getJokerDynamicHint(inspectedJoker, jokerCtx) : ''}
        canModify={!isScoring}
        onMove={(dir) => inspectedJoker && handleMoveJoker(inspectedJoker.uid, dir)}
        onSell={() => inspectedJoker && handleSellJoker(inspectedJoker.uid)}
        onClose={() => setInspectJokerUid(null)}
      />

      <ConsumableInspectSheet
        item={inspectedConsumable}
        canUse={Boolean(
          inspectedConsumable &&
            !isScoring &&
            run &&
            (() => {
              const d = CONSUMABLES_BY_ID[inspectedConsumable.defId];
              if (!d) return false;
              if (d.kind === 'grimoire' || d.id === 'talisman_bomb') return true;
              const min = d.targetCount?.min ?? 1;
              const max = d.targetCount?.max ?? 1;
              return run.screen === 'playing' && run.selectedIds.length >= min && run.selectedIds.length <= max;
            })(),
        )}
        useHint={
          inspectedConsumable && run
            ? (() => {
                const d = CONSUMABLES_BY_ID[inspectedConsumable.defId];
                if (!d || d.kind === 'grimoire' || d.id === 'talisman_bomb') return '즉시 발동 가능!';
                const min = d.targetCount?.min ?? 1;
                const max = d.targetCount?.max ?? 1;
                if (run.screen !== 'playing') return '전투 중 패의 카드를 선택한 뒤 사용할 수 있습니다.';
                return `현재 선택: ${run.selectedIds.length}장 (필요: ${min === max ? `${min}장` : `${min}~${max}장`})`;
              })()
            : ''
        }
        onUse={() => inspectedConsumable && handleUseOwnedConsumable(inspectedConsumable)}
        onSell={() => inspectedConsumable && handleSellOwnedConsumable(inspectedConsumable)}
        onClose={() => setInspectConsumableUid(null)}
      />
    </div>
  );
}
