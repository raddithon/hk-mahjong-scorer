import type { Wind } from './scoring';
import {
  NORMAL_TILES,
  ORPHAN_INDICES,
  PLANT_TILES,
  SEASON_TILES,
  TILE_INDEX_MAP,
  TILE_META,
  WIND_TO_FLOWER_NUM,
  WIND_TO_TILE_INDEX,
  type FlowerTileId,
  type NormalTileId,
} from './hkTiles';

export type HkMeldType = 'chi' | 'pon' | 'open_kong' | 'closed_kong';

export interface HkMeld {
  id: string;
  type: HkMeldType;
  tiles: NormalTileId[];
}

export interface HkWinFlags {
  selfDraw: boolean;
  lastTile: boolean;
  kongDraw: boolean;
  robbingKong: boolean;
  heavenOrEarth: 'none' | 'heaven' | 'earth';
  allConcealedWait: boolean;
}

export interface HkRuleOptions {
  countFlowers: boolean;
  countNoFlower: boolean;
  countPingHu: boolean;
  countMenQing: boolean;
  menQingWithSelfDraw: boolean;
}

export interface HkFaanItem {
  id: string;
  nameZh: string;
  nameEn: string;
  faan: number;
}

export interface HkAnalysisResult {
  valid: boolean;
  reason?: 'incomplete' | 'too_many' | 'invalid_counts' | 'no_win';
  expectedHandCount: number;
  actualHandCount: number;
  items: HkFaanItem[];
  rawFaan: number;
  effectiveFaan: number;
  isLimit: boolean;
  meetsMin: boolean;
  breakdownZh: string;
  breakdownEn: string;
}

const FLOWER_HAND_FAAN = 3;
export const HK_RULE_OPTIONS_STORAGE_KEY = 'hk-mahjong-scorer:calc-rules:v1';

export const DEFAULT_HK_WIN_FLAGS: HkWinFlags = {
  selfDraw: false,
  lastTile: false,
  kongDraw: false,
  robbingKong: false,
  heavenOrEarth: 'none',
  allConcealedWait: false,
};

export const DEFAULT_HK_RULE_OPTIONS: HkRuleOptions = {
  countFlowers: true,
  countNoFlower: true,
  countPingHu: true,
  countMenQing: true,
  menQingWithSelfDraw: true,
};

type Listener = () => void;
const ruleListeners = new Set<Listener>();
let cachedRawRules: string | null = null;
let cachedParsedRules: HkRuleOptions = DEFAULT_HK_RULE_OPTIONS;
let memoryFallbackRaw: string | null = null;

function emitRuleChange(): void {
  for (const listener of ruleListeners) {
    listener();
  }
}

export function subscribeHkRuleOptions(listener: Listener): () => void {
  ruleListeners.add(listener);
  if (typeof window === 'undefined') {
    return () => {
      ruleListeners.delete(listener);
    };
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key === HK_RULE_OPTIONS_STORAGE_KEY || event.key === null) {
      listener();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    ruleListeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function getHkRuleOptionsSnapshot(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(HK_RULE_OPTIONS_STORAGE_KEY) ?? memoryFallbackRaw;
  } catch {
    return memoryFallbackRaw;
  }
}

export function parseHkRuleOptions(raw: string | null): HkRuleOptions {
  if (raw === cachedRawRules) return cachedParsedRules;
  cachedRawRules = raw;
  if (!raw) {
    cachedParsedRules = DEFAULT_HK_RULE_OPTIONS;
    return cachedParsedRules;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      cachedParsedRules = DEFAULT_HK_RULE_OPTIONS;
      return cachedParsedRules;
    }
    const rec = parsed as Record<string, unknown>;
    cachedParsedRules = {
      countFlowers:
        typeof rec.countFlowers === 'boolean'
          ? rec.countFlowers
          : DEFAULT_HK_RULE_OPTIONS.countFlowers,
      countNoFlower:
        typeof rec.countNoFlower === 'boolean'
          ? rec.countNoFlower
          : DEFAULT_HK_RULE_OPTIONS.countNoFlower,
      countPingHu:
        typeof rec.countPingHu === 'boolean'
          ? rec.countPingHu
          : DEFAULT_HK_RULE_OPTIONS.countPingHu,
      countMenQing:
        typeof rec.countMenQing === 'boolean'
          ? rec.countMenQing
          : DEFAULT_HK_RULE_OPTIONS.countMenQing,
      menQingWithSelfDraw:
        typeof rec.menQingWithSelfDraw === 'boolean'
          ? rec.menQingWithSelfDraw
          : DEFAULT_HK_RULE_OPTIONS.menQingWithSelfDraw,
    };
  } catch {
    cachedParsedRules = DEFAULT_HK_RULE_OPTIONS;
  }
  return cachedParsedRules;
}

export function saveHkRuleOptions(next: HkRuleOptions): void {
  const serialized = JSON.stringify(next);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(HK_RULE_OPTIONS_STORAGE_KEY, serialized);
      memoryFallbackRaw = null;
    } catch {
      memoryFallbackRaw = serialized;
    }
  } else {
    memoryFallbackRaw = serialized;
  }
  emitRuleChange();
}

interface DecompMeld {
  type: 'chi' | 'pon';
  indices: [number, number, number];
}

interface HandDecomp {
  pairIdx: number;
  concealedMelds: DecompMeld[];
}

interface UnifiedMeld {
  type: HkMeldType;
  indices: number[];
}

function getSuitCode(idx: number): 'm' | 'p' | 's' | 'z' {
  if (idx < 9) return 'm';
  if (idx < 18) return 'p';
  if (idx < 27) return 's';
  return 'z';
}

function isTerminalIndex(idx: number): boolean {
  if (idx >= 27) return false;
  const rank = idx % 9;
  return rank === 0 || rank === 8;
}

function isSimpleIndex(idx: number): boolean {
  if (idx >= 27) return false;
  const rank = idx % 9;
  return rank >= 1 && rank <= 7;
}

function findFirstNonZero(counts: number[]): number {
  for (let i = 0; i < counts.length; i++) {
    if (counts[i] > 0) return i;
  }
  return -1;
}

function extractMelds(
  counts: number[],
  remaining: number,
  acc: DecompMeld[],
  out: HandDecomp[],
  pairIdx: number
) {
  if (out.length >= 64) return;
  if (remaining === 0) {
    out.push({ pairIdx, concealedMelds: [...acc] });
    return;
  }

  const i = findFirstNonZero(counts);
  if (i === -1) return;

  if (counts[i] >= 3) {
    counts[i] -= 3;
    acc.push({ type: 'pon', indices: [i, i, i] });
    extractMelds(counts, remaining - 1, acc, out, pairIdx);
    acc.pop();
    counts[i] += 3;
  }

  if (i < 27 && i % 9 <= 6 && counts[i + 1] > 0 && counts[i + 2] > 0) {
    counts[i] -= 1;
    counts[i + 1] -= 1;
    counts[i + 2] -= 1;
    acc.push({ type: 'chi', indices: [i, i + 1, i + 2] });
    extractMelds(counts, remaining - 1, acc, out, pairIdx);
    acc.pop();
    counts[i] += 1;
    counts[i + 1] += 1;
    counts[i + 2] += 1;
  }
}

function findStandardDecompositions(
  handCounts: number[],
  needMelds: number
): HandDecomp[] {
  const out: HandDecomp[] = [];
  const work = [...handCounts];

  for (let p = 0; p < 34; p++) {
    if (work[p] < 2) continue;
    work[p] -= 2;
    extractMelds(work, needMelds, [], out, p);
    work[p] += 2;
  }

  return out;
}

function isThirteenOrphans(handCounts: number[], meldCount: number): boolean {
  if (meldCount !== 0) return false;
  let total = 0;
  let hasPair = false;
  for (const idx of ORPHAN_INDICES) {
    const c = handCounts[idx];
    if (c < 1) return false;
    if (c === 2) hasPair = true;
    total += c;
  }
  return total === 14 && hasPair;
}

function isNineGates(handCounts: number[], meldCount: number): boolean {
  if (meldCount !== 0) return false;
  for (let s = 0; s < 3; s++) {
    const offset = s * 9;
    let suitSum = 0;
    let ok = true;
    for (let r = 0; r < 9; r++) {
      const c = handCounts[offset + r];
      suitSum += c;
      if ((r === 0 || r === 8) && c < 3) ok = false;
      else if (r >= 1 && r <= 7 && c < 1) ok = false;
    }
    if (ok && suitSum === 14) return true;
  }
  return false;
}

function getFlowerItems(
  flowers: FlowerTileId[],
  seatWind: Wind,
  countFlowers: boolean,
  countNoFlower: boolean
): HkFaanItem[] {
  if (!countFlowers) return [];
  const unique = new Set<FlowerTileId>(flowers);
  if (unique.size === 0) {
    return countNoFlower
      ? [{ id: 'no_flower', nameZh: '無花', nameEn: 'No Flowers', faan: 1 }]
      : [];
  }
  if (unique.size === 8) {
    return [
      { id: 'eight_flowers', nameZh: '八仙過海', nameEn: 'All 8 Flowers', faan: 8 },
    ];
  }
  if (unique.size === 7) {
    return [
      {
        id: 'flower_hand',
        nameZh: '花糊(7花)',
        nameEn: 'Flower Hand (7)',
        faan: FLOWER_HAND_FAAN,
      },
    ];
  }

  const hasAllSeasons = SEASON_TILES.every((f) => unique.has(f));
  const hasAllPlants = PLANT_TILES.every((f) => unique.has(f));
  const items: HkFaanItem[] = [];
  const seatNum = WIND_TO_FLOWER_NUM[seatWind];

  if (hasAllSeasons) {
    items.push({
      id: 'season_set',
      nameZh: '一台花(四季)',
      nameEn: 'Season Set',
      faan: 2,
    });
  } else {
    const seatSeason = `f${seatNum}` as FlowerTileId;
    if (unique.has(seatSeason)) {
      items.push({
        id: 'seat_season',
        nameZh: `正花(${TILE_META[seatSeason].labelZh})`,
        nameEn: `Seat Flower (${TILE_META[seatSeason].labelEn})`,
        faan: 1,
      });
    }
  }

  if (hasAllPlants) {
    items.push({
      id: 'plant_set',
      nameZh: '一台花(四君子)',
      nameEn: 'Plant Set',
      faan: 2,
    });
  } else {
    const seatPlant = `f${seatNum + 4}` as FlowerTileId;
    if (unique.has(seatPlant)) {
      items.push({
        id: 'seat_plant',
        nameZh: `正花(${TILE_META[seatPlant].labelZh})`,
        nameEn: `Seat Flower (${TILE_META[seatPlant].labelEn})`,
        faan: 1,
      });
    }
  }

  return items;
}

function getBonusFlagItems(
  flags: HkWinFlags,
  isClosedHand: boolean,
  options: HkRuleOptions
): HkFaanItem[] {
  const items: HkFaanItem[] = [];
  const effectiveSelfDraw = flags.selfDraw || flags.kongDraw;

  if (
    isClosedHand &&
    options.countMenQing &&
    (!effectiveSelfDraw || options.menQingWithSelfDraw)
  ) {
    items.push({ id: 'men_qing', nameZh: '門前清', nameEn: 'Concealed', faan: 1 });
  }
  if (effectiveSelfDraw) {
    items.push({ id: 'self_draw', nameZh: '自摸', nameEn: 'Self-Draw', faan: 1 });
  }
  if (flags.kongDraw) {
    items.push({ id: 'kong_draw', nameZh: '槓上開花', nameEn: 'Kong Bloom', faan: 1 });
  }
  if (flags.robbingKong && !effectiveSelfDraw) {
    items.push({ id: 'robbing_kong', nameZh: '搶槓', nameEn: 'Rob Kong', faan: 1 });
  }
  if (flags.lastTile) {
    items.push({ id: 'last_tile', nameZh: '海底撈月', nameEn: 'Last Tile', faan: 1 });
  }
  return items;
}

function evaluateCandidate(
  items: HkFaanItem[],
  minFaan: number,
  maxFaan: number,
  expectedHandCount: number,
  actualHandCount: number
): HkAnalysisResult {
  const rawFaan = items.reduce((sum, item) => sum + item.faan, 0);
  const effectiveFaan = Math.min(rawFaan, maxFaan);
  return {
    valid: true,
    expectedHandCount,
    actualHandCount,
    items,
    rawFaan,
    effectiveFaan,
    isLimit: rawFaan >= maxFaan,
    meetsMin: rawFaan >= minFaan,
    breakdownZh: items.map((i) => i.nameZh).join('、'),
    breakdownEn: items.map((i) => i.nameEn).join(', '),
  };
}

function scoreDecomposition(params: {
  decomp: HandDecomp;
  melds: HkMeld[];
  flowers: FlowerTileId[];
  prevailingWind: Wind;
  seatWind: Wind;
  flags: HkWinFlags;
  options: HkRuleOptions;
}): HkFaanItem[] {
  const { decomp, melds, flowers, prevailingWind, seatWind, flags, options } = params;

  const allMelds: UnifiedMeld[] = [
    ...melds.map((m) => ({
      type: m.type,
      indices: m.tiles.map((t) => TILE_INDEX_MAP[t]),
    })),
    ...decomp.concealedMelds.map((cm) => ({
      type: cm.type,
      indices: cm.indices,
    })),
  ];

  const isClosedHand = melds.every((m) => m.type === 'closed_kong');
  const allPungs = allMelds.every((m) => m.type !== 'chi');
  const allChis = allMelds.every((m) => m.type === 'chi');
  const fourKongs =
    melds.length === 4 &&
    melds.every((m) => m.type === 'open_kong' || m.type === 'closed_kong');

  let hasM = false;
  let hasP = false;
  let hasS = false;
  let hasHonor = false;
  let hasTerminal = false;
  let hasSimple = false;

  const inspectIndex = (idx: number) => {
    const suit = getSuitCode(idx);
    if (suit === 'm') hasM = true;
    else if (suit === 'p') hasP = true;
    else if (suit === 's') hasS = true;
    else hasHonor = true;
    if (isTerminalIndex(idx)) hasTerminal = true;
    if (isSimpleIndex(idx)) hasSimple = true;
  };

  inspectIndex(decomp.pairIdx);
  for (const m of allMelds) {
    for (const idx of m.indices) inspectIndex(idx);
  }

  const suitCount = Number(hasM) + Number(hasP) + Number(hasS);
  const isAllHonors = suitCount === 0 && hasHonor;
  const isAllTerminals = !hasHonor && !hasSimple && hasTerminal;
  const isFullFlush = suitCount === 1 && !hasHonor;
  const isHalfFlush = suitCount === 1 && hasHonor;
  const isMixedTerminals =
    !isAllHonors && !isAllTerminals && !hasSimple && allPungs && hasHonor && hasTerminal;

  const windPungs = new Set<number>();
  const dragonPungs = new Set<number>();
  for (const m of allMelds) {
    if (m.type === 'chi') continue;
    const lead = m.indices[0];
    if (lead >= 27 && lead <= 30) windPungs.add(lead);
    if (lead >= 31 && lead <= 33) dragonPungs.add(lead);
  }

  const isBigFourWinds = windPungs.size === 4;
  const isSmallFourWinds =
    windPungs.size === 3 && decomp.pairIdx >= 27 && decomp.pairIdx <= 30;
  const isBigThreeDragons = dragonPungs.size === 3;
  const isSmallThreeDragons =
    dragonPungs.size === 2 && decomp.pairIdx >= 31 && decomp.pairIdx <= 33;

  const effectiveSelfDraw = flags.selfDraw || flags.kongDraw;
  const isKanKanHu =
    allPungs && isClosedHand && (effectiveSelfDraw || flags.allConcealedWait);

  if (fourKongs) {
    return [{ id: 'four_kongs', nameZh: '十八羅漢', nameEn: 'Four Kongs', faan: 13 }];
  }
  if (isBigFourWinds) {
    return [{ id: 'big_four_winds', nameZh: '大四喜', nameEn: 'Big Four Winds', faan: 13 }];
  }
  if (isAllHonors) {
    return [{ id: 'all_honors', nameZh: '字一色', nameEn: 'All Honors', faan: 10 }];
  }
  if (isAllTerminals) {
    return [{ id: 'all_terminals', nameZh: '清么九', nameEn: 'All Terminals', faan: 10 }];
  }

  const items: HkFaanItem[] = [];

  if (isBigThreeDragons) {
    items.push({ id: 'big_three_dragons', nameZh: '大三元', nameEn: 'Big Three Dragons', faan: 8 });
  } else if (isSmallThreeDragons) {
    items.push({ id: 'small_three_dragons', nameZh: '小三元', nameEn: 'Small Three Dragons', faan: 5 });
  } else {
    if (dragonPungs.has(31)) items.push({ id: 'red_dragon', nameZh: '紅中', nameEn: 'Red Dragon', faan: 1 });
    if (dragonPungs.has(32)) items.push({ id: 'green_dragon', nameZh: '發財', nameEn: 'Green Dragon', faan: 1 });
    if (dragonPungs.has(33)) items.push({ id: 'white_dragon', nameZh: '白板', nameEn: 'White Dragon', faan: 1 });
  }

  if (isSmallFourWinds) {
    items.push({ id: 'small_four_winds', nameZh: '小四喜', nameEn: 'Small Four Winds', faan: 6 });
  } else {
    const prevIdx = WIND_TO_TILE_INDEX[prevailingWind];
    const seatIdx = WIND_TO_TILE_INDEX[seatWind];
    if (windPungs.has(prevIdx)) {
      items.push({
        id: 'prevailing_wind',
        nameZh: `圈風(${TILE_META[NORMAL_TILES[prevIdx]].labelZh})`,
        nameEn: `Round Wind (${TILE_META[NORMAL_TILES[prevIdx]].labelEn})`,
        faan: 1,
      });
    }
    if (windPungs.has(seatIdx)) {
      items.push({
        id: 'seat_wind',
        nameZh: `門風(${TILE_META[NORMAL_TILES[seatIdx]].labelZh})`,
        nameEn: `Seat Wind (${TILE_META[NORMAL_TILES[seatIdx]].labelEn})`,
        faan: 1,
      });
    }
  }

  if (isFullFlush) {
    items.push({ id: 'full_flush', nameZh: '清一色', nameEn: 'Full Flush', faan: 7 });
  } else if (isHalfFlush) {
    items.push({ id: 'half_flush', nameZh: '混一色', nameEn: 'Half Flush', faan: 3 });
  }

  if (isKanKanHu) {
    items.push({ id: 'kan_kan_hu', nameZh: '坎坎糊', nameEn: 'All Concealed Pungs', faan: 8 });
  } else if (allPungs) {
    items.push({ id: 'all_pungs', nameZh: '對對糊', nameEn: 'All Pungs', faan: 3 });
  } else if (allChis && options.countPingHu) {
    items.push({ id: 'ping_hu', nameZh: '平糊', nameEn: 'All Sequences', faan: 1 });
  }

  if (isMixedTerminals) {
    items.push({ id: 'mixed_terminals', nameZh: '混幺九', nameEn: 'Mixed Terminals', faan: 1 });
  }

  if (!isKanKanHu) {
    items.push(...getBonusFlagItems(flags, isClosedHand, options));
  } else {
    if (flags.kongDraw) items.push({ id: 'kong_draw', nameZh: '槓上開花', nameEn: 'Kong Bloom', faan: 1 });
    if (flags.lastTile) items.push({ id: 'last_tile', nameZh: '海底撈月', nameEn: 'Last Tile', faan: 1 });
  }

  items.push(
    ...getFlowerItems(
      flowers,
      seatWind,
      options.countFlowers,
      options.countNoFlower
    )
  );
  return items;
}

export function analyzeHkHand(params: {
  handTiles: NormalTileId[];
  melds: HkMeld[];
  flowers: FlowerTileId[];
  prevailingWind: Wind;
  seatWind: Wind;
  flags: HkWinFlags;
  options: HkRuleOptions;
  minFaan: number;
  maxFaan: number;
}): HkAnalysisResult {
  const {
    handTiles,
    melds,
    flowers,
    prevailingWind,
    seatWind,
    flags,
    options,
    minFaan,
    maxFaan,
  } = params;

  const expectedHandCount = (4 - melds.length) * 3 + 2;
  const actualHandCount = handTiles.length;

  const totalCounts = new Array<number>(34).fill(0);
  const handCounts = new Array<number>(34).fill(0);
  for (const t of handTiles) {
    const idx = TILE_INDEX_MAP[t];
    handCounts[idx] += 1;
    totalCounts[idx] += 1;
  }
  for (const m of melds) {
    for (const t of m.tiles) {
      totalCounts[TILE_INDEX_MAP[t]] += 1;
    }
  }
  if (totalCounts.some((c) => c > 4)) {
    return {
      valid: false,
      reason: 'invalid_counts',
      expectedHandCount,
      actualHandCount,
      items: [],
      rawFaan: 0,
      effectiveFaan: 0,
      isLimit: false,
      meetsMin: false,
      breakdownZh: '',
      breakdownEn: '',
    };
  }

  const uniqueFlowers = new Set<FlowerTileId>(flowers);
  const flowerInstantWin: HkAnalysisResult | null =
    options.countFlowers && uniqueFlowers.size === 8
      ? evaluateCandidate(
          [{ id: 'eight_flowers', nameZh: '八仙過海', nameEn: 'All 8 Flowers', faan: 8 }],
          minFaan,
          maxFaan,
          expectedHandCount,
          actualHandCount
        )
      : options.countFlowers && uniqueFlowers.size === 7
      ? evaluateCandidate(
          [
            {
              id: 'flower_hand',
              nameZh: '花糊(7花)',
              nameEn: 'Flower Hand (7)',
              faan: FLOWER_HAND_FAAN,
            },
          ],
          minFaan,
          maxFaan,
          expectedHandCount,
          actualHandCount
        )
      : null;

  if (actualHandCount < expectedHandCount) {
    if (flowerInstantWin) return flowerInstantWin;
    return {
      valid: false,
      reason: 'incomplete',
      expectedHandCount,
      actualHandCount,
      items: [],
      rawFaan: 0,
      effectiveFaan: 0,
      isLimit: false,
      meetsMin: false,
      breakdownZh: '',
      breakdownEn: '',
    };
  }
  if (actualHandCount > expectedHandCount) {
    if (flowerInstantWin) return flowerInstantWin;
    return {
      valid: false,
      reason: 'too_many',
      expectedHandCount,
      actualHandCount,
      items: [],
      rawFaan: 0,
      effectiveFaan: 0,
      isLimit: false,
      meetsMin: false,
      breakdownZh: '',
      breakdownEn: '',
    };
  }

  const orphansWin = isThirteenOrphans(handCounts, melds.length);
  const nineGatesWin = isNineGates(handCounts, melds.length);
  const decomps = findStandardDecompositions(handCounts, 4 - melds.length);

  if (!orphansWin && !nineGatesWin && decomps.length === 0) {
    if (flowerInstantWin) return flowerInstantWin;
    return {
      valid: false,
      reason: 'no_win',
      expectedHandCount,
      actualHandCount,
      items: [],
      rawFaan: 0,
      effectiveFaan: 0,
      isLimit: false,
      meetsMin: false,
      breakdownZh: '',
      breakdownEn: '',
    };
  }

  const buildSpecialItems = (base: HkFaanItem): HkFaanItem[] => {
    const list: HkFaanItem[] = [base];
    if (flags.heavenOrEarth !== "none") {
      list.push({
        id: flags.heavenOrEarth,
        nameZh: flags.heavenOrEarth === "heaven" ? "天糊" : "地糊",
        nameEn: flags.heavenOrEarth === "heaven" ? "Heavenly Hand" : "Earthly Hand",
        faan: maxFaan,
      });
    } else {
      if (flags.selfDraw) {
        list.push({ id: "self_draw", nameZh: "自摸", nameEn: "Self-Draw", faan: 1 });
      } else if (flags.robbingKong) {
        list.push({ id: "robbing_kong", nameZh: "搶槓", nameEn: "Rob Kong", faan: 1 });
      }
      if (flags.lastTile) {
        list.push({ id: "last_tile", nameZh: "海底撈月", nameEn: "Last Tile", faan: 1 });
      }
    }
    if (!flowerInstantWin) {
      list.push(
        ...getFlowerItems(
          flowers,
          seatWind,
          options.countFlowers,
          options.countNoFlower
        )
      );
    }
    return list;
  };

  if (flags.heavenOrEarth !== "none" && !orphansWin && !nineGatesWin) {
    const labelZh = flags.heavenOrEarth === "heaven" ? "天糊" : "地糊";
    const labelEn = flags.heavenOrEarth === "heaven" ? "Heavenly Hand" : "Earthly Hand";
    return evaluateCandidate(
      [{ id: flags.heavenOrEarth, nameZh: labelZh, nameEn: labelEn, faan: maxFaan }],
      minFaan,
      maxFaan,
      expectedHandCount,
      actualHandCount
    );
  }

  const candidates: HkAnalysisResult[] = [];
  if (flowerInstantWin) {
    candidates.push(flowerInstantWin);
  }

  if (orphansWin) {
    candidates.push(
      evaluateCandidate(
        buildSpecialItems({
          id: "thirteen_orphans",
          nameZh: "十三幺",
          nameEn: "Thirteen Orphans",
          faan: 13,
        }),
        minFaan,
        maxFaan,
        expectedHandCount,
        actualHandCount
      )
    );
  }

  if (nineGatesWin) {
    candidates.push(
      evaluateCandidate(
        buildSpecialItems({
          id: "nine_gates",
          nameZh: "九子連環",
          nameEn: "Nine Gates",
          faan: 10,
        }),
        minFaan,
        maxFaan,
        expectedHandCount,
        actualHandCount
      )
    );
  }

  if (flags.heavenOrEarth !== "none") {
    candidates.sort((a, b) => b.rawFaan - a.rawFaan);
    return candidates[0];
  }

  for (const decomp of decomps) {
    const items = scoreDecomposition({
      decomp,
      melds,
      flowers,
      prevailingWind,
      seatWind,
      flags,
      options,
    });
    candidates.push(
      evaluateCandidate(items, minFaan, maxFaan, expectedHandCount, actualHandCount)
    );
  }

  candidates.sort((a, b) => b.rawFaan - a.rawFaan);
  return candidates[0];
}
