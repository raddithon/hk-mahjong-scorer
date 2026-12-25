'use client';

import { useMemo, useState, useSyncExternalStore } from 'react';
import { useLang } from './LangProvider';
import { MahjongTile } from './MahjongTile';
import {
  formatMoney,
  getDiscardPayout,
  WIND_ORDER,
  type MatchConfig,
  type Wind,
} from '@/lib/scoring';
import {
  analyzeHkHand,
  DEFAULT_HK_WIN_FLAGS,
  getHkRuleOptionsSnapshot,
  parseHkRuleOptions,
  saveHkRuleOptions,
  subscribeHkRuleOptions,
  type HkMeld,
  type HkMeldType,
  type HkRuleOptions,
  type HkWinFlags,
} from '@/lib/hkAnalyzer';
import {
  FLOWER_TILES,
  getChiTiles,
  HONOR_TILES,
  sortNormalTiles,
  SUIT_GROUPS,
  type FlowerTileId,
  type NormalTileId,
} from '@/lib/hkTiles';

export interface HkFaanCalcResult {
  faan: number;
  rawFaan?: number;
  breakdown: string;
}

interface HkFaanCalcModalProps {
  config: MatchConfig;
  initialPrevailingWind: Wind;
  initialSeatWind: Wind;
  initialSelfDraw?: boolean;
  playerLabel?: string;
  applyMode?: 'apply' | 'handoff';
  onClose: () => void;
  onApply?: (result: HkFaanCalcResult) => void;
}

type InputBrush = 'hand' | HkMeldType | 'flower';

interface QuickChip {
  id: string;
  zh: string;
  en: string;
  faan: number;
  maxCount: number;
  group: 'basic' | 'pattern' | 'limit';
}

const FLOWER_CHIP_IDS = new Set([
  'seat_flower',
  'flower_set',
  'flower_hand',
  'eight_flowers',
]);

const QUICK_CHIPS: readonly QuickChip[] = [
  { id: 'ping_hu', zh: '平糊', en: 'All Seq', faan: 1, maxCount: 1, group: 'basic' },
  { id: 'men_qing', zh: '門前清', en: 'Concealed', faan: 1, maxCount: 1, group: 'basic' },
  { id: 'self_draw', zh: '自摸', en: 'Self-Draw', faan: 1, maxCount: 1, group: 'basic' },
  { id: 'round_wind', zh: '圈風', en: 'Round Wind', faan: 1, maxCount: 1, group: 'basic' },
  { id: 'seat_wind', zh: '門風', en: 'Seat Wind', faan: 1, maxCount: 1, group: 'basic' },
  { id: 'dragon', zh: '三元牌', en: 'Dragon', faan: 1, maxCount: 3, group: 'basic' },
  { id: 'no_flower', zh: '無花', en: 'No Flower', faan: 1, maxCount: 1, group: 'basic' },
  { id: 'seat_flower', zh: '正花', en: 'Seat Flower', faan: 1, maxCount: 2, group: 'basic' },
  { id: 'flower_set', zh: '一台花', en: 'Flower Set', faan: 2, maxCount: 2, group: 'basic' },
  { id: 'flower_hand', zh: '花糊 (7花)', en: 'Flower Hand (7)', faan: 3, maxCount: 1, group: 'basic' },
  { id: 'kong_draw', zh: '槓上開花', en: 'Kong Bloom', faan: 1, maxCount: 1, group: 'basic' },
  { id: 'last_tile', zh: '海底撈月', en: 'Last Tile', faan: 1, maxCount: 1, group: 'basic' },
  { id: 'robbing_kong', zh: '搶槓', en: 'Rob Kong', faan: 1, maxCount: 1, group: 'basic' },
  { id: 'all_pungs', zh: '對對糊', en: 'All Pungs', faan: 3, maxCount: 1, group: 'pattern' },
  { id: 'half_flush', zh: '混一色', en: 'Half Flush', faan: 3, maxCount: 1, group: 'pattern' },
  { id: 'mixed_term', zh: '混幺九(+1)', en: 'Mix Term(+1)', faan: 1, maxCount: 1, group: 'pattern' },
  { id: 'small_dragons', zh: '小三元', en: 'Sm Dragons', faan: 5, maxCount: 1, group: 'pattern' },
  { id: 'small_winds', zh: '小四喜', en: 'Sm Winds', faan: 6, maxCount: 1, group: 'pattern' },
  { id: 'full_flush', zh: '清一色', en: 'Full Flush', faan: 7, maxCount: 1, group: 'pattern' },
  { id: 'big_dragons', zh: '大三元', en: 'Big Dragons', faan: 8, maxCount: 1, group: 'pattern' },
  { id: 'eight_flowers', zh: '八仙過海', en: '8 Flowers', faan: 8, maxCount: 1, group: 'limit' },
  { id: 'kan_kan_hu', zh: '坎坎糊', en: 'KanKanHu', faan: 8, maxCount: 1, group: 'limit' },
  { id: 'all_honors', zh: '字一色', en: 'All Honors', faan: 10, maxCount: 1, group: 'limit' },
  { id: 'all_terminals', zh: '清么九', en: 'All Terms', faan: 10, maxCount: 1, group: 'limit' },
  { id: 'nine_gates', zh: '九子連環', en: 'Nine Gates', faan: 10, maxCount: 1, group: 'limit' },
  { id: 'big_winds', zh: '大四喜', en: 'Big Winds', faan: 13, maxCount: 1, group: 'limit' },
  { id: 'orphans', zh: '十三幺', en: '13 Orphans', faan: 13, maxCount: 1, group: 'limit' },
  { id: 'four_kongs', zh: '十八羅漢', en: '4 Kongs', faan: 13, maxCount: 1, group: 'limit' },
  { id: 'heaven_earth', zh: '天/地糊', en: 'Heaven/Earth', faan: 13, maxCount: 1, group: 'limit' },
];

const MELD_LABEL: Record<HkMeldType, { zh: string; en: string }> = {
  chi: { zh: '上', en: 'Chi' },
  pon: { zh: '碰', en: 'Pon' },
  open_kong: { zh: '明槓', en: 'O.Kong' },
  closed_kong: { zh: '暗槓', en: 'C.Kong' },
};

const STRICT_STANDALONE_IDS = new Set([
  "flower_hand",
  "eight_flowers",
]);

const IMPLICIT_CONCEALED_IDS = new Set([
  "kan_kan_hu",
  "orphans",
  "nine_gates",
  "heaven_earth",
]);

const IMPLICIT_SELF_DRAW_IDS = new Set([
  "kan_kan_hu",
  "heaven_earth",
]);

const MIXED_TERM_BASE_IDS = [
  "all_pungs",
  "kan_kan_hu",
  "big_winds",
  "four_kongs",
] as const;

const CONFLICT_PAIRS: Array<readonly [string, string]> = [
  // Flush
  ["half_flush", "full_flush"],

  // Hand structure
  ["ping_hu", "all_pungs"],
  ["ping_hu", "kan_kan_hu"],
  ["all_pungs", "kan_kan_hu"],

  // Ping Hu (no pungs or kongs)
  ["ping_hu", "round_wind"],
  ["ping_hu", "seat_wind"],
  ["ping_hu", "dragon"],
  ["ping_hu", "small_dragons"],
  ["ping_hu", "big_dragons"],
  ["ping_hu", "small_winds"],
  ["ping_hu", "mixed_term"],
  ["ping_hu", "kong_draw"],

  // Full Flush (no honors)
  ["full_flush", "round_wind"],
  ["full_flush", "seat_wind"],
  ["full_flush", "dragon"],
  ["full_flush", "small_dragons"],
  ["full_flush", "big_dragons"],
  ["full_flush", "small_winds"],
  ["full_flush", "mixed_term"],

  // Dragons (mutually exclusive tiers)
  ["dragon", "small_dragons"],
  ["dragon", "big_dragons"],
  ["small_dragons", "big_dragons"],

  // Winds (Small Four Winds replaces round/seat wind)
  ["small_winds", "round_wind"],
  ["small_winds", "seat_wind"],

  // Meld-slot impossibilities (>4 melds or 2 pairs)
  ["small_winds", "small_dragons"],
  ["small_winds", "big_dragons"],

  // Win conditions
  ["robbing_kong", "self_draw"],
  ["robbing_kong", "kong_draw"],
  ["kan_kan_hu", "robbing_kong"],
  ["heaven_earth", "self_draw"],
  ["heaven_earth", "men_qing"],
  ["heaven_earth", "kong_draw"],
  ["heaven_earth", "robbing_kong"],
  ["heaven_earth", "last_tile"],
  ["heaven_earth", "four_kongs"],

  // All Honors (字一色)
  ["all_honors", "ping_hu"],
  ["all_honors", "all_pungs"],
  ["all_honors", "half_flush"],
  ["all_honors", "full_flush"],
  ["all_honors", "mixed_term"],
  ["all_honors", "all_terminals"],

  // All Terminals (清么九 — max 2 terminals per suit, so no 清一色)
  ["all_terminals", "ping_hu"],
  ["all_terminals", "all_pungs"],
  ["all_terminals", "half_flush"],
  ["all_terminals", "full_flush"],
  ["all_terminals", "mixed_term"],
  ["all_terminals", "round_wind"],
  ["all_terminals", "seat_wind"],
  ["all_terminals", "dragon"],
  ["all_terminals", "small_dragons"],
  ["all_terminals", "big_dragons"],
  ["all_terminals", "small_winds"],
  ["all_terminals", "big_winds"],

  // Big Four Winds (大四喜 — all 4 meld slots are winds)
  ["big_winds", "ping_hu"],
  ["big_winds", "all_pungs"],
  ["big_winds", "full_flush"],
  ["big_winds", "round_wind"],
  ["big_winds", "seat_wind"],
  ["big_winds", "dragon"],
  ["big_winds", "small_dragons"],
  ["big_winds", "big_dragons"],
  ["big_winds", "small_winds"],

  // Four Kongs (十八羅漢)
  ["four_kongs", "ping_hu"],
  ["four_kongs", "all_pungs"],
];

// 十三幺 & 九子連環 only combine with 自摸, 海底撈月, 搶槓, 天/地糊 (+ flowers)
for (const blocked of [
  "ping_hu",
  "men_qing",
  "round_wind",
  "seat_wind",
  "dragon",
  "kong_draw",
  "all_pungs",
  "half_flush",
  "mixed_term",
  "small_dragons",
  "small_winds",
  "full_flush",
  "big_dragons",
  "kan_kan_hu",
  "all_honors",
  "all_terminals",
  "big_winds",
  "four_kongs",
  "nine_gates",
]) {
  CONFLICT_PAIRS.push(["orphans", blocked]);
  if (blocked !== "nine_gates") {
    CONFLICT_PAIRS.push(["nine_gates", blocked]);
  }
}

const CONFLICT_MAP: Record<string, string[]> = {};
for (const [a, b] of CONFLICT_PAIRS) {
  (CONFLICT_MAP[a] ??= []).push(b);
  (CONFLICT_MAP[b] ??= []).push(a);
}

function getChipLabel(chipId: string, isZh: boolean): string {
  const found = QUICK_CHIPS.find((c) => c.id === chipId);
  if (!found) return chipId;
  return isZh ? found.zh : found.en;
}

function hasMixedTermBase(quickCounts: Record<string, number>): boolean {
  return MIXED_TERM_BASE_IDS.some((id) => (quickCounts[id] ?? 0) > 0);
}

function getEffectiveChipMax(
  chip: QuickChip,
  quickCounts: Record<string, number>
): number {
  if (chip.id === "dragon" && (quickCounts.small_winds ?? 0) > 0) {
    return 1;
  }
  if (chip.id === "seat_flower") {
    return Math.max(0, 2 - (quickCounts.flower_set ?? 0));
  }
  if (chip.id === "flower_set") {
    return Math.max(0, 2 - (quickCounts.seat_flower ?? 0));
  }
  return chip.maxCount;
}

function getActiveStrictStandaloneId(
  quickCounts: Record<string, number>,
  options: HkRuleOptions
): string | null {
  for (const id of STRICT_STANDALONE_IDS) {
    if (!isQuickChipEnabled(id, options)) continue;
    if ((quickCounts[id] ?? 0) > 0) return id;
  }
  return null;
}

function getConflictReason(
  chipId: string,
  quickCounts: Record<string, number>,
  options: HkRuleOptions,
  isZh: boolean
): string | null {
  const activeStandalone = getActiveStrictStandaloneId(quickCounts, options);
  if (activeStandalone && activeStandalone !== chipId) {
    return getChipLabel(activeStandalone, isZh);
  }

  const hasNoFlower =
    options.countFlowers &&
    options.countNoFlower &&
    (quickCounts.no_flower ?? 0) > 0;
  if (hasNoFlower && FLOWER_CHIP_IDS.has(chipId)) {
    return getChipLabel("no_flower", isZh);
  }

  if (chipId === "no_flower" && options.countFlowers) {
    const activeFlowerId = Array.from(FLOWER_CHIP_IDS).find(
      (id) => (quickCounts[id] ?? 0) > 0
    );
    if (activeFlowerId) {
      return getChipLabel(activeFlowerId, isZh);
    }
  }

  // Flower instant-win limits stay clickable even with 自摸 pre-selected
  if (STRICT_STANDALONE_IDS.has(chipId)) {
    return null;
  }

  if (chipId === "men_qing") {
    for (const id of IMPLICIT_CONCEALED_IDS) {
      if ((quickCounts[id] ?? 0) > 0) {
        return getChipLabel(id, isZh);
      }
    }
  }

  if (chipId === "self_draw") {
    for (const id of IMPLICIT_SELF_DRAW_IDS) {
      if ((quickCounts[id] ?? 0) > 0) {
        return getChipLabel(id, isZh);
      }
    }
  }

  const conflicts = CONFLICT_MAP[chipId];
  if (conflicts) {
    for (const otherId of conflicts) {
      if ((quickCounts[otherId] ?? 0) <= 0) continue;
      // Allow clicking 十三幺/九子連環/坎坎糊/天/地糊 even when 門前清 or 自摸 is pre-selected
      if (otherId === "men_qing" && IMPLICIT_CONCEALED_IDS.has(chipId)) continue;
      if (otherId === "self_draw" && IMPLICIT_SELF_DRAW_IDS.has(chipId)) continue;
      if (otherId === "robbing_kong" && chipId === "kan_kan_hu") {
        return getChipLabel(otherId, isZh);
      }
      return getChipLabel(otherId, isZh);
    }
  }

  if (chipId === "small_winds" && (quickCounts.dragon ?? 0) >= 2) {
    return `${getChipLabel("dragon", isZh)}×${quickCounts.dragon}`;
  }
  if (chipId === "seat_flower" && (quickCounts.flower_set ?? 0) >= 2) {
    return `${getChipLabel("flower_set", isZh)}×2`;
  }
  if (chipId === "flower_set" && (quickCounts.seat_flower ?? 0) >= 2) {
    return `${getChipLabel("seat_flower", isZh)}×2`;
  }

  return null;
}

function isQuickChipEnabled(chipId: string, options: HkRuleOptions): boolean {
  if (chipId === 'men_qing') return options.countMenQing;
  if (chipId === 'ping_hu') return options.countPingHu;
  if (chipId === 'no_flower') return options.countFlowers && options.countNoFlower;
  if (FLOWER_CHIP_IDS.has(chipId)) return options.countFlowers;
  return true;
}

export function HkFaanCalcModal({
  config,
  initialPrevailingWind,
  initialSeatWind,
  initialSelfDraw = false,
  playerLabel,
  onClose,
  onApply,
  applyMode = 'apply',
}: HkFaanCalcModalProps) {
  const { lang, t } = useLang();
  const isZh = lang === 'zh-HK';

  const rawRuleOptions = useSyncExternalStore(
    subscribeHkRuleOptions,
    getHkRuleOptionsSnapshot,
    () => null
  );
  const options = useMemo(
    () => parseHkRuleOptions(rawRuleOptions),
    [rawRuleOptions]
  );

  const [mode, setMode] = useState<'tiles' | 'quick'>('tiles');
  const [brush, setBrush] = useState<InputBrush>('hand');
  const [prevailingWind, setPrevailingWind] = useState<Wind>(initialPrevailingWind);
  const [seatWind, setSeatWind] = useState<Wind>(initialSeatWind);
  const [handTiles, setHandTiles] = useState<NormalTileId[]>([]);
  const [melds, setMelds] = useState<HkMeld[]>([]);
  const [flowers, setFlowers] = useState<FlowerTileId[]>([]);
  const [meldSeq, setMeldSeq] = useState(0);
  const [flags, setFlags] = useState<HkWinFlags>({
    ...DEFAULT_HK_WIN_FLAGS,
    selfDraw: initialSelfDraw,
  });
  const [showOpts, setShowOpts] = useState(false);

  const [quickCounts, setQuickCounts] = useState<Record<string, number>>(
    (): Record<string, number> => {
      if (initialSelfDraw) return { self_draw: 1 };
      return {};
    }
  );

  const effectiveBrush: InputBrush =
    !options.countFlowers && brush === 'flower' ? 'hand' : brush;

  const usedCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const tile of handTiles) {
      map[tile] = (map[tile] ?? 0) + 1;
    }
    for (const meld of melds) {
      for (const tile of meld.tiles) {
        map[tile] = (map[tile] ?? 0) + 1;
      }
    }
    return map;
  }, [handTiles, melds]);

  const expectedHandCount = (4 - melds.length) * 3 + 2;

  const tileAnalysis = useMemo(
    () =>
      analyzeHkHand({
        handTiles,
        melds,
        flowers,
        prevailingWind,
        seatWind,
        flags,
        options,
        minFaan: config.minFaan,
        maxFaan: config.maxFaan,
      }),
    [
      handTiles,
      melds,
      flowers,
      prevailingWind,
      seatWind,
      flags,
      options,
      config.minFaan,
      config.maxFaan,
    ]
  );

  const quickHasSelfDraw =
    (quickCounts.self_draw ?? 0) > 0 || (quickCounts.kong_draw ?? 0) > 0;

  const quickHasNoFlower =
    options.countFlowers &&
    options.countNoFlower &&
    (quickCounts.no_flower ?? 0) > 0;

  const quickSummary = useMemo(() => {
    const activeStandalone = getActiveStrictStandaloneId(quickCounts, options);
    const hideMenQing = Array.from(IMPLICIT_CONCEALED_IDS).some(
      (id) => (quickCounts[id] ?? 0) > 0
    );
    const hideSelfDraw = Array.from(IMPLICIT_SELF_DRAW_IDS).some(
      (id) => (quickCounts[id] ?? 0) > 0
    );
    let raw = 0;
    const names: string[] = [];
    for (const chip of QUICK_CHIPS) {
      if (!isQuickChipEnabled(chip.id, options)) continue;
      if (activeStandalone && chip.id !== activeStandalone) continue;
      if (quickHasNoFlower && FLOWER_CHIP_IDS.has(chip.id)) continue;
      if (hideMenQing && chip.id === "men_qing") continue;
      if (hideSelfDraw && chip.id === "self_draw") continue;
      if (chip.id === "mixed_term" && !hasMixedTermBase(quickCounts)) {
        continue;
      }
      if (
        chip.id === "men_qing" &&
        !options.menQingWithSelfDraw &&
        quickHasSelfDraw
      ) {
        continue;
      }
      const cnt = quickCounts[chip.id] ?? 0;
      if (cnt <= 0) continue;
      raw += chip.faan * cnt;
      const base = isZh ? chip.zh : chip.en;
      names.push(cnt > 1 ? `${base}×${cnt}` : base);
    }
    const effective = Math.min(raw, config.maxFaan);
    return {
      raw,
      effective,
      meetsMin: raw >= config.minFaan,
      isLimit: raw >= config.maxFaan,
      breakdown: names.join(isZh ? "、" : ", "),
    };
  }, [
    quickCounts,
    options,
    quickHasSelfDraw,
    quickHasNoFlower,
    config.minFaan,
    config.maxFaan,
    isZh,
  ]);

  const activeReady =
    mode === 'tiles'
      ? tileAnalysis.valid && tileAnalysis.meetsMin
      : quickSummary.meetsMin;
  const activeFaan =
    mode === 'tiles' ? tileAnalysis.effectiveFaan : quickSummary.effective;
  const activeRaw = mode === 'tiles' ? tileAnalysis.rawFaan : quickSummary.raw;
  const activeBreakdown =
    mode === 'tiles'
      ? isZh
        ? tileAnalysis.breakdownZh
        : tileAnalysis.breakdownEn
      : quickSummary.breakdown;

  const discardPayout =
    activeFaan >= config.minFaan ? getDiscardPayout(activeFaan, config) : 0;
  const selfDrawEach = Math.round(discardPayout * 50) / 100;

  function handleToggleRule(key: keyof HkRuleOptions) {
    const nextValue = !options[key];
    const next: HkRuleOptions = { ...options, [key]: nextValue };
    if (key === 'countFlowers' && !nextValue) {
      setFlowers([]);
      setBrush((prev) => (prev === 'flower' ? 'hand' : prev));
      setQuickCounts((prev) => {
        const copy = { ...prev };
        delete copy.no_flower;
        for (const id of FLOWER_CHIP_IDS) {
          delete copy[id];
        }
        return copy;
      });
    } else if (key === 'countNoFlower' && !nextValue) {
      setQuickCounts((prev) => {
        if (!('no_flower' in prev)) return prev;
        const copy = { ...prev };
        delete copy.no_flower;
        return copy;
      });
    }
    saveHkRuleOptions(next);
  }

  function canAddTiles(tiles: NormalTileId[]): boolean {
    const needed: Record<string, number> = {};
    for (const tile of tiles) {
      needed[tile] = (needed[tile] ?? 0) + 1;
    }
    for (const [tile, add] of Object.entries(needed)) {
      if ((usedCounts[tile] ?? 0) + add > 4) return false;
    }
    return true;
  }

  function handleTapNormalTile(tile: NormalTileId) {
    if (effectiveBrush === 'flower') return;
    if (effectiveBrush === 'hand') {
      if (handTiles.length >= expectedHandCount) return;
      if ((usedCounts[tile] ?? 0) >= 4) return;
      setHandTiles((prev) => sortNormalTiles([...prev, tile]));
      return;
    }

    if (melds.length >= 4) return;

    const meldType: HkMeldType = effectiveBrush;
    let tilesToAdd: NormalTileId[] | null = null;
    if (meldType === 'chi') {
      tilesToAdd = getChiTiles(tile);
    } else if (meldType === 'pon') {
      tilesToAdd = [tile, tile, tile];
    } else {
      tilesToAdd = [tile, tile, tile, tile];
    }

    if (!tilesToAdd || !canAddTiles(tilesToAdd)) return;
    const confirmedTiles: NormalTileId[] = tilesToAdd;

    const nextExpected = (4 - (melds.length + 1)) * 3 + 2;
    setMelds((prev) => [
      ...prev,
      { id: `m-${meldSeq + 1}`, type: meldType, tiles: confirmedTiles },
    ]);
    setMeldSeq((n) => n + 1);
    if (handTiles.length > nextExpected) {
      setHandTiles((prev) => prev.slice(0, nextExpected));
    }
  }

  function handleToggleFlower(flower: FlowerTileId) {
    if (!options.countFlowers) return;
    setFlowers((prev) =>
      prev.includes(flower)
        ? prev.filter((f) => f !== flower)
        : [...prev, flower].sort()
    );
  }

  function handleRemoveHandTile(idx: number) {
    setHandTiles((prev) => prev.filter((_, i) => i !== idx));
  }

  function handleRemoveMeld(id: string) {
    setMelds((prev) => prev.filter((m) => m.id !== id));
  }

  function handleClearAll() {
    setHandTiles([]);
    setMelds([]);
    setFlowers([]);
    setFlags({ ...DEFAULT_HK_WIN_FLAGS, selfDraw: initialSelfDraw });
    if (initialSelfDraw) {
      setQuickCounts({ self_draw: 1 });
    } else {
      setQuickCounts({});
    }
  }

  function handleToggleFlag(
    key:
      | 'selfDraw'
      | 'lastTile'
      | 'kongDraw'
      | 'robbingKong'
      | 'allConcealedWait'
  ) {
    setFlags((prev) => {
      const nextVal = !prev[key];
      const next: HkWinFlags = { ...prev, [key]: nextVal };
      if (key === 'kongDraw' && nextVal) {
        next.selfDraw = true;
        next.robbingKong = false;
      } else if (key === 'robbingKong' && nextVal) {
        next.selfDraw = false;
        next.kongDraw = false;
      } else if (key === 'selfDraw' && nextVal) {
        next.robbingKong = false;
      } else if (key === 'selfDraw' && !nextVal) {
        next.kongDraw = false;
      }
      return next;
    });
  }

  function handleBumpQuickChip(chip: QuickChip, delta: number) {
    if (!isQuickChipEnabled(chip.id, options)) return;
    setQuickCounts((prev) => {
      const cur = prev[chip.id] ?? 0;
      if (delta > 0) {
        if (getConflictReason(chip.id, prev, options, isZh) !== null) {
          return prev;
        }
        const maxAllowed = getEffectiveChipMax(chip, prev);
        if (cur >= maxAllowed) return prev;
        if (STRICT_STANDALONE_IDS.has(chip.id)) {
          return { [chip.id]: 1 };
        }
        const copy = { ...prev };
        if (IMPLICIT_CONCEALED_IDS.has(chip.id)) {
          delete copy.men_qing;
        }
        if (IMPLICIT_SELF_DRAW_IDS.has(chip.id)) {
          delete copy.self_draw;
        }
        if (chip.id === "no_flower") {
          for (const id of FLOWER_CHIP_IDS) {
            delete copy[id];
          }
        } else if (FLOWER_CHIP_IDS.has(chip.id)) {
          delete copy.no_flower;
        } else if (chip.id === "mixed_term" && !hasMixedTermBase(copy)) {
          copy.all_pungs = 1;
        }
        copy[chip.id] = Math.min(maxAllowed, cur + delta);
        return copy;
      }

      const next = Math.max(0, cur + delta);
      const copy = { ...prev };
      if (next === 0) {
        delete copy[chip.id];
        if (!hasMixedTermBase(copy)) {
          delete copy.mixed_term;
        }
        return copy;
      }
      copy[chip.id] = next;
      return copy;
    });
  }

  const shownFlowers = options.countFlowers ? flowers : [];

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/80 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-emerald-700 bg-emerald-950 shadow-2xl sm:rounded-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-emerald-800 px-4 py-3.5">
          <div>
            <h2 className="text-base font-bold text-white">
              {isZh ? '廣東麻雀計番' : 'HK Faan Calculator'}
              {playerLabel ? (
                <span className="ml-1.5 text-xs font-semibold text-amber-300">
                  · {playerLabel}
                </span>
              ) : null}
            </h2>
            <p className="text-[11px] text-emerald-300/75">
              {isZh
                ? `${config.minFaan} 番起糊 · ${config.maxFaan} 番封頂`
                : `Min ${config.minFaan}F · Cap ${config.maxFaan}F`}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleClearAll}
              className="rounded-lg border border-emerald-700 bg-emerald-900/70 px-2.5 py-1 text-xs font-semibold text-emerald-200 hover:bg-emerald-800"
            >
              {isZh ? '清空' : 'Clear'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-2.5 py-1 text-xs font-semibold text-emerald-200 hover:bg-emerald-900"
            >
              {t.cancel}
            </button>
          </div>
        </div>

        {/* Mode Switch */}
        <div className="grid grid-cols-2 gap-1.5 border-b border-emerald-800/80 bg-emerald-900/40 p-2">
          <button
            type="button"
            onClick={() => setMode('tiles')}
            className={`rounded-xl py-2 text-xs font-bold transition ${
              mode === 'tiles'
                ? 'bg-amber-400 text-emerald-950'
                : 'text-emerald-200 hover:bg-emerald-800/70'
            }`}
          >
            {isZh ? '點牌自動算（13 張）' : 'Tile Analyzer (13-tile)'}
          </button>
          <button
            type="button"
            onClick={() => setMode('quick')}
            className={`rounded-xl py-2 text-xs font-bold transition ${
              mode === 'quick'
                ? 'bg-amber-400 text-emerald-950'
                : 'text-emerald-200 hover:bg-emerald-800/70'
            }`}
          >
            {isZh ? '速選番種' : 'Quick Picker'}
          </button>
        </div>

        {/* Simplified House Rules Bar (Saved to localStorage) */}
        <div className="border-b border-emerald-800/70 bg-emerald-950/90 px-4 py-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="font-semibold text-emerald-300/70">
                {isZh ? '計法' : 'Rules'}
              </span>
              <button
                type="button"
                aria-pressed={options.countMenQing}
                onClick={() => handleToggleRule('countMenQing')}
                className={`rounded-full border px-2.5 py-0.5 font-bold transition active:scale-95 ${
                  options.countMenQing
                    ? 'border-amber-300/80 bg-amber-400/20 text-amber-200'
                    : 'border-emerald-800 bg-emerald-900/40 text-emerald-400/60 line-through'
                }`}
              >
                {isZh ? '門前清' : 'Concealed'}
              </button>
              <button
                type="button"
                onClick={() => handleToggleRule('countFlowers')}
                title={
                  options.countFlowers
                    ? isZh
                      ? '目前有花，點選切換為無花'
                      : 'Flowers on — tap to switch to no flowers'
                    : isZh
                    ? '目前無花，點選切換為有花'
                    : 'No flowers — tap to switch to flowers on'
                }
                className={`rounded-full border px-2.5 py-0.5 font-bold transition active:scale-95 ${
                  options.countFlowers
                    ? 'border-amber-300/80 bg-amber-400/20 text-amber-200'
                    : 'border-emerald-700 bg-emerald-900/60 text-emerald-300/80'
                }`}
              >
                {options.countFlowers
                  ? isZh
                    ? '有花'
                    : 'Flowers'
                  : isZh
                  ? '無花'
                  : 'No Flowers'}
              </button>
            </div>
            <button
              type="button"
              onClick={() => setShowOpts((prev) => !prev)}
              className="shrink-0 text-[11px] font-semibold text-emerald-300 hover:text-amber-200"
            >
              {showOpts
                ? isZh
                  ? '收起 ▴'
                  : 'Less ▴'
                : isZh
                ? '更多 ▾'
                : 'More ▾'}
            </button>
          </div>

          {showOpts && (
            <div className="mt-2 grid grid-cols-2 gap-1.5 rounded-xl border border-emerald-800 bg-emerald-900/50 p-2 text-[11px] text-emerald-100">
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={options.countPingHu}
                  onChange={() => handleToggleRule('countPingHu')}
                  className="accent-amber-400"
                />
                {isZh ? '計平糊 (+1番)' : 'Count Ping Hu (+1F)'}
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  disabled={!options.countMenQing}
                  checked={options.menQingWithSelfDraw}
                  onChange={() => handleToggleRule('menQingWithSelfDraw')}
                  className="accent-amber-400 disabled:opacity-40"
                />
                {isZh ? '門清與自摸疊計' : 'Stack Concealed+SD'}
              </label>
              <label className="col-span-2 inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  disabled={!options.countFlowers}
                  checked={options.countFlowers && options.countNoFlower}
                  onChange={() => handleToggleRule('countNoFlower')}
                  className="accent-amber-400 disabled:opacity-40"
                />
                {isZh
                  ? '有花時 0 花計無花 (+1番)'
                  : '0 flowers scores +1F when playing flowers'}
              </label>
            </div>
          )}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-3.5 overflow-y-auto px-4 py-3.5">
          {mode === 'tiles' ? (
            <>
              {/* Winds */}
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <div className="flex items-center gap-1 rounded-lg bg-emerald-900/70 p-0.5">
                  <span className="px-1 font-semibold text-emerald-300">
                    {isZh ? '圈' : 'R'}
                  </span>
                  {WIND_ORDER.map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setPrevailingWind(w)}
                      className={`rounded px-1.5 py-0.5 font-bold ${
                        prevailingWind === w
                          ? 'bg-amber-400 text-emerald-950'
                          : 'text-emerald-200'
                      }`}
                    >
                      {t.winds[w]}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1 rounded-lg bg-emerald-900/70 p-0.5">
                  <span className="px-1 font-semibold text-emerald-300">
                    {isZh ? '門' : 'S'}
                  </span>
                  {WIND_ORDER.map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setSeatWind(w)}
                      className={`rounded px-1.5 py-0.5 font-bold ${
                        seatWind === w
                          ? 'bg-amber-400 text-emerald-950'
                          : 'text-emerald-200'
                      }`}
                    >
                      {t.winds[w]}
                    </button>
                  ))}
                </div>
              </div>

              {/* Selected Hand Rack */}
              <div className="space-y-2 rounded-2xl border border-emerald-700/80 bg-emerald-900/55 p-3 shadow-inner">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-emerald-200">
                    {isZh
                      ? `手牌 ${handTiles.length} / ${expectedHandCount}（點牌移除）`
                      : `Hand ${handTiles.length} / ${expectedHandCount} (tap to remove)`}
                  </span>
                  <span className="text-emerald-300/80 tabular-nums">
                    {isZh ? `副露 ${melds.length}/4` : `Melds ${melds.length}/4`}
                    {shownFlowers.length > 0
                      ? ` · ${isZh ? '花' : 'F'} ${shownFlowers.length}`
                      : ''}
                  </span>
                </div>

                {handTiles.length === 0 &&
                melds.length === 0 &&
                shownFlowers.length === 0 ? (
                  <p className="py-3 text-center text-xs text-emerald-300/60">
                    {options.countFlowers
                      ? isZh
                        ? '點選 14 張食糊牌，或於「花」選 7 隻直接計花糊'
                        : 'Tap 14 winning tiles, or 7 flowers for Flower Hand (3F)'
                      : isZh
                      ? '請於下方點選 14 張食糊牌（無花模式）'
                      : 'Tap 14 winning tiles below (no-flower mode)'}
                  </p>
                ) : (
                  <>
                    {handTiles.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {handTiles.map((tile, idx) => (
                          <button
                            key={`${tile}-${idx}`}
                            type="button"
                            onClick={() => handleRemoveHandTile(idx)}
                            className="transition active:scale-90"
                            title={isZh ? '點擊移除' : 'Tap to remove'}
                          >
                            <MahjongTile tileId={tile} size="sm" />
                          </button>
                        ))}
                      </div>
                    )}

                    {melds.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {melds.map((meld) => (
                          <button
                            key={meld.id}
                            type="button"
                            onClick={() => handleRemoveMeld(meld.id)}
                            className={`flex items-center gap-0.5 rounded-lg border px-1.5 py-1 transition active:scale-95 ${
                              meld.type === 'closed_kong'
                                ? 'border-amber-400/50 bg-amber-950/40'
                                : 'border-emerald-700 bg-emerald-950/70'
                            }`}
                          >
                            <span className="mr-0.5 text-[9px] font-bold text-amber-300">
                              {isZh
                                ? MELD_LABEL[meld.type].zh
                                : MELD_LABEL[meld.type].en}
                            </span>
                            {meld.tiles.map((tId, ti) => (
                              <MahjongTile
                                key={ti}
                                tileId={tId}
                                size="sm"
                                faceDown={
                                  meld.type === 'closed_kong' &&
                                  (ti === 0 || ti === 3)
                                }
                              />
                            ))}
                          </button>
                        ))}
                      </div>
                    )}

                    {shownFlowers.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {shownFlowers.map((f) => (
                          <button
                            key={f}
                            type="button"
                            onClick={() => handleToggleFlower(f)}
                            className="transition active:scale-90"
                          >
                            <MahjongTile tileId={f} size="sm" />
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Input Brush Selector */}
              <div className="space-y-1">
                <div className="grid grid-cols-6 gap-1">
                  {(
                    [
                      ['hand', isZh ? '手牌' : 'Hand'],
                      ['chi', isZh ? '上' : 'Chi'],
                      ['pon', isZh ? '碰' : 'Pon'],
                      ['open_kong', isZh ? '明槓' : 'O.K'],
                      ['closed_kong', isZh ? '暗槓' : 'C.K'],
                      ['flower', isZh ? '花' : 'Flw'],
                    ] as const
                  ).map(([b, label]) => {
                    const disabled = b === 'flower' && !options.countFlowers;
                    return (
                      <button
                        key={b}
                        type="button"
                        disabled={disabled}
                        onClick={() => setBrush(b)}
                        className={`rounded-lg py-1.5 text-[11px] font-bold transition disabled:cursor-not-allowed disabled:opacity-30 ${
                          effectiveBrush === b && !disabled
                            ? 'bg-amber-400 text-emerald-950'
                            : 'border border-emerald-700 bg-emerald-900/60 text-emerald-100'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
                {effectiveBrush === 'chi' && (
                  <p className="text-[10px] text-amber-200/80">
                    {isZh
                      ? '點選順子第一隻（如點 8/9 自動組成 7-8-9）'
                      : 'Tap first tile of run (8/9 auto-builds 7-8-9)'}
                  </p>
                )}
              </div>

              {/* Tile Palette */}
              {effectiveBrush === 'flower' && options.countFlowers ? (
                <div className="space-y-2 rounded-xl border border-emerald-800 bg-emerald-900/45 p-3">
                  <p className="text-[10px] font-semibold text-emerald-200">
                    {isZh
                      ? '花牌（集齊 7 隻即成花糊 3 番，8 隻為八仙過海 8 番）'
                      : 'Flowers (7 = Flower Hand 3F · 8 = All 8 Flowers 8F)'}
                  </p>
                  <div className="grid grid-cols-4 justify-items-center gap-2">
                    {FLOWER_TILES.map((f) => {
                      const active = flowers.includes(f);
                      return (
                        <button
                          key={f}
                          type="button"
                          onClick={() => handleToggleFlower(f)}
                          className={`rounded-lg p-1 transition active:scale-90 ${
                            active
                              ? 'bg-amber-400/20 ring-2 ring-amber-400'
                              : 'opacity-70 hover:opacity-100'
                          }`}
                        >
                          <MahjongTile tileId={f} size="md" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5 rounded-xl border border-emerald-800 bg-emerald-900/45 p-2.5">
                  {SUIT_GROUPS.map((grp) => (
                    <div key={grp.suit} className="space-y-1">
                      <p className="text-[10px] font-semibold text-emerald-300/85">
                        {isZh ? grp.labelZh : grp.labelEn}
                      </p>
                      <div className="grid grid-cols-9 gap-1">
                        {grp.tiles.map((tile) => {
                          const count = usedCounts[tile] ?? 0;
                          const disabled =
                            effectiveBrush === 'hand'
                              ? count >= 4 || handTiles.length >= expectedHandCount
                              : melds.length >= 4 ||
                                (effectiveBrush === 'chi'
                                  ? !canAddTiles(getChiTiles(tile) ?? [])
                                  : count + (effectiveBrush === 'pon' ? 3 : 4) > 4);
                          return (
                            <button
                              key={tile}
                              type="button"
                              disabled={disabled}
                              onClick={() => handleTapNormalTile(tile)}
                              className="relative flex w-full justify-center transition active:scale-90 disabled:opacity-25"
                            >
                              <MahjongTile tileId={tile} size="palette" />
                              {count > 0 && (
                                <span className="absolute -top-1 -right-0.5 rounded-full bg-emerald-950 px-1 text-[8px] font-bold text-amber-300 ring-1 ring-amber-400/70">
                                  {count}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}

                  <div className="space-y-1">
                    <p className="text-[10px] font-semibold text-emerald-300/85">
                      {isZh ? '番子' : 'Honors'}
                    </p>
                    <div className="grid grid-cols-7 gap-1.5">
                      {HONOR_TILES.map((tile) => {
                        const count = usedCounts[tile] ?? 0;
                        const disabled =
                          effectiveBrush === 'chi' ||
                          (effectiveBrush === 'hand'
                            ? count >= 4 || handTiles.length >= expectedHandCount
                            : melds.length >= 4 ||
                              count + (effectiveBrush === 'pon' ? 3 : 4) > 4);
                        return (
                          <button
                            key={tile}
                            type="button"
                            disabled={disabled}
                            onClick={() => handleTapNormalTile(tile)}
                            className="relative flex w-full justify-center transition active:scale-90 disabled:opacity-25"
                          >
                            <MahjongTile tileId={tile} size="palette" />
                            {count > 0 && (
                              <span className="absolute -top-1 -right-0.5 rounded-full bg-emerald-950 px-1 text-[8px] font-bold text-amber-300 ring-1 ring-amber-400/70">
                                {count}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* Contextual Win Flags */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-emerald-200">
                  {isZh ? '胡牌狀況' : 'Win Conditions'}
                </p>
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {(
                    [
                      ['selfDraw', isZh ? '自摸' : 'Self-Draw'],
                      ['kongDraw', isZh ? '槓上開花' : 'Kong Bloom'],
                      ['lastTile', isZh ? '海底撈月' : 'Last Tile'],
                      ['robbingKong', isZh ? '搶槓' : 'Rob Kong'],
                      ['allConcealedWait', isZh ? '單吊坎坎糊' : 'Concealed Wait'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => handleToggleFlag(key)}
                      className={`rounded-lg px-2.5 py-1.5 font-bold transition ${
                        flags[key]
                          ? 'bg-amber-400 text-emerald-950'
                          : 'border border-emerald-700 bg-emerald-900/60 text-emerald-100'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                  {(['heaven', 'earth'] as const).map((he) => (
                    <button
                      key={he}
                      type="button"
                      onClick={() =>
                        setFlags((prev) => ({
                          ...prev,
                          heavenOrEarth: prev.heavenOrEarth === he ? 'none' : he,
                        }))
                      }
                      className={`rounded-lg px-2.5 py-1.5 font-bold transition ${
                        flags.heavenOrEarth === he
                          ? 'bg-rose-500 text-white'
                          : 'border border-emerald-700 bg-emerald-900/60 text-emerald-100'
                      }`}
                    >
                      {he === 'heaven'
                        ? isZh
                          ? '天糊'
                          : 'Heaven'
                        : isZh
                        ? '地糊'
                        : 'Earth'}
                    </button>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-3">
              {(
                [
                  ['basic', isZh ? '基本／風花／狀況' : 'Basic / Winds / Flowers'],
                  ['pattern', isZh ? '常見牌型' : 'Hand Patterns'],
                  ['limit', isZh ? '例牌／高番' : 'Limit Hands'],
                ] as const
              ).map(([groupKey, title]) => {
                const visibleChips = QUICK_CHIPS.filter(
                  (c) => c.group === groupKey && isQuickChipEnabled(c.id, options)
                );
                if (visibleChips.length === 0) return null;
                return (
                  <div key={groupKey} className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-emerald-200">
                      {title}
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {visibleChips.map((chip) => {
                        const cnt = quickCounts[chip.id] ?? 0;
                        const conflictReason = getConflictReason(
                          chip.id,
                          quickCounts,
                          options,
                          isZh
                        );
                        const chipDisabled = conflictReason !== null;
                        const effectiveMax = getEffectiveChipMax(chip, quickCounts);
                        const conflictTitle = conflictReason
                          ? isZh
                            ? `與「${conflictReason}」衝突`
                            : `Conflicts with ${conflictReason}`
                          : undefined;
                        const blockedBySelfDraw =
                          chip.id === 'men_qing' &&
                          !options.menQingWithSelfDraw &&
                          quickHasSelfDraw;

                        if (chip.maxCount === 1) {
                          return (
                            <button
                              key={chip.id}
                              type="button"
                              disabled={chipDisabled}
                              title={conflictTitle}
                              onClick={() =>
                                handleBumpQuickChip(chip, cnt > 0 ? -1 : 1)
                              }
                              className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-bold transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-35 disabled:active:scale-100 ${
                                cnt > 0 && blockedBySelfDraw
                                  ? 'border-emerald-700 bg-emerald-900/40 text-emerald-300/60 line-through'
                                  : cnt > 0 && !chipDisabled
                                  ? 'border-amber-300 bg-amber-400 text-emerald-950'
                                  : 'border-emerald-700 bg-emerald-900/60 text-emerald-100'
                              }`}
                            >
                              <span className="truncate">
                                {isZh ? chip.zh : chip.en}
                              </span>
                              <span className="ml-1 shrink-0 tabular-nums opacity-85">
                                {blockedBySelfDraw && cnt > 0
                                  ? isZh
                                    ? '不疊自摸'
                                    : 'no SD'
                                  : `${chip.faan}${t.faanUnit}`}
                              </span>
                            </button>
                          );
                        }
                        return (
                          <div
                            key={chip.id}
                            title={conflictTitle}
                            className={`flex items-center justify-between rounded-xl border px-2 py-1.5 text-xs font-bold ${
                              chipDisabled
                                ? 'cursor-not-allowed border-emerald-800 bg-emerald-900/40 text-emerald-300/50 opacity-40'
                                : cnt > 0
                                ? 'border-amber-400/70 bg-amber-400/15 text-amber-200'
                                : 'border-emerald-700 bg-emerald-900/60 text-emerald-100'
                            }`}
                          >
                            <span className="truncate">
                              {isZh ? chip.zh : chip.en}{' '}
                              <span className="text-[10px] opacity-75">
                                ({chip.faan}
                                {t.faanUnit})
                              </span>
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={chipDisabled || cnt <= 0}
                                onClick={() => handleBumpQuickChip(chip, -1)}
                                className="h-5 w-5 rounded bg-emerald-800 text-white disabled:opacity-35"
                              >
                                −
                              </button>
                              <span className="w-3 text-center tabular-nums">
                                {cnt}
                              </span>
                              <button
                                type="button"
                                disabled={chipDisabled || cnt >= effectiveMax}
                                onClick={() => handleBumpQuickChip(chip, 1)}
                                className="h-5 w-5 rounded bg-amber-400 text-emerald-950 disabled:opacity-35"
                              >
                                +
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Live Analysis Summary */}
          <div className="rounded-2xl border border-emerald-700 bg-emerald-900/70 p-3.5">
            {mode === 'tiles' && !tileAnalysis.valid ? (
              <p className="text-xs font-semibold text-emerald-200/80">
                {tileAnalysis.reason === 'incomplete'
                  ? isZh
                    ? `尚欠 ${tileAnalysis.expectedHandCount - tileAnalysis.actualHandCount} 隻手牌`
                    : `Need ${tileAnalysis.expectedHandCount - tileAnalysis.actualHandCount} more tile(s)`
                  : tileAnalysis.reason === 'too_many'
                  ? isZh
                    ? `手牌多咗 ${tileAnalysis.actualHandCount - tileAnalysis.expectedHandCount} 隻`
                    : `${tileAnalysis.actualHandCount - tileAnalysis.expectedHandCount} extra tile(s)`
                  : tileAnalysis.reason === 'invalid_counts'
                  ? isZh
                    ? '有牌超過 4 隻，請檢查'
                    : 'A tile exceeds 4 copies'
                  : options.countFlowers
                  ? isZh
                    ? '未組成有效食糊牌型（需 4 組搭子 + 1 對眼、十三幺，或 7 隻花糊）'
                    : 'Not a valid winning hand (4 melds + pair, 13 Orphans, or 7 flowers)'
                  : isZh
                  ? '未組成有效食糊牌型（需 4 組搭子 + 1 對眼，或十三幺）'
                  : 'Not a valid winning hand (4 melds + pair, or 13 Orphans)'}
              </p>
            ) : activeRaw === 0 ? (
              <p className="text-xs font-semibold text-amber-200">
                {isZh
                  ? `雞糊（0 番）— 未夠 ${config.minFaan} 番起糊`
                  : `Chicken hand (0F) — below ${config.minFaan}F minimum`}
              </p>
            ) : (
              <div className="space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-extrabold text-amber-300 tabular-nums">
                      {activeFaan}
                      {t.faanUnit}
                    </span>
                    {activeRaw > config.maxFaan && (
                      <span className="text-[11px] text-emerald-300/80 tabular-nums">
                        ({isZh ? `原計 ${activeRaw} 番，封頂` : `raw ${activeRaw}F, capped`})
                      </span>
                    )}
                  </div>
                  {activeReady && (
                    <span className="text-right text-[11px] text-emerald-200 tabular-nums">
                      {isZh
                        ? `出銃 ${formatMoney(discardPayout)} / 自摸各 ${formatMoney(selfDrawEach)}`
                        : `Disc ${formatMoney(discardPayout)} / SD ${formatMoney(selfDrawEach)}`}
                    </span>
                  )}
                </div>

                {activeBreakdown && (
                  <p className="text-xs leading-relaxed text-emerald-100">
                    {activeBreakdown}
                  </p>
                )}

                {!activeReady && (
                  <p className="text-xs font-semibold text-rose-300">
                    {isZh
                      ? `未夠 ${config.minFaan} 番起糊（無法套用）`
                      : `Below ${config.minFaan}F minimum`}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer CTA */}
        <div className="border-t border-emerald-800 bg-emerald-950 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {onApply && applyMode === 'handoff' ? (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="shrink-0 rounded-xl border border-emerald-700 bg-emerald-900/70 px-4 py-3 text-sm font-bold text-emerald-200 transition hover:bg-emerald-800 active:scale-[0.98]"
              >
                {isZh ? '關閉' : 'Close'}
              </button>
              <button
                type="button"
                disabled={!activeReady}
                onClick={() =>
                  onApply({
                    faan: activeFaan,
                  rawFaan: activeRaw,
                    breakdown: activeBreakdown,
                  })
                }
                className={`flex-1 rounded-xl py-3 text-base font-bold transition ${
                  activeReady
                    ? 'bg-amber-400 text-emerald-950 shadow-lg hover:bg-amber-300 active:scale-[0.98]'
                    : 'cursor-not-allowed bg-emerald-900 text-emerald-500'
                }`}
              >
                {activeReady
                  ? isZh
                    ? `代入記錄此局（${activeFaan} 番）`
                    : `Record Round (${activeFaan}F)`
                  : isZh
                  ? `達 ${config.minFaan} 番即可代入`
                  : `Need ${config.minFaan}F+ to record`}
              </button>
            </div>
          ) : onApply ? (
            <button
              type="button"
              disabled={!activeReady}
              onClick={() =>
                onApply({
                  faan: activeFaan,
                  rawFaan: activeRaw,
                  breakdown: activeBreakdown,
                })
              }
              className={`w-full rounded-xl py-3 text-base font-bold transition ${
                activeReady
                  ? 'bg-amber-400 text-emerald-950 shadow-lg hover:bg-amber-300 active:scale-[0.98]'
                  : 'cursor-not-allowed bg-emerald-900 text-emerald-500'
              }`}
            >
              {activeReady
                ? isZh
                  ? `套用 ${activeFaan} 番`
                  : `Apply ${activeFaan} Faan`
                : isZh
                ? `請完成並達 ${config.minFaan} 番以上`
                : `Reach at least ${config.minFaan}F`}
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-xl bg-amber-400 py-3 text-base font-bold text-emerald-950 shadow-lg hover:bg-amber-300 active:scale-[0.98]"
            >
              {isZh ? '關閉' : 'Close'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
