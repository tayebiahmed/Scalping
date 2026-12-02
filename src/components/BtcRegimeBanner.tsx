import { AlertTriangle, ShieldAlert, ShieldCheck, ShieldOff } from 'lucide-react';
import React from 'react';
import type { BtcRegimeSnapshot, Language } from '../engine/types.ts';
import { formatPct, formatPrice } from '../utils/format.ts';

interface BtcRegimeBannerProps {
  btcRegime?: BtcRegimeSnapshot | null;
  enabled: boolean;
  lang: Language;
  onToggleEnabled?: (next: boolean) => void;
  compact?: boolean;
}

export const BtcRegimeBanner: React.FC<BtcRegimeBannerProps> = ({
  btcRegime,
  enabled,
  lang,
  onToggleEnabled,
  compact = false,
}) => {
  const isAr = lang === 'ar';

  if (!btcRegime) {
    return (
      <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 text-slate-300">
          <ShieldCheck className="w-4 h-4 text-[#F0B90B] shrink-0" />
          <span>
            {isAr
              ? 'حارس البيتكوين التلقائي: بانتظار أول فحص لحساب اتجاه BTCUSDT الساعي.'
              : 'BTC Regime Guard: Waiting for next scan to evaluate 1H BTCUSDT trend.'}
          </span>
        </div>
        {onToggleEnabled && (
          <label className="inline-flex items-center gap-2 cursor-pointer text-slate-300">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => onToggleEnabled(e.target.checked)}
              className="accent-[#F0B90B]"
            />
            <span>{isAr ? 'تفعيل الحارس' : 'Guard Enabled'}</span>
          </label>
        )}
      </div>
    );
  }

  const state = btcRegime.regime;
  const palette =
    !enabled
      ? {
          wrap: 'bg-[#0B1220] border-[#283B5E]',
          badge: 'bg-slate-700/30 text-slate-300 border-slate-600/40',
          icon: <ShieldOff className="w-5 h-5 text-slate-400 shrink-0" />,
        }
      : state === 'risk_off'
        ? {
            wrap: 'bg-[#EF4444]/[0.08] border-[#EF4444]/40',
            badge: 'bg-[#EF4444]/20 text-[#FCA5A5] border-[#EF4444]/50',
            icon: <ShieldAlert className="w-5 h-5 text-[#EF4444] shrink-0" />,
          }
        : state === 'caution'
          ? {
              wrap: 'bg-[#F0B90B]/[0.07] border-[#F0B90B]/40',
              badge: 'bg-[#F0B90B]/20 text-[#FDE68A] border-[#F0B90B]/50',
              icon: <AlertTriangle className="w-5 h-5 text-[#F0B90B] shrink-0" />,
            }
          : {
              wrap: 'bg-[#10B981]/[0.07] border-[#10B981]/35',
              badge: 'bg-[#10B981]/20 text-[#6EE7B7] border-[#10B981]/50',
              icon: <ShieldCheck className="w-5 h-5 text-[#10B981] shrink-0" />,
            };

  return (
    <section
      className={`border rounded-xl px-4 ${compact ? 'py-2.5' : 'py-3.5'} flex flex-wrap items-center justify-between gap-3 ${palette.wrap}`}
    >
      <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
        {palette.icon}
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-white">
              {isAr ? 'حارس اتجاه البيتكوين (BTC Guard):' : 'BTC Regime Guard:'}
            </span>
            <span className={`px-2 py-0.5 rounded border font-bold text-[11px] ${palette.badge}`}>
              {enabled
                ? isAr
                  ? btcRegime.labelAr
                  : btcRegime.labelEn
                : isAr
                  ? 'الحارس متوقف مؤقتاً'
                  : 'Guard Paused'}
            </span>
            {enabled && btcRegime.altcoinScoreAdjustment !== 0 && (
              <span className="font-mono text-[11px] font-bold text-[#F0B90B]">
                {isAr
                  ? `تعديل تقييم البديلات: ${btcRegime.altcoinScoreAdjustment}`
                  : `Alt Score Adj: ${btcRegime.altcoinScoreAdjustment}`}
              </span>
            )}
            {enabled && btcRegime.blockNewAltcoinAlerts && (
              <span className="px-2 py-0.5 rounded bg-[#EF4444] text-white font-bold text-[10px]">
                {isAr ? 'حجب تنبيهات البديلات مؤقتاً' : 'Alt Alerts Paused'}
              </span>
            )}
          </div>
          {!compact && (
            <p className="text-[11px] text-slate-300 leading-relaxed">
              {isAr ? btcRegime.reasonAr : btcRegime.reasonEn}
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs shrink-0">
        <div className="flex items-center gap-2.5 font-mono tabular-nums bg-[#060A13]/80 border border-[#1B2942] rounded-lg px-3 py-1.5">
          <span className="text-slate-400">BTC:</span>
          <span className="font-bold text-white">${formatPrice(btcRegime.btcPrice)}</span>
          <span
            className={
              btcRegime.change1hPct >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
            }
          >
            1h {formatPct(btcRegime.change1hPct)}
          </span>
          <span
            className={
              btcRegime.change4hPct >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
            }
          >
            4h {formatPct(btcRegime.change4hPct)}
          </span>
          <span className="hidden sm:inline text-slate-400">
            EMA21: {btcRegime.aboveEma21 ? '▲' : '▼'}
          </span>
        </div>

        {onToggleEnabled && (
          <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs text-slate-200 bg-[#060A13]/80 border border-[#1B2942] rounded-lg px-2.5 py-1.5">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => onToggleEnabled(e.target.checked)}
              className="accent-[#F0B90B]"
            />
            <span>{isAr ? 'حماية تلقائية' : 'Auto Guard'}</span>
          </label>
        )}
      </div>
    </section>
  );
};
