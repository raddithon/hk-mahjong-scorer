'use client';

import { useMemo, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { LangToggle, useLang } from '@/components/LangProvider';
import {
  formatMoney,
  getPayoutTable,
  WIND_ORDER,
  type DiscardRule,
  type MatchConfig,
  type MaxFaan,
  type MaxMoney,
  type Player,
  type Progression,
  type Wind,
} from '@/lib/scoring';
import {
  getMatchSnapshot,
  parseMatch,
  saveMatch,
  subscribeMatch,
} from '@/lib/storage';

const MAX_FAAN_OPTIONS: MaxFaan[] = [8, 10, 13];
const MAX_MONEY_OPTIONS: MaxMoney[] = [32, 64, 128, 256, 512, 1024, 2048];

const INITIAL_PLAYERS: Player[] = [
  { id: 'p1', name: '', seat: 'E' },
  { id: 'p2', name: '', seat: 'S' },
  { id: 'p3', name: '', seat: 'W' },
  { id: 'p4', name: '', seat: 'N' },
];

export default function SetupPage() {
  const router = useRouter();
  const { isReady, lang, t } = useLang();

  const rawSavedMatch = useSyncExternalStore(
    subscribeMatch,
    getMatchSnapshot,
    () => null
  );
  const existingMatch = useMemo(() => parseMatch(rawSavedMatch), [rawSavedMatch]);
  const hasInProgressMatch = Boolean(
    existingMatch && existingMatch.rounds.length > 0
  );

  const [players, setPlayers] = useState<Player[]>(INITIAL_PLAYERS);
  const [maxFaan, setMaxFaan] = useState<MaxFaan>(8);
  const [maxMoney, setMaxMoney] = useState<MaxMoney>(64);
  const [progression, setProgression] = useState<Progression>('half');
  const [discardRule, setDiscardRule] = useState<DiscardRule>('full');
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);

  const payoutRows = useMemo(
    () =>
      getPayoutTable({
        minFaan: 3,
        maxFaan,
        maxMoney,
        progression,
      }),
    [maxFaan, maxMoney, progression]
  );

  function handleNameChange(playerId: string, name: string) {
    setPlayers((prev) =>
      prev.map((p) => (p.id === playerId ? { ...p, name } : p))
    );
  }

  function handleSeatChange(playerId: string, nextSeat: Wind) {
    setPlayers((prev) => {
      const current = prev.find((p) => p.id === playerId);
      if (!current || current.seat === nextSeat) return prev;
      const oldSeat = current.seat;
      return prev.map((p) => {
        if (p.id === playerId) return { ...p, seat: nextSeat };
        if (p.seat === nextSeat) return { ...p, seat: oldSeat };
        return p;
      });
    });
  }

  function handleRandomizeSeats() {
    const shuffled = [...WIND_ORDER];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    setPlayers((prev) =>
      prev.map((p, idx) => ({ ...p, seat: shuffled[idx] }))
    );
  }

  function handleStartGame() {
    const finalPlayers: Player[] = players.map((p, idx) => ({
      ...p,
      name: p.name.trim() || `${t.playerPlaceholder} ${idx + 1}`,
    }));

    const config: MatchConfig = {
      minFaan: 3,
      maxFaan,
      maxMoney,
      progression,
      discardRule,
      trackDealer: true,
    };

    const now = Date.now();
    saveMatch({
      id: `match-${now}`,
      players: finalPlayers,
      config,
      rounds: [],
      createdAt: now,
      updatedAt: now,
    });

    router.push('/match');
  }

  if (!isReady) {
    return (
      <main className="flex min-h-screen items-center justify-center p-6">
        <p className="text-sm text-emerald-200/80">Loading...</p>
      </main>
    );
  }

  const isZh = lang === 'zh-HK';

  return (
    <main className="mx-auto min-h-screen max-w-md px-4 pt-5 pb-28">
      <header className="flex items-center justify-between border-b border-emerald-800 pb-4">
        <div>
          <h1 className="text-xl font-bold text-white">{t.appTitle}</h1>
          <div className="mt-1 flex items-center gap-2">
            <span className="inline-block rounded-full bg-emerald-900 px-2.5 py-0.5 text-xs font-medium text-amber-300">
              {t.minFaanBadge}
            </span>
            <span className="text-xs text-emerald-300/80">{t.setup}</span>
          </div>
        </div>
        <LangToggle />
      </header>

      {existingMatch && (
        <button
          type="button"
          onClick={() => router.push('/match')}
          className="mt-4 flex w-full items-center justify-between rounded-xl border border-amber-400/50 bg-amber-400/10 px-4 py-3 text-left transition hover:bg-amber-400/20"
        >
          <div>
            <p className="text-sm font-semibold text-amber-200">
              {isZh ? '繼續上一局' : 'Resume Current Match'}
            </p>
            <p className="text-xs text-amber-100/75">
              {existingMatch.players.map((p) => p.name).join(' · ')}
            </p>
          </div>
          <span className="text-sm font-bold text-amber-300">→</span>
        </button>
      )}

      {/* Players & Seats */}
      <section className="mt-5 rounded-2xl border border-emerald-800 bg-emerald-900/60 p-4">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-white">{t.players}</h2>
            <p className="text-xs text-emerald-300/80">
              {isZh
                ? `點擊${t.seat}自動對調 · 東位開局做${t.dealer}`
                : `Tap a ${t.seat.toLowerCase()} to swap · East starts as ${t.dealer}`}
            </p>
          </div>
          <button
            type="button"
            onClick={handleRandomizeSeats}
            className="rounded-lg border border-emerald-600 bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-amber-300 transition hover:bg-emerald-700 active:scale-95"
          >
            {t.randomizeSeats}
          </button>
        </div>

        <div className="space-y-3">
          {players.map((player, idx) => (
            <div
              key={player.id}
              className="rounded-xl border border-emerald-800/80 bg-emerald-950/60 p-3"
            >
              <div className="mb-2 flex items-center gap-2">
                <input
                  type="text"
                  value={player.name}
                  onChange={(e) => handleNameChange(player.id, e.target.value)}
                  placeholder={`${t.playerPlaceholder} ${idx + 1}`}
                  maxLength={16}
                  className="w-full rounded-lg border border-emerald-700 bg-emerald-900/70 px-3 py-2 text-base font-medium text-white placeholder:text-emerald-300/40 focus:border-amber-300 focus:outline-none"
                />
                {player.seat === 'E' && (
                  <span className="shrink-0 rounded-md bg-amber-400 px-2 py-1 text-xs font-bold text-emerald-950">
                    {t.dealer}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {WIND_ORDER.map((wind) => {
                  const active = player.seat === wind;
                  return (
                    <button
                      key={wind}
                      type="button"
                      onClick={() => handleSeatChange(player.id, wind)}
                      className={`rounded-lg py-1.5 text-xs font-semibold transition active:scale-95 ${
                        active
                          ? 'bg-amber-400 text-emerald-950 shadow-sm'
                          : 'border border-emerald-800 bg-emerald-900/60 text-emerald-200 hover:bg-emerald-800'
                      }`}
                    >
                      {t.winds[wind]}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Caps & Rules */}
      <section className="mt-4 space-y-4 rounded-2xl border border-emerald-800 bg-emerald-900/60 p-4">
        <div>
          <label className="mb-2 block text-sm font-semibold text-white">
            {t.maxFaan}
          </label>
          <div className="grid grid-cols-3 gap-2">
            {MAX_FAAN_OPTIONS.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setMaxFaan(option)}
                className={`rounded-xl py-2.5 text-sm font-semibold transition active:scale-95 ${
                  maxFaan === option
                    ? 'bg-amber-400 text-emerald-950 shadow-sm'
                    : 'border border-emerald-700 bg-emerald-950/70 text-emerald-100 hover:bg-emerald-800'
                }`}
              >
                {option}
                {t.faanUnit}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-2 block text-sm font-semibold text-white">
            {t.maxMoney}
            <span className="ml-2 text-xs font-normal text-emerald-300/80">
              {isZh ? '（出銃封頂）' : '(Discard cap)'}
            </span>
          </label>
          <div className="grid grid-cols-4 gap-2">
            {MAX_MONEY_OPTIONS.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setMaxMoney(option)}
                className={`rounded-xl py-2.5 text-sm font-semibold tabular-nums transition active:scale-95 ${
                  maxMoney === option
                    ? 'bg-amber-400 text-emerald-950 shadow-sm'
                    : 'border border-emerald-700 bg-emerald-950/70 text-emerald-100 hover:bg-emerald-800'
                }`}
              >
                {formatMoney(option)}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-2 block text-xs font-semibold text-emerald-100">
              {t.progression}
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  ['half', t.halfDoubling],
                  ['full', t.fullDoubling],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setProgression(value)}
                  className={`rounded-lg py-2 text-xs font-semibold transition active:scale-95 ${
                    progression === value
                      ? 'bg-amber-400 text-emerald-950'
                      : 'border border-emerald-700 bg-emerald-950/70 text-emerald-100 hover:bg-emerald-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-2 block text-xs font-semibold text-emerald-100">
              {t.discardRule}
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  ['full', t.fullDiscard],
                  ['split', t.splitDiscard],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setDiscardRule(value)}
                  className={`rounded-lg py-2 text-xs font-semibold transition active:scale-95 ${
                    discardRule === value
                      ? 'bg-amber-400 text-emerald-950'
                      : 'border border-emerald-700 bg-emerald-950/70 text-emerald-100 hover:bg-emerald-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Live Payout Preview Table */}
      <section className="mt-4 rounded-2xl border border-emerald-800 bg-emerald-900/60 p-4">
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="text-sm font-semibold text-white">{t.payoutPreview}</h2>
          <span className="text-[11px] text-emerald-300/80">
            {discardRule === 'split'
              ? isZh
                ? '半銃：出銃者付 50% · 其餘兩家各 25%'
                : 'Split: Discarder 50% · Others 25% each'
              : isZh
              ? '全銃：出銃者全付'
              : 'Full: Discarder pays 100%'}
          </span>
        </div>

        <div className="overflow-hidden rounded-xl border border-emerald-800">
          <table className="w-full text-center text-xs tabular-nums">
            <thead className="bg-emerald-950/90 text-emerald-200">
              <tr>
                <th className="py-2 font-semibold">{t.faan}</th>
                <th className="py-2 font-semibold">{t.roundTypes.discard}</th>
                <th className="py-2 font-semibold">
                  {t.roundTypes.self_draw}
                  <span className="block text-[10px] font-normal text-emerald-300/70">
                    {isZh ? '每家' : 'Each'}
                  </span>
                </th>
                <th className="py-2 font-semibold">
                  {t.roundTypes.self_draw}
                  <span className="block text-[10px] font-normal text-emerald-300/70">
                    {isZh ? '總收' : 'Total'}
                  </span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-emerald-800/70 bg-emerald-950/40">
              {payoutRows.map((row) => (
                <tr
                  key={row.faan}
                  className={
                    row.faan === maxFaan ? 'bg-amber-400/10 font-semibold' : ''
                  }
                >
                  <td className="py-1.5 text-emerald-100">
                    {row.faan}
                    {t.faanUnit}
                  </td>
                  <td className="py-1.5 text-white">
                    {formatMoney(row.discard)}
                  </td>
                  <td className="py-1.5 text-emerald-200">
                    {formatMoney(row.selfDrawEach)}
                  </td>
                  <td className="py-1.5 text-amber-300">
                    {formatMoney(row.selfDrawTotal)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Fixed Bottom Action */}
      <div className="fixed inset-x-0 bottom-0 border-t border-emerald-800/80 bg-emerald-950/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
        <div className="mx-auto max-w-md">
          {confirmOverwrite ? (
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setConfirmOverwrite(false)}
                className="rounded-xl border border-emerald-700 bg-emerald-900 py-3.5 text-sm font-semibold text-emerald-200 hover:bg-emerald-800"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={handleStartGame}
                className="col-span-2 rounded-xl bg-rose-500 py-3.5 text-base font-bold text-white shadow-lg transition hover:bg-rose-400 active:scale-[0.98]"
              >
                {isZh ? '覆蓋並開新局' : 'Overwrite & Start'}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() =>
                hasInProgressMatch
                  ? setConfirmOverwrite(true)
                  : handleStartGame()
              }
              className="w-full rounded-xl bg-amber-400 py-3.5 text-base font-bold text-emerald-950 shadow-lg transition hover:bg-amber-300 active:scale-[0.98]"
            >
              {t.startGame}
            </button>
          )}
        </div>
      </div>
    </main>
  );
}