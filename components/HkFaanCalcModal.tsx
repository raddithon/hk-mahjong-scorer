'use client';

import { useMemo, useState } from 'react';
import { useLang } from './LangProvider';
import {
  formatMoney,
  getDiscardPayout,
  WIND_ORDER,
  type MatchConfig,
  type Wind,
} from '@/lib/scoring';
import {
  analyzeHkHand,
  DEFAULT_HK_RULE_OPTIONS,
  DEFAULT_HK_WIN_FLAGS,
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
  TILE_META,
  type FlowerTileId,
  type HkTileId,
  type NormalTileId,
} from '@/lib/hkTiles';

export interface HkFaanCalcResult {
  faan: number;
  breakdown: string;
}

interface HkFaanCalcModalProps {
  config: MatchConfig;
  initialPrevailingWind: Wind;
  initialSeatWind: Wind;
  initialSelfDraw?: boolean;
  playerLabel?: string;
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
  { id: 'kong_draw', zh: '槓上開花', en: 'Kong Bloom', faan: 1, maxCount: 1, group: 'basic' },
  { id: 'flower_draw', zh: '花上食糊', en: 'Flower Bloom', faan: 1, maxCount: 1, group: 'basic' },
  { id: 'last_tile', zh: '海底撈月', en: 'Last Tile', faan: 1, maxCount: 1, group: 'basic' },
  { id: 'robbing_kong', zh: '搶槓', en: 'Rob Kong', faan: 1, maxCount: 1, group: 'basic' },
  { id: 'all_pungs', zh: '對對糊', en: 'All Pungs', faan: 3, maxCount: 1, group: 'pattern' },
  { id: 'half_flush', zh: '混一色', en: 'Half Flush', faan: 3, maxCount: 1, group: 'pattern' },
  { id: 'mixed_term', zh: '花么九(+1)', en: 'Mix Term(+1)', faan: 1, maxCount: 1, group: 'pattern' },
  { id: 'small_dragons', zh: '小三元', en: 'Sm Dragons', faan: 5, maxCount: 1, group: 'pattern' },
  { id: 'small_winds', zh: '小四喜', en: 'Sm Winds', faan: 6, maxCount: 1, group: 'pattern' },
  { id: 'full_flush', zh: '清一色', en: 'Full Flush', faan: 7, maxCount: 1, group: 'pattern' },
  { id: 'big_dragons', zh: '大三元', en: 'Big Dragons', faan: 8, maxCount: 1, group: 'pattern' },
  { id: 'eight_flowers', zh: '八仙過海', en: '8 Flowers', faan: 8, maxCount: 1, group: 'limit' },
  { id: 'kan_kan_hu', zh: '坎坎糊', en: 'KanKanHu', faan: 8, maxCount: 1, group: 'limit' },
  { id: 'all_honors', zh: '字一色', en: 'All Honors', faan: 10, maxCount: 1, group: 'limit' },
  { id: 'all_terminals', zh: '清么九', en: 'All Terms', faan: 10, maxCount: 1, group: 'limit' },
  { id: 'nine_gates', zh: '九寶蓮燈', en: 'Nine Gates', faan: 10, maxCount: 1, group: 'limit' },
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

function TileFace({
  tileId,
  size = 'md',
}: {
  tileId: HkTileId;
  size?: 'sm' | 'md';
}) {
  const meta = TILE_META[tileId];
  const isWhite = tileId === 'z7';
  const boxCls =
    size === 'sm'
      ? 'h-9 w-7 rounded border-b-2 text-xs'
      : 'h-11 w-[34px] rounded-md border-b-[3px] text-sm';

  return (
    <span
      className={`inline-flex flex-col items-center justify-center border border-stone-300 border-b-stone-400 bg-amber-50 font-black leading-none shadow-sm ${boxCls} ${meta.textClass}`}
    >
      {isWhite ? (
        <span className="flex h-5/6 w-4/5 items-center justify-center rounded-sm border-2 border-sky-700/80 text-[10px] font-bold">
          白
        </span>
      ) : (
        <>
          <span>{meta.topText}</span>
          {meta.bottomText && (
            <span
              className={
                size === 'sm'
                  ? 'mt-0.5 text-[9px] font-extrabold opacity-85'
                  : 'mt-0.5 text-[10px] font-extrabold opacity-85'
              }
            >
              {meta.bottomText}
            </span>
          )}
        </>
      )}
    </span>
  );
}

export function HkFaanCalcModal({
  config,
  initialPrevailingWind,
  initialSeatWind,
  initialSelfDraw = false,
  playerLabel,
  onClose,
  onApply,
}: HkFaanCalcModalProps) {
  const { lang, t } = useLang();
  const isZh = lang === 'zh-HK';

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
  const [options, setOptions] = useState<HkRuleOptions>(DEFAULT_HK_RULE_OPTIONS);
  const [showOpts, setShowOpts] = useState(false);

  const [quickCounts, setQuickCounts] = useState<Record<string, number>>(
    (): Record<string, number> => {
      if (initialSelfDraw) return { self_draw: 1 };
      return {};
    }
  );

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

  const quickSummary = useMemo(() => {
    let raw = 0;
    const names: string[] = [];
    for (const chip of QUICK_CHIPS) {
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
      breakdown: names.join(isZh ? '、' : ', '),
    };
  }, [quickCounts, config.minFaan, config.maxFaan, isZh]);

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
    if (brush === 'flower') return;
    if (brush === 'hand') {
      if (handTiles.length >= expectedHandCount) return;
      if ((usedCounts[tile] ?? 0) >= 4) return;
      setHandTiles((prev) => sortNormalTiles([...prev, tile]));
      return;
    }

    if (melds.length >= 4) return;

    const meldType: HkMeldType = brush;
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
      | 'flowerDraw'
      | 'allConcealedWait'
  ) {
    setFlags((prev) => {
      const nextVal = !prev[key];
      const next: HkWinFlags = { ...prev, [key]: nextVal };
      if ((key === 'kongDraw' || key === 'flowerDraw') && nextVal) {
        next.selfDraw = true;
        next.robbingKong = false;
      } else if (key === 'robbingKong' && nextVal) {
        next.selfDraw = false;
        next.kongDraw = false;
        next.flowerDraw = false;
      } else if (key === 'selfDraw' && nextVal) {
        next.robbingKong = false;
      } else if (key === 'selfDraw' && !nextVal) {
        next.kongDraw = false;
        next.flowerDraw = false;
      }
      return next;
    });
  }

  function handleBumpQuickChip(chip: QuickChip, delta: number) {
    setQuickCounts((prev) => {
      const cur = prev[chip.id] ?? 0;
      const next = Math.max(0, Math.min(chip.maxCount, cur + delta));
      if (next === 0) {
        const copy = { ...prev };
        delete copy[chip.id];
        return copy;
      }
      return { ...prev, [chip.id]: next };
    });
  }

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

        {/* Scrollable Body */}
        <div className="flex-1 space-y-3.5 overflow-y-auto px-4 py-3.5">
          {mode === 'tiles' ? (
            <>
              {/* Winds + Rule Options Toggle */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-2">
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
                <button
                  type="button"
                  onClick={() => setShowOpts((prev) => !prev)}
                  className="font-semibold text-amber-300 hover:text-amber-200"
                >
                  {showOpts
                    ? isZh
                      ? '收起選項 ▴'
                      : 'Rules ▴'
                    : isZh
                    ? '規則選項 ▾'
                    : 'Rules ▾'}
                </button>
              </div>

              {showOpts && (
                <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-emerald-800 bg-emerald-900/50 p-2.5 text-[11px] text-emerald-100">
                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={options.countFlowers}
                      onChange={(e) =>
                        setOptions((p) => ({ ...p, countFlowers: e.target.checked }))
                      }
                      className="accent-amber-400"
                    />
                    {isZh ? '計花牌（無/正/一台花）' : 'Count flowers'}
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={options.countPingHu}
                      onChange={(e) =>
                        setOptions((p) => ({ ...p, countPingHu: e.target.checked }))
                      }
                      className="accent-amber-400"
                    />
                    {isZh ? '計平糊 (+1番)' : 'Count Ping Hu (+1F)'}
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={options.countMenQing}
                      onChange={(e) =>
                        setOptions((p) => ({ ...p, countMenQing: e.target.checked }))
                      }
                      className="accent-amber-400"
                    />
                    {isZh ? '計門前清 (+1番)' : 'Count Concealed (+1F)'}
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      disabled={!options.countMenQing}
                      checked={options.menQingWithSelfDraw}
                      onChange={(e) =>
                        setOptions((p) => ({
                          ...p,
                          menQingWithSelfDraw: e.target.checked,
                        }))
                      }
                      className="accent-amber-400 disabled:opacity-40"
                    />
                    {isZh ? '門清與自摸疊計' : 'Stack Concealed+SD'}
                  </label>
                </div>
              )}

              {/* Selected Hand Display */}
              <div className="space-y-2 rounded-2xl border border-emerald-800 bg-emerald-900/50 p-3">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-emerald-200">
                    {isZh
                      ? `手牌 ${handTiles.length} / ${expectedHandCount}（點牌移除）`
                      : `Hand ${handTiles.length} / ${expectedHandCount} (tap to remove)`}
                  </span>
                  <span className="text-emerald-300/75 tabular-nums">
                    {isZh ? `副露 ${melds.length}/4` : `Melds ${melds.length}/4`}
                    {flowers.length > 0 ? ` · ${isZh ? '花' : 'F'} ${flowers.length}` : ''}
                  </span>
                </div>

                {handTiles.length === 0 && melds.length === 0 && flowers.length === 0 ? (
                  <p className="py-3 text-center text-xs text-emerald-300/55">
                    {isZh
                      ? '請於下方點選 14 張食糊牌（或先加入副露再補手牌）'
                      : 'Tap tiles below to build a 14-tile winning hand'}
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
                            className="active:scale-90"
                            title={isZh ? '點擊移除' : 'Tap to remove'}
                          >
                            <TileFace tileId={tile} size="sm" />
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
                            className={`flex items-center gap-0.5 rounded-lg border px-1.5 py-1 active:scale-95 ${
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
                              <TileFace key={ti} tileId={tId} size="sm" />
                            ))}
                          </button>
                        ))}
                      </div>
                    )}

                    {flowers.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {flowers.map((f) => (
                          <button
                            key={f}
                            type="button"
                            onClick={() => handleToggleFlower(f)}
                            className="active:scale-90"
                          >
                            <TileFace tileId={f} size="sm" />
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
                  ).map(([b, label]) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => setBrush(b)}
                      className={`rounded-lg py-1.5 text-[11px] font-bold transition ${
                        brush === b
                          ? 'bg-amber-400 text-emerald-950'
                          : 'border border-emerald-700 bg-emerald-900/60 text-emerald-100'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {brush === 'chi' && (
                  <p className="text-[10px] text-amber-200/80">
                    {isZh
                      ? '點選順子第一隻（如點 8/9 自動組成 7-8-9）'
                      : 'Tap first tile of run (8/9 auto-builds 7-8-9)'}
                  </p>
                )}
              </div>

              {/* Tile Palette */}
              {brush === 'flower' ? (
                <div className="space-y-1.5 rounded-xl border border-emerald-800 bg-emerald-900/40 p-2.5">
                  <p className="text-[10px] font-semibold text-emerald-300">
                    {isZh ? '花牌（點擊開關）' : 'Flowers (tap to toggle)'}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {FLOWER_TILES.map((f) => {
                      const active = flowers.includes(f);
                      return (
                        <button
                          key={f}
                          type="button"
                          onClick={() => handleToggleFlower(f)}
                          className={`rounded-lg p-0.5 transition active:scale-90 ${
                            active
                              ? 'ring-2 ring-amber-400'
                              : 'opacity-65 hover:opacity-100'
                          }`}
                        >
                          <TileFace tileId={f} />
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="space-y-2 rounded-xl border border-emerald-800 bg-emerald-900/40 p-2.5">
                  {SUIT_GROUPS.map((grp) => (
                    <div key={grp.suit} className="space-y-1">
                      <p className="text-[10px] font-semibold text-emerald-300/85">
                        {isZh ? grp.labelZh : grp.labelEn}
                      </p>
                      <div className="grid grid-cols-9 gap-1">
                        {grp.tiles.map((tile) => {
                          const count = usedCounts[tile] ?? 0;
                          const disabled =
                            brush === 'hand'
                              ? count >= 4 || handTiles.length >= expectedHandCount
                              : melds.length >= 4 ||
                                (brush === 'chi'
                                  ? !canAddTiles(getChiTiles(tile) ?? [])
                                  : count + (brush === 'pon' ? 3 : 4) > 4);
                          return (
                            <button
                              key={tile}
                              type="button"
                              disabled={disabled}
                              onClick={() => handleTapNormalTile(tile)}
                              className="relative flex justify-center transition active:scale-90 disabled:opacity-25"
                            >
                              <TileFace tileId={tile} size="sm" />
                              {count > 0 && (
                                <span className="absolute -top-1 -right-0.5 rounded-full bg-emerald-950 px-1 text-[8px] font-bold text-amber-300 ring-1 ring-amber-400/60">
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
                    <div className="grid grid-cols-7 gap-1">
                      {HONOR_TILES.map((tile) => {
                        const count = usedCounts[tile] ?? 0;
                        const disabled =
                          brush === 'chi' ||
                          (brush === 'hand'
                            ? count >= 4 || handTiles.length >= expectedHandCount
                            : melds.length >= 4 ||
                              count + (brush === 'pon' ? 3 : 4) > 4);
                        return (
                          <button
                            key={tile}
                            type="button"
                            disabled={disabled}
                            onClick={() => handleTapNormalTile(tile)}
                            className="relative flex justify-center transition active:scale-90 disabled:opacity-25"
                          >
                            <TileFace tileId={tile} size="sm" />
                            {count > 0 && (
                              <span className="absolute -top-1 -right-0.5 rounded-full bg-emerald-950 px-1 text-[8px] font-bold text-amber-300 ring-1 ring-amber-400/60">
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
                      ['flowerDraw', isZh ? '花上食糊' : 'Flower Bloom'],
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
              ).map(([groupKey, title]) => (
                <div key={groupKey} className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-emerald-200">
                    {title}
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {QUICK_CHIPS.filter((c) => c.group === groupKey).map((chip) => {
                      const cnt = quickCounts[chip.id] ?? 0;
                      if (chip.maxCount === 1) {
                        return (
                          <button
                            key={chip.id}
                            type="button"
                            onClick={() =>
                              handleBumpQuickChip(chip, cnt > 0 ? -1 : 1)
                            }
                            className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-bold transition active:scale-95 ${
                              cnt > 0
                                ? 'border-amber-300 bg-amber-400 text-emerald-950'
                                : 'border-emerald-700 bg-emerald-900/60 text-emerald-100'
                            }`}
                          >
                            <span className="truncate">
                              {isZh ? chip.zh : chip.en}
                            </span>
                            <span className="ml-1 shrink-0 tabular-nums opacity-85">
                              {chip.faan}
                              {t.faanUnit}
                            </span>
                          </button>
                        );
                      }
                      return (
                        <div
                          key={chip.id}
                          className={`flex items-center justify-between rounded-xl border px-2 py-1.5 text-xs font-bold ${
                            cnt > 0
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
                              disabled={cnt <= 0}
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
                              disabled={cnt >= chip.maxCount}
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
              ))}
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
                  : isZh
                  ? '未組成有效食糊牌型（需 4 組搭子 + 1 對眼，或十三幺）'
                  : 'Not a valid winning hand (4 melds + 1 pair, or 13 Orphans)'}
              </p>
            ) : activeRaw === 0 ? (
              <p className="text-xs font-semibold text-amber-200">
                {isZh
                  ? '雞糊（0 番）— 未夠 3 番起糊'
                  : 'Chicken hand (0F) — below minimum'}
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
          {onApply ? (
            <button
              type="button"
              disabled={!activeReady}
              onClick={() =>
                onApply({
                  faan: activeFaan,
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
