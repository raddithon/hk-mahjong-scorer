import type { Wind } from './scoring';

export type Suit = 'm' | 'p' | 's';

export type NormalTileId =
  | 'm1' | 'm2' | 'm3' | 'm4' | 'm5' | 'm6' | 'm7' | 'm8' | 'm9'
  | 'p1' | 'p2' | 'p3' | 'p4' | 'p5' | 'p6' | 'p7' | 'p8' | 'p9'
  | 's1' | 's2' | 's3' | 's4' | 's5' | 's6' | 's7' | 's8' | 's9'
  | 'z1' | 'z2' | 'z3' | 'z4' | 'z5' | 'z6' | 'z7';

export type FlowerTileId =
  | 'f1' | 'f2' | 'f3' | 'f4'
  | 'f5' | 'f6' | 'f7' | 'f8';

export type HkTileId = NormalTileId | FlowerTileId;

export interface TileMeta {
  id: HkTileId;
  group: Suit | 'wind' | 'dragon' | 'season' | 'plant';
  rank: number;
  labelZh: string;
  labelEn: string;
  topText: string;
  bottomText: string;
  textClass: string;
}

const ZH_NUMS = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'] as const;

const SUIT_M_TILES: readonly NormalTileId[] = [
  'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8', 'm9',
];
const SUIT_P_TILES: readonly NormalTileId[] = [
  'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9',
];
const SUIT_S_TILES: readonly NormalTileId[] = [
  's1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9',
];
export const HONOR_TILES: readonly NormalTileId[] = [
  'z1', 'z2', 'z3', 'z4', 'z5', 'z6', 'z7',
];
export const FLOWER_TILES: readonly FlowerTileId[] = [
  'f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'f8',
];
export const SEASON_TILES: readonly FlowerTileId[] = ['f1', 'f2', 'f3', 'f4'];
export const PLANT_TILES: readonly FlowerTileId[] = ['f5', 'f6', 'f7', 'f8'];

export const SUIT_GROUPS: { suit: Suit; labelZh: string; labelEn: string; tiles: readonly NormalTileId[] }[] = [
  { suit: 'm', labelZh: '萬子', labelEn: 'Wan', tiles: SUIT_M_TILES },
  { suit: 'p', labelZh: '筒子', labelEn: 'Pin', tiles: SUIT_P_TILES },
  { suit: 's', labelZh: '索子', labelEn: 'Sou', tiles: SUIT_S_TILES },
];

export const NORMAL_TILES: readonly NormalTileId[] = [
  ...SUIT_M_TILES,
  ...SUIT_P_TILES,
  ...SUIT_S_TILES,
  ...HONOR_TILES,
];

export const TILE_INDEX_MAP: Record<NormalTileId, number> = Object.fromEntries(
  NORMAL_TILES.map((id, idx) => [id, idx])
) as Record<NormalTileId, number>;

export const WIND_TO_TILE_INDEX: Record<Wind, number> = {
  E: 27,
  S: 28,
  W: 29,
  N: 30,
};

export const WIND_TO_FLOWER_NUM: Record<Wind, number> = {
  E: 1,
  S: 2,
  W: 3,
  N: 4,
};

export const ORPHAN_INDICES: readonly number[] = [
  0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33,
];

function buildMeta(): Record<HkTileId, TileMeta> {
  const entries: TileMeta[] = [];

  for (let r = 1; r <= 9; r++) {
    entries.push({
      id: `m${r}` as NormalTileId,
      group: 'm',
      rank: r,
      labelZh: `${ZH_NUMS[r]}萬`,
      labelEn: `${r}M`,
      topText: ZH_NUMS[r],
      bottomText: '萬',
      textClass: 'text-red-600',
    });
  }
  for (let r = 1; r <= 9; r++) {
    entries.push({
      id: `p${r}` as NormalTileId,
      group: 'p',
      rank: r,
      labelZh: `${r}筒`,
      labelEn: `${r}P`,
      topText: String(r),
      bottomText: '筒',
      textClass: 'text-sky-700',
    });
  }
  for (let r = 1; r <= 9; r++) {
    entries.push({
      id: `s${r}` as NormalTileId,
      group: 's',
      rank: r,
      labelZh: `${r}索`,
      labelEn: `${r}S`,
      topText: String(r),
      bottomText: '索',
      textClass: 'text-emerald-700',
    });
  }

  entries.push(
    { id: 'z1', group: 'wind', rank: 1, labelZh: '東', labelEn: 'East', topText: '東', bottomText: '', textClass: 'text-zinc-900' },
    { id: 'z2', group: 'wind', rank: 2, labelZh: '南', labelEn: 'South', topText: '南', bottomText: '', textClass: 'text-zinc-900' },
    { id: 'z3', group: 'wind', rank: 3, labelZh: '西', labelEn: 'West', topText: '西', bottomText: '', textClass: 'text-zinc-900' },
    { id: 'z4', group: 'wind', rank: 4, labelZh: '北', labelEn: 'North', topText: '北', bottomText: '', textClass: 'text-zinc-900' },
    { id: 'z5', group: 'dragon', rank: 5, labelZh: '中', labelEn: 'Red', topText: '中', bottomText: '', textClass: 'text-red-600' },
    { id: 'z6', group: 'dragon', rank: 6, labelZh: '發', labelEn: 'Green', topText: '發', bottomText: '', textClass: 'text-emerald-700' },
    { id: 'z7', group: 'dragon', rank: 7, labelZh: '白', labelEn: 'White', topText: '白', bottomText: '', textClass: 'text-sky-800' },
    { id: 'f1', group: 'season', rank: 1, labelZh: '春', labelEn: 'Spring', topText: '春', bottomText: '1', textClass: 'text-rose-600' },
    { id: 'f2', group: 'season', rank: 2, labelZh: '夏', labelEn: 'Summer', topText: '夏', bottomText: '2', textClass: 'text-rose-600' },
    { id: 'f3', group: 'season', rank: 3, labelZh: '秋', labelEn: 'Autumn', topText: '秋', bottomText: '3', textClass: 'text-rose-600' },
    { id: 'f4', group: 'season', rank: 4, labelZh: '冬', labelEn: 'Winter', topText: '冬', bottomText: '4', textClass: 'text-rose-600' },
    { id: 'f5', group: 'plant', rank: 1, labelZh: '梅', labelEn: 'Plum', topText: '梅', bottomText: '1', textClass: 'text-sky-700' },
    { id: 'f6', group: 'plant', rank: 2, labelZh: '蘭', labelEn: 'Orchid', topText: '蘭', bottomText: '2', textClass: 'text-sky-700' },
    { id: 'f7', group: 'plant', rank: 3, labelZh: '竹', labelEn: 'Bamboo', topText: '竹', bottomText: '3', textClass: 'text-sky-700' },
    { id: 'f8', group: 'plant', rank: 4, labelZh: '菊', labelEn: 'Mum', topText: '菊', bottomText: '4', textClass: 'text-sky-700' }
  );

  return Object.fromEntries(entries.map((meta) => [meta.id, meta])) as Record<HkTileId, TileMeta>;
}

export const TILE_META: Record<HkTileId, TileMeta> = buildMeta();

export function isSuitedTile(tile: NormalTileId): boolean {
  return tile[0] === 'm' || tile[0] === 'p' || tile[0] === 's';
}

export function getChiTiles(
  tile: NormalTileId
): [NormalTileId, NormalTileId, NormalTileId] | null {
  if (!isSuitedTile(tile)) return null;
  const suit = tile[0] as Suit;
  const rank = Number(tile[1]);
  const start = Math.min(7, Math.max(1, rank));
  return [
    `${suit}${start}` as NormalTileId,
    `${suit}${start + 1}` as NormalTileId,
    `${suit}${start + 2}` as NormalTileId,
  ];
}

export function sortNormalTiles(tiles: NormalTileId[]): NormalTileId[] {
  return [...tiles].sort((a, b) => TILE_INDEX_MAP[a] - TILE_INDEX_MAP[b]);
}
