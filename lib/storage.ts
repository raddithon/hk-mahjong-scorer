import type { MatchConfig, Player, Round } from './scoring';

export const MATCH_STORAGE_KEY = 'hk_mj_match';

export interface MatchState {
  id: string;
  players: Player[];
  config: MatchConfig;
  rounds: Round[];
  createdAt: number;
  updatedAt: number;
}

const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((listener) => listener());
}

export function subscribeMatch(callback: () => void) {
  listeners.add(callback);
  const handleStorage = (event: StorageEvent) => {
    if (event.key === MATCH_STORAGE_KEY || event.key === null) {
      callback();
    }
  };
  window.addEventListener('storage', handleStorage);
  return () => {
    listeners.delete(callback);
    window.removeEventListener('storage', handleStorage);
  };
}

export function getMatchSnapshot(): string | null {
  try {
    return window.localStorage.getItem(MATCH_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function parseMatch(raw: string | null): MatchState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<MatchState>;
    if (
      parsed &&
      typeof parsed.id === 'string' &&
      Array.isArray(parsed.players) &&
      parsed.players.length === 4 &&
      parsed.config &&
      Array.isArray(parsed.rounds)
    ) {
      return parsed as MatchState;
    }
  } catch {
    // Ignore corrupted storage data
  }
  return null;
}

export function saveMatch(match: MatchState) {
  try {
    window.localStorage.setItem(MATCH_STORAGE_KEY, JSON.stringify(match));
  } catch {
    // Ignore storage access errors
  }
  notifyListeners();
}

export function clearMatch() {
  try {
    window.localStorage.removeItem(MATCH_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
  notifyListeners();
}