import React, { useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Database,
  Lock,
  TrendingUp,
} from 'lucide-react';
import type {
  DataSourceAuditItem,
  HistoricalPerformanceReport,
  PerformanceBreakdownRow,
} from '../../engine/strategyIntelligenceTypes.ts';
import type { Language } from '../../i18n.ts';
import { formatDateTime } from '../../utils/format.ts';
import { getCenterThemeClasses, type CenterTheme } from './themeTokens.ts';

export const HistoricalPerformanceTab: React.FC<{
  lang: Language;
  theme: CenterTheme;
  report: HistoricalPerformanceReport;
  period: 'all' | '24h' | '7d' | '30d';
  onChangePeriod: (p: 'all' | '24h' | '7d' | '30d') => void;
}> = ({ lang, theme, report, period, onChangePeriod }) => {
  const isAr = lang === 'ar';
  const tc = getCenterThemeClasses(theme);
  const [breakdownKey, setBreakdownKey] = useState<'strategy' | 'timeframe' | 'tier' | 'age'>('strategy');

  const rows: PerformanceBreakdownRow[] =
    breakdownKey === 'strategy'
      ? report.byStrategy
      : breakdownKey === 'timeframe'
        ? report.byTimeframe
        : breakdownKey === 'tier'
          ? report.byTierOrClass
          : report.bySignalAge;

  return (
    <div className="space-y-5">
      <div className={`border rounded-xl p-5 space-y-3 ${tc.surface}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className={`text-base font-bold flex items-center gap-2 ${tc.textPrimary}`}>
              <BarChart3 className="w-4 h-4 text-emerald-400" />
              <span>
                {isAr
                  ? 'الأداء التاريخي ومقارنة الاستراتيجيات (سجلات حقيقية غير تجريبية فقط)'
                  : 'Historical Performance & Strategy Comparison (Non-Demo Records Only)'}
              </span>
            </h3>
            <p className={`text-xs mt-1 ${tc.textMuted}`}>
              {isAr ? report.methodologyNoteAr : report.methodologyNoteEn}
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            {(['24h', '7d', '30d', 'all'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => onChangePeriod(p)}
                className={`px-3 py-1 rounded-md border text-xs font-mono uppercase ${
                  period === p
                    ? 'border-sky-500 bg-sky-500/15 text-sky-400 font-bold'
                    : tc.chipNeutral
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        <div className={`text-[11px] font-mono ${tc.textMuted}`}>
          {isAr
            ? `الحد الأدنى للعينة الموثوقة: ${report.minSampleSize} نتائج مغلقة · السجلات التجريبية المستبعدة: ${report.excludedDemoCount}`
            : `Minimum sample threshold: ${report.minSampleSize} closed outcomes · Demo records excluded: ${report.excludedDemoCount}`}
        </div>
      </div>

      {/* Strictly Separated Data Source Blocks */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {report.bySource.map((src) => (
          <div key={src.sourceName} className={`border rounded-xl p-5 space-y-3 ${tc.surface}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className={`text-sm font-bold ${tc.textPrimary}`}>
                {isAr ? src.labelAr : src.labelEn}
              </div>
              <span
                className={`text-[11px] font-semibold ${
                  src.sampleSufficient ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {src.sampleSufficient
                  ? `${isAr ? 'عينة كافية' : 'Sample OK'} (n=${src.closedOutcomesCount})`
                  : `${isAr ? 'أدلة غير كافية' : 'Insufficient Evidence'} (n=${src.closedOutcomesCount}/${src.minRequiredSample})`}
              </span>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <div className={`text-[11px] ${tc.textMuted}`}>{isAr ? 'الإجمالي' : 'Total'}</div>
                <div className="font-mono tabular-nums font-bold">{src.totalHistoricalSignals}</div>
              </div>
              <div>
                <div className={`text-[11px] ${tc.textMuted}`}>{isAr ? 'المغلق' : 'Closed'}</div>
                <div className="font-mono tabular-nums font-bold">{src.closedOutcomesCount}</div>
              </div>
              <div>
                <div className={`text-[11px] ${tc.textMuted}`}>{isAr ? 'معلق/مفتوح' : 'Unresolved'}</div>
                <div className="font-mono tabular-nums">{src.openUnresolvedCount}</div>
              </div>
              <div>
                <div className={`text-[11px] ${tc.textMuted}`}>{isAr ? 'معدل الفوز' : 'Win Rate'}</div>
                <div className="font-mono tabular-nums font-bold text-emerald-400">
                  {src.winRatePct !== null ? `${src.winRatePct}%` : 'N/A'}
                </div>
              </div>
              <div>
                <div className={`text-[11px] ${tc.textMuted}`}>Profit Factor</div>
                <div className="font-mono tabular-nums">
                  {src.profitFactor !== null ? src.profitFactor : 'N/A'}
                </div>
              </div>
              <div>
                <div className={`text-[11px] ${tc.textMuted}`}>{isAr ? 'متوسط العائد' : 'Avg Outcome'}</div>
                <div className="font-mono tabular-nums">
                  {src.avgOutcomePct !== null ? `${src.avgOutcomePct}%` : 'N/A'}
                </div>
              </div>
              <div>
                <div className={`text-[11px] ${tc.textMuted}`}>{isAr ? 'MFE / MAE' : 'MFE / MAE'}</div>
                <div className="font-mono tabular-nums">
                  {src.avgMfePct !== null ? `+${src.avgMfePct}%` : 'N/A'} /{' '}
                  {src.avgMaePct !== null ? `${src.avgMaePct}%` : 'N/A'}
                </div>
              </div>
              <div>
                <div className={`text-[11px] ${tc.textMuted}`}>{isAr ? 'كسر كاذب' : 'False Brk%'}</div>
                <div className="font-mono tabular-nums">
                  {src.falseBreakoutRatePct !== null ? `${src.falseBreakoutRatePct}%` : 'N/A'}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* SVG Visual Comparison for Strategy Win Rates */}
      {report.discoveryComparisonLeaderboard.length > 0 && (
        <div className={`border rounded-xl p-5 space-y-3 ${tc.surface}`}>
          <div className={`text-sm font-bold flex items-center gap-2 ${tc.textPrimary}`}>
            <TrendingUp className="w-4 h-4 text-sky-400" />
            <span>
              {isAr
                ? 'مقارنة أداء الاستراتيجيات (مع حجم العينة n بجوار كل شريط)'
                : 'Strategy Discovery Comparison (Sample Size Displayed Beside Every Bar)'}
            </span>
          </div>
          <div className="space-y-2.5">
            {report.discoveryComparisonLeaderboard.map((s) => {
              const wr = s.winRatePct ?? 0;
              return (
                <div key={s.key} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`font-semibold ${tc.textPrimary}`}>
                      {isAr ? s.labelAr : s.labelEn}
                    </span>
                    <span className="font-mono tabular-nums text-[11px]">
                      {s.winRatePct !== null ? `${s.winRatePct}%` : 'N/A'} · n={s.closedCount}{' '}
                      {!s.sampleSufficient && (
                        <span className="text-amber-400">
                          ({isAr ? 'أدلة غير كافية' : 'Insufficient Evidence'})
                        </span>
                      )}
                    </span>
                  </div>
                  <div className={`w-full h-2 rounded-full overflow-hidden ${tc.surfaceElevated}`}>
                    <div
                      className={`h-full ${s.sampleSufficient ? 'bg-emerald-500' : 'bg-amber-500/70'}`}
                      style={{ width: `${Math.min(100, Math.max(2, wr))}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Breakdown Tabs & Table */}
      <div className={`border rounded-xl overflow-hidden ${tc.surface}`}>
        <div className={`p-4 border-b flex flex-wrap items-center justify-between gap-3 ${tc.border}`}>
          <span className={`text-sm font-bold ${tc.textPrimary}`}>
            {isAr ? 'التفصيل التحليلي حسب الأبعاد' : 'Performance Breakdown Matrix'}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'strategy' as const, ar: 'حسب الاستراتيجية', en: 'By Strategy' },
              { id: 'timeframe' as const, ar: 'حسب الإطار', en: 'By Timeframe' },
              { id: 'tier' as const, ar: 'حسب التصنيف', en: 'By Classification' },
              { id: 'age' as const, ar: 'حسب عمر الإشارة', en: 'By Signal Age' },
            ].map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setBreakdownKey(b.id)}
                className={`px-2.5 py-1 rounded border text-xs ${
                  breakdownKey === b.id
                    ? 'border-sky-500 bg-sky-500/15 text-sky-400 font-semibold'
                    : tc.chipNeutral
                }`}
              >
                {isAr ? b.ar : b.en}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead className={`border-b ${tc.tableHeader}`}>
              <tr>
                <th className="py-2.5 px-3 text-start">{isAr ? 'الفئة' : 'Segment'}</th>
                <th className="py-2.5 px-3 text-end">{isAr ? 'الإجمالي' : 'Total'}</th>
                <th className="py-2.5 px-3 text-end">{isAr ? 'مغلق (n)' : 'Closed (n)'}</th>
                <th className="py-2.5 px-3 text-end">{isAr ? 'فوز%' : 'Win Rate'}</th>
                <th className="py-2.5 px-3 text-end">PF</th>
                <th className="py-2.5 px-3 text-end">{isAr ? 'متوسط%' : 'Avg%'}</th>
                <th className="py-2.5 px-3 text-end">{isAr ? 'MFE / MAE' : 'MFE / MAE'}</th>
                <th className="py-2.5 px-3 text-end">{isAr ? 'كسر كاذب%' : 'False Brk%'}</th>
                <th className="py-2.5 px-3 text-end">{isAr ? 'متوسط المدة' : 'Avg Time'}</th>
                <th className="py-2.5 px-3 text-center">{isAr ? 'كفاية العينة' : 'Evidence'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/40">
              {rows.map((r) => (
                <tr key={r.key} className={tc.tableRowHover}>
                  <td className={`py-2.5 px-3 font-semibold ${tc.textPrimary}`}>
                    {isAr ? r.labelAr : r.labelEn}
                  </td>
                  <td className="py-2.5 px-3 text-end font-mono tabular-nums">{r.totalSignals}</td>
                  <td className="py-2.5 px-3 text-end font-mono tabular-nums font-bold">
                    {r.closedCount}
                  </td>
                  <td className="py-2.5 px-3 text-end font-mono tabular-nums text-emerald-400 font-bold">
                    {r.winRatePct !== null ? `${r.winRatePct}%` : 'N/A'}
                  </td>
                  <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                    {r.profitFactor !== null ? r.profitFactor : 'N/A'}
                  </td>
                  <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                    {r.avgOutcomePct !== null ? `${r.avgOutcomePct}%` : 'N/A'}
                  </td>
                  <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                    {r.avgMfePct !== null ? `+${r.avgMfePct}%` : 'N/A'} /{' '}
                    {r.avgMaePct !== null ? `${r.avgMaePct}%` : 'N/A'}
                  </td>
                  <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                    {r.falseBreakoutRatePct !== null ? `${r.falseBreakoutRatePct}%` : 'N/A'}
                  </td>
                  <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                    {r.avgTimeToOutcomeMinutes !== null ? `${r.avgTimeToOutcomeMinutes}m` : 'N/A'}
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    {r.sampleSufficient ? (
                      <span className="text-emerald-400 font-semibold">
                        {isAr ? 'كافية' : 'Sufficient'}
                      </span>
                    ) : (
                      <span className="text-amber-400 font-semibold">
                        {isAr ? 'أدلة غير كافية' : 'Insufficient Evidence'}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={10} className={`py-8 text-center ${tc.textMuted}`}>
                    {isAr
                      ? 'لا توجد سجلات أداء تاريخية ضمن الفترة المحددة.'
                      : 'No non-demo historical performance records found in selected window.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export const DataSourcesHealthTab: React.FC<{
  lang: Language;
  theme: CenterTheme;
  sources: DataSourceAuditItem[];
  unavailableSummary: string[];
}> = ({ lang, theme, sources, unavailableSummary }) => {
  const isAr = lang === 'ar';
  const tc = getCenterThemeClasses(theme);

  return (
    <div className="space-y-5">
      <div className={`border rounded-xl p-5 flex flex-wrap items-center justify-between gap-4 ${tc.surface}`}>
        <div>
          <h3 className={`text-base font-bold flex items-center gap-2 ${tc.textPrimary}`}>
            <Database className="w-4 h-4 text-sky-400" />
            <span>
              {isAr
                ? 'صحة النظام ومصادر البيانات المتصلة (قراءة فقط 100%)'
                : 'Data Sources Audit & System Health (100% Read-Only Verified)'}
            </span>
          </h3>
          <p className={`text-xs mt-1 ${tc.textMuted}`}>
            {isAr
              ? 'يعرض كل مصدر فعلي، وقت التحديث، الحقول المتوفرة، والحقول الناقصة بوضوح دون تلفيق.'
              : 'Audits every connected store & feed, timestamps, available fields, and explicitly disclosed missing fields.'}
          </p>
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-400 text-xs font-bold">
          <Lock className="w-3.5 h-3.5" />
          <span>{isAr ? 'نقطة GET فقط · بدون أي أوامر تداول' : 'GET-Only Boundary · Zero Mutations'}</span>
        </div>
      </div>

      {unavailableSummary.length > 0 && (
        <div className="border border-amber-500/40 bg-amber-500/10 rounded-xl p-4 space-y-1.5 text-xs">
          <div className="font-bold text-amber-300 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4" />
            <span>
              {isAr
                ? 'حقول أو مصادر غير متوفرة أو مقنعة جزئياً (لا يتم اختراعها):'
                : 'Explicitly Disclosed Missing / Redacted / On-Demand Fields:'}
            </span>
          </div>
          <div className="font-mono text-amber-200/90">{unavailableSummary.join(' · ')}</div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {sources.map((ds) => (
          <div key={ds.id} className={`border rounded-xl p-5 space-y-3 ${tc.surface}`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className={`text-sm font-bold ${tc.textPrimary}`}>
                  {isAr ? ds.nameAr : ds.nameEn}
                </div>
                <div className={`text-[11px] font-mono ${tc.textMuted}`}>{ds.sourcePath}</div>
              </div>

              <span
                className={`inline-flex items-center gap-1 text-xs font-bold ${
                  ds.status === 'connected'
                    ? 'text-emerald-400'
                    : ds.status === 'unavailable'
                      ? 'text-rose-400'
                      : 'text-amber-400'
                }`}
              >
                {ds.status === 'connected' ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5" />
                )}
                <span>{ds.status.toUpperCase()}</span>
              </span>
            </div>

            <div className="grid grid-cols-3 gap-3 text-xs">
              <div>
                <div className={`text-[11px] ${tc.textMuted}`}>{isAr ? 'آخر تحديث' : 'Last Updated'}</div>
                <div className="font-mono tabular-nums">{formatDateTime(ds.lastUpdatedAt, lang)}</div>
              </div>
              <div>
                <div className={`text-[11px] ${tc.textMuted}`}>{isAr ? 'الكمون / العمر' : 'Latency / Age'}</div>
                <div className="font-mono tabular-nums">
                  {ds.latencyOrAgeMs !== null ? `${ds.latencyOrAgeMs} ms` : 'N/A'}
                </div>
              </div>
              <div>
                <div className={`text-[11px] ${tc.textMuted}`}>{isAr ? 'عدد السجلات' : 'Records'}</div>
                <div className="font-mono tabular-nums font-bold">{ds.recordCount}</div>
              </div>
            </div>

            <p className={`text-xs ${tc.textSecondary}`}>{isAr ? ds.noteAr : ds.noteEn}</p>

            <div className="text-[11px] space-y-1 pt-2 border-t border-slate-800/40">
              <div className={tc.textMuted}>
                <strong className={tc.textSecondary}>
                  {isAr ? 'الحقول المتاحة:' : 'Available:'}
                </strong>{' '}
                <span className="font-mono">{ds.availableFields.join(', ')}</span>
              </div>
              {ds.unavailableOrMissingFields.length > 0 && (
                <div className="text-amber-400/90">
                  <strong>{isAr ? 'غير متوفر / محجوب:' : 'Unavailable / Redacted:'}</strong>{' '}
                  <span className="font-mono">{ds.unavailableOrMissingFields.join(', ')}</span>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
