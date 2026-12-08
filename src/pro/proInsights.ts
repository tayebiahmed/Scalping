import type { Language, UnifiedScanResult } from '../engine/types.ts';

export interface ProConclusion {
  symbol: string;
  score: number;
  engineScore: number;
  stage: string;
  timeframe: string;
  aligned: number;
  conflicting: number;
  reason: string;
  warning?: string;
  price: number;
  updatedAt: number;
}

export function buildProConclusion(item: UnifiedScanResult, lang: Language): ProConclusion {
  const ar = lang === 'ar';
  const votes = item.ignition.strategyVotes ?? [];
  return {
    symbol: item.symbol,
    score: item.ignition.score,
    engineScore: item.totalScore,
    stage: ar ? item.ignition.stageAr : item.ignition.stageEn,
    timeframe: item.scalpingExplosion?.timeframe ?? '—',
    aligned: votes.filter((vote) => vote.aligned).length,
    conflicting: votes.filter((vote) => !vote.aligned).length,
    reason: (ar ? item.ignition.reasonsAr : item.ignition.reasonsEn)?.[0]
      || (ar ? item.appearanceReasonsAr : item.appearanceReasonsEn)?.[0]
      || (ar ? 'لا يوجد تفسير إضافي متاح.' : 'No additional explanation is available.'),
    warning: (ar ? item.ignition.warningsAr : item.ignition.warningsEn)?.[0]
      || (ar ? item.negativeFactorsAr : item.negativeFactorsEn)?.[0],
    price: item.price,
    updatedAt: item.updatedAt,
  };
}

export function rankProResults(results: UnifiedScanResult[]): UnifiedScanResult[] {
  return [...results]
    .filter((item) => Number.isFinite(item.totalScore) && Number.isFinite(item.ignition?.score))
    .sort((a, b) =>
      (b.totalScore - a.totalScore) ||
      (b.ignition.score - a.ignition.score) ||
      (b.ignition.alignedStrategiesCount - a.ignition.alignedStrategiesCount)
    );
}
