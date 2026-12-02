import type {
  ReliabilityCalibrationReport,
  ScoreBucketCalibration,
  TrackedSignalRecord,
} from './types.ts';

export interface CalibrationSample {
  score: number;
  isWin: boolean;
  netReturnPct: number;
  split?: 'in_sample' | 'out_of_sample';
}

const BUCKET_DEFS: Array<{
  bucket: ScoreBucketCalibration['bucket'];
  minScore: number;
  maxScore: number;
}> = [
  { bucket: '0-49', minScore: 0, maxScore: 49 },
  { bucket: '50-64', minScore: 50, maxScore: 64 },
  { bucket: '65-77', minScore: 65, maxScore: 77 },
  { bucket: '78-100', minScore: 78, maxScore: 100 },
];

/**
 * Wilson score binomial confidence interval (95% CI with z = 1.96).
 * Prevents overstating precision on small sample buckets.
 */
export function wilsonConfidenceInterval(
  wins: number,
  n: number,
  z = 1.96
): { lowPct: number; highPct: number } {
  if (n <= 0) return { lowPct: 0, highPct: 0 };
  const p = Math.max(0, Math.min(1, wins / n));
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = p + z2 / (2 * n);
  const margin = z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n);
  const low = Math.max(0, (center - margin) / denom);
  const high = Math.min(1, (center + margin) / denom);
  return {
    lowPct: Number((low * 100).toFixed(1)),
    highPct: Number((high * 100).toFixed(1)),
  };
}

export function calibrateScoreBuckets(
  samples: CalibrationSample[]
): ScoreBucketCalibration[] {
  return BUCKET_DEFS.map((def) => {
    const matched = samples.filter(
      (s) => s.score >= def.minScore && s.score <= def.maxScore
    );
    const tradesCount = matched.length;
    const winCount = matched.filter((s) => s.isWin).length;
    const empiricalWinRatePct = tradesCount
      ? Number(((winCount / tradesCount) * 100).toFixed(1))
      : 0;
    const avgNetReturnPct = tradesCount
      ? Number(
          (
            matched.reduce((acc, s) => acc + s.netReturnPct, 0) / tradesCount
          ).toFixed(2)
        )
      : 0;

    const ci = wilsonConfidenceInterval(winCount, tradesCount);

    const isList = matched.filter((m) => m.split === 'in_sample');
    const oosList = matched.filter((m) => m.split === 'out_of_sample');

    const inSampleWinRatePct = isList.length
      ? Number(
          ((isList.filter((m) => m.isWin).length / isList.length) * 100).toFixed(1)
        )
      : null;
    const outOfSampleWinRatePct = oosList.length
      ? Number(
          ((oosList.filter((m) => m.isWin).length / oosList.length) * 100).toFixed(1)
        )
      : null;

    return {
      bucket: def.bucket,
      minScore: def.minScore,
      maxScore: def.maxScore,
      tradesCount,
      winCount,
      empiricalWinRatePct,
      avgNetReturnPct,
      ciLow95Pct: ci.lowPct,
      ciHigh95Pct: ci.highPct,
      smallSampleWarning: tradesCount < 20,
      inSampleWinRatePct,
      outOfSampleWinRatePct,
    };
  });
}

export function buildCalibrationReport(
  samples: CalibrationSample[],
  options: {
    source: ReliabilityCalibrationReport['source'];
    periodLabel: string;
  }
): ReliabilityCalibrationReport {
  const buckets = calibrateScoreBuckets(samples);
  const isSamples = samples.filter((s) => s.split === 'in_sample');
  const oosSamples = samples.filter((s) => s.split === 'out_of_sample');

  const inSampleWinRatePct = isSamples.length
    ? Number(
        (
          (isSamples.filter((s) => s.isWin).length / isSamples.length) *
          100
        ).toFixed(1)
      )
    : samples.length
      ? Number(
          (
            (samples.filter((s) => s.isWin).length / samples.length) *
            100
          ).toFixed(1)
        )
      : 0;

  const outOfSampleWinRatePct = oosSamples.length
    ? Number(
        (
          (oosSamples.filter((s) => s.isWin).length / oosSamples.length) *
          100
        ).toFixed(1)
      )
    : 0;

  const hasSmallBucket = buckets.some((b) => b.tradesCount > 0 && b.smallSampleWarning);

  return {
    generatedAt: Date.now(),
    source: options.source,
    periodLabel: options.periodLabel,
    totalTrades: samples.length,
    outOfSampleTrades: oosSamples.length,
    inSampleWinRatePct,
    outOfSampleWinRatePct,
    buckets,
    noteAr: hasSmallBucket
      ? 'تحذير عينة صغيرة: بعض شرائح النقاط تحوي أقل من 20 صفقة، تم حساب مجال الثقة Wilson 95% CI بموضوعية.'
      : 'معايرة تجريبية محسوبة من الصفقات المنفذة تاريخياً مع مجال ثقة Wilson 95% CI.',
    noteEn: hasSmallBucket
      ? 'Small-sample warning on buckets with <20 trades; empirical win rates include 95% Wilson CIs.'
      : 'Empirical win-rate calibration with 95% Wilson confidence intervals.',
  };
}

export function buildCalibrationFromTrackedOutcomes(
  outcomes: TrackedSignalRecord[]
): ReliabilityCalibrationReport {
  const resolved = outcomes.filter((o) => o.status !== 'active');
  const samples: CalibrationSample[] = resolved.map((o, idx) => ({
    score: o.reliabilityScore || o.score,
    isWin:
      o.status === 'tp1_hit' ||
      o.status === 'tp2_hit' ||
      o.status === 'tp3_hit',
    netReturnPct: o.currentPnlPct,
    split: idx >= Math.floor(resolved.length * 0.65) ? 'out_of_sample' : 'in_sample',
  }));

  return buildCalibrationReport(samples, {
    source: 'live_outcomes',
    periodLabel: `Resolved live tracked signals (${resolved.length})`,
  });
}
