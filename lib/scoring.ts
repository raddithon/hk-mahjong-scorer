export type Wind = 'E' | 'S' | 'W' | 'N';
export const WIND_ORDER: Wind[] = ['E', 'S', 'W', 'N'];

export type MaxFaan = 8 | 10 | 13;
export type MaxMoney = 32 | 64 | 128 | 256 | 512 | 1024 | 2048;
export type Progression = 'half' | 'full';
export type DiscardRule = 'full' | 'split';
export type RoundType = 'discard' | 'self_draw' | 'bao_self_draw' | 'draw' | 'manual';

export interface MatchConfig {
  minFaan: 3;
  maxFaan: MaxFaan;
  maxMoney: MaxMoney;
  progression: Progression;
  discardRule: DiscardRule;
  trackDealer: boolean;
}

export interface Player {
  id: string;
  name: string;
  seat: Wind;
}

export interface Round {
  id: string;
  roundNumber: number;
  prevailingWind: Wind;
  dealerId: string;
  streak: number;
  type: RoundType;
  winnerId?: string;
  loserId?: string;
  faan?: number;
  deltas: Record<string, number>;
  note?: string;
  createdAt: number;
}

export interface PayoutRow {
  faan: number;
  discard: number;
  selfDrawEach: number;
  selfDrawTotal: number;
}

export interface Settlement {
  fromId: string;
  toId: string;
  amount: number;
}

const HALF_MULTIPLIER: Record<number, number> = {
  3: 1,
  4: 2,
  5: 3,
  6: 4,
  7: 6,
  8: 8,
  9: 12,
  10: 16,
  11: 24,
  12: 32,
  13: 64,
};

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function getMultiplier(faan: number, progression: Progression): number {
  if (progression === 'half') {
    return HALF_MULTIPLIER[faan] ?? 1;
  }
  return Math.pow(2, Math.max(0, faan - 3));
}

export function getDiscardPayout(
  faan: number,
  config: Pick<MatchConfig, 'maxFaan' | 'maxMoney' | 'progression'>
): number {
  const clampedFaan = Math.min(Math.max(3, faan), config.maxFaan);
  const maxMult = getMultiplier(config.maxFaan, config.progression);
  const base3 = Math.max(1, config.maxMoney / maxMult);
  const raw = base3 * getMultiplier(clampedFaan, config.progression);
  return roundMoney(Math.min(config.maxMoney, raw));
}

export function getPayoutTable(
  config: Pick<MatchConfig, 'minFaan' | 'maxFaan' | 'maxMoney' | 'progression'>
): PayoutRow[] {
  const rows: PayoutRow[] = [];
  for (let faan = config.minFaan; faan <= config.maxFaan; faan++) {
    const discard = getDiscardPayout(faan, config);
    const selfDrawEach = roundMoney(discard * 0.5);
    rows.push({
      faan,
      discard,
      selfDrawEach,
      selfDrawTotal: roundMoney(selfDrawEach * 3),
    });
  }
  return rows;
}

export function calculateRoundDeltas(params: {
  players: Player[];
  type: Exclude<RoundType, 'manual'>;
  config: MatchConfig;
  winnerId?: string;
  loserId?: string;
  faan?: number;
}): Record<string, number> {
  const { players, type, config, winnerId, loserId, faan } = params;
  const deltas: Record<string, number> = {};
  for (const p of players) {
    deltas[p.id] = 0;
  }

  if (type === 'draw' || !winnerId || faan === undefined) {
    return deltas;
  }

  const discardPayout = getDiscardPayout(faan, config);

  if (type === 'discard') {
    if (!loserId || loserId === winnerId) return deltas;
    if (config.discardRule === 'full') {
      deltas[winnerId] = discardPayout;
      deltas[loserId] = -discardPayout;
    } else {
      const otherLoss = roundMoney(discardPayout * 0.25);
      const discarderLoss = roundMoney(discardPayout - otherLoss * 2);
      for (const p of players) {
        if (p.id === winnerId) deltas[p.id] = discardPayout;
        else if (p.id === loserId) deltas[p.id] = -discarderLoss;
        else deltas[p.id] = -otherLoss;
      }
    }
  } else if (type === 'self_draw') {
    const eachLoss = roundMoney(discardPayout * 0.5);
    for (const p of players) {
      if (p.id === winnerId) deltas[p.id] = roundMoney(eachLoss * 3);
      else deltas[p.id] = -eachLoss;
    }
  } else if (type === 'bao_self_draw') {
    if (!loserId || loserId === winnerId) return deltas;
    const total = roundMoney(roundMoney(discardPayout * 0.5) * 3);
    deltas[winnerId] = total;
    deltas[loserId] = -total;
  }

  return deltas;
}

export function getDeltaSum(deltas: Record<string, number>): number {
  const cents = Object.values(deltas).reduce((sum, val) => sum + Math.round(val * 100), 0);
  return cents / 100;
}

export function isZeroSum(deltas: Record<string, number>): boolean {
  const cents = Object.values(deltas).reduce((sum, val) => sum + Math.round(val * 100), 0);
  return cents === 0;
}

export function calculateBalances(players: Player[], rounds: Round[]): Record<string, number> {
  const cents: Record<string, number> = {};
  for (const p of players) cents[p.id] = 0;

  for (const round of rounds) {
    for (const [playerId, amount] of Object.entries(round.deltas)) {
      if (playerId in cents) {
        cents[playerId] += Math.round(amount * 100);
      }
    }
  }

  const balances: Record<string, number> = {};
  for (const p of players) {
    balances[p.id] = cents[p.id] / 100;
  }
  return balances;
}

export function simplifyDebts(balances: Record<string, number>): Settlement[] {
  const debtors = Object.entries(balances)
    .map(([id, amount]) => ({ id, cents: Math.round(amount * 100) }))
    .filter((entry) => entry.cents < 0)
    .map((entry) => ({ id: entry.id, cents: Math.abs(entry.cents) }))
    .sort((a, b) => b.cents - a.cents);

  const creditors = Object.entries(balances)
    .map(([id, amount]) => ({ id, cents: Math.round(amount * 100) }))
    .filter((entry) => entry.cents > 0)
    .sort((a, b) => b.cents - a.cents);

  const settlements: Settlement[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const settleCents = Math.min(debtor.cents, creditor.cents);

    if (settleCents > 0) {
      settlements.push({
        fromId: debtor.id,
        toId: creditor.id,
        amount: settleCents / 100,
      });
    }

    debtor.cents -= settleCents;
    creditor.cents -= settleCents;
    if (debtor.cents === 0) i++;
    if (creditor.cents === 0) j++;
  }

  return settlements;
}

export function formatMoney(amount: number, showSign = false): string {
  const abs = Math.abs(amount);
  const hasFraction = !Number.isInteger(abs);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  });
  if (amount < 0) return `-$${formatted}`;
  if (amount > 0 && showSign) return `+$${formatted}`;
  return `$${formatted}`;
}