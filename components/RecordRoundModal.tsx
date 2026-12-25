'use client';

import { useMemo, useState } from 'react';
import { useLang } from './LangProvider';
import { HkFaanCalcModal, type HkFaanCalcResult } from './HkFaanCalcModal';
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
  type Wind,
} from '@/lib/scoring';

export interface NewRoundPayload {
  type: RoundType;
  winnerId?: string;
  loserId?: string;
  faan?: number;
  deltas: Record<string, number>;
  note?: string;
}

export interface RecordRoundPrefill {
  faan: number;
  rawFaan?: number;
  note?: string;
  type?: 'discard' | 'self_draw';
}

interface RecordRoundModalProps {
  players: Player[];
  config: MatchConfig;
  prevailingWind?: Wind;
  initialRound?: Round;
  prefill?: RecordRoundPrefill;
  onClose: () => void;
  onSave: (payload: NewRoundPayload) => void;
}

type FaanMode = Exclude<RoundType, 'manual'> | 'multi_win';

const PRIMARY_FAAN_TYPES: Exclude<RoundType, 'manual' | 'draw'>[] = [
  'discard',
  'self_draw',
  'bao_self_draw',
];

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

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

function parseFaanSum(
  raw: string,
  config: Pick<MatchConfig, 'minFaan' | 'maxFaan'>
): {
  status: 'ok' | 'empty' | 'invalid' | 'below_min';
  rawFaan: number;
  effectiveFaan: number;
  isCapped: boolean;
} {
  const trimmed = raw.trim();
  if (trimmed === '') {
    return {
      status: 'empty',
      rawFaan: 0,
      effectiveFaan: config.minFaan,
      isCapped: false,
    };
  }
  if (!/^\d+$/.test(trimmed)) {
    return {
      status: 'invalid',
      rawFaan: 0,
      effectiveFaan: config.minFaan,
      isCapped: false,
    };
  }
  const num = Number(trimmed);
  if (!Number.isSafeInteger(num)) {
    return {
      status: 'invalid',
      rawFaan: 0,
      effectiveFaan: config.minFaan,
      isCapped: false,
    };
  }
  if (num < config.minFaan) {
    return {
      status: 'below_min',
      rawFaan: num,
      effectiveFaan: config.minFaan,
      isCapped: false,
    };
  }
  return {
    status: 'ok',
    rawFaan: num,
    effectiveFaan: Math.min(num, config.maxFaan),
    isCapped: num > config.maxFaan,
  };
}

function detectFalseWinRound(
  round: Round | undefined,
  players: Player[]
): { offenderId: string; amount: string; extraNote: string } | null {
  if (!round || round.type !== 'manual' || players.length < 2) return null;
  const note = round.note ?? '';
  if (!note.startsWith('詐糊') && !note.startsWith('False Win')) {
    return null;
  }

  const negatives = players.filter((p) => (round.deltas[p.id] ?? 0) < 0);
  const positives = players.filter((p) => (round.deltas[p.id] ?? 0) > 0);
  if (negatives.length !== 1 || positives.length !== players.length - 1) {
    return null;
  }

  const firstPos = round.deltas[positives[0].id] ?? 0;
  const allEqual = positives.every(
    (p) => (round.deltas[p.id] ?? 0) === firstPos
  );
  if (!allEqual) return null;

  let extraNote = note.replace(/^(詐糊|False Win)/, '').trim();
  if (extraNote.startsWith('·')) extraNote = extraNote.slice(1).trim();

  const offenderName = negatives[0].name;
  if (offenderName) {
    if (extraNote === offenderName) {
      extraNote = '';
    } else if (extraNote.startsWith(`${offenderName} · `)) {
      extraNote = extraNote.slice(`${offenderName} · `.length).trim();
    }
  }

  return {
    offenderId: negatives[0].id,
    amount: String(firstPos),
    extraNote,
  };
}

function detectMultiWinRound(
  round: Round | undefined,
  players: Player[],
  config: MatchConfig
): {
  loserId: string;
  winnerIds: string[];
  faanMap: Record<string, number>;
  extraNote: string;
} | null {
  if (!round || round.type !== 'manual' || players.length < 3) return null;
  const note = round.note ?? '';
  const prefixMatch = note.match(
    /^(一砲雙響|一砲三響|一砲多響|Double Win|Triple Win|Multi-Win)\s*·\s*/
  );
  if (!prefixMatch) return null;

  const negatives = players.filter((p) => (round.deltas[p.id] ?? 0) < 0);
  const positives = players.filter((p) => (round.deltas[p.id] ?? 0) > 0);
  if (negatives.length !== 1 || positives.length < 2) return null;

  const loser = negatives[0];
  const rest = note.slice(prefixMatch[0].length);
  const arrowIdx = rest.indexOf(' ← ');
  if (arrowIdx === -1) return null;

  const winnersPart = rest.slice(0, arrowIdx).trim();
  const loserAndNote = rest.slice(arrowIdx + ' ← '.length).trim();

  if (!loser.name || !loserAndNote.startsWith(loser.name)) return null;
  let extraNote = loserAndNote.slice(loser.name.length).trim();
  if (extraNote.length > 0 && !extraNote.startsWith('·')) return null;
  if (extraNote.startsWith('·')) extraNote = extraNote.slice(1).trim();

  const remaining = new Map(positives.map((p) => [p.id, p]));
  let cursor = winnersPart;
  const faanMap: Record<string, number> = {};
  const winnerIds: string[] = [];

  while (remaining.size > 0) {
    const candidates = [...remaining.values()].sort(
      (a, b) => b.name.length - a.name.length
    );
    let matched = false;

    for (const candidate of candidates) {
      if (!candidate.name || !cursor.startsWith(`${candidate.name} `)) {
        continue;
      }
      const afterName = cursor.slice(candidate.name.length + 1);
      const faanMatch = afterName.match(/^(\d+)\s*(?:番|F)(?:,\s*|$)/);
      if (!faanMatch) continue;
      if (remaining.size === 1 && faanMatch[0].includes(',')) return null;

      const parsedFaan = Number(faanMatch[1]);
      if (
        !Number.isInteger(parsedFaan) ||
        parsedFaan < config.minFaan ||
        parsedFaan > config.maxFaan
      ) {
        return null;
      }
      const expectedPayout = roundMoney(getDiscardPayout(parsedFaan, config));
      const actualDelta = roundMoney(round.deltas[candidate.id] ?? 0);
      if (expectedPayout !== actualDelta) return null;

      faanMap[candidate.id] = parsedFaan;
      winnerIds.push(candidate.id);
      remaining.delete(candidate.id);
      cursor = afterName.slice(faanMatch[0].length);
      matched = true;
      break;
    }

    if (!matched) return null;
  }

  if (cursor.trim() !== '') return null;

  const totalPayout = roundMoney(
    winnerIds.reduce((sum, id) => sum + (round.deltas[id] ?? 0), 0)
  );
  if (
    totalPayout <= 0 ||
    roundMoney(round.deltas[loser.id] ?? 0) !== -totalPayout
  ) {
    return null;
  }

  return {
    loserId: loser.id,
    winnerIds,
    faanMap,
    extraNote,
  };
}

export function RecordRoundModal({
  players,
  config,
  prevailingWind = 'E',
  initialRound,
  prefill,
  onClose,
  onSave,
}: RecordRoundModalProps) {
  const { lang, t } = useLang();
  const isZh = lang === 'zh-HK';
  const isEditing = Boolean(initialRound);

  const initialFalseWin = useMemo(
    () => detectFalseWinRound(initialRound, players),
    [initialRound, players]
  );
  const initialMultiWin = useMemo(
    () => detectMultiWinRound(initialRound, players, config),
    [initialRound, players, config]
  );

  const [tab, setTab] = useState<'faan' | 'false_win' | 'manual'>(
    initialFalseWin
      ? 'false_win'
      : initialMultiWin
      ? 'faan'
      : initialRound?.type === 'manual'
      ? 'manual'
      : 'faan'
  );
  const [faanType, setFaanType] = useState<FaanMode>(
    prefill?.type
      ? prefill.type
      : initialMultiWin
      ? 'multi_win'
      : initialRound && initialRound.type !== 'manual'
      ? initialRound.type
      : 'discard'
  );
  const [winnerId, setWinnerId] = useState<string>(
    initialRound?.winnerId ?? players[0]?.id ?? ''
  );
  const [loserId, setLoserId] = useState<string>(initialRound?.loserId ?? '');
  const initialFaanVal = prefill
    ? Math.min(Math.max(config.minFaan, prefill.faan), config.maxFaan)
    : initialRound?.faan ?? config.minFaan;
  const [faan, setFaan] = useState<number>(initialFaanVal);
  const [faanInput, setFaanInput] = useState<string>(
    String(prefill?.rawFaan ?? initialFaanVal)
  );
  const [multiLoserId, setMultiLoserId] = useState<string>(
    initialMultiWin?.loserId ?? ''
  );
  const [multiWinnerIds, setMultiWinnerIds] = useState<string[]>(
    initialMultiWin?.winnerIds ?? []
  );
  const [multiFaanMap, setMultiFaanMap] = useState<Record<string, number>>(() =>
    Object.fromEntries(
      players.map((p) => [
        p.id,
        initialMultiWin?.faanMap[p.id] ?? config.minFaan,
      ])
    )
  );
  const [multiFaanInputMap, setMultiFaanInputMap] = useState<
    Record<string, string>
  >(() =>
    Object.fromEntries(
      players.map((p) => [
        p.id,
        String(initialMultiWin?.faanMap[p.id] ?? config.minFaan),
      ])
    )
  );
  const [falseWinOffenderId, setFalseWinOffenderId] = useState<string>(
    initialFalseWin?.offenderId ?? players[0]?.id ?? ''
  );
  const [falseWinAmount, setFalseWinAmount] = useState<string>(
    initialFalseWin?.amount ?? String(config.maxMoney)
  );
  const [note, setNote] = useState<string>(
    initialFalseWin
      ? initialFalseWin.extraNote
      : initialMultiWin
      ? initialMultiWin.extraNote
      : prefill?.note ?? initialRound?.note ?? ''
  );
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
  const [calcTarget, setCalcTarget] = useState<
    | { mode: 'single' }
    | { mode: 'multi'; playerId: string }
    | null
  >(null);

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
    if (faanType === 'multi_win') return null;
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

  const multiWinAnalysis = useMemo(() => {
    const winnerPlayers = players.filter(
      (p) => p.id !== multiLoserId && multiWinnerIds.includes(p.id)
    );
    if (!multiLoserId || winnerPlayers.length < 2) {
      return {
        winnerPlayers,
        deltas: null as Record<string, number> | null,
        totalPayout: 0,
      };
    }

    const deltas: Record<string, number> = {};
    for (const p of players) {
      deltas[p.id] = 0;
    }

    let totalPayout = 0;
    for (const winner of winnerPlayers) {
      const winnerFaan = multiFaanMap[winner.id] ?? config.minFaan;
      const payout = roundMoney(getDiscardPayout(winnerFaan, config));
      deltas[winner.id] = roundMoney((deltas[winner.id] ?? 0) + payout);
      totalPayout = roundMoney(totalPayout + payout);
    }
    deltas[multiLoserId] = roundMoney(-totalPayout);

    return { winnerPlayers, deltas, totalPayout };
  }, [players, multiLoserId, multiWinnerIds, multiFaanMap, config]);

  const falseWinAnalysis = useMemo(() => {
    const parsed = parseManualValue(falseWinAmount);
    const trimmed = falseWinAmount.trim();
    const isPositive =
      parsed.valid &&
      trimmed !== '' &&
      trimmed !== '-' &&
      trimmed !== '+' &&
      parsed.value > 0;

    if (!isPositive || !falseWinOffenderId || players.length < 2) {
      return {
        valid: parsed.valid,
        deltas: null as Record<string, number> | null,
        eachAmount: 0,
        totalAmount: 0,
      };
    }

    const eachAmount = roundMoney(parsed.value);
    const totalAmount = roundMoney(eachAmount * (players.length - 1));
    const deltas: Record<string, number> = {};
    for (const p of players) {
      deltas[p.id] = p.id === falseWinOffenderId ? -totalAmount : eachAmount;
    }

    return { valid: true, deltas, eachAmount, totalAmount };
  }, [falseWinAmount, falseWinOffenderId, players]);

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

  const parsedFaan = useMemo(
    () => parseFaanSum(faanInput, config),
    [faanInput, config]
  );

  const allMultiFaanValid =
    multiWinAnalysis.winnerPlayers.length > 0 &&
    multiWinAnalysis.winnerPlayers.every(
      (w) => parseFaanSum(multiFaanInputMap[w.id] ?? '', config).status === 'ok'
    );

  const canSave =
    tab === 'faan'
      ? faanType === 'multi_win'
        ? multiWinAnalysis.deltas !== null && allMultiFaanValid
        : faanDeltas !== null &&
          (faanType === 'draw' || parsedFaan.status === 'ok')
      : tab === 'false_win'
      ? falseWinAnalysis.deltas !== null
      : manualAnalysis.allValid &&
        manualAnalysis.balanced &&
        manualAnalysis.hasNonZero;

  function handleSelectWinner(id: string) {
    setWinnerId(id);
    if (loserId === id) {
      setLoserId('');
    }
  }

  function handleSelectMultiLoser(id: string) {
    setMultiLoserId(id);
    setMultiWinnerIds((prev) => prev.filter((wId) => wId !== id));
  }

  function handleToggleMultiWinner(id: string) {
    if (id === multiLoserId) return;
    setMultiWinnerIds((prev) =>
      prev.includes(id) ? prev.filter((wId) => wId !== id) : [...prev, id]
    );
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

  function handleChangeFaanInput(raw: string) {
    const cleaned = raw.replace(/[^\d]/g, '').slice(0, 3);
    setFaanInput(cleaned);
    const parsed = parseFaanSum(cleaned, config);
    if (parsed.status === 'ok') {
      setFaan(parsed.effectiveFaan);
    }
  }

  function handleStepFaan(delta: number) {
    if (parsedFaan.status !== 'ok') {
      setFaan(config.minFaan);
      setFaanInput(String(config.minFaan));
      return;
    }
    const next =
      delta > 0
        ? Math.min(config.maxFaan, parsedFaan.rawFaan + delta)
        : Math.max(config.minFaan, parsedFaan.rawFaan + delta);
    setFaan(next);
    setFaanInput(String(next));
  }

  function handleSelectFaanOption(option: number) {
    setFaan(option);
    setFaanInput(String(option));
  }

  function handleChangeMultiFaanInput(playerId: string, raw: string) {
    const cleaned = raw.replace(/[^\d]/g, '').slice(0, 3);
    setMultiFaanInputMap((prev) => ({ ...prev, [playerId]: cleaned }));
    const parsed = parseFaanSum(cleaned, config);
    if (parsed.status === 'ok') {
      setMultiFaanMap((prev) => ({
        ...prev,
        [playerId]: parsed.effectiveFaan,
      }));
    }
  }

  function handleStepMultiFaan(playerId: string, delta: number) {
    const parsed = parseFaanSum(multiFaanInputMap[playerId] ?? '', config);
    if (parsed.status !== 'ok') {
      setMultiFaanMap((prev) => ({ ...prev, [playerId]: config.minFaan }));
      setMultiFaanInputMap((prev) => ({
        ...prev,
        [playerId]: String(config.minFaan),
      }));
      return;
    }
    const next =
      delta > 0
        ? Math.min(config.maxFaan, parsed.rawFaan + delta)
        : Math.max(config.minFaan, parsed.rawFaan + delta);
    setMultiFaanMap((prev) => ({ ...prev, [playerId]: next }));
    setMultiFaanInputMap((prev) => ({ ...prev, [playerId]: String(next) }));
  }

  function handleApplyCalculatedFaan(result: HkFaanCalcResult) {
    if (!calcTarget) return;
    const displayRaw = result.rawFaan ?? result.faan;
    if (calcTarget.mode === 'single') {
      setFaan(result.faan);
      setFaanInput(String(displayRaw));
      if (result.breakdown) {
        setNote(result.breakdown.slice(0, 120));
      }
    } else {
      setMultiFaanMap((prev) => ({
        ...prev,
        [calcTarget.playerId]: result.faan,
      }));
      setMultiFaanInputMap((prev) => ({
        ...prev,
        [calcTarget.playerId]: String(displayRaw),
      }));
      if (result.breakdown) {
        const wName =
          players.find((p) => p.id === calcTarget.playerId)?.name ?? '';
        const tag = wName ? `${wName}:${result.breakdown}` : result.breakdown;
        setNote((prev) => {
          const trimmed = prev.trim();
          const combined = trimmed ? `${trimmed}; ${tag}` : tag;
          return combined.slice(0, 120);
        });
      }
    }
    setCalcTarget(null);
  }

  function handleSubmit() {
    if (!canSave) return;
    const trimmedNote = note.trim() || undefined;

    if (tab === 'faan') {
      if (faanType === 'multi_win') {
        if (!multiWinAnalysis.deltas) return;
        const title =
          multiWinAnalysis.winnerPlayers.length >= 3
            ? isZh
              ? '一砲三響'
              : 'Triple Win'
            : isZh
            ? '一砲雙響'
            : 'Double Win';
        const loserName =
          players.find((p) => p.id === multiLoserId)?.name ?? '';
        const unit = isZh ? '番' : 'F';
        const winnersSummary = multiWinAnalysis.winnerPlayers
          .map(
            (p) => `${p.name} ${multiFaanMap[p.id] ?? config.minFaan}${unit}`
          )
          .join(', ');
        const cappedTags = multiWinAnalysis.winnerPlayers
          .map((p) => {
            const parsedW = parseFaanSum(multiFaanInputMap[p.id] ?? '', config);
            if (!parsedW.isCapped) return null;
            return isZh
              ? `${p.name}原計${parsedW.rawFaan}番封頂`
              : `${p.name} raw ${parsedW.rawFaan}F capped`;
          })
          .filter((tag): tag is string => tag !== null);
        const extraNote = [
          ...(cappedTags.length > 0 &&
          !trimmedNote?.includes('原計') &&
          !trimmedNote?.includes('raw ')
            ? [cappedTags.join(isZh ? '、' : ', ')]
            : []),
          ...(trimmedNote ? [trimmedNote] : []),
        ].join(' · ');
        const composedNote = [
          `${title} · ${winnersSummary} ← ${loserName}`,
          extraNote,
        ]
          .filter(Boolean)
          .join(' · ');

        onSave({
          type: 'manual',
          deltas: multiWinAnalysis.deltas,
          note: composedNote,
        });
        return;
      }

      if (faanDeltas) {
        const capTag =
          faanType !== 'draw' && parsedFaan.isCapped
            ? isZh
              ? `原計 ${parsedFaan.rawFaan} 番，封頂`
              : `raw ${parsedFaan.rawFaan}F, capped`
            : undefined;
        const shouldAddCapTag =
          capTag !== undefined &&
          !trimmedNote?.includes('原計') &&
          !trimmedNote?.includes('raw ');
        const finalNote = shouldAddCapTag
          ? [capTag, trimmedNote].filter(Boolean).join(' · ')
          : trimmedNote;

        onSave({
          type: faanType,
          winnerId: faanType === 'draw' ? undefined : winnerId,
          loserId: needsLoser ? loserId : undefined,
          faan: faanType === 'draw' ? undefined : parsedFaan.effectiveFaan,
          deltas: faanDeltas,
          note: finalNote,
        });
      }
      return;
    }

    if (tab === 'false_win' && falseWinAnalysis.deltas) {
      const baseLabel = isZh ? '詐糊' : 'False Win';
      const offenderName = players.find(
        (p) => p.id === falseWinOffenderId
      )?.name;
      const composedNote = [baseLabel, offenderName, trimmedNote]
        .filter(Boolean)
        .join(' · ');

      onSave({
        type: 'manual',
        deltas: falseWinAnalysis.deltas,
        note: composedNote,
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
  const currentSelfDrawEach = roundMoney(currentDiscardPayout * 0.5);
  const currentSelfDrawTotal = roundMoney(currentSelfDrawEach * 3);
  const fullCap = config.maxMoney;
  const halfCap = config.maxMoney / 2;
  const isHalfCapActive =
    falseWinAnalysis.deltas !== null && falseWinAnalysis.eachAmount === halfCap;
  const isFullCapActive =
    falseWinAnalysis.deltas !== null && falseWinAnalysis.eachAmount === fullCap;

  const submitLabel = isEditing
    ? isZh
      ? '儲存修改'
      : 'Save Changes'
    : tab === 'false_win'
    ? isZh
      ? '確認詐糊'
      : 'Confirm Penalty'
    : tab === 'faan' && faanType === 'multi_win'
    ? multiWinAnalysis.winnerPlayers.length >= 3
      ? isZh
        ? '確認一砲三響'
        : 'Confirm Triple Win'
      : multiWinAnalysis.winnerPlayers.length === 2
      ? isZh
        ? '確認一砲雙響'
        : 'Confirm Double Win'
      : t.confirm
    : t.confirm;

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
        <div className="grid grid-cols-3 gap-1.5 border-b border-emerald-800/80 bg-emerald-900/40 p-2">
          <button
            type="button"
            onClick={() => setTab('faan')}
            className={`rounded-xl py-2 text-xs font-semibold transition sm:text-sm ${
              tab === 'faan'
                ? 'bg-amber-400 text-emerald-950 shadow-sm'
                : 'text-emerald-200 hover:bg-emerald-800/70'
            }`}
          >
            {isZh ? '計番輸入' : 'By Faan'}
          </button>
          <button
            type="button"
            onClick={() => setTab('false_win')}
            className={`rounded-xl py-2 text-xs font-semibold transition sm:text-sm ${
              tab === 'false_win'
                ? 'bg-rose-500 text-white shadow-sm'
                : 'text-rose-200 hover:bg-rose-500/20'
            }`}
          >
            {isZh ? '詐糊' : 'False Win'}
          </button>
          <button
            type="button"
            onClick={() => setTab('manual')}
            className={`rounded-xl py-2 text-xs font-semibold transition sm:text-sm ${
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
              {prefill && (
                <div className="rounded-xl border border-amber-400/50 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
                  {isZh
                    ? `已從計番機代入 ${prefill.faan} 番${
                        prefill.rawFaan && prefill.rawFaan > prefill.faan
                          ? `（原計 ${prefill.rawFaan} 番，封頂）`
                          : ''
                      }，請確認贏家／輸家後儲存。`
                    : `Loaded ${prefill.faan}F from calculator${
                        prefill.rawFaan && prefill.rawFaan > prefill.faan
                          ? ` (raw ${prefill.rawFaan}F, capped)`
                          : ''
                      }. Confirm players and save.`}
                </div>
              )}

              {/* Outcome Type Selector */}
              <div className="space-y-1.5">
                <div className="grid grid-cols-3 gap-1.5">
                  {PRIMARY_FAAN_TYPES.map((typeOption) => (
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
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setFaanType('multi_win')}
                    className={`rounded-xl py-2.5 text-xs font-semibold transition active:scale-95 ${
                      faanType === 'multi_win'
                        ? 'bg-amber-400 text-emerald-950 shadow-sm'
                        : 'border border-emerald-700 bg-emerald-900/60 text-emerald-100 hover:bg-emerald-800'
                    }`}
                  >
                    {isZh ? '一砲多響' : 'Multi-Win'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFaanType('draw')}
                    className={`rounded-xl py-2.5 text-xs font-semibold transition active:scale-95 ${
                      faanType === 'draw'
                        ? 'bg-amber-400 text-emerald-950 shadow-sm'
                        : 'border border-emerald-700 bg-emerald-900/60 text-emerald-100 hover:bg-emerald-800'
                    }`}
                  >
                    {t.roundTypes.draw}
                  </button>
                </div>
              </div>

              {faanType === 'multi_win' ? (
                <>
                  <p className="text-xs text-emerald-200/80">
                    {isZh
                      ? '同一隻出銃同時胡兩家或三家，出銃者按各自番數賠付每家。'
                      : 'Multiple winners on one discard; discarder pays each winner by their faan.'}
                    {config.discardRule === 'split' && (
                      <span className="mt-1 block text-amber-300/90">
                        {isZh
                          ? '註：半銃模式下此處仍由出銃者全付各家，如需分擔請用「自訂輸入」。'
                          : 'Note: Charges discarder in full per winner even in Split mode; use Manual for split house rules.'}
                      </span>
                    )}
                  </p>

                  {/* Discarder */}
                  <div>
                    <p className="mb-2 text-xs font-semibold text-rose-200">
                      {t.loser}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {players.map((p) => {
                        const active = multiLoserId === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => handleSelectMultiLoser(p.id)}
                            className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left transition active:scale-95 ${
                              active
                                ? 'border-rose-300 bg-rose-500 text-white'
                                : 'border-emerald-700 bg-emerald-900/60 text-white hover:bg-emerald-800'
                            }`}
                          >
                            <span
                              className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${
                                active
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

                  {/* Winners (Multi-select) */}
                  <div>
                    <div className="mb-2 flex items-baseline justify-between">
                      <p className="text-xs font-semibold text-emerald-200">
                        {isZh ? '胡牌玩家（選 2–3 位）' : 'Winners (select 2–3)'}
                      </p>
                      <span className="text-[11px] font-semibold text-amber-300 tabular-nums">
                        {multiWinAnalysis.winnerPlayers.length} /{' '}
                        {Math.max(players.length - 1, 2)}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {players.map((p) => {
                        const disabled = p.id === multiLoserId;
                        const active =
                          !disabled && multiWinnerIds.includes(p.id);
                        return (
                          <button
                            key={p.id}
                            type="button"
                            disabled={disabled}
                            onClick={() => handleToggleMultiWinner(p.id)}
                            className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition active:scale-95 ${
                              disabled
                                ? 'cursor-not-allowed border-emerald-900 bg-emerald-950/40 text-emerald-700'
                                : active
                                ? 'border-amber-300 bg-amber-400 text-emerald-950'
                                : 'border-emerald-700 bg-emerald-900/60 text-white hover:bg-emerald-800'
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <span
                                className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${
                                  disabled
                                    ? 'bg-emerald-900/40 text-emerald-700'
                                    : active
                                    ? 'bg-emerald-950/15 text-emerald-950'
                                    : 'bg-emerald-800 text-amber-300'
                                }`}
                              >
                                {t.winds[p.seat]}
                              </span>
                              <span className="truncate text-sm font-semibold">
                                {p.name}
                              </span>
                            </span>
                            {active && (
                              <span className="shrink-0 text-xs font-bold">
                                ✓
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Per-Winner Faan Pickers */}
                  {multiWinAnalysis.winnerPlayers.length > 0 && (
                    <div className="space-y-3">
                      {multiWinAnalysis.winnerPlayers.map((winner) => {
                        const winnerFaan =
                          multiFaanMap[winner.id] ?? config.minFaan;
                        const payout = roundMoney(
                          getDiscardPayout(winnerFaan, config)
                        );
                        return (
                          <div
                            key={winner.id}
                            className="rounded-2xl border border-emerald-800 bg-emerald-900/50 p-3"
                          >
                            <div className="mb-2 flex items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-2">
                                <span className="rounded bg-emerald-800 px-1.5 py-0.5 text-[11px] font-bold text-amber-300">
                                  {t.winds[winner.seat]}
                                </span>
                                <span className="truncate text-sm font-semibold text-white">
                                  {winner.name}
                                </span>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCalcTarget({
                                      mode: 'multi',
                                      playerId: winner.id,
                                    })
                                  }
                                  className="rounded-md border border-amber-400/50 bg-amber-400/15 px-2 py-0.5 text-[11px] font-bold text-amber-200 hover:bg-amber-400/25 active:scale-95"
                                >
                                  {isZh ? '計番' : 'Calc'}
                                </button>
                                <span className="text-xs font-bold text-emerald-300 tabular-nums">
                                  {formatMoney(payout, true)}
                                </span>
                              </div>
                            </div>
                            {(() => {
                              const rawW =
                                multiFaanInputMap[winner.id] ??
                                String(winnerFaan);
                              const parsedW = parseFaanSum(rawW, config);
                              return (
                                <div className="mb-2 space-y-1">
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleStepMultiFaan(winner.id, -1)
                                      }
                                      disabled={
                                        parsedW.status === 'ok' &&
                                        parsedW.rawFaan <= config.minFaan
                                      }
                                      aria-label={
                                        isZh ? '減 1 番' : 'Decrease faan'
                                      }
                                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-emerald-700 bg-emerald-950/70 text-base font-bold text-white transition hover:bg-emerald-800 active:scale-95 disabled:opacity-35"
                                    >
                                      −
                                    </button>
                                    <div
                                      className={`flex h-9 flex-1 items-center justify-center gap-1 rounded-lg border bg-emerald-950/70 px-2 ${
                                        parsedW.status === 'ok'
                                          ? 'border-amber-400/60'
                                          : 'border-rose-400/80'
                                      }`}
                                    >
                                      <input
                                        type="text"
                                        inputMode="numeric"
                                        pattern="[0-9]*"
                                        value={rawW}
                                        onFocus={(e) => e.currentTarget.select()}
                                        onChange={(e) =>
                                          handleChangeMultiFaanInput(
                                            winner.id,
                                            e.target.value
                                          )
                                        }
                                        placeholder={`${config.minFaan}-${config.maxFaan}`}
                                        aria-label={
                                          isZh
                                            ? `${winner.name}總番數`
                                            : `${winner.name} total faan`
                                        }
                                        className="w-14 bg-transparent text-center text-base font-extrabold text-amber-300 tabular-nums placeholder:text-emerald-400/40 focus:outline-none"
                                      />
                                      <span className="text-xs font-semibold text-emerald-200/80">
                                        {t.faanUnit}
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleStepMultiFaan(winner.id, 1)
                                      }
                                      disabled={
                                        parsedW.status === 'ok' &&
                                        parsedW.rawFaan >= config.maxFaan
                                      }
                                      aria-label={
                                        isZh ? '加 1 番' : 'Increase faan'
                                      }
                                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-amber-400/60 bg-amber-400/20 text-base font-bold text-amber-200 transition hover:bg-amber-400/30 active:scale-95 disabled:opacity-35"
                                    >
                                      +
                                    </button>
                                  </div>
                                  {parsedW.status === 'ok' &&
                                    parsedW.isCapped && (
                                      <p className="text-center text-[10px] font-semibold text-amber-300 tabular-nums">
                                        {isZh
                                          ? `原計 ${parsedW.rawFaan} 番 → 以 ${parsedW.effectiveFaan} 番封頂`
                                          : `Raw ${parsedW.rawFaan}F → capped at ${parsedW.effectiveFaan}F`}
                                      </p>
                                    )}
                                  {parsedW.status !== 'ok' && (
                                    <p className="text-center text-[10px] font-semibold text-rose-300">
                                      {parsedW.status === 'below_min'
                                        ? isZh
                                          ? `未夠 ${config.minFaan} 番起糊`
                                          : `Below ${config.minFaan}F min`
                                        : isZh
                                        ? `請輸入 ${config.minFaan} 番以上整數`
                                        : `Enter ${config.minFaan}F+ whole number`}
                                    </p>
                                  )}
                                </div>
                              );
                            })()}
                            <div className="grid grid-cols-4 gap-1.5">
                              {faanOptions.map((option) => (
                                <button
                                  key={option}
                                  type="button"
                                  onClick={() => {
                                    setMultiFaanMap((prev) => ({
                                      ...prev,
                                      [winner.id]: option,
                                    }));
                                    setMultiFaanInputMap((prev) => ({
                                      ...prev,
                                      [winner.id]: String(option),
                                    }));
                                  }}
                                  className={`rounded-lg py-2 text-xs font-bold tabular-nums transition active:scale-95 ${
                                    winnerFaan === option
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
                        );
                      })}
                    </div>
                  )}

                  {/* Live Multi-Win Preview */}
                  <div className="rounded-2xl border border-emerald-800 bg-emerald-900/50 p-3.5">
                    <div className="mb-2 flex items-baseline justify-between">
                      <p className="text-xs font-semibold text-emerald-200">
                        {isZh ? '本局結果預覽' : 'Round Preview'}
                      </p>
                      {multiWinAnalysis.deltas && (
                        <span className="text-[11px] font-semibold text-rose-300 tabular-nums">
                          {isZh ? '出銃共付' : 'Total paid'}{' '}
                          {formatMoney(multiWinAnalysis.totalPayout)}
                        </span>
                      )}
                    </div>
                    {multiWinAnalysis.deltas ? (
                      <>
                        <div className="grid grid-cols-2 gap-2">
                          {players.map((p) => {
                            const delta = multiWinAnalysis.deltas?.[p.id] ?? 0;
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
                                <span
                                  className={`font-bold tabular-nums ${color}`}
                                >
                                  {delta === 0
                                    ? '$0'
                                    : formatMoney(delta, true)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                        <p className="mt-2 text-[11px] text-emerald-300/70">
                          {isZh
                            ? '以自訂記錄儲存，莊位不會自動轉移。'
                            : 'Saved as a manual entry; dealer wind will not auto-rotate.'}
                        </p>
                      </>
                    ) : (
                      <p className="text-xs text-emerald-300/70">
                        {!multiLoserId
                          ? isZh
                            ? '請先選擇出銃玩家'
                            : 'Select the discarder first'
                          : isZh
                          ? '請選擇至少 2 位胡牌玩家（雙響／三響）'
                          : 'Select at least 2 winners (double/triple win)'}
                      </p>
                    )}
                  </div>
                </>
              ) : (
                <>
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

                      {/* Faan Picker (Direct Sum Input + Quick Presets) */}
                      <div>
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <p className="text-xs font-semibold text-emerald-200">
                              {isZh ? '總番數' : 'Total Faan'}
                            </p>
                            <button
                              type="button"
                              onClick={() => setCalcTarget({ mode: 'single' })}
                              className="rounded-md border border-amber-400/50 bg-amber-400/15 px-2 py-0.5 text-[11px] font-bold text-amber-200 hover:bg-amber-400/25 active:scale-95"
                            >
                              {isZh ? '點牌計番' : 'Calc Faan'}
                            </button>
                          </div>
                          <span className="text-[11px] text-amber-300/90 tabular-nums">
                            {parsedFaan.status !== 'ok'
                              ? '—'
                              : faanType === 'self_draw'
                              ? isZh
                                ? `每家 ${formatMoney(currentSelfDrawEach)} · 共 ${formatMoney(currentSelfDrawTotal)}`
                                : `${formatMoney(currentSelfDrawEach)} ea · ${formatMoney(currentSelfDrawTotal)}`
                              : faanType === 'bao_self_draw'
                              ? `${t.roundTypes.bao_self_draw}: ${formatMoney(currentSelfDrawTotal)}`
                              : `${t.roundTypes.discard}: ${formatMoney(currentDiscardPayout)}`}
                          </span>
                        </div>

                        <div className="mb-2.5 space-y-1.5 rounded-2xl border border-emerald-700/80 bg-emerald-950/60 p-2.5">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleStepFaan(-1)}
                              disabled={
                                parsedFaan.status === 'ok' &&
                                parsedFaan.rawFaan <= config.minFaan
                              }
                              aria-label={isZh ? '減 1 番' : 'Decrease faan'}
                              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-700 bg-emerald-900 text-xl font-bold text-white transition hover:bg-emerald-800 active:scale-95 disabled:opacity-35"
                            >
                              −
                            </button>
                            <div
                              className={`flex h-11 flex-1 items-center justify-center gap-1 rounded-xl border bg-emerald-900/70 px-3 transition focus-within:ring-2 ${
                                parsedFaan.status === 'ok'
                                  ? 'border-amber-400/70 focus-within:ring-amber-400/40'
                                  : 'border-rose-400/80 focus-within:ring-rose-400/40'
                              }`}
                            >
                              <input
                                type="text"
                                inputMode="numeric"
                                pattern="[0-9]*"
                                value={faanInput}
                                onFocus={(e) => e.currentTarget.select()}
                                onChange={(e) =>
                                  handleChangeFaanInput(e.target.value)
                                }
                                placeholder={`${config.minFaan}-${config.maxFaan}`}
                                aria-label={
                                  isZh
                                    ? '直接輸入總番數'
                                    : 'Direct total faan input'
                                }
                                className="w-16 bg-transparent text-center text-2xl font-extrabold text-amber-300 tabular-nums placeholder:text-emerald-400/40 focus:outline-none"
                              />
                              <span className="text-sm font-bold text-emerald-200/85">
                                {t.faanUnit}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleStepFaan(1)}
                              disabled={
                                parsedFaan.status === 'ok' &&
                                parsedFaan.rawFaan >= config.maxFaan
                              }
                              aria-label={isZh ? '加 1 番' : 'Increase faan'}
                              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-400/70 bg-amber-400/20 text-xl font-bold text-amber-200 transition hover:bg-amber-400/30 active:scale-95 disabled:opacity-35"
                            >
                              +
                            </button>
                          </div>

                          {parsedFaan.status === 'ok' ? (
                            <p className="text-center text-[11px] text-emerald-200/75 tabular-nums">
                              {parsedFaan.isCapped ? (
                                <span className="font-semibold text-amber-300">
                                  {isZh
                                    ? `原計 ${parsedFaan.rawFaan} 番 → 以 ${parsedFaan.effectiveFaan} 番封頂計算`
                                    : `Raw ${parsedFaan.rawFaan}F → capped at ${parsedFaan.effectiveFaan}F`}
                                </span>
                              ) : isZh ? (
                                '可直接輸入總番數，或點選下方快捷鍵'
                              ) : (
                                'Type total faan directly or tap a preset below'
                              )}
                            </p>
                          ) : (
                            <p className="text-center text-[11px] font-semibold text-rose-300">
                              {parsedFaan.status === 'empty'
                                ? isZh
                                  ? `請輸入總番數（${config.minFaan} 番起糊）`
                                  : `Enter total faan (${config.minFaan}F min)`
                                : parsedFaan.status === 'below_min'
                                ? isZh
                                  ? `未夠 ${config.minFaan} 番起糊（目前 ${parsedFaan.rawFaan} 番）`
                                  : `Below ${config.minFaan}F minimum (${parsedFaan.rawFaan}F)`
                                : isZh
                                ? '請輸入有效整數番數'
                                : 'Enter a valid whole number'}
                            </p>
                          )}
                        </div>

                        <div className="grid grid-cols-4 gap-1.5">
                          {faanOptions.map((option) => (
                            <button
                              key={option}
                              type="button"
                              onClick={() => handleSelectFaanOption(option)}
                              className={`rounded-xl py-2.5 text-sm font-bold tabular-nums transition active:scale-95 ${
                                parsedFaan.status === 'ok' &&
                                parsedFaan.effectiveFaan === option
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
                    {faanDeltas &&
                    (faanType === 'draw' || parsedFaan.status === 'ok') ? (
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
                              <span
                                className={`font-bold tabular-nums ${color}`}
                              >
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
              )}
            </>
          ) : tab === 'false_win' ? (
            <>
              <p className="text-xs text-emerald-200/80">
                {isZh
                  ? '詐糊者需包賠其餘三家，莊位保持不變。'
                  : 'Offender pays all 3 opponents equally; dealer stays the same.'}
              </p>

              {/* Offender Picker */}
              <div>
                <p className="mb-2 text-xs font-semibold text-rose-200">
                  {isZh ? '詐糊玩家' : 'False Win Player'}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {players.map((p) => {
                    const active = falseWinOffenderId === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setFalseWinOffenderId(p.id)}
                        className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left transition active:scale-95 ${
                          active
                            ? 'border-rose-300 bg-rose-500 text-white'
                            : 'border-emerald-700 bg-emerald-900/60 text-white hover:bg-emerald-800'
                        }`}
                      >
                        <span
                          className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${
                            active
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

              {/* Penalty Per Opponent */}
              <div>
                <p className="mb-2 text-xs font-semibold text-emerald-200">
                  {isZh ? '賠償金額（每家）' : 'Penalty (per opponent)'}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setFalseWinAmount(String(halfCap))}
                    className={`rounded-xl border px-3 py-2.5 text-center transition active:scale-95 ${
                      isHalfCapActive
                        ? 'border-amber-300 bg-amber-400 text-emerald-950 shadow-sm'
                        : 'border-emerald-700 bg-emerald-900/60 text-emerald-100 hover:bg-emerald-800'
                    }`}
                  >
                    <div className="text-xs font-bold">
                      {isZh ? '自摸滿糊' : 'Max Self-Draw'}
                    </div>
                    <div className="mt-0.5 text-xs tabular-nums opacity-85">
                      {formatMoney(halfCap)} / {isZh ? '家' : 'each'}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFalseWinAmount(String(fullCap))}
                    className={`rounded-xl border px-3 py-2.5 text-center transition active:scale-95 ${
                      isFullCapActive
                        ? 'border-amber-300 bg-amber-400 text-emerald-950 shadow-sm'
                        : 'border-emerald-700 bg-emerald-900/60 text-emerald-100 hover:bg-emerald-800'
                    }`}
                  >
                    <div className="text-xs font-bold">
                      {isZh ? '爆棚滿糊' : 'Full Cap'}
                    </div>
                    <div className="mt-0.5 text-xs tabular-nums opacity-85">
                      {formatMoney(fullCap)} / {isZh ? '家' : 'each'}
                    </div>
                  </button>
                </div>

                <div className="mt-2.5 flex items-center justify-between gap-3 rounded-xl border border-emerald-800 bg-emerald-900/50 px-3.5 py-2.5">
                  <label className="text-xs font-semibold text-emerald-200">
                    {isZh ? '自訂每家賠償' : 'Custom per player'}
                  </label>
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-semibold text-amber-300">
                      $
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={falseWinAmount}
                      onChange={(e) => setFalseWinAmount(e.target.value)}
                      placeholder={String(fullCap)}
                      className="w-24 rounded-lg border border-emerald-700 bg-emerald-950 px-3 py-1.5 text-right text-base font-semibold text-white tabular-nums placeholder:text-emerald-300/30 focus:border-amber-300 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Live Preview */}
              <div className="rounded-2xl border border-rose-500/40 bg-emerald-900/50 p-3.5">
                <div className="mb-2 flex items-baseline justify-between">
                  <p className="text-xs font-semibold text-emerald-200">
                    {isZh ? '罰則結果預覽' : 'Penalty Preview'}
                  </p>
                  {falseWinAnalysis.deltas && (
                    <span className="text-[11px] font-semibold text-rose-300 tabular-nums">
                      {isZh ? '共賠' : 'Total'}{' '}
                      {formatMoney(falseWinAnalysis.totalAmount)}
                    </span>
                  )}
                </div>
                {falseWinAnalysis.deltas ? (
                  <div className="grid grid-cols-2 gap-2">
                    {players.map((p) => {
                      const delta = falseWinAnalysis.deltas?.[p.id] ?? 0;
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
                            {formatMoney(delta, true)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-rose-200">
                    {!falseWinAnalysis.valid
                      ? isZh
                        ? '請輸入有效數字（最多兩位小數）'
                        : 'Enter a valid number (max 2 decimals)'
                      : isZh
                      ? '請輸入大於 0 的金額'
                      : 'Enter an amount greater than 0'}
                  </p>
                )}
              </div>
            </>
          ) : (
            <>
              <p className="text-xs text-emerald-200/80">
                {isZh
                  ? '直接輸入每位玩家的輸贏金額（如槓錢、一對一罰款），點擊 ± 切換正負號。'
                  : 'Enter each player’s win/loss directly (e.g. kong payout or 1-to-1 penalty). Tap ± to flip sign.'}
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
              maxLength={120}
              placeholder={
                tab === 'false_win'
                  ? isZh
                    ? '例：睇錯牌 / 錯叫'
                    : 'e.g. Misread hand / Invalid win'
                  : tab === 'faan' && faanType === 'multi_win'
                  ? isZh
                    ? '例：雙響對對糊 / 搶槓'
                    : 'e.g. Double win / Robbing kong'
                  : isZh
                  ? '例：清一色 / 槓上開花 / 槓錢'
                  : 'e.g. Full flush / Kong'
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
                ? tab === 'false_win'
                  ? 'bg-rose-500 text-white shadow-lg hover:bg-rose-400 active:scale-[0.98]'
                  : 'bg-amber-400 text-emerald-950 shadow-lg hover:bg-amber-300 active:scale-[0.98]'
                : 'cursor-not-allowed bg-emerald-900 text-emerald-500'
            }`}
          >
            {submitLabel}
          </button>
        </div>
      </div>

      {calcTarget && (
        <HkFaanCalcModal
          config={config}
          initialPrevailingWind={prevailingWind}
          initialSeatWind={
            players.find(
              (p) =>
                p.id ===
                (calcTarget.mode === 'single'
                  ? winnerId
                  : calcTarget.playerId)
            )?.seat ?? 'E'
          }
          initialSelfDraw={
            calcTarget.mode === 'single' &&
            (faanType === 'self_draw' || faanType === 'bao_self_draw')
          }
          playerLabel={
            players.find(
              (p) =>
                p.id ===
                (calcTarget.mode === 'single'
                  ? winnerId
                  : calcTarget.playerId)
            )?.name
          }
          onClose={() => setCalcTarget(null)}
          onApply={handleApplyCalculatedFaan}
        />
      )}
    </div>
  );
}
