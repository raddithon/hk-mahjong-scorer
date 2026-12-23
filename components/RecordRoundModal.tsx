'use client';

import { useMemo, useState } from 'react';
import { useLang } from './LangProvider';
import {
  calculateRoundDeltas,
  formatMoney,
  getDeltaSum,
  getDiscardPayout,
  isZeroSum,
  type MatchConfig,
  type Player,
  type Round,
  type RoundType,
} from '@/lib/scoring';

export interface NewRoundPayload {
  type: RoundType;
  winnerId?: string;
  loserId?: string;
  faan?: number;
  deltas: Record<string, number>;
  note?: string;
}

interface RecordRoundModalProps {
  players: Player[];
  config: MatchConfig;
  initialRound?: Round;
  onClose: () => void;
  onSave: (payload: NewRoundPayload) => void;
}

const FAAN_ROUND_TYPES: Exclude<RoundType, 'manual'>[] = [
  'discard',
  'self_draw',
  'bao_self_draw',
  'draw',
];

function parseManualValue(raw: string): { value: number; valid: boolean } {
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed === '-' || trimmed === '+') {
    return { value: 0, valid: true };
  }
  if (!/^[+-]?\d+(\.\d{0,2})?$/.test(trimmed)) {
    return { value: 0, valid: false };
  }
  const num = Number(trimmed);
  if (!Number.isFinite(num)) {
    return { value: 0, valid: false };
  }
  return { value: num === 0 ? 0 : num, valid: true };
}

export function RecordRoundModal({
  players,
  config,
  initialRound,
  onClose,
  onSave,
}: RecordRoundModalProps) {
  const { lang, t } = useLang();
  const isZh = lang === 'zh-HK';
  const isEditing = Boolean(initialRound);

  const [tab, setTab] = useState<'faan' | 'manual'>(
    initialRound?.type === 'manual' ? 'manual' : 'faan'
  );
  const [faanType, setFaanType] = useState<Exclude<RoundType, 'manual'>>(
    initialRound && initialRound.type !== 'manual'
      ? initialRound.type
      : 'discard'
  );
  const [winnerId, setWinnerId] = useState<string>(
    initialRound?.winnerId ?? players[0]?.id ?? ''
  );
  const [loserId, setLoserId] = useState<string>(initialRound?.loserId ?? '');
  const [faan, setFaan] = useState<number>(
    initialRound?.faan ?? config.minFaan
  );
  const [note, setNote] = useState<string>(initialRound?.note ?? '');
  const [manualInputs, setManualInputs] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      players.map((p) => {
        if (initialRound?.type === 'manual') {
          const val = initialRound.deltas[p.id] ?? 0;
          return [p.id, val === 0 ? '' : String(val)];
        }
        return [p.id, ''];
      })
    )
  );

  const faanOptions = useMemo(() => {
    const options: number[] = [];
    for (let f = config.minFaan; f <= config.maxFaan; f++) {
      options.push(f);
    }
    return options;
  }, [config.minFaan, config.maxFaan]);

  const needsLoser =
    faanType === 'discard' || faanType === 'bao_self_draw';

  const faanDeltas = useMemo(() => {
    if (faanType === 'draw') {
      return calculateRoundDeltas({ players, type: 'draw', config });
    }
    if (!winnerId) return null;
    if (needsLoser && (!loserId || loserId === winnerId)) return null;
    return calculateRoundDeltas({
      players,
      type: faanType,
      config,
      winnerId,
      loserId: needsLoser ? loserId : undefined,
      faan,
    });
  }, [players, faanType, config, winnerId, loserId, faan, needsLoser]);

  const manualAnalysis = useMemo(() => {
    const deltas: Record<string, number> = {};
    let allValid = true;
    let hasNonZero = false;

    for (const p of players) {
      const parsed = parseManualValue(manualInputs[p.id] ?? '');
      if (!parsed.valid) allValid = false;
      deltas[p.id] = parsed.value;
      if (parsed.value !== 0) hasNonZero = true;
    }

    return {
      deltas,
      allValid,
      hasNonZero,
      sum: getDeltaSum(deltas),
      balanced: isZeroSum(deltas),
    };
  }, [players, manualInputs]);

  const canSave =
    tab === 'faan'
      ? faanDeltas !== null
      : manualAnalysis.allValid &&
        manualAnalysis.balanced &&
        manualAnalysis.hasNonZero;

  function handleSelectWinner(id: string) {
    setWinnerId(id);
    if (loserId === id) {
      setLoserId('');
    }
  }

  function handleToggleSign(playerId: string) {
    setManualInputs((prev) => {
      const current = (prev[playerId] ?? '').trim();
      if (!current || current === '0') {
        return { ...prev, [playerId]: '-' };
      }
      if (current.startsWith('-')) {
        return { ...prev, [playerId]: current.slice(1) };
      }
      return { ...prev, [playerId]: `-${current}` };
    });
  }

  function handleSubmit() {
    if (!canSave) return;
    const trimmedNote = note.trim() || undefined;

    if (tab === 'faan' && faanDeltas) {
      onSave({
        type: faanType,
        winnerId: faanType === 'draw' ? undefined : winnerId,
        loserId: needsLoser ? loserId : undefined,
        faan: faanType === 'draw' ? undefined : faan,
        deltas: faanDeltas,
        note: trimmedNote,
      });
      return;
    }

    onSave({
      type: 'manual',
      deltas: manualAnalysis.deltas,
      note: trimmedNote,
    });
  }

  const currentDiscardPayout = getDiscardPayout(faan, config);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-emerald-700 bg-emerald-950 shadow-2xl sm:rounded-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-emerald-800 px-5 py-4">
          <h2 className="text-lg font-bold text-white">
            {isEditing
              ? isZh
                ? `編輯第 #${initialRound?.roundNumber} 局`
                : `Edit Round #${initialRound?.roundNumber}`
              : t.recordRound}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2.5 py-1 text-sm font-semibold text-emerald-200 hover:bg-emerald-900"
          >
            {t.cancel}
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-2 gap-1.5 border-b border-emerald-800/80 bg-emerald-900/40 p-2">
          <button
            type="button"
            onClick={() => setTab('faan')}
            className={`rounded-xl py-2 text-sm font-semibold transition ${
              tab === 'faan'
                ? 'bg-amber-400 text-emerald-950 shadow-sm'
                : 'text-emerald-200 hover:bg-emerald-800/70'
            }`}
          >
            {isZh ? '計番輸入' : 'By Faan'}
          </button>
          <button
            type="button"
            onClick={() => setTab('manual')}
            className={`rounded-xl py-2 text-sm font-semibold transition ${
              tab === 'manual'
                ? 'bg-amber-400 text-emerald-950 shadow-sm'
                : 'text-emerald-200 hover:bg-emerald-800/70'
            }`}
          >
            {t.roundTypes.manual}
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {tab === 'faan' ? (
            <>
              <div>
                <div className="grid grid-cols-4 gap-1.5">
                  {FAAN_ROUND_TYPES.map((typeOption) => (
                    <button
                      key={typeOption}
                      type="button"
                      onClick={() => setFaanType(typeOption)}
                      className={`rounded-xl py-2.5 text-xs font-semibold transition active:scale-95 ${
                        faanType === typeOption
                          ? 'bg-amber-400 text-emerald-950 shadow-sm'
                          : 'border border-emerald-700 bg-emerald-900/60 text-emerald-100 hover:bg-emerald-800'
                      }`}
                    >
                      {t.roundTypes[typeOption]}
                    </button>
                  ))}
                </div>
              </div>

              {faanType !== 'draw' && (
                <>
                  {/* Winner */}
                  <div>
                    <p className="mb-2 text-xs font-semibold text-emerald-200">
                      {t.winner}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {players.map((p) => {
                        const active = winnerId === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => handleSelectWinner(p.id)}
                            className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left transition active:scale-95 ${
                              active
                                ? 'border-amber-300 bg-amber-400 text-emerald-950'
                                : 'border-emerald-700 bg-emerald-900/60 text-white hover:bg-emerald-800'
                            }`}
                          >
                            <span
                              className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${
                                active
                                  ? 'bg-emerald-950/15 text-emerald-950'
                                  : 'bg-emerald-800 text-amber-300'
                              }`}
                            >
                              {t.winds[p.seat]}
                            </span>
                            <span className="truncate text-sm font-semibold">
                              {p.name}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Loser / Responsible */}
                  {needsLoser && (
                    <div>
                      <p className="mb-2 text-xs font-semibold text-emerald-200">
                        {faanType === 'bao_self_draw'
                          ? t.responsible
                          : t.loser}
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        {players.map((p) => {
                          const disabled = p.id === winnerId;
                          const active = loserId === p.id;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              disabled={disabled}
                              onClick={() => setLoserId(p.id)}
                              className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left transition active:scale-95 ${
                                disabled
                                  ? 'cursor-not-allowed border-emerald-900 bg-emerald-950/40 text-emerald-700'
                                  : active
                                  ? 'border-rose-300 bg-rose-500 text-white'
                                  : 'border-emerald-700 bg-emerald-900/60 text-white hover:bg-emerald-800'
                              }`}
                            >
                              <span
                                className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${
                                  disabled
                                    ? 'bg-emerald-900/40 text-emerald-700'
                                    : active
                                    ? 'bg-black/20 text-white'
                                    : 'bg-emerald-800 text-rose-300'
                                }`}
                              >
                                {t.winds[p.seat]}
                              </span>
                              <span className="truncate text-sm font-semibold">
                                {p.name}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Faan Picker */}
                  <div>
                    <div className="mb-2 flex items-baseline justify-between">
                      <p className="text-xs font-semibold text-emerald-200">
                        {t.faan}
                      </p>
                      <span className="text-[11px] text-amber-300/90 tabular-nums">
                        {t.roundTypes.discard}:{' '}
                        {formatMoney(currentDiscardPayout)}
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {faanOptions.map((option) => (
                        <button
                          key={option}
                          type="button"
                          onClick={() => setFaan(option)}
                          className={`rounded-xl py-2.5 text-sm font-bold tabular-nums transition active:scale-95 ${
                            faan === option
                              ? 'bg-amber-400 text-emerald-950 shadow-sm'
                              : 'border border-emerald-700 bg-emerald-900/60 text-emerald-100 hover:bg-emerald-800'
                          }`}
                        >
                          {option}
                          {t.faanUnit}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {/* Live Preview */}
              <div className="rounded-2xl border border-emerald-800 bg-emerald-900/50 p-3.5">
                <p className="mb-2 text-xs font-semibold text-emerald-200">
                  {isZh ? '本局結果預覽' : 'Round Preview'}
                </p>
                {faanDeltas ? (
                  <div className="grid grid-cols-2 gap-2">
                    {players.map((p) => {
                      const delta = faanDeltas[p.id] ?? 0;
                      const color =
                        delta > 0
                          ? 'text-emerald-300'
                          : delta < 0
                          ? 'text-rose-400'
                          : 'text-zinc-300';
                      return (
                        <div
                          key={p.id}
                          className="flex items-center justify-between rounded-lg bg-emerald-950/70 px-3 py-2 text-xs"
                        >
                          <span className="truncate text-emerald-100">
                            {p.name}
                          </span>
                          <span className={`font-bold tabular-nums ${color}`}>
                            {delta === 0 ? '$0' : formatMoney(delta, true)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-emerald-300/70">
                    {isZh
                      ? `請選擇${faanType === 'bao_self_draw' ? t.responsible : t.loser}`
                      : `Select the ${faanType === 'bao_self_draw' ? 'pay-all player' : 'discarder'} to preview payouts`}
                  </p>
                )}
              </div>
            </>
          ) : (
            <>
              <p className="text-xs text-emerald-200/80">
                {isZh
                  ? '直接輸入每位玩家的輸贏金額（如槓錢、詐糊），點擊 ± 切換正負號。'
                  : 'Enter each player’s win/loss directly (e.g. kong payout or penalty). Tap ± to flip sign.'}
              </p>

              <div className="space-y-2.5">
                {players.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center gap-2 rounded-xl border border-emerald-800 bg-emerald-900/50 p-2.5"
                  >
                    <span className="rounded bg-emerald-800 px-2 py-1 text-xs font-bold text-amber-300">
                      {t.winds[p.seat]}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-white">
                      {p.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleToggleSign(p.id)}
                      aria-label="Toggle sign"
                      className="rounded-lg border border-emerald-600 bg-emerald-800 px-2.5 py-1.5 text-sm font-bold text-amber-300 active:scale-95"
                    >
                      ±
                    </button>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={manualInputs[p.id] ?? ''}
                      onChange={(e) =>
                        setManualInputs((prev) => ({
                          ...prev,
                          [p.id]: e.target.value,
                        }))
                      }
                      placeholder="0"
                      className="w-24 rounded-lg border border-emerald-700 bg-emerald-950 px-3 py-1.5 text-right text-base font-semibold text-white tabular-nums placeholder:text-emerald-300/30 focus:border-amber-300 focus:outline-none"
                    />
                  </div>
                ))}
              </div>

              <div
                className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                  !manualAnalysis.allValid
                    ? 'border-rose-500/60 bg-rose-500/15 text-rose-200'
                    : manualAnalysis.balanced
                    ? 'border-emerald-600/60 bg-emerald-800/40 text-emerald-200'
                    : 'border-rose-500/60 bg-rose-500/15 text-rose-200'
                }`}
              >
                <div className="flex items-center justify-between font-semibold">
                  <span>{t.currentTotal}</span>
                  <span className="tabular-nums">
                    {manualAnalysis.sum === 0
                      ? '$0'
                      : formatMoney(manualAnalysis.sum, true)}
                  </span>
                </div>
                {!manualAnalysis.allValid ? (
                  <p className="mt-1">
                    {isZh
                      ? '請輸入有效數字（最多兩位小數）'
                      : 'Enter valid numbers (max 2 decimals)'}
                  </p>
                ) : !manualAnalysis.balanced ? (
                  <p className="mt-1">{t.mustSumZero}</p>
                ) : null}
              </div>
            </>
          )}

          {/* Optional Note */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-emerald-200">
              {isZh ? '備註（可選）' : 'Note (optional)'}
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={40}
              placeholder={
                isZh
                  ? '例：清一色 / 槓上開花 / 詐糊'
                  : 'e.g. Full flush / Kong / Penalty'
              }
              className="w-full rounded-xl border border-emerald-700 bg-emerald-900/60 px-3 py-2 text-base text-white placeholder:text-emerald-300/35 focus:border-amber-300 focus:outline-none"
            />
          </div>
        </div>

        {/* Footer CTA */}
        <div className="border-t border-emerald-800 bg-emerald-950 px-5 pt-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            disabled={!canSave}
            onClick={handleSubmit}
            className={`w-full rounded-xl py-3 text-base font-bold transition ${
              canSave
                ? 'bg-amber-400 text-emerald-950 shadow-lg hover:bg-amber-300 active:scale-[0.98]'
                : 'cursor-not-allowed bg-emerald-900 text-emerald-500'
            }`}
          >
            {isEditing ? (isZh ? '儲存修改' : 'Save Changes') : t.confirm}
          </button>
        </div>
      </div>
    </div>
  );
}