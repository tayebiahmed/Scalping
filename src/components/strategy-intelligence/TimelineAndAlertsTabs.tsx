import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  GitCommitHorizontal,
  Send,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type {
  InternalAlertCategory,
  InternalAlertItem,
  SanitizedDeliveryAuditEntry,
  TimelineTransitionEntry,
  ValidatedCandidateDto,
} from '../../engine/strategyIntelligenceTypes.ts';
import type { Language } from '../../i18n.ts';
import { formatDateTime, formatPrice } from '../../utils/format.ts';
import {
  ALERT_CATEGORY_LABELS,
  getCenterThemeClasses,
  type CenterTheme,
} from './themeTokens.ts';

export const SignalTimelineTab: React.FC<{
  lang: Language;
  theme: CenterTheme;
  transitions: TimelineTransitionEntry[];
  deliveries: SanitizedDeliveryAuditEntry[];
  candidates: ValidatedCandidateDto[];
  onInspectSymbol: (symbol: string) => void;
}> = ({ lang, theme, transitions, deliveries, candidates, onInspectSymbol }) => {
  const isAr = lang === 'ar';
  const tc = getCenterThemeClasses(theme);
  const [subTab, setSubTab] = useState<'transitions' | 'delivery' | 'consistency'>('transitions');

  const consistencyRows = useMemo(
    () =>
      candidates
        .filter((c) => c.consistencyChecks.length > 0)
        .flatMap((c) =>
          c.consistencyChecks.map((chk, idx) => ({
            id: `${c.symbol}-${chk.code}-${idx}`,
            candidate: c,
            check: chk,
          }))
        ),
    [candidates]
  );

  return (
    <div className="space-y-5">
      <div className={`border rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 ${tc.surface}`}>
        <div>
          <h3 className={`text-base font-bold flex items-center gap-2 ${tc.textPrimary}`}>
            <GitCommitHorizontal className="w-4 h-4 text-sky-400" />
            <span>
              {isAr
                ? 'الخط الزمني للإشارات وسجل التسليم والتدقيق'
                : 'Signal Timeline, Delivery Audit & Display-Only Consistency'}
            </span>
          </h3>
          <p className={`text-xs mt-0.5 ${tc.textMuted}`}>
            {isAr
              ? 'فصل صريح بين انتقالات دورة حياة الإشارة، محاولات الإرسال (دون أي مفاتيح سرية)، وفحوصات اتساق البيانات.'
              : 'Strictly separates lifecycle transitions, sanitized delivery attempts (no bot tokens/chat IDs), and display-only validation checks.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            {
              id: 'transitions' as const,
              ar: `انتقالات الحالة (${transitions.length})`,
              en: `Transitions (${transitions.length})`,
            },
            {
              id: 'delivery' as const,
              ar: `سجل التسليم (${deliveries.length})`,
              en: `Delivery Audit (${deliveries.length})`,
            },
            {
              id: 'consistency' as const,
              ar: `ملاحظات الاتساق (${consistencyRows.length})`,
              en: `Consistency Audit (${consistencyRows.length})`,
            },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                subTab === t.id
                  ? 'border-sky-500 bg-sky-500/15 text-sky-400'
                  : tc.chipNeutral
              }`}
            >
              {isAr ? t.ar : t.en}
            </button>
          ))}
        </div>
      </div>

      {subTab === 'transitions' && (
        <div className={`border rounded-xl overflow-hidden ${tc.surface}`}>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead className={`border-b ${tc.tableHeader}`}>
                <tr>
                  <th className="py-2.5 px-3 text-start">{isAr ? 'الوقت' : 'Time'}</th>
                  <th className="py-2.5 px-3 text-start">{isAr ? 'العملة' : 'Symbol'}</th>
                  <th className="py-2.5 px-3 text-start">{isAr ? 'الاستراتيجية' : 'Strategy'}</th>
                  <th className="py-2.5 px-3 text-start">{isAr ? 'السابق' : 'Previous'}</th>
                  <th className="py-2.5 px-3 text-start">{isAr ? 'الحالة الجديدة' : 'New Status'}</th>
                  <th className="py-2.5 px-3 text-end">{isAr ? 'الدرجة' : 'Score'}</th>
                  <th className="py-2.5 px-3 text-end">{isAr ? 'السعر' : 'Price'}</th>
                  <th className="py-2.5 px-3 text-start">{isAr ? 'المصدر' : 'Source'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/40">
                {transitions.map((tr) => (
                  <tr key={tr.id} className={tc.tableRowHover}>
                    <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                      {formatDateTime(tr.timestamp, lang)}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-bold">
                      <button
                        type="button"
                        onClick={() => onInspectSymbol(tr.symbol)}
                        className="text-sky-400 hover:underline"
                      >
                        {tr.symbol}
                      </button>
                    </td>
                    <td className="py-2.5 px-3">
                      {tr.strategy} · <span className="font-mono">{tr.timeframe}</span>
                    </td>
                    <td className={`py-2.5 px-3 ${tc.textMuted}`}>{tr.previousStatus || '—'}</td>
                    <td className={`py-2.5 px-3 font-semibold ${tc.textPrimary}`}>{tr.status}</td>
                    <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                      {tr.score !== null ? tr.score : 'N/A'}
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                      {tr.price !== null ? `$${formatPrice(tr.price)}` : 'N/A'}
                    </td>
                    <td className={`py-2.5 px-3 font-mono text-[11px] ${tc.textMuted}`}>{tr.source}</td>
                  </tr>
                ))}
                {transitions.length === 0 && (
                  <tr>
                    <td colSpan={8} className={`py-8 text-center ${tc.textMuted}`}>
                      {isAr
                        ? 'لا توجد انتقالات مسجلة في سجل الإشارات حتى الآن.'
                        : 'No lifecycle transitions recorded yet.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'delivery' && (
        <div className={`border rounded-xl overflow-hidden ${tc.surface}`}>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead className={`border-b ${tc.tableHeader}`}>
                <tr>
                  <th className="py-2.5 px-3 text-start">{isAr ? 'الوقت' : 'Time'}</th>
                  <th className="py-2.5 px-3 text-start">{isAr ? 'العملة' : 'Symbol'}</th>
                  <th className="py-2.5 px-3 text-start">{isAr ? 'الاستراتيجية' : 'Strategy'}</th>
                  <th className="py-2.5 px-3 text-start">{isAr ? 'حالة الإرسال' : 'Delivery Outcome'}</th>
                  <th className="py-2.5 px-3 text-end">{isAr ? 'الدرجة' : 'Score'}</th>
                  <th className="py-2.5 px-3 text-start">{isAr ? 'الملخص / الخطأ' : 'Summary / Error'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/40">
                {deliveries.map((d) => (
                  <tr key={d.id} className={tc.tableRowHover}>
                    <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                      {formatDateTime(d.timestamp, lang)}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-bold">{d.symbol}</td>
                    <td className="py-2.5 px-3">
                      {d.strategy} · <span className="font-mono">{d.timeframe}</span>
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          d.deliveryOutcome === 'delivered'
                            ? 'text-emerald-400'
                            : d.deliveryOutcome === 'failed'
                              ? 'text-rose-400'
                              : 'text-amber-400'
                        }`}
                      >
                        <Send className="w-3 h-3" />
                        <span>{d.deliveryOutcome}</span>
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono tabular-nums">{d.score}</td>
                    <td className={`py-2.5 px-3 ${tc.textSecondary}`}>
                      {d.errorReason ? `${d.errorReason} — ` : ''}
                      {d.reasonSummary}
                    </td>
                  </tr>
                ))}
                {deliveries.length === 0 && (
                  <tr>
                    <td colSpan={6} className={`py-8 text-center ${tc.textMuted}`}>
                      {isAr
                        ? 'لا توجد محاولات تسليم مسجلة في سجل التنبيهات.'
                        : 'No alert delivery logs recorded yet.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'consistency' && (
        <div className="space-y-3">
          {consistencyRows.map(({ id, candidate, check }) => (
            <div
              key={id}
              className={`border rounded-xl p-4 flex flex-wrap items-start justify-between gap-3 ${tc.surface}`}
            >
              <div className="flex items-start gap-3">
                {check.severity === 'critical' ? (
                  <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                ) : check.severity === 'warning' ? (
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                ) : (
                  <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                )}
                <div className="space-y-1 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onInspectSymbol(candidate.symbol)}
                      className="font-mono font-bold text-sky-400 hover:underline"
                    >
                      {candidate.symbol}
                    </button>
                    <span className={`font-bold ${tc.textPrimary}`}>
                      {isAr ? check.titleAr : check.titleEn}
                    </span>
                    <span className={`font-mono text-[11px] ${tc.textMuted}`}>({check.code})</span>
                  </div>
                  <p className={tc.textSecondary}>{isAr ? check.detailAr : check.detailEn}</p>
                </div>
              </div>
              <div className={`text-[11px] font-mono tabular-nums ${tc.textMuted}`}>
                {check.sourceValue !== undefined && `Src: ${check.sourceValue}`}
                {check.computedValue !== undefined && ` · Audit: ${check.computedValue}`}
              </div>
            </div>
          ))}
          {consistencyRows.length === 0 && (
            <div className={`border rounded-xl p-8 text-center text-xs ${tc.surface} ${tc.textMuted}`}>
              <CheckCircle2 className="w-5 h-5 text-emerald-400 mx-auto mb-2" />
              {isAr
                ? 'لا توجد تناقضات مسجلة في البيانات الحالية.'
                : 'No consistency discrepancies detected in current candidates.'}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const AlertsCenterTab: React.FC<{
  lang: Language;
  theme: CenterTheme;
  alerts: InternalAlertItem[];
  onInspectSymbol: (symbol: string) => void;
}> = ({ lang, theme, alerts, onInspectSymbol }) => {
  const isAr = lang === 'ar';
  const tc = getCenterThemeClasses(theme);
  const [catFilter, setCatFilter] = useState<InternalAlertCategory | 'ALL'>('ALL');
  const [sevFilter, setSevFilter] = useState<'ALL' | 'critical' | 'warning' | 'info'>('ALL');

  const filtered = useMemo(
    () =>
      alerts.filter((a) => {
        if (catFilter !== 'ALL' && a.category !== catFilter) return false;
        if (sevFilter !== 'ALL' && a.severity !== sevFilter) return false;
        return true;
      }),
    [alerts, catFilter, sevFilter]
  );

  return (
    <div className="space-y-5">
      <div className={`border rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 ${tc.surface}`}>
        <div>
          <h3 className={`text-base font-bold flex items-center gap-2 ${tc.textPrimary}`}>
            <BellRing className="w-4 h-4 text-amber-400" />
            <span>
              {isAr
                ? 'مركز التنبيهات الداخلية المعلوماتي (بدون إرسال تليجرام)'
                : 'Internal Informational Alerts Center (No External Dispatch)'}
            </span>
          </h3>
          <p className={`text-xs mt-0.5 ${tc.textMuted}`}>
            {isAr
              ? 'إشعارات داخلية منزوعة التكرار تغطي الـ 13 تصنيفاً لحالات السوق، التأكيد، الاختلالات، ومصادر البيانات.'
              : 'Deduplicated internal notifications spanning all 13 market, lifecycle, anomaly, and source-health categories.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value as InternalAlertCategory | 'ALL')}
            className={`border rounded-lg px-2.5 py-1.5 text-xs ${tc.input}`}
          >
            <option value="ALL">{isAr ? 'كل التصنيفات (13)' : 'All 13 Categories'}</option>
            {(Object.keys(ALERT_CATEGORY_LABELS) as InternalAlertCategory[]).map((cat) => (
              <option key={cat} value={cat}>
                {isAr ? ALERT_CATEGORY_LABELS[cat].ar : ALERT_CATEGORY_LABELS[cat].en}
              </option>
            ))}
          </select>

          <select
            value={sevFilter}
            onChange={(e) =>
              setSevFilter(e.target.value as 'ALL' | 'critical' | 'warning' | 'info')
            }
            className={`border rounded-lg px-2.5 py-1.5 text-xs ${tc.input}`}
          >
            <option value="ALL">{isAr ? 'كل المستويات' : 'All Severities'}</option>
            <option value="critical">Critical</option>
            <option value="warning">Warning</option>
            <option value="info">Info</option>
          </select>
        </div>
      </div>

      <div className="space-y-2.5">
        {filtered.map((a) => {
          const catMeta = ALERT_CATEGORY_LABELS[a.category];
          return (
            <div
              key={a.id}
              className={`border rounded-xl p-4 flex flex-wrap items-start justify-between gap-3 ${tc.surface}`}
            >
              <div className="space-y-1 text-xs max-w-4xl">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${
                      a.severity === 'critical'
                        ? 'border-rose-500/40 bg-rose-500/10 text-rose-400'
                        : a.severity === 'warning'
                          ? 'border-amber-500/40 bg-amber-500/10 text-amber-400'
                          : 'border-sky-500/40 bg-sky-500/10 text-sky-400'
                    }`}
                  >
                    {a.severity}
                  </span>
                  <span className={`font-semibold ${tc.textMuted}`}>
                    {isAr ? catMeta.ar : catMeta.en}
                  </span>
                  {a.symbol && (
                    <button
                      type="button"
                      onClick={() => onInspectSymbol(a.symbol!)}
                      className="font-mono font-bold text-sky-400 hover:underline"
                    >
                      {a.symbol}
                    </button>
                  )}
                  {a.contradictionFlag && (
                    <span className="text-[11px] font-semibold text-amber-400">
                      · {isAr ? 'تأكيد ضعيف' : 'Weak Confirmation Flag'}
                    </span>
                  )}
                </div>
                <div className={`font-bold text-sm ${tc.textPrimary}`}>
                  {isAr ? a.titleAr : a.titleEn}
                </div>
                <p className={tc.textSecondary}>{isAr ? a.messageAr : a.messageEn}</p>
              </div>

              <div className={`text-[11px] font-mono tabular-nums ${tc.textMuted}`}>
                {formatDateTime(a.timestamp, lang)}
              </div>
            </div>
          );
        })}

        {filtered.length === 0 && (
          <div className={`border rounded-xl p-8 text-center text-xs ${tc.surface} ${tc.textMuted}`}>
            {isAr ? 'لا توجد تنبيهات مطابقة للتصفية الحالية.' : 'No alerts match current filter.'}
          </div>
        )}
      </div>
    </div>
  );
};
