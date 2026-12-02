import type { TrackedOutcomeStats, TrackedSignalRecord } from './types.ts';

export type SignalMilestoneEvent = 'tp1' | 'tp2' | 'tp3' | 'sl';

/**
 * Evaluates a live price update against a single tracked signal's Entry / SL / TP1-TP3 targets.
 * Uses strict monotonic progression:
 * - Reaching TP1 credits TP1 win milestone (and suggests moving SL to Breakeven in Telegram).
 * - Reaching TP2 / TP3 upgrades the record cleanly; hitting TP3 closes tracking as complete.
 * - Hitting SL before TP1 marks `sl_hit` and closes tracking.
 * - Hitting SL after TP1+ closes active monitoring while preserving TP1+ achievement credit.
 */
export function evaluateSignalMilestoneStep(
  record: TrackedSignalRecord,
  livePrice: number,
  now = Date.now()
): { updated: TrackedSignalRecord; milestone?: SignalMilestoneEvent } {
  if (!Number.isFinite(livePrice) || livePrice <= 0 || record.entryPrice <= 0) {
    return { updated: record };
  }

  const nextHighest = Math.max(record.highestPrice, livePrice);
  const nextLowest = Math.min(record.lowestPrice, livePrice);
  const currentPnlPct = Number(
    (((livePrice - record.entryPrice) / record.entryPrice) * 100).toFixed(2)
  );
  const maxGainPct = Number(
    Math.max(
      record.maxGainPct,
      ((nextHighest - record.entryPrice) / record.entryPrice) * 100
    ).toFixed(2)
  );

  const baseUpdated: TrackedSignalRecord = {
    ...record,
    currentPrice: livePrice,
    highestPrice: nextHighest,
    lowestPrice: nextLowest,
    currentPnlPct,
    maxGainPct,
    updatedAt: now,
  };

  if (record.closedAt) {
    return { updated: baseUpdated };
  }

  // Upward Target Milestones (check highest achieved target first)
  if (!record.tp3HitAt && livePrice >= record.tp3 && record.tp3 > record.entryPrice) {
    return {
      updated: {
        ...baseUpdated,
        status: 'tp3_hit',
        tp1HitAt: record.tp1HitAt ?? now,
        tp2HitAt: record.tp2HitAt ?? now,
        tp3HitAt: now,
        closedAt: now,
      },
      milestone: 'tp3',
    };
  }

  if (!record.tp2HitAt && livePrice >= record.tp2 && record.tp2 > record.entryPrice) {
    return {
      updated: {
        ...baseUpdated,
        status: 'tp2_hit',
        tp1HitAt: record.tp1HitAt ?? now,
        tp2HitAt: now,
      },
      milestone: 'tp2',
    };
  }

  if (!record.tp1HitAt && livePrice >= record.tp1 && record.tp1 > record.entryPrice) {
    return {
      updated: {
        ...baseUpdated,
        status: 'tp1_hit',
        tp1HitAt: now,
      },
      milestone: 'tp1',
    };
  }

  // Stop-Loss Check
  if (livePrice <= record.stopLoss && record.stopLoss > 0) {
    if (!record.tp1HitAt) {
      return {
        updated: {
          ...baseUpdated,
          status: 'sl_hit',
          slHitAt: now,
          closedAt: now,
        },
        milestone: 'sl',
      };
    }

    // Already achieved TP1+; stop active monitoring while preserving TP1/TP2 credit
    return {
      updated: {
        ...baseUpdated,
        closedAt: now,
      },
    };
  }

  return { updated: baseUpdated };
}

export function computeTrackedOutcomeStats(
  records: TrackedSignalRecord[]
): TrackedOutcomeStats {
  const totalTracked = records.length;
  const telegramRecords = records.filter((r) => r.source === 'telegram');
  const telegramCount = telegramRecords.length;
  const scannerCount = totalTracked - telegramCount;
  const activeCount = records.filter((r) => !r.closedAt).length;

  const isTp1Win = (r: TrackedSignalRecord) =>
    Boolean(r.tp1HitAt) ||
    r.status === 'tp1_hit' ||
    r.status === 'tp2_hit' ||
    r.status === 'tp3_hit';
  const isTp2Win = (r: TrackedSignalRecord) =>
    Boolean(r.tp2HitAt) || r.status === 'tp2_hit' || r.status === 'tp3_hit';
  const isTp3Win = (r: TrackedSignalRecord) =>
    Boolean(r.tp3HitAt) || r.status === 'tp3_hit';

  const tp1ReachedCount = records.filter(isTp1Win).length;
  const tp2ReachedCount = records.filter(isTp2Win).length;
  const tp3ReachedCount = records.filter(isTp3Win).length;
  const slHitCount = records.filter((r) => r.status === 'sl_hit').length;
  const resolvedCount = tp1ReachedCount + slHitCount;

  const overallWinRatePct =
    resolvedCount > 0
      ? Number(((tp1ReachedCount / resolvedCount) * 100).toFixed(1))
      : 0;

  const tgWins = telegramRecords.filter(isTp1Win).length;
  const tgLosses = telegramRecords.filter((r) => r.status === 'sl_hit').length;
  const tgResolved = tgWins + tgLosses;
  const telegramWinRatePct =
    tgResolved > 0 ? Number(((tgWins / tgResolved) * 100).toFixed(1)) : 0;

  const avgMaxGainPct =
    totalTracked > 0
      ? Number(
          (
            records.reduce((acc, r) => acc + r.maxGainPct, 0) / totalTracked
          ).toFixed(2)
        )
      : 0;

  const avgCurrentPnlPct =
    totalTracked > 0
      ? Number(
          (
            records.reduce((acc, r) => acc + r.currentPnlPct, 0) / totalTracked
          ).toFixed(2)
        )
      : 0;

  return {
    totalTracked,
    telegramCount,
    scannerCount,
    activeCount,
    resolvedCount,
    tp1ReachedCount,
    tp2ReachedCount,
    tp3ReachedCount,
    slHitCount,
    overallWinRatePct,
    telegramWinRatePct,
    avgMaxGainPct,
    avgCurrentPnlPct,
  };
}
