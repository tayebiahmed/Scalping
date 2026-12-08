import React from 'react';
import {
  Activity,
  AlertTriangle,
  BellOff,
  CheckCircle2,
  Eye,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import type { ProNotificationEvent } from '../../engine/proNotifications.ts';
import type { Language, ProOperationsAlertCategory } from '../../engine/types.ts';
import { ALERT_CATEGORY_TOKENS } from '../styles/operationsTokens.ts';

interface ProFloatingAlertStackProps {
  items: ProNotificationEvent[];
  lang: Language;
  muted: boolean;
  onDismiss: (id: string) => void;
  onInspectSymbol: (symbol: string) => void;
  onToggleMute: () => void;
  onRetryTelegram?: (event: ProNotificationEvent) => void;
}

const fmtPrice = (value: number | undefined): string => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return '—';
  if (value >= 1000) return `$${value.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  if (value >= 1) return `$${value.toFixed(4)}`;
  return `$${value.toFixed(6)}`;
};

function CategoryIcon({ category, className }: { category: ProOperationsAlertCategory; className?: string }) {
  switch (category) {
    case 'high_priority_opportunity':
      return <Zap className={className} />;
    case 'early_activity':
      return <Sparkles className={className} />;
    case 'momentum_building':
      return <Activity className={className} />;
    case 'breakout_pending':
      return <Eye className={className} />;
    case 'strategy_conflict':
      return <AlertTriangle className={className} />;
    case 'signal_invalidated':
      return <ShieldAlert className={className} />;
    case 'telegram_success':
      return <CheckCircle2 className={className} />;
    case 'telegram_failure':
      return <Send className={className} />;
    case 'system_warning':
      return <AlertTriangle className={className} />;
  }
}

export const ProFloatingAlertStack: React.FC<ProFloatingAlertStackProps> = ({
  items,
  lang,
  muted,
  onDismiss,
  onInspectSymbol,
  onToggleMute,
  onRetryTelegram,
}) => {
  if (items.length === 0) return null;
  const ar = lang === 'ar';

  return (
    <div
      dir={ar ? 'rtl' : 'ltr'}
      aria-live="polite"
      className="fixed bottom-4 end-4 z-40 flex w-[23rem] max-w-[calc(100vw-2rem)] flex-col gap-2.5"
    >
      {items.slice(0, 3).map((ev) => {
        const tok = ALERT_CATEGORY_TOKENS[ev.category];
        const isHighPriority = ev.category === 'high_priority_opportunity';
        return (
          <article
            key={ev.id}
            className={`ops-popup-enter rounded-2xl border p-3.5 shadow-2xl backdrop-blur-md ${tok.surfaceClass} ${tok.borderClass}`}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className={`flex items-center gap-1.5 text-[10px] font-bold tracking-wide ${tok.textClass}`}>
                  <CategoryIcon category={ev.category} className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{ar ? tok.tagAr : tok.tagEn}</span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-black text-white">
                    {ev.symbol}
                  </span>
                  {ev.timeframe && (
                    <span className="font-mono text-[10px] text-slate-400">
                      {ev.timeframe.toUpperCase()}
                    </span>
                  )}
                  {ev.grade && (
                    <span className={`font-mono text-[11px] font-bold ${tok.textClass}`}>
                      · Grade {ev.grade}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={onToggleMute}
                  title={muted ? (ar ? 'تفعيل الصوت/التنبيهات' : 'Unmute alerts') : (ar ? 'كتم التنبيهات' : 'Mute popups')}
                  className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                  aria-label={ar ? 'كتم التنبيهات' : 'Mute alerts'}
                >
                  {muted ? <BellOff className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => onDismiss(ev.id)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                  aria-label={ar ? 'إغلاق' : 'Dismiss'}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Rich Metrics Strip for Market Events */}
            {ev.symbol !== 'SYSTEM' && (ev.price !== undefined || ev.score !== undefined) && (
              <div className="mt-2 grid grid-cols-3 gap-2 rounded-xl border border-white/10 bg-[#050A14]/80 px-2.5 py-2 font-mono tabular-nums text-[10px]">
                <div>
                  <div className="text-slate-500">{ar ? 'السعر' : 'Price'}</div>
                  <div className="font-bold text-white">{fmtPrice(ev.price)}</div>
                </div>
                <div>
                  <div className="text-slate-500">{ar ? 'الدرجة' : 'Score'}</div>
                  <div className={`font-bold ${tok.textClass}`}>
                    {ev.score ?? '—'}/100
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">{ar ? 'التوافق' : 'Alignment'}</div>
                  <div className="font-bold text-slate-200">
                    {ev.alignedCount !== undefined
                      ? `+${ev.alignedCount} / !${ev.conflictingCount ?? 0}`
                      : ev.volumeRatio !== undefined
                        ? `${ev.volumeRatio.toFixed(1)}x Vol`
                        : '—'}
                  </div>
                </div>
              </div>
            )}

            {/* Status & Advice */}
            <div className="mt-2 space-y-1 text-[11px]">
              <div className="font-semibold text-slate-100">
                {ar ? ev.statusAr : ev.statusEn}
                {isHighPriority && ev.volumeRatio !== undefined ? (
                  <span className="ms-1.5 font-mono text-[10px] text-cyan-300">
                    ({ev.volumeRatio.toFixed(1)}x Vol)
                  </span>
                ) : null}
              </div>
              <div className="text-[10px] leading-relaxed text-slate-400">
                {ar ? ev.adviceAr : ev.adviceEn}
              </div>
            </div>

            {/* Footer Controls */}
            <div className="mt-2.5 flex items-center justify-between gap-2 pt-1">
              <span className="font-mono tabular-nums text-[10px] text-slate-500">
                {new Date(ev.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
              <div className="flex items-center gap-1.5">
                {ev.canRetryTelegram && onRetryTelegram && (
                  <button
                    type="button"
                    onClick={() => onRetryTelegram(ev)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-400/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/25 whitespace-nowrap"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>{ar ? 'إعادة الإرسال' : 'Retry'}</span>
                  </button>
                )}
                {ev.canInspect && (
                  <button
                    type="button"
                    onClick={() => {
                      onInspectSymbol(ev.symbol);
                      onDismiss(ev.id);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-white/20 whitespace-nowrap"
                  >
                    <Eye className="h-3 w-3" />
                    <span>{ar ? 'فحص الفرصة' : 'Inspect'}</span>
                  </button>
                )}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
};
