import { WIND_ORDER, type Player, type Round, type Wind } from './scoring';

export interface TableState {
  prevailingWind: Wind;
  dealerId: string;
  dealerSeat: Wind;
  streak: number;
  handNumber: number;
  cycleCount: number;
}

export function getSortedPlayersBySeat(players: Player[]): Player[] {
  return [...players].sort(
    (a, b) => WIND_ORDER.indexOf(a.seat) - WIND_ORDER.indexOf(b.seat)
  );
}

export function getTableState(players: Player[], rounds: Round[]): TableState {
  const ordered = getSortedPlayersBySeat(players);
  if (ordered.length === 0) {
    return {
      prevailingWind: 'E',
      dealerId: '',
      dealerSeat: 'E',
      streak: 0,
      handNumber: 1,
      cycleCount: 0,
    };
  }

  let windIdx = 0;
  let dealerIdx = 0;
  let streak = 0;
  let handNumber = 1;
  let cycleCount = 0;

  for (const round of rounds) {
    // Manual adjustments (e.g. 槓錢 / 詐糊) do not rotate the dealer
    if (round.type === 'manual') {
      continue;
    }

    const currentDealer = ordered[dealerIdx];
    const isDraw = round.type === 'draw';
    const dealerWon = round.winnerId === currentDealer.id;

    if (isDraw || dealerWon) {
      streak += 1;
    } else {
      streak = 0;
      dealerIdx += 1;
      if (dealerIdx >= ordered.length) {
        dealerIdx = 0;
        windIdx += 1;
        if (windIdx >= WIND_ORDER.length) {
          windIdx = 0;
          cycleCount += 1;
        }
      }
    }

    handNumber += 1;
  }

  const activeDealer = ordered[dealerIdx];
  return {
    prevailingWind: WIND_ORDER[windIdx],
    dealerId: activeDealer.id,
    dealerSeat: activeDealer.seat,
    streak,
    handNumber,
    cycleCount,
  };
}