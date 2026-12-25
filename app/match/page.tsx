'use client';

import Link from 'next/link';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { LangToggle, useLang } from '@/components/LangProvider';
import {
  HkFaanCalcModal,
  type HkFaanCalcResult,
} from '@/components/HkFaanCalcModal';
import {
  RecordRoundModal,
  type NewRoundPayload,
  type RecordRoundPrefill,
} from '@/components/RecordRoundModal';
import {
  calculateBalances,
  formatMoney,
  getPayoutTable,
  type Player,
  type Round,
} from '@/lib/scoring';
import {
  getMatchSnapshot,
  parseMatch,
  saveMatch,
  subscribeMatch,
} from '@/lib/storage';
import { getSortedPlayersBySeat, getTableState } from '@/lib/table';

function recalculateRoundMetadata(
  players: Player[],
  rawRounds: Round[]
): Round[] {
  const rebuilt: Round[] = [];
  for (const round of rawRounds) {
    const state = getTableState(players, rebuilt);
    rebuilt.push({
      ...round,
      roundNumber: rebuilt.length + 1,
      prevailingWind: state.prevailingWind,
      dealerId: state.dealerId,
      streak: state.streak,
    });
  }
  return rebuilt;
}

export default function MatchPage() {
  const { isReady, lang, t } = useLang();
  const isZh = lang === 'zh-HK';

  const rawSavedMatch = useSyncExternalStore(
    subscribeMatch,
    getMatchSnapshot,
    () => null
  );
  const match = useMemo(() => parseMatch(rawSavedMatch), [rawSavedMatch]);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingRound, setEditingRound] = useState<Round | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showPayouts, setShowPayouts] = useState(false);
  const [isCalcOpen, setIsCalcOpen] = useState(false);
  const [roundPrefill, setRoundPrefill] = useState<{
    key: number;
    data: RecordRoundPrefill;
  } | null>(null);

  const sortedPlayers = useMemo(
    () => (match ? getSortedPlayersBySeat(match.players) : []),
    [match]
  );

  const playerMap = useMemo(() => {
    const map: Record<string, Player> = {};
    for (const p of sortedPlayers) {
      map[p.id] = p;
    }
    return map;
  }, [sortedPlayers]);

  const balances = useMemo(
    () => (match ? calculateBalances(sortedPlayers, match.rounds) : {}),
    [match, sortedPlayers]
  );

  const tableState = useMemo(
    () => (match ? getTableState(sortedPlayers, match.rounds) : null),
    [match, sortedPlayers]
  );

  const payoutRows = useMemo(
    () => (match ? getPayoutTable(match.config) : []),
    [match]
  );

  const reversedRounds = useMemo(
    () => (match ? [...match.rounds].reverse() : []),
    [match]
  );

  function handleOpenNewRound() {
    setEditingRound(null);
    setRoundPrefill(null);
    setIsModalOpen(true);
  }

  function handleOpenEditRound(round: Round) {
    setConfirmDeleteId(null);
    setEditingRound(round);
    setRoundPrefill(null);
    setIsModalOpen(true);
  }

  function handleCloseModal() {
    setIsModalOpen(false);
    setEditingRound(null);
    setRoundPrefill(null);
  }

  function handleApplyFromStandaloneCalc(result: HkFaanCalcResult) {
    const isSelfDraw =
      /自摸|Self-Draw|槓上開花|Kong Bloom|坎坎糊|KanKanHu|天糊|Heavenly/.test(
        result.breakdown
      );
    setIsCalcOpen(false);
    setEditingRound(null);
    setRoundPrefill({
      key: Date.now(),
      data: {
        faan: result.faan,
        rawFaan: result.rawFaan,
        note: result.breakdown ? result.breakdown.slice(0, 120) : undefined,
        type: isSelfDraw ? 'self_draw' : 'discard',
      },
    });
    setIsModalOpen(true);
  }

  function handleSaveRound(payload: NewRoundPayload) {
    if (!match || !tableState) return;
    const now = Date.now();

    if (editingRound) {
      const updated = match.rounds.map((r) =>
        r.id === editingRound.id
          ? {
              ...r,
              type: payload.type,
              winnerId: payload.winnerId,
              loserId: payload.loserId,
              faan: payload.faan,
              deltas: payload.deltas,
              note: payload.note,
            }
          : r
      );
      saveMatch({
        ...match,
        rounds: recalculateRoundMetadata(sortedPlayers, updated),
        updatedAt: now,
      });
    } else {
      const newRound: Round = {
        id: `round-${now}`,
        roundNumber: match.rounds.length + 1,
        prevailingWind: tableState.prevailingWind,
        dealerId: tableState.dealerId,
        streak: tableState.streak,
        type: payload.type,
        winnerId: payload.winnerId,
        loserId: payload.loserId,
        faan: payload.faan,
        deltas: payload.deltas,
        note: payload.note,
        createdAt: now,
      };
      saveMatch({
        ...match,
        rounds: [...match.rounds, newRound],
        updatedAt: now,
      });
    }

    handleCloseModal();
  }

  function handleDeleteRound(roundId: string, now: number) {
    if (!match) return;
    const filtered = match.rounds.filter((r) => r.id !== roundId);
    saveMatch({
      ...match,
      rounds: recalculateRoundMetadata(sortedPlayers, filtered),
      updatedAt: now,
    });
    setConfirmDeleteId(null);
  }

  function handleUndoLast() {
    if (!match || match.rounds.length === 0) return;
    saveMatch({
      ...match,
      rounds: match.rounds.slice(0, -1),
      updatedAt: Date.now(),
    });
    setConfirmDeleteId(null);
  }

  if (!isReady) {
    return (
      <main className="flex min-h-screen items-center justify-center p-6">
        <p className="text-sm text-emerald-200/80">Loading...</p>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-screen max-w-md px-4 pt-5 pb-28">
      <header className="flex items-center justify-between border-b border-emerald-800 pb-4">
        <div>
          <h1 className="text-xl font-bold text-white">{t.appTitle}</h1>
          <span className="mt-1 inline-block rounded-full bg-emerald-900 px-2.5 py-0.5 text-xs font-medium text-amber-300">
            {t.minFaanBadge}
          </span>
        </div>
        <LangToggle />
      </header>

      {!match || !tableState ? (
        <section className="mt-8 rounded-2xl border border-emerald-800 bg-emerald-900/60 p-6 text-center">
          <p className="mb-4 text-sm text-emerald-200">
            {isZh ? '尚未開始對局' : 'No active match yet'}
          </p>
          <Link
            href="/setup"
            className="inline-block rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-bold text-emerald-950"
          >
            {t.setup}
          </Link>
        </section>
      ) : (
        <section className="mt-4 space-y-4">
          {/* Rules & Payout Toggle */}
          <div className="flex items-center justify-between rounded-xl border border-emerald-800 bg-emerald-900/60 px-3.5 py-2.5 text-xs text-emerald-200">
            <span className="tabular-nums">
              {match.config.maxFaan}
              {t.faanUnit} · {formatMoney(match.config.maxMoney)} ·{' '}
              {match.config.progression === 'half'
                ? t.halfDoubling
                : t.fullDoubling}{' '}
              ·{' '}
              {match.config.discardRule === 'full'
                ? t.fullDiscard
                : t.splitDiscard}
            </span>
            <button
              type="button"
              onClick={() => setShowPayouts((prev) => !prev)}
              className="shrink-0 font-semibold text-amber-300 hover:text-amber-200"
            >
              {showPayouts ? (isZh ? '收起' : 'Hide') : t.payoutPreview}
            </button>
          </div>

          {showPayouts && (
            <div className="overflow-hidden rounded-xl border border-emerald-800">
              <table className="w-full text-center text-xs tabular-nums">
                <thead className="bg-emerald-950/90 text-emerald-200">
                  <tr>
                    <th className="py-1.5 font-semibold">{t.faan}</th>
                    <th className="py-1.5 font-semibold">
                      {t.roundTypes.discard}
                    </th>
                    <th className="py-1.5 font-semibold">
                      {t.roundTypes.self_draw} ({isZh ? '每家' : 'Each'})
                    </th>
                    <th className="py-1.5 font-semibold">
                      {t.roundTypes.self_draw} ({isZh ? '總收' : 'Total'})
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-emerald-800/70 bg-emerald-900/40">
                  {payoutRows.map((row) => (
                    <tr key={row.faan}>
                      <td className="py-1 text-emerald-100">
                        {row.faan}
                        {t.faanUnit}
                      </td>
                      <td className="py-1 text-white">
                        {formatMoney(row.discard)}
                      </td>
                      <td className="py-1 text-emerald-200">
                        {formatMoney(row.selfDrawEach)}
                      </td>
                      <td className="py-1 text-amber-300">
                        {formatMoney(row.selfDrawTotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Wind & Dealer Banner */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-700 bg-emerald-900/70 px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-base font-bold text-white">
                {isZh
                  ? `${t.winds[tableState.prevailingWind]}風${t.winds[tableState.dealerSeat]}局`
                  : `${t.winds[tableState.prevailingWind]} Wind · ${t.winds[tableState.dealerSeat]} Dealer`}
              </span>
              {tableState.streak > 0 && (
                <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-xs font-semibold text-amber-300">
                  {t.streak} {tableState.streak}
                </span>
              )}
            </div>
            <span className="text-xs text-emerald-300/80 tabular-nums">
              {isZh
                ? `第 ${match.rounds.length + 1} 筆`
                : `Entry #${match.rounds.length + 1}`}
            </span>
          </div>

          {tableState.cycleCount >= 1 && (
            <div className="rounded-xl border border-amber-400/40 bg-amber-400/10 px-3.5 py-2 text-xs text-amber-200">
              {isZh
                ? `已完成 ${tableState.cycleCount} 雀（四圈），可繼續對局或準備結算。`
                : `Completed ${tableState.cycleCount} full 4-wind circle(s). Continue playing or settle up.`}
            </div>
          )}

          {/* 4-Seat Scoreboard */}
          <div className="grid grid-cols-2 gap-3">
            {sortedPlayers.map((player) => {
              const balance = balances[player.id] ?? 0;
              const isDealer = player.id === tableState.dealerId;
              const balanceColor =
                balance > 0
                  ? 'text-emerald-300'
                  : balance < 0
                  ? 'text-rose-400'
                  : 'text-zinc-200';

              return (
                <div
                  key={player.id}
                  className={`rounded-2xl border p-4 transition ${
                    isDealer
                      ? 'border-amber-400/80 bg-emerald-900/80 shadow-md shadow-amber-400/10'
                      : 'border-emerald-800 bg-emerald-900/60'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="rounded-md bg-emerald-800 px-2 py-0.5 text-xs font-semibold text-amber-300">
                      {t.winds[player.seat]}
                    </span>
                    {isDealer && (
                      <span className="rounded-md bg-amber-400 px-2 py-0.5 text-xs font-bold text-emerald-950">
                        {t.dealer}
                        {tableState.streak > 0 ? ` ${tableState.streak}` : ''}
                      </span>
                    )}
                  </div>
                  <p className="mt-2 truncate text-base font-bold text-white">
                    {player.name}
                  </p>
                  <p
                    className={`mt-1 text-xl font-bold tabular-nums ${balanceColor}`}
                  >
                    {balance === 0 ? '$0' : formatMoney(balance, true)}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Secondary Actions */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={match.rounds.length === 0}
              onClick={handleUndoLast}
              className={`rounded-xl border py-2.5 text-sm font-semibold transition ${
                match.rounds.length > 0
                  ? 'border-emerald-700 bg-emerald-900/70 text-emerald-100 hover:bg-emerald-800 active:scale-95'
                  : 'cursor-not-allowed border-emerald-900 bg-emerald-950/40 text-emerald-700'
              }`}
            >
              ↺ {t.undoLast}
            </button>
            <button
              type="button"
              onClick={() => setIsCalcOpen(true)}
              className="rounded-xl border border-amber-400/50 bg-amber-400/15 py-2.5 text-sm font-semibold text-amber-200 transition hover:bg-amber-400/25 active:scale-95"
            >
              {isZh ? '計番' : 'Faan'}
            </button>
            <Link
              href="/setup"
              className="rounded-xl border border-emerald-700 bg-emerald-900/50 py-2.5 text-center text-sm font-semibold text-emerald-100 hover:bg-emerald-800"
            >
              ← {t.setup}
            </Link>
          </div>

          {/* Round History */}
          <div className="pt-2">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">
                {t.roundHistory}
              </h2>
              <span className="text-xs text-emerald-300/80 tabular-nums">
                {match.rounds.length}
              </span>
            </div>

            {reversedRounds.length === 0 ? (
              <div className="rounded-2xl border border-emerald-800/80 bg-emerald-900/40 px-4 py-6 text-center text-sm text-emerald-300/70">
                {t.noRounds}
              </div>
            ) : (
              <div className="space-y-2.5">
                {reversedRounds.map((round) => {
                  const dealer = playerMap[round.dealerId];
                  const winner = round.winnerId
                    ? playerMap[round.winnerId]
                    : undefined;
                  const loser = round.loserId
                    ? playerMap[round.loserId]
                    : undefined;
                  const isConfirmingDelete = confirmDeleteId === round.id;

                  return (
                    <div
                      key={round.id}
                      className="rounded-2xl border border-emerald-800 bg-emerald-900/50 p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-emerald-300/90 tabular-nums">
                            #{round.roundNumber}
                          </span>
                          <span className="text-xs text-emerald-200/80">
                            {isZh
                              ? `${t.winds[round.prevailingWind]}風${dealer ? t.winds[dealer.seat] : ''}`
                              : `${t.winds[round.prevailingWind]}-${dealer ? t.winds[dealer.seat] : ''}`}
                          </span>
                          {round.streak > 0 && (
                            <span className="rounded bg-amber-400/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-200/90 tabular-nums">
                              {t.streak} {round.streak}
                            </span>
                          )}
                          <span className="rounded-md bg-emerald-800 px-1.5 py-0.5 text-[11px] font-semibold text-amber-300">
                            {t.roundTypes[round.type]}
                          </span>
                          {round.faan !== undefined && (
                            <span className="rounded-md bg-amber-400/15 px-1.5 py-0.5 text-[11px] font-semibold text-amber-200 tabular-nums">
                              {round.faan}
                              {t.faanUnit}
                            </span>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          {isConfirmingDelete ? (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  handleDeleteRound(round.id, Date.now())
                                }
                                className="rounded-md bg-rose-500 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-rose-400 active:scale-95"
                              >
                                {isZh ? '確認刪除' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded-md border border-emerald-700 px-1.5 py-0.5 text-[11px] text-emerald-200 hover:bg-emerald-800"
                              >
                                {t.cancel}
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => handleOpenEditRound(round)}
                                className="rounded-md px-1.5 py-0.5 text-[11px] font-medium text-emerald-200 hover:bg-emerald-800 hover:text-white"
                              >
                                {t.edit}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(round.id)}
                                className="rounded-md px-1.5 py-0.5 text-[11px] font-medium text-rose-300/80 hover:bg-rose-500/20 hover:text-rose-200"
                              >
                                {t.delete}
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {(winner || round.note) && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          {winner && (
                            <span className="font-semibold text-white">
                              {winner.name}
                              {loser && (
                                <span className="font-normal text-emerald-200/80">
                                  {' ← '}
                                  {loser.name}
                                </span>
                              )}
                            </span>
                          )}
                          {round.note && (
                            <span className="text-amber-200/80">
                              ({round.note})
                            </span>
                          )}
                        </div>
                      )}

                      <div className="mt-2.5 grid grid-cols-4 gap-1.5 text-[11px] tabular-nums">
                        {sortedPlayers.map((p) => {
                          const d = round.deltas[p.id] ?? 0;
                          const color =
                            d > 0
                              ? 'text-emerald-300'
                              : d < 0
                              ? 'text-rose-400'
                              : 'text-emerald-400/50';
                          return (
                            <div
                              key={p.id}
                              className="rounded-lg bg-emerald-950/60 px-2 py-1 text-center"
                            >
                              <div className="truncate text-[10px] text-emerald-200/70">
                                {p.name}
                              </div>
                              <div className={`font-semibold ${color}`}>
                                {d === 0 ? '0' : formatMoney(d, true)}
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
          </div>
        </section>
      )}

      {/* Fixed Bottom Action */}
      {match && tableState && (
        <div className="fixed inset-x-0 bottom-0 border-t border-emerald-800/80 bg-emerald-950/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
          <div className="mx-auto grid max-w-md grid-cols-3 gap-2">
            <Link
              href="/summary"
              className="flex items-center justify-center rounded-xl border border-emerald-700 bg-emerald-900 py-3.5 text-sm font-bold text-amber-300 transition hover:bg-emerald-800 active:scale-[0.98]"
            >
              {t.summary}
            </Link>
            <button
              type="button"
              onClick={handleOpenNewRound}
              className="col-span-2 rounded-xl bg-amber-400 py-3.5 text-base font-bold text-emerald-950 shadow-lg transition hover:bg-amber-300 active:scale-[0.98]"
            >
              + {t.recordRound}
            </button>
          </div>
        </div>
      )}

      {match && isModalOpen && (
        <RecordRoundModal
          key={
            editingRound?.id ??
            (roundPrefill ? `prefill-${roundPrefill.key}` : 'new')
          }
          players={sortedPlayers}
          config={match.config}
          prevailingWind={tableState?.prevailingWind ?? 'E'}
          initialRound={editingRound ?? undefined}
          prefill={roundPrefill?.data}
          onClose={handleCloseModal}
          onSave={handleSaveRound}
        />
      )}

      {match && isCalcOpen && (
        <HkFaanCalcModal
          config={match.config}
          initialPrevailingWind={tableState?.prevailingWind ?? 'E'}
          initialSeatWind={tableState?.dealerSeat ?? 'E'}
          applyMode="handoff"
          onApply={handleApplyFromStandaloneCalc}
          onClose={() => setIsCalcOpen(false)}
        />
      )}
    </main>
  );
}
