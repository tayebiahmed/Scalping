import React from 'react';
import { BookOpenCheck, CheckCircle2, Clock, FileCode2, FlaskConical, ShieldAlert } from 'lucide-react';
import type {
  StrategyCatalogEntry,
  StrategyCatalogGroupId,
} from '../../engine/strategyIntelligenceTypes.ts';
import type { Language } from '../../i18n.ts';
import { formatDateTime } from '../../utils/format.ts';
import { getCenterThemeClasses, type CenterTheme } from './themeTokens.ts';

const GROUP_ORDER: StrategyCatalogGroupId[] = [
  'A_EARLY_DISCOVERY',
  'B_PRE_BREAKOUT_EXPLOSION',
  'C_MOMENTUM_BREAKOUT',
  'D_SCALPING',
  'E_REBOUND',
  'F_LIQUIDITY_ORDERFLOW',
  'G_AGGREGATED_OPPORTUNITY',
];

export const StrategyCatalogTab: React.FC<{
  lang: Language;
  theme: CenterTheme;
  catalog: StrategyCatalogEntry[];
}> = ({ lang, theme, catalog }) => {
  const isAr = lang === 'ar';
  const tc = getCenterThemeClasses(theme);

  const renderStatus = (entry: StrategyCatalogEntry) => {
    if (entry.status === 'active') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>{isAr ? 'نشط' : 'Active'}</span>
        </span>
      );
    }
    if (entry.status === 'disabled_in_settings') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-400">
          <ShieldAlert className="w-3.5 h-3.5" />
          <span>{isAr ? 'معطّل في الإعدادات' : 'Disabled in Settings'}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-400">
        <Clock className="w-3.5 h-3.5" />
        <span>
          {entry.status === 'on_demand_only'
            ? isAr
              ? 'عند الطلب (قراءة فقط)'
              : 'On-Demand Read-Only'
            : isAr
              ? 'بيانات جزئية'
              : 'Partial Data'}
        </span>
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <div className={`border rounded-xl p-5 space-y-1.5 ${tc.surface}`}>
        <h3 className={`text-base font-bold flex items-center gap-2 ${tc.textPrimary}`}>
          <BookOpenCheck className="w-4 h-4 text-emerald-400" />
          <span>
            {isAr
              ? 'دليل الاستراتيجيات المؤكدة داخل الكود (قراءة فقط)'
              : 'Confirmed Repository Strategy Catalog (Read-Only)'}
          </span>
        </h3>
        <p className={`text-xs ${tc.textMuted}`}>
          {isAr
            ? 'يعرض فقط الاستراتيجيات والمحركات المثبت وجودها فعلياً في ملفات المستودع بدرجاتها وأطرها الأصلية دون أي تعديل.'
            : 'Lists strictly engines confirmed present in this repository along with source paths, actual timeframes, and unmodified scores.'}
        </p>
      </div>

      {/* New research strategy: intentionally separate from the live scanner catalog until validated. */}
      <section className={`border rounded-xl p-5 space-y-4 ${tc.surface}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="rounded-xl border border-violet-500/40 bg-violet-500/10 p-2.5">
              <FlaskConical className="w-5 h-5 text-violet-400" />
            </div>
            <div className="space-y-1">
              <div className={`text-sm font-bold ${tc.textPrimary}`}>
                {isAr ? 'تأكيد الزخم الصاعد — RSI + Bollinger + MACD' : 'Momentum Confirmation — RSI + Bollinger + MACD'}
              </div>
              <div className="text-[11px] font-mono text-violet-400">
                momentumConfirmationStrategy.ts · evaluateMomentumConfirmation()
              </div>
              <p className={`text-xs leading-relaxed ${tc.textSecondary}`}>
                {isAr
                  ? 'استراتيجية بحثية مستقلة تجمع زخم RSI، وموقع السعر بالنسبة إلى حزم بولينجر، واتجاه MACD، والحجم النسبي، واتجاه EMA21 في تقييم واحد من 100.'
                  : 'A standalone research strategy combining RSI momentum, Bollinger position, MACD direction, relative volume and EMA21 trend into one score out of 100.'}
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-500/40 bg-violet-500/10 px-2.5 py-1 text-[11px] font-semibold text-violet-300">
            <FlaskConical className="w-3.5 h-3.5" />
            {isAr ? 'مضافة — قيد الاختبار' : 'Added — Research'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-lg border border-slate-700/60 bg-slate-950/30 p-3 space-y-2">
            <div className={`text-xs font-bold ${tc.textPrimary}`}>{isAr ? 'مكونات التقييم' : 'Scoring components'}</div>
            <div className={`text-xs leading-6 ${tc.textSecondary}`}>
              {isAr
                ? 'RSI واتجاهه (20) · MACD والخط البياني (20) · بولينجر والاختراق (25) · الحجم النسبي (20) · EMA21 (10) · الشمعة المغلقة (5)'
                : 'RSI and slope (20) · MACD and histogram (20) · Bollinger and breakout (25) · Relative volume (20) · EMA21 (10) · Closed candle (5)'}
            </div>
          </div>
          <div className="rounded-lg border border-slate-700/60 bg-slate-950/30 p-3 space-y-2">
            <div className={`text-xs font-bold ${tc.textPrimary}`}>{isAr ? 'التصنيف المقترح' : 'Proposed classification'}</div>
            <div className={`text-xs leading-6 ${tc.textSecondary}`}>
              {isAr
                ? '80–100: اختراق/زخم قوي بشروط تأكيد إضافية · 60–79: زخم قيد البناء · 40–59: مراقبة · أقل من 40: ضعيف'
                : '80–100: strong move with extra confirmation gates · 60–79: building momentum · 40–59: watch · below 40: weak'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-700/50 pt-3">
          <span className={`text-[11px] ${tc.textMuted}`}>
            {isAr
              ? 'الأطر الزمنية: 5m / 15m / 1h — تقييم الشموع المغلقة فقط. لا توجد نتائج أداء تاريخية بعد.'
              : 'Timeframes: 5m / 15m / 1h — closed candles only. No historical performance results yet.'}
          </span>
          <span className="text-[11px] font-semibold text-amber-400">
            {isAr
              ? 'غير مفعّلة في الفحص الحي أو التنبيهات أو التداول الورقي'
              : 'Not enabled in live scanning, alerts or paper trading'}
          </span>
        </div>
      </section>

      {GROUP_ORDER.map((groupId) => {
        const items = catalog.filter((c) => c.groupId === groupId);
        if (!items.length) return null;
        const groupTitle = isAr ? items[0].groupNameAr : items[0].groupNameEn;

        return (
          <div key={groupId} className="space-y-3">
            <h4 className={`text-xs font-bold uppercase tracking-wider px-1 ${tc.textMuted}`}>
              {groupTitle}
            </h4>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {items.map((item) => (
                <div
                  key={item.id}
                  className={`border rounded-xl p-5 flex flex-col justify-between gap-4 ${tc.surface}`}
                >
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className={`text-sm font-bold ${tc.textPrimary}`}>
                          {isAr ? item.nameAr : item.name}
                        </div>
                        <div className={`text-[11px] font-mono flex items-center gap-1.5 mt-0.5 ${tc.textMuted}`}>
                          <FileCode2 className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            {item.sourceFile} · {item.sourceSymbol}
                          </span>
                        </div>
                      </div>
                      {renderStatus(item)}
                    </div>

                    <p className={`text-xs leading-relaxed ${tc.textSecondary}`}>
                      {isAr ? item.beginnerExplanationAr : item.beginnerExplanationEn}
                    </p>
                  </div>

                  <div className="space-y-3 pt-3 border-t border-slate-800/40">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div>
                        <div className={`text-[11px] ${tc.textMuted}`}>
                          {isAr ? 'متوسط الدرجة' : 'Avg Score'}
                        </div>
                        <div className={`font-mono tabular-nums font-bold ${tc.textPrimary}`}>
                          {item.latestAvgScore !== null ? `${item.latestAvgScore}/100` : 'N/A'}
                        </div>
                      </div>
                      <div>
                        <div className={`text-[11px] ${tc.textMuted}`}>
                          {isAr ? 'المرشحات الآن' : 'Active Pairs'}
                        </div>
                        <div className={`font-mono tabular-nums font-bold ${tc.textPrimary}`}>
                          {item.activeCandidatesCount}
                        </div>
                      </div>
                      <div>
                        <div className={`text-[11px] ${tc.textMuted}`}>
                          {isAr ? 'الأطر الزمنية' : 'Timeframes'}
                        </div>
                        <div className={`font-mono tabular-nums ${tc.textSecondary}`}>
                          {item.actualTimeframes.join(' · ')}
                        </div>
                      </div>
                      <div>
                        <div className={`text-[11px] ${tc.textMuted}`}>
                          {isAr ? 'آخر تحديث' : 'Last Sync'}
                        </div>
                        <div className={`font-mono tabular-nums ${tc.textSecondary}`}>
                          {formatDateTime(item.lastUpdatedAt, lang)}
                        </div>
                      </div>
                    </div>

                    <div className={`text-[11px] flex flex-wrap items-center justify-between gap-2 pt-2 ${tc.textMuted}`}>
                      <span>
                        {item.supportedMarketType} ·{' '}
                        {isAr ? item.availabilityNoteAr : item.availabilityNoteEn}
                      </span>
                      {item.historicalStats && (
                        <span className="font-mono tabular-nums">
                          {item.historicalStats.sampleSufficient && item.historicalStats.winRatePct !== null
                            ? `${isAr ? 'تاريخياً:' : 'Hist:'} ${item.historicalStats.winRatePct}% (n=${item.historicalStats.closedCount})`
                            : `${isAr ? 'أدلة غير كافية' : 'Insufficient Evidence'} (n=${item.historicalStats.closedCount})`}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
};
