'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { LangToggle, useLang } from '@/components/LangProvider';
import {
  calculateBalances,
  formatMoney,
  simplifyDebts,
  type Player,
} from '@/lib/scoring';
import {
  clearMatch,
  getMatchSnapshot,
  parseMatch,
  subscribeMatch,
} from '@/lib/storage';
import { getSortedPlayersBySeat } from '@/lib/table';

interface PlayerStats {
  wins: number;
  selfDraws: number;
  discardsGiven: number;
  biggestWin: number;
  biggestFaan?: number;
}

export default function SummaryPage() {
  const router = useRouter();
  const { isReady, lang, t } = useLang();
  const isZh = lang === 'zh-HK';

  const rawSavedMatch = useSyncExternalStore(
    subscribeMatch,
    getMatchSnapshot,
    () => null
  );
  const match = useMemo(() => parseMatch(rawSavedMatch), [rawSavedMatch]);

  const [copied, setCopied] = useState(false);
  const [showTextPreview, setShowTextPreview] = useState(false);
  const [confirmNewMatch, setConfirmNewMatch] = useState(false);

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

  const settlements = useMemo(() => simplifyDebts(balances), [balances]);

  const statsMap = useMemo(() => {
    const map: Record<string, PlayerStats> = {};
    for (const p of sortedPlayers) {
      map[p.id] = {
        wins: 0,
        selfDraws: 0,
        discardsGiven: 0,
        biggestWin: 0,
      };
    }

    if (!match) return map;

    for (const round of match.rounds) {
      for (const p of sortedPlayers) {
        const delta = round.deltas[p.id] ?? 0;
        if (delta > map[p.id].biggestWin) {
          map[p.id].biggestWin = delta;
          map[p.id].biggestFaan = round.faan;
        }
      }

      if (
        (round.type === 'discard' ||
          round.type === 'self_draw' ||
          round.type === 'bao_self_draw') &&
        round.winnerId &&
        map[round.winnerId]
      ) {
        map[round.winnerId].wins += 1;
        if (round.type === 'self_draw') {
          map[round.winnerId].selfDraws += 1;
        }
      }

      if (
        (round.type === 'discard' || round.type === 'bao_self_draw') &&
        round.loserId &&
        map[round.loserId]
      ) {
        map[round.loserId].discardsGiven += 1;
      }
    }

    return map;
  }, [match, sortedPlayers]);

  const rankedPlayers = useMemo(() => {
    return sortedPlayers
      .map((player) => ({
        player,
        balance: balances[player.id] ?? 0,
        stats: statsMap[player.id] ?? {
          wins: 0,
          selfDraws: 0,
          discardsGiven: 0,
          biggestWin: 0,
        },
      }))
      .sort((a, b) => b.balance - a.balance);
  }, [sortedPlayers, balances, statsMap]);

  const playedRoundsCount = useMemo(() => {
    if (!match) return 0;
    return match.rounds.filter((r) => r.type !== 'manual').length;
  }, [match]);

  const drawsCount = useMemo(() => {
    if (!match) return 0;
    return match.rounds.filter((r) => r.type === 'draw').length;
  }, [match]);

  const summaryText = useMemo(() => {
    if (!match) return '';
    const dateStr = new Intl.DateTimeFormat(isZh ? 'zh-HK' : 'en-HK', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(new Date(match.updatedAt));

    const ruleLine = `${match.config.maxFaan}${t.faanUnit} · $${match.config.maxMoney} · ${
      match.config.progression === 'half' ? t.halfDoubling : t.fullDoubling
    } · ${match.config.discardRule === 'full' ? t.fullDiscard : t.splitDiscard}`;

    const standingLines = rankedPlayers.map((entry, idx) => {
      const val =
        entry.balance === 0 ? '$0' : formatMoney(entry.balance, true);
      return `${idx + 1}. ${entry.player.name} (${t.winds[entry.player.seat]}): ${val}`;
    });

    const transferLines =
      settlements.length === 0
        ? [isZh ? '全場打和，無須轉數' : 'All settled — no transfers needed']
        : settlements.map((s) => {
            const from = playerMap[s.fromId]?.name ?? s.fromId;
            const to = playerMap[s.toId]?.name ?? s.toId;
            return `${from} → ${to}: ${formatMoney(s.amount)}`;
          });

    return [
      `🀄 ${t.appTitle} (${dateStr})`,
      ruleLine,
      isZh
        ? `對局數：${playedRoundsCount} 局`
        : `Rounds played: ${playedRoundsCount}`,
      '',
      isZh ? '【最終戰績】' : '[Final Standings]',
      ...standingLines,
      '',
      isZh ? '【結算轉數】' : '[Settlement]',
      ...transferLines,
    ].join('\n');
  }, [
    match,
    isZh,
    t,
    rankedPlayers,
    settlements,
    playerMap,
    playedRoundsCount,
  ]);

  async function handleCopySummary() {
    if (!summaryText) return;
    try {
      await navigator.clipboard.writeText(summaryText);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = summaryText;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  function handleNewMatch() {
    clearMatch();
    router.push('/setup');
  }

  if (!isReady) {
    return (
      <main className="flex min-h-screen items-center justify-center p-6">
        <p className="text-sm text-emerald-200/80">Loading...</p>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-screen max-w-md px-4 pt-5 pb-12">
      <header className="flex items-center justify-between border-b border-emerald-800 pb-4">
        <div>
          <h1 className="text-xl font-bold text-white">{t.summary}</h1>
          <div className="mt-1 flex items-center gap-2">
            <span className="inline-block rounded-full bg-emerald-900 px-2.5 py-0.5 text-xs font-medium text-amber-300">
              {t.minFaanBadge}
            </span>
            <span className="text-xs text-emerald-300/80">{t.appTitle}</span>
          </div>
        </div>
        <LangToggle />
      </header>

      {!match ? (
        <section className="mt-8 rounded-2xl border border-emerald-800 bg-emerald-900/60 p-6 text-center">
          <p className="mb-4 text-sm text-emerald-200">
            {isZh ? '暫時沒有可結算的對局' : 'No active match to settle'}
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
          {/* Match Overview */}
          <div className="rounded-xl border border-emerald-800 bg-emerald-900/60 px-4 py-3 text-xs text-emerald-200">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="tabular-nums">
                {match.config.maxFaan}
                {t.faanUnit} · ${match.config.maxMoney} ·{' '}
                {match.config.progression === 'half'
                  ? t.halfDoubling
                  : t.fullDoubling}{' '}
                ·{' '}
                {match.config.discardRule === 'full'
                  ? t.fullDiscard
                  : t.splitDiscard}
              </span>
              <span className="text-amber-300 tabular-nums">
                {isZh
                  ? `${playedRoundsCount} 局 · ${drawsCount} ${t.roundTypes.draw}`
                  : `${playedRoundsCount} hands · ${drawsCount} draw(s)`}
              </span>
            </div>
          </div>

          {/* Simplified Transfers */}
          <div className="rounded-2xl border border-amber-400/40 bg-emerald-900/70 p-4">
            <h2 className="mb-3 text-base font-bold text-amber-300">
              {t.settlement}
            </h2>

            {settlements.length === 0 ? (
              <p className="rounded-xl bg-emerald-950/60 py-4 text-center text-sm text-emerald-200/80">
                {isZh ? '全場打和，無須轉數' : 'All settled — no transfers needed'}
              </p>
            ) : (
              <div className="space-y-2">
                {settlements.map((s) => {
                  const from = playerMap[s.fromId];
                  const to = playerMap[s.toId];
                  return (
                    <div
                      key={`${s.fromId}-${s.toId}`}
                      className="flex items-center justify-between gap-2 rounded-xl border border-emerald-800 bg-emerald-950/70 px-3.5 py-3"
                    >
                      <div className="flex min-w-0 items-center gap-2 text-sm">
                        <span className="truncate font-semibold text-rose-300">
                          {from?.name ?? s.fromId}
                        </span>
                        <span className="shrink-0 text-emerald-400">→</span>
                        <span className="truncate font-semibold text-emerald-300">
                          {to?.name ?? s.toId}
                        </span>
                      </div>
                      <span className="shrink-0 text-base font-bold text-amber-300 tabular-nums">
                        {formatMoney(s.amount)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={handleCopySummary}
              className="mt-3 w-full rounded-xl bg-amber-400 py-3 text-sm font-bold text-emerald-950 shadow-md transition hover:bg-amber-300 active:scale-[0.98]"
            >
              {copied ? `✓ ${t.copied}` : t.copySummary}
            </button>

            <button
              type="button"
              onClick={() => setShowTextPreview((prev) => !prev)}
              className="mt-2 w-full text-center text-xs font-medium text-emerald-300/80 hover:text-emerald-200"
            >
              {showTextPreview
                ? isZh
                  ? '收起文字預覽'
                  : 'Hide text preview'
                : isZh
                ? '查看 WhatsApp 文字內容'
                : 'Preview message text'}
            </button>

            {showTextPreview && (
              <pre className="mt-2 overflow-x-auto rounded-xl border border-emerald-800 bg-emerald-950 p-3 text-xs leading-relaxed whitespace-pre-wrap text-emerald-100">
                {summaryText}
              </pre>
            )}
          </div>

          {/* Standings & Player Stats */}
          <div className="rounded-2xl border border-emerald-800 bg-emerald-900/60 p-4">
            <h2 className="mb-3 text-sm font-semibold text-white">
              {isZh ? '最終戰績與統計' : 'Standings & Stats'}
            </h2>
            <div className="space-y-2.5">
              {rankedPlayers.map(({ player, balance, stats }, idx) => {
                const balanceColor =
                  balance > 0
                    ? 'text-emerald-300'
                    : balance < 0
                    ? 'text-rose-400'
                    : 'text-zinc-200';
                return (
                  <div
                    key={player.id}
                    className={`rounded-xl border p-3.5 ${
                      idx === 0 && balance > 0
                        ? 'border-amber-400/60 bg-amber-400/10'
                        : 'border-emerald-800 bg-emerald-950/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="shrink-0 text-xs font-bold text-amber-300 tabular-nums">
                          #{idx + 1}
                        </span>
                        <span className="shrink-0 rounded bg-emerald-800 px-1.5 py-0.5 text-[11px] font-semibold text-amber-300">
                          {t.winds[player.seat]}
                        </span>
                        <span className="truncate text-sm font-bold text-white">
                          {player.name}
                        </span>
                      </div>
                      <span
                        className={`shrink-0 text-lg font-bold tabular-nums ${balanceColor}`}
                      >
                        {balance === 0 ? '$0' : formatMoney(balance, true)}
                      </span>
                    </div>

                    <div className="mt-2.5 grid grid-cols-4 gap-1.5 text-center text-[11px] tabular-nums">
                      <div className="rounded-lg bg-emerald-900/60 px-1.5 py-1.5">
                        <div className="text-[10px] text-emerald-300/75">
                          {isZh ? '糊牌' : 'Wins'}
                        </div>
                        <div className="font-semibold text-white">
                          {stats.wins}
                        </div>
                      </div>
                      <div className="rounded-lg bg-emerald-900/60 px-1.5 py-1.5">
                        <div className="text-[10px] text-emerald-300/75">
                          {t.roundTypes.self_draw}
                        </div>
                        <div className="font-semibold text-white">
                          {stats.selfDraws}
                        </div>
                      </div>
                      <div className="rounded-lg bg-emerald-900/60 px-1.5 py-1.5">
                        <div className="text-[10px] text-emerald-300/75">
                          {isZh ? '出銃/包' : 'Discards'}
                        </div>
                        <div className="font-semibold text-white">
                          {stats.discardsGiven}
                        </div>
                      </div>
                      <div className="rounded-lg bg-emerald-900/60 px-1.5 py-1.5">
                        <div className="text-[10px] text-emerald-300/75">
                          {isZh ? '最大贏局' : 'Best'}
                        </div>
                        <div className="font-semibold text-amber-300">
                          {stats.biggestWin > 0
                            ? formatMoney(stats.biggestWin)
                            : '-'}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Navigation & New Match */}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <Link
              href="/match"
              className="rounded-xl border border-emerald-700 bg-emerald-900/60 py-3 text-center text-sm font-semibold text-emerald-100 hover:bg-emerald-800"
            >
              ← {t.back}
            </Link>

            {confirmNewMatch ? (
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={handleNewMatch}
                  className="rounded-xl bg-rose-500 py-3 text-xs font-bold text-white hover:bg-rose-400 active:scale-95"
                >
                  {isZh ? '確認清除' : 'Confirm'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmNewMatch(false)}
                  className="rounded-xl border border-emerald-700 bg-emerald-900 py-3 text-xs font-semibold text-emerald-200 hover:bg-emerald-800"
                >
                  {t.cancel}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmNewMatch(true)}
                className="rounded-xl border border-rose-500/50 bg-rose-500/15 py-3 text-sm font-semibold text-rose-200 hover:bg-rose-500/25 active:scale-95"
              >
                {t.newMatch}
              </button>
            )}
          </div>
        </section>
      )}
    </main>
  );
}