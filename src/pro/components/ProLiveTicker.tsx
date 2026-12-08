import React, { useMemo } from 'react';
import { Activity, ArrowDownRight, ArrowUpRight, Flame, Pause, Radio } from 'lucide-react';
import type { ProInsightsSnapshot } from '../../engine/proInsights.ts';
import type { ProNotificationEvent } from '../../engine/proNotifications.ts';
import type { Language } from '../../engine/types.ts';
import { GRADE_OPERATIONS_TOKENS } from '../styles/operationsTokens.ts';

interface ProLiveTickerProps {
  snapshot: ProInsightsSnapshot;
  recentEvents: ProNotificationEvent[];
  lang: Language;
  reducedMotion?: boolean;
  onInspectSymbol: (symbol: string) => void;
}

interface TickerEntry {
  id: string;
  symbol: string;
  tag: string;
  detail: string;
  toneClass: string;
  clickable: boolean;
}

export const ProLiveTicker: React.FC<ProLiveTickerProps> = ({
  snapshot,
  recentEvents,
  lang,
  reducedMotion = false,
  onInspectSymbol,
}) => {
  const ar = lang === 'ar';

  const entries = useMemo<TickerEntry[]>(() => {
    const list: TickerEntry[] = [];

    // 1. BTC Context Item
    list.push({
      id: 'btc-context',
      symbol: 'BTC/USDT',
      tag: ar ? 'سياق BTC' : 'BTC REGIME',
      detail: `${ar ? snapshot.btcContext.labelAr : snapshot.btcContext.labelEn} · 5m ${snapshot.btcContext.change5mPct >= 0 ? '+' : ''}${snapshot.btcContext.change5mPct.toFixed(2)}%`,
      toneClass:
        snapshot.btcContext.regime === 'risk_off'
          ? 'text-rose-300'
          : snapshot.btcContext.regime === 'caution'
            ? 'text-amber-300'
            : 'text-emerald-300',
      clickable: snapshot.items.some((i) => i.symbol === 'BTCUSDT'),
    });

    // 2. Real transition events first
    for (const ev of recentEvents.slice(0, 5)) {
      if (ev.symbol === 'SYSTEM') continue;
      list.push({
        id: `ev-${ev.id}`,
        symbol: ev.symbol,
        tag: ar ? ev.titleAr : ev.titleEn,
        detail: ar ? ev.statusAr : ev.statusEn,
        toneClass:
          ev.grade === 'A'
            ? 'text-emerald-300'
            : ev.grade === 'REJECT'
              ? 'text-rose-300'
              : ev.grade === 'C'
                ? 'text-amber-300'
                : 'text-cyan-200',
        clickable: ev.canInspect,
      });
    }

    // 3. Qualified top opportunities and unusual volume events from the live snapshot
    const qualifiedOrVol = snapshot.items
      .filter((item) => item.grade !== 'REJECT' || item.unusualVolume)
      .slice(0, 10);

    for (const item of qualifiedOrVol) {
      const tok = GRADE_OPERATIONS_TOKENS[item.grade];
      const changeTxt = `${item.priceChangePercent >= 0 ? '+' : ''}${item.priceChangePercent.toFixed(2)}%`;
      const extra = item.unusualVolume
        ? ` · ${ar ? 'حجم' : 'Vol'} ${item.volumeRatio20.toFixed(1)}x`
        : '';
      list.push({
        id: `snap-${item.symbol}`,
        symbol: item.symbol,
        tag: `${item.grade} (${item.compositeScore})`,
        detail: `${changeTxt} · +${item.alignedStrategies.length}/!${item.conflictingStrategies.length}${extra} · ${ar ? item.lifecycleStageAr : item.lifecycleStageEn}`,
        toneClass: tok.text,
        clickable: true,
      });
    }

    return list;
  }, [snapshot, recentEvents, ar]);

  if (entries.length === 0) return null;

  const stream = reducedMotion ? entries : [...entries, ...entries];

  return (
    <div
      dir={ar ? 'rtl' : 'ltr'}
      className={`ops-ticker-wrapper group relative flex items-center gap-3 overflow-hidden rounded-xl border border-[#1A2740] bg-[#070E1B]/95 px-3 py-2 ${
        reducedMotion ? 'ops-reduced-motion' : ''
      }`}
      aria-label={ar ? 'شريط الأحداث والفرص الحي' : 'Live Signal Activity Ticker'}
    >
      <div className="flex shrink-0 items-center gap-1.5 border-e border-[#1A2740] pe-3 text-[11px] font-bold text-cyan-300 whitespace-nowrap">
        <Radio className="h-3.5 w-3.5" />
        <span>{ar ? 'بث الأحداث' : 'SIGNAL FEED'}</span>
      </div>

      <div className="min-w-0 flex-1 overflow-hidden">
        <div className="ops-ticker-track items-center gap-3">
          {stream.map((entry, idx) => {
            const symClean = entry.symbol === 'BTC/USDT' ? 'BTCUSDT' : entry.symbol;
            return (
              <button
                key={`${entry.id}-${idx}`}
                type="button"
                disabled={!entry.clickable}
                onClick={() => entry.clickable && onInspectSymbol(symClean)}
                className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-[#1A2740] bg-[#0A1324] px-2.5 py-1 text-[11px] transition-colors hover:border-cyan-400/40 focus-visible:outline-2 focus-visible:outline-emerald-400 disabled:cursor-default"
              >
                <span className="font-mono font-bold text-white">{entry.symbol}</span>
                <span className={`font-mono font-bold ${entry.toneClass}`}>{entry.tag}</span>
                <span className="text-slate-400 whitespace-nowrap">{entry.detail}</span>
                {entry.detail.includes('+') ? (
                  <ArrowUpRight className="h-3 w-3 text-emerald-300" />
                ) : entry.detail.includes('-') ? (
                  <ArrowDownRight className="h-3 w-3 text-rose-300" />
                ) : entry.detail.includes('Vol') || entry.detail.includes('حجم') ? (
                  <Flame className="h-3 w-3 text-amber-300" />
                ) : (
                  <Activity className="h-3 w-3 text-cyan-300" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {!reducedMotion && (
        <span className="hidden shrink-0 items-center gap-1 text-[10px] text-slate-500 xl:inline-flex">
          <Pause className="h-3 w-3" />
          <span>{ar ? 'يتوقف عند التمرير' : 'Hover to pause'}</span>
        </span>
      )}
    </div>
  );
};
