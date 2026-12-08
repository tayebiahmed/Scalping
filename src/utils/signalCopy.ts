import type { Language, UnifiedScanResult } from '../engine/types.ts';
import { formatPrice } from './format.ts';

export function pctDiffLabel(target: number, base: number): string {
  if (!Number.isFinite(target) || !Number.isFinite(base) || base <= 0) return '—';
  const diff = ((target - base) / base) * 100;
  return `${diff >= 0 ? '+' : ''}${diff.toFixed(2)}%`;
}

export function buildCopyableSignalText(
  coin: UnifiedScanResult,
  lang: Language
): string {
  const refs = coin.referenceLevels;
  const ig = coin.ignition;
  const tf = (
    coin.scalpingExplosion?.timeframe ||
    coin.earlyDetection?.timeframe ||
    '1h'
  ).toUpperCase();

  if (lang === 'ar') {
    return [
      `📊 إشارة مراقبة فنية — ${coin.symbol} (${tf})`,
      `السعر الحي: $${formatPrice(coin.price)} | الإغلاق: $${formatPrice(refs.closedCandlePrice)}`,
      `التقييم: ${coin.totalScore}/100 | التوافق: ${ig?.alignedStrategiesCount ?? 0}/8`,
      `────────────────────`,
      `🎯 الدخول: $${formatPrice(refs.entryPrice)} (${formatPrice(refs.watchZoneLow)} - ${formatPrice(refs.watchZoneHigh)})`,
      `🛑 الستوب لوز: $${formatPrice(refs.stopLoss)} (${pctDiffLabel(refs.stopLoss, refs.entryPrice)})`,
      `✅ TP1: $${formatPrice(refs.tp1)} (${pctDiffLabel(refs.tp1, refs.entryPrice)})`,
      `✅ TP2: $${formatPrice(refs.tp2)} (${pctDiffLabel(refs.tp2, refs.entryPrice)})`,
      `💎 TP3: $${formatPrice(refs.tp3)} (${pctDiffLabel(refs.tp3, refs.entryPrice)})`,
      `⚖️ R:R: ${refs.riskRewardRatio}:1`,
      `⚠️ تنبيه: مستويات حسابية للمراقبة والتحليل فقط وليست توصية تداول.`,
    ].join('\n');
  }

  return [
    `📊 Technical Monitoring Setup — ${coin.symbol} (${tf})`,
    `Live Price: $${formatPrice(coin.price)} | Close: $${formatPrice(refs.closedCandlePrice)}`,
    `Score: ${coin.totalScore}/100 | Confluence: ${ig?.alignedStrategiesCount ?? 0}/8`,
    `────────────────────`,
    `🎯 Entry: $${formatPrice(refs.entryPrice)} (${formatPrice(refs.watchZoneLow)} - ${formatPrice(refs.watchZoneHigh)})`,
    `🛑 Stop Loss: $${formatPrice(refs.stopLoss)} (${pctDiffLabel(refs.stopLoss, refs.entryPrice)})`,
    `✅ TP1: $${formatPrice(refs.tp1)} (${pctDiffLabel(refs.tp1, refs.entryPrice)})`,
    `✅ TP2: $${formatPrice(refs.tp2)} (${pctDiffLabel(refs.tp2, refs.entryPrice)})`,
    `💎 TP3: $${formatPrice(refs.tp3)} (${pctDiffLabel(refs.tp3, refs.entryPrice)})`,
    `⚖️ R:R: ${refs.riskRewardRatio}:1`,
    `⚠️ Note: ATR technical reference levels for monitoring only, not financial advice.`,
  ].join('\n');
}
