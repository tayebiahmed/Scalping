import React from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Eye,
  Minus,
  ShieldAlert,
  Sparkles,
  Wallet,
  XCircle,
} from 'lucide-react';
import type { ProOpportunityInsight } from '../../engine/proInsights.ts';
import type { Language, ProOperationsVisualConfig } from '../../engine/types.ts';
import { GRADE_OPERATIONS_TOKENS } from '../styles/operationsTokens.ts';

interface ProUnifiedSignalCardProps {
  insight: ProOpportunityInsight;
  lang: Language;
  compact?: boolean;
  density?: 'comfortable' | 'compact';
  visibleMetrics?: ProOperationsVisualConfig['visibleCardMetrics'];
  onInspect?: (symbol: string) => void;
  onPaperSimulate?: (insight: ProOpportunityInsight) => void;
  onExplainAi?: (insight: ProOpportunityInsight) => void;
  alreadyOpenPaper?: boolean;
}

const fmtPrice = (value: number | undefined): string => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return '—';
  if (value >= 1000) return `$${value.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  if (value >= 1) return `$${value.toFixed(4)}`;
  if (value >= 0.01) return `$${value.toFixed(5)}`;
  return `$${value.toFixed(7)}`;
};

const fmtUsdCompact = (value: number): string => {
  if (!Number.isFinite(value) || value <= 0) return '—';
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(0)}K`;
  return `$${value.toFixed(0)}`;
};

function getContextualStatus(insight: ProOpportunityInsight, ar: boolean): string {
  const stage = insight.lifecycleStageEn.toLowerCase();
  if (insight.grade === 'REJECT' || stage.includes('failed')) {
    return ar ? 'إشارة مرفوضة أو غير مؤكدة حالياً' : 'Filtered out by strict quality gates';
  }
  if (stage.includes('pre-breakout') || stage.includes('confirmation')) {
    return ar ? 'اختراق بانتظار تأكيد الإغلاق' : 'Breakout confirmation pending';
  }
  if (insight.unusualVolume) {
    return ar
      ? `تم رصد سيولة غير معتادة (${insight.volumeRatio20.toFixed(1)}x)`
      : `Unusual volume detected (${insight.volumeRatio20.toFixed(1)}x)`;
  }
  if (stage.includes('momentum')) {
    return ar ? 'زخم في طور التشكّل والبناء' : 'Momentum building steadily';
  }
  if (stage.includes('compression') || stage.includes('accumulation')) {
    return ar ? 'تجميع وانضغاط مبكر قبل الحركة' : 'Early compression & accumulation';
  }
  return ar ? insight.lifecycleStageAr : insight.lifecycleStageEn;
}

function getFreshnessLabel(evaluatedAt: number, isStale: boolean, ar: boolean): string {
  if (isStale) return ar ? 'متأخر' : 'STALE';
  const ageSec = Math.max(0, Math.round((Date.now() - evaluatedAt) / 1000));
  if (ageSec < 60) return ar ? `حي · ${ageSec}ث` : `LIVE · ${ageSec}s`;
  const ageMin = Math.round(ageSec / 60);
  return ar ? `محدّث منذ ${ageMin}د` : `${ageMin}m ago`;
}

function TrendInline({
  label,
  trend,
}: {
  label: string;
  trend: 'bullish' | 'bearish' | 'neutral';
}) {
  const cls =
    trend === 'bullish'
      ? 'text-emerald-300'
      : trend === 'bearish'
        ? 'text-rose-300'
        : 'text-slate-400';
  const Icon = trend === 'bullish' ? ArrowUpRight : trend === 'bearish' ? ArrowDownRight : Minus;
  return (
    <span className={`inline-flex items-center gap-0.5 font-mono text-[10px] ${cls}`}>
      {label}
      <Icon className="h-3 w-3" />
    </span>
  );
}

export const ProUnifiedSignalCard: React.FC<ProUnifiedSignalCardProps> = ({
  insight,
  lang,
  compact = false,
  density = 'comfortable',
  visibleMetrics,
  onInspect,
  onPaperSimulate,
  onExplainAi,
  alreadyOpenPaper = false,
}) => {
  const ar = lang === 'ar';
  const isCompact = compact || density === 'compact';
  const tok = GRADE_OPERATIONS_TOKENS[insight.grade];
  const show = {
    volume: visibleMetrics?.volume ?? true,
    spread: visibleMetrics?.spread ?? true,
    btcContext: visibleMetrics?.btcContext ?? true,
    strategyVotes: visibleMetrics?.strategyVotes ?? true,
    levelsLadder: visibleMetrics?.levelsLadder ?? true,
    educationalNote: visibleMetrics?.educationalNote ?? true,
  };

  const ladderMin = insight.levels.sl > 0 ? insight.levels.sl : insight.price * 0.98;
  const ladderMax = insight.levels.tp3 > 0 ? insight.levels.tp3 : insight.price * 1.04;
  const ladderRange = Math.max(1e-9, ladderMax - ladderMin);
  const pricePosPct = Math.max(4, Math.min(96, ((insight.price - ladderMin) / ladderRange) * 100));
  const entryPosPct = Math.max(
    4,
    Math.min(96, ((insight.levels.entry - ladderMin) / ladderRange) * 100)
  );

  const visibleVotes = isCompact ? insight.strategyVotes.slice(0, 6) : insight.strategyVotes;
  const reasons = ar ? insight.reasonsAr : insight.reasonsEn;
  const rejections = ar ? insight.rejectionReasonsAr : insight.rejectionReasonsEn;
  const warnings = ar ? insight.warningsAr : insight.warningsEn;
  const contextStatus = getContextualStatus(insight, ar);
  const freshnessText = getFreshnessLabel(insight.evaluatedAt, insight.isStale, ar);

  return (
    <article
      className={`rounded-2xl border p-4 transition-colors hover:brightness-105 ${tok.surface} ${tok.border}`}
    >
      {/* Top Row: Grade, Pair, Freshness & Live Price */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border font-mono text-lg font-black ${tok.badge}`}
            aria-label={`Grade ${insight.grade}`}
          >
            {insight.grade === 'REJECT' ? 'R' : insight.grade}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-2">
              <button
                type="button"
                onClick={() => onInspect?.(insight.symbol)}
                className="font-mono text-base font-black text-white hover:text-cyan-300 transition-colors text-start"
              >
                {insight.baseAsset}
                <span className="text-slate-500">/USDT</span>
              </button>
              <span className={`text-xs font-bold ${tok.text}`}>
                {ar ? insight.gradeLabelAr : insight.gradeLabelEn}
              </span>
            </div>

            {/* Clean unboxed metadata strip with typographic separators */}
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
              <span className="font-mono text-slate-200">{insight.primaryTimeframe.toUpperCase()}</span>
              <span aria-hidden="true">·</span>
              <span>
                {ar ? 'الدرجة' : 'Score'}{' '}
                <b className="font-mono tabular-nums text-white">{insight.compositeScore}</b>
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                <span className="text-emerald-300">+{insight.alignedStrategies.length}</span>
                {' / '}
                <span className="text-purple-300">!{insight.conflictingStrategies.length}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span
                className={`inline-flex items-center gap-1 font-mono text-[10px] ${
                  insight.isStale ? 'text-amber-300' : 'text-cyan-300'
                }`}
              >
                <Clock className="h-3 w-3" />
                {freshnessText}
              </span>
            </div>
          </div>
        </div>

        {/* Live Price + 24h + Liquidity/Spread */}
        <div className="text-end font-mono tabular-nums">
          <div className="text-lg font-black text-white">{fmtPrice(insight.price)}</div>
          <div
            className={`text-xs font-bold ${
              insight.priceChangePercent >= 0 ? 'text-emerald-300' : 'text-rose-300'
            }`}
          >
            {insight.priceChangePercent >= 0 ? '+' : ''}
            {insight.priceChangePercent.toFixed(2)}%
          </div>
          {(show.volume || show.spread) && (
            <div className="mt-0.5 text-[10px] text-slate-400">
              {show.volume && (
                <span>
                  {ar ? 'حجم' : 'Vol'} {fmtUsdCompact(insight.quoteVolume)}
                </span>
              )}
              {show.volume && show.spread && <span aria-hidden="true"> · </span>}
              {show.spread && (
                <span>
                  {insight.spreadPct !== null ? `${insight.spreadPct.toFixed(3)}%` : '—'}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Contextual Activity Status + BTC Multi-Timeframe */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-y border-[#1A2740]/80 py-2 text-[11px]">
        <div className="flex items-center gap-1.5 font-semibold text-cyan-200">
          <Activity className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
          <span>{contextStatus}</span>
        </div>

        {show.btcContext && (
          <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-400">
            <span>BTC:</span>
            <TrendInline label="5m" trend={insight.btcContext.trend5m} />
            <TrendInline label="15m" trend={insight.btcContext.trend15m} />
            <TrendInline label="1h" trend={insight.btcContext.trend1h} />
            <span
              className={
                insight.btcContext.regime === 'risk_off'
                  ? 'text-rose-300 font-semibold'
                  : insight.btcContext.regime === 'caution'
                    ? 'text-amber-300 font-semibold'
                    : 'text-emerald-300 font-semibold'
              }
            >
              {ar ? insight.btcContext.labelAr : insight.btcContext.labelEn}
            </span>
          </div>
        )}
      </div>

      {/* Strategy Engine Confluence Strip */}
      {show.strategyVotes && (
        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
          {visibleVotes.map((vote) => {
            const tone =
              vote.status === 'DISABLED' || vote.status === 'PAUSED' || vote.insufficientData
                ? 'text-slate-500'
                : vote.aligned
                  ? 'text-emerald-300'
                  : vote.conflicting
                    ? 'text-purple-300'
                    : 'text-slate-300';
            const Icon = vote.aligned ? CheckCircle2 : vote.conflicting ? XCircle : Minus;
            return (
              <span
                key={vote.id}
                title={ar ? vote.summaryAr : vote.summaryEn}
                className={`inline-flex items-center gap-1 ${tone}`}
              >
                <Icon className="h-3 w-3 shrink-0" />
                <span>{ar ? vote.nameAr : vote.nameEn}</span>
                <b className="font-mono tabular-nums">{vote.insufficientData ? '—' : vote.score}</b>
              </span>
            );
          })}
        </div>
      )}

      {/* Simulated Levels Ladder & Watch Zone */}
      {show.levelsLadder && (
        <div className="mt-3 rounded-xl border border-[#1A2740] bg-[#060B16]/90 p-3">
          <div className="mb-1.5 flex items-center justify-between text-[10px] text-slate-400">
            <span>
              {ar ? 'نطاق المراقبة:' : 'Watch Zone:'}{' '}
              <b className="font-mono tabular-nums text-cyan-200">
                {fmtPrice(insight.watchZone.low)} – {fmtPrice(insight.watchZone.high)}
              </b>
            </span>
            <span className="font-mono tabular-nums">
              {ar ? 'مستويات محاكاة ·' : 'Sim Levels ·'} R:R{' '}
              <b className="text-white">{insight.levels.rr > 0 ? `${insight.levels.rr.toFixed(2)}x` : '—'}</b>
            </span>
          </div>
          <div className="relative h-2 overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full rounded-full bg-gradient-to-r ${tok.bar}`}
              style={{ width: `${pricePosPct}%` }}
            />
            <div
              title={ar ? 'مرجع الدخول الافتراضي' : 'Simulated Reference Entry'}
              className="absolute top-0 bottom-0 w-0.5 bg-white"
              style={{ left: `${entryPosPct}%` }}
            />
          </div>
          {!isCompact && (
            <div className="mt-2.5 grid grid-cols-2 gap-2 font-mono tabular-nums sm:grid-cols-5">
              {[
                { label: ar ? 'الوقف (SL)' : 'Stop Loss', val: fmtPrice(insight.levels.sl), cls: 'text-rose-300' },
                { label: ar ? 'الدخول' : 'Ref Entry', val: fmtPrice(insight.levels.entry), cls: 'text-white' },
                { label: 'TP1', val: fmtPrice(insight.levels.tp1), cls: 'text-emerald-300' },
                { label: 'TP2', val: fmtPrice(insight.levels.tp2), cls: 'text-emerald-300' },
                { label: 'TP3', val: fmtPrice(insight.levels.tp3), cls: 'text-cyan-200' },
              ].map((cell) => (
                <div key={cell.label} className="border-t border-[#1A2740] pt-1.5">
                  <div className="text-[10px] text-slate-500">{cell.label}</div>
                  <div className={`truncate text-[11px] font-bold ${cell.cls}`}>{cell.val}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Warnings / Reasons */}
      {(reasons.length > 0 || rejections.length > 0 || warnings.length > 0) && (
        <div className="mt-2.5 space-y-1 text-[11px]">
          {reasons.slice(0, isCompact ? 1 : 2).map((r, i) => (
            <div key={`rsn-${i}`} className="flex items-start gap-1.5 text-slate-300">
              <Activity className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-300" />
              <span>{r}</span>
            </div>
          ))}
          {rejections.slice(0, isCompact ? 1 : 2).map((rej, i) => (
            <div key={`rej-${i}`} className="flex items-start gap-1.5 text-rose-300">
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{rej}</span>
            </div>
          ))}
          {warnings.slice(0, 1).map((warn, i) => (
            <div key={`wrn-${i}`} className="flex items-start gap-1.5 text-amber-300">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{warn}</span>
            </div>
          ))}
        </div>
      )}

      {/* Footer: Educational Summary & Interactive Actions */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#1A2740]/80 pt-3">
        {show.educationalNote ? (
          <p className="max-w-xl text-[11px] leading-relaxed text-slate-400">
            {ar ? insight.educationalNoteAr : insight.educationalNoteEn}
          </p>
        ) : (
          <span className="text-[10px] font-mono text-slate-500">{insight.dataSource}</span>
        )}
        <div className="flex flex-wrap items-center gap-1.5">
          {onExplainAi && (
            <button
              type="button"
              onClick={() => onExplainAi(insight)}
              className="inline-flex items-center gap-1 rounded-lg border border-purple-400/35 bg-purple-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-purple-200 hover:bg-purple-500/25 whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{ar ? 'شرح ذكي' : 'Explain AI'}</span>
            </button>
          )}
          {onPaperSimulate && insight.paperEligible && (
            <button
              type="button"
              disabled={alreadyOpenPaper}
              onClick={() => onPaperSimulate(insight)}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
            >
              <Wallet className="h-3.5 w-3.5" />
              <span>
                {alreadyOpenPaper
                  ? ar
                    ? 'مفتوحة ورقياً'
                    : 'Paper Open'
                  : ar
                    ? 'محاكاة ورقية'
                    : 'Paper Sim'}
              </span>
            </button>
          )}
          {onInspect && (
            <button
              type="button"
              onClick={() => onInspect(insight.symbol)}
              className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/40 bg-cyan-400/15 px-3 py-1.5 text-[11px] font-bold text-cyan-200 hover:bg-cyan-400/25 whitespace-nowrap"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>{ar ? 'التفاصيل والشارت' : 'Inspect'}</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
};
