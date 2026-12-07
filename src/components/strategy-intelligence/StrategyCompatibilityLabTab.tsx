import React, { useState } from 'react';
import { AlertTriangle, FlaskConical, Play } from 'lucide-react';
import type { StrategyCompatibilityReport } from '../../engine/strategyCompatibility.ts';
import type { Language } from '../../i18n.ts';
import { getCenterThemeClasses, type CenterTheme } from './themeTokens.ts';
import { HistoricalDatasetManager } from './HistoricalDatasetManager.tsx';

const COHORTS = [
  { key: 'bothActive', ar: 'كلاهما نشط', en: 'Both active' },
  { key: 'aOnly', ar: 'الاستراتيجية A فقط', en: 'A only' },
  { key: 'bOnly', ar: 'الاستراتيجية B فقط', en: 'B only' },
  { key: 'neitherActive', ar: 'لا واحدة نشطة', en: 'Neither active' },
] as const;

interface StrategyCompatibilityLabTabProps {
  lang: Language;
  theme: CenterTheme;
}

export const StrategyCompatibilityLabTab: React.FC<StrategyCompatibilityLabTabProps> = ({
  lang,
  theme,
}) => {
  const isAr = lang === 'ar';
  const tc = getCenterThemeClasses(theme);
  const [strategyA, setStrategyA] = useState('strategyA');
  const [strategyB, setStrategyB] = useState('strategyB');
  const [minimumCohortSize, setMinimumCohortSize] = useState(30);
  const [rawObservations, setRawObservations] = useState('');
  const [report, setReport] = useState<StrategyCompatibilityReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  const handleAnalyze = async () => {
    setError(null);
    setReport(null);
    setIsAnalyzing(true);
    try {
      const parsed: unknown = JSON.parse(rawObservations);
      const request = Array.isArray(parsed)
        ? { observations: parsed }
        : parsed && typeof parsed === 'object'
          ? parsed as { observations?: unknown; foldWindows?: unknown }
          : null;
      if (!request || !Array.isArray(request.observations)) {
        throw new Error('Input must contain an observations array and may include foldWindows');
      }
      const response = await fetch('/api/admin/strategy-compatibility/analyze', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          observations: request.observations,
          foldWindows: request.foldWindows,
          strategyA: strategyA.trim(),
          strategyB: strategyB.trim(),
          minimumCohortSize,
        }),
      });
      const payload = await response.json() as { ok?: boolean; report?: StrategyCompatibilityReport; error?: string };
      if (!response.ok || !payload.ok || !payload.report) {
        throw new Error(payload.error || 'Historical compatibility analysis failed');
      }
      setReport(payload.report);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid observation data');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const statusLabel = (status: StrategyCompatibilityReport['decision']) => {
    if (status === 'ANALYZABLE') return isAr ? 'العينة قابلة للتحليل' : 'Analyzable sample';
    if (status === 'INCONCLUSIVE') return isAr ? 'النتيجة غير حاسمة' : 'Inconclusive';
    return isAr ? 'البيانات غير كافية' : 'Blocked';
  };

  const renderGroupTable = (
    title: string,
    groups: NonNullable<StrategyCompatibilityReport['byFold']>
  ) => (
    <div className={`border rounded-xl p-4 space-y-3 ${tc.surface}`}>
      <h4 className={`text-xs font-bold ${tc.textPrimary}`}>{title}</h4>
      {groups.length === 0 ? (
        <p className={`text-xs ${tc.textMuted}`}>{isAr ? 'لا توجد تسميات لهذا التقسيم في البيانات.' : 'No labels for this grouping in the supplied data.'}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[11px]">
            <thead>
              <tr className={`border-b ${tc.border} ${tc.textMuted}`}>
                <th className="py-2 text-start">{isAr ? 'المجموعة' : 'Group'}</th>
                <th className="py-2 text-end">n</th>
                <th className="py-2 text-end">{isAr ? 'كلاهما' : 'Both'}</th>
                <th className="py-2 text-end">{isAr ? 'التداخل' : 'Overlap'}</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((group) => (
                <tr key={group.groupId} className={`border-b ${tc.border}`}>
                  <td className={`py-2 font-mono ${tc.textPrimary}`}>{group.groupId}</td>
                  <td className={`py-2 text-end font-mono ${tc.textSecondary}`}>{group.eligibleObservations}</td>
                  <td className={`py-2 text-end font-mono ${tc.textSecondary}`}>{group.bothActiveCount}</td>
                  <td className={`py-2 text-end font-mono ${tc.textSecondary}`}>{group.jaccardOverlapPct === null ? '—' : `${group.jaccardOverlapPct}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-5">
      <div className={`border rounded-xl p-5 space-y-2 ${tc.surface}`}>
        <div className="flex items-center gap-2">
          <FlaskConical className="w-5 h-5 text-violet-400" />
          <h3 className={`text-sm font-bold ${tc.textPrimary}`}>
            {isAr ? 'مختبر توافق الاستراتيجيات — بحث تاريخي' : 'Strategy Compatibility Lab — Historical Research'}
          </h3>
        </div>
        <p className={`text-xs leading-relaxed ${tc.textSecondary}`}>
          {isAr
            ? 'يقارن تدفقَي إشارات على ملاحظات تاريخية متطابقة وعائد مستقبلي موحد. لا يصدر إشارات، ولا يتصل بالمنصة أو ينفذ أوامر.'
            : 'Compares two signal streams on identical historical observations and one shared forward-outcome horizon. It does not generate signals, connect to an exchange, or place orders.'}
        </p>
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-300">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            {isAr
              ? 'بحث ومحاكاة تاريخية فقط. لا تستخدم نتائج هذا المختبر كإشارة تداول أو دليلاً على الربحية.'
              : 'Historical research and paper analysis only. Do not treat this report as a trading signal or proof of profitability.'}
          </span>
        </div>
      </div>

      <HistoricalDatasetManager lang={lang} theme={theme} />

      <div className={`border rounded-xl p-5 space-y-4 ${tc.surface}`}>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <label className="space-y-1">
            <span className={`block text-xs ${tc.textMuted}`}>{isAr ? 'معرّف الاستراتيجية A' : 'Strategy A ID'}</span>
            <input value={strategyA} onChange={(e) => setStrategyA(e.target.value)} className={`w-full rounded-lg border px-3 py-2 text-xs font-mono ${tc.input}`} />
          </label>
          <label className="space-y-1">
            <span className={`block text-xs ${tc.textMuted}`}>{isAr ? 'معرّف الاستراتيجية B' : 'Strategy B ID'}</span>
            <input value={strategyB} onChange={(e) => setStrategyB(e.target.value)} className={`w-full rounded-lg border px-3 py-2 text-xs font-mono ${tc.input}`} />
          </label>
          <label className="space-y-1">
            <span className={`block text-xs ${tc.textMuted}`}>{isAr ? 'الحد الأدنى لكل مجموعة' : 'Minimum per cohort'}</span>
            <input type="number" min={1} max={1000000} value={minimumCohortSize} onChange={(e) => setMinimumCohortSize(Math.max(1, Math.floor(Number(e.target.value) || 1)))} className={`w-full rounded-lg border px-3 py-2 text-xs font-mono ${tc.input}`} />
          </label>
        </div>
        <label className="block space-y-1">
          <span className={`block text-xs ${tc.textMuted}`}>{isAr ? 'ملاحظات تاريخية بصيغة JSON' : 'Historical observations (JSON)'}</span>
          <textarea
            value={rawObservations}
            onChange={(e) => setRawObservations(e.target.value)}
            rows={10}
            spellCheck={false}
            placeholder={'{\n  "observations": [\n    {\n      "observationId": "obs-001",\n      "symbol": "SAMPLEUSDT",\n      "venue": "BINANCE_SPOT",\n      "decisionAt": 1700000000000,\n      "featureCutoffAt": 1700000000000,\n      "primaryTimeframe": "5m",\n      "outcomeStartAt": 1700000000001,\n      "outcomeEndAt": 1700000300001,\n      "outcomeHorizonMs": 300000,\n      "costModelId": "fees-slip-v1",\n      "datasetId": "historical-dataset-v1",\n      "dataHash": "sha256:dataset-hash",\n      "universeSnapshotId": "universe-2026-12-01",\n      "universeSnapshotAsOfAt": 1699999900000,\n      "universeMembers": ["SAMPLEUSDT"],\n      "universeMembershipFingerprint": "sha256:membership-hash",\n      "universeManifestSignature": "base64-ed25519-signature",\n      "universeManifestKeyId": "trusted-key-v1",\n      "regimeId": "trend",\n      "regimeObservedAt": 1699999999000,\n      "regimeFeatureCutoffAt": 1699999999000,\n      "regimeSourceVersion": "regime-v1",\n      "signals": { "strategyA": "active", "strategyB": "inactive" },\n      "netOutcomePct": 0.25\n    }\n  ],\n  "foldWindows": []\n}'}
            className={`w-full rounded-lg border px-3 py-2 text-[11px] leading-relaxed font-mono ${tc.input}`}
          />
        </label>
        <p className={`text-[11px] leading-relaxed ${tc.textMuted}`}>
          {isAr
            ? 'يجب أن تستخدم جميع الصفوف أفقاً زمنياً واحداً وطريقة تكاليف واحدة. لا تخلط العوائد من أطر أو مخارج مختلفة.'
            : 'All rows must share one forward horizon and one cost convention. Do not mix returns from different timeframes or exit policies.'}
        </p>
        <p className={`text-[11px] leading-relaxed ${tc.textMuted}`}>
          {isAr
            ? 'يلزم إعداد مفاتيح التحقق العامة الموثوقة على الخادم، وأن تكون بصمة السوق والتوقيع صادرين عن سجل تاريخي موثوق. إذا لم تُعدّ المفاتيح فسيرفض الخادم التحليل.'
            : 'Trusted public manifest keys must be configured on the server. The universe fingerprint and signature must come from a trusted historical manifest; analysis fails closed when keys are not configured.'}
        </p>
        <button type="button" onClick={handleAnalyze} disabled={!rawObservations.trim() || isAnalyzing} className="inline-flex items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-40">
          <Play className="w-3.5 h-3.5" />
          {isAnalyzing ? (isAr ? 'جارٍ التحليل…' : 'Analyzing…') : (isAr ? 'تحليل التوافق' : 'Analyze compatibility')}
        </button>
        {error && <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">{error}</div>}
      </div>

      {report && (
        <div className="space-y-4">
          <div className={`border rounded-xl p-5 space-y-3 ${tc.surface}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className={`text-sm font-bold ${tc.textPrimary}`}>{report.strategyA} × {report.strategyB}</div>
              <span className={`rounded-full px-3 py-1 text-[11px] font-semibold ${report.decision === 'ANALYZABLE' ? 'bg-sky-500/15 text-sky-300' : report.decision === 'INCONCLUSIVE' ? 'bg-amber-500/15 text-amber-300' : 'bg-rose-500/15 text-rose-300'}`}>{statusLabel(report.decision)}</span>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              {[
                { label: isAr ? 'الملاحظات الصالحة' : 'Eligible', value: report.eligibleObservations },
                { label: isAr ? 'المستبعدة' : 'Excluded', value: report.excludedObservations },
                { label: isAr ? 'تغطية A' : 'A coverage', value: report.coverageAPct === null ? '—' : `${report.coverageAPct}%` },
                { label: isAr ? 'تغطية B' : 'B coverage', value: report.coverageBPct === null ? '—' : `${report.coverageBPct}%` },
                { label: isAr ? 'تداخل Jaccard' : 'Jaccard overlap', value: report.jaccardOverlapPct === null ? '—' : `${report.jaccardOverlapPct}%` },
              ].map((metric) => (
                <div key={metric.label} className={`rounded-lg p-3 ${tc.surfaceElevated}`}>
                  <div className={`text-[11px] ${tc.textMuted}`}>{metric.label}</div>
                  <div className={`mt-1 text-base font-bold font-mono ${tc.textPrimary}`}>{metric.value}</div>
                </div>
              ))}
            </div>
            <div className={`text-xs ${tc.textSecondary}`}>Phi coefficient: <span className="font-mono">{report.phiCoefficient ?? '—'}</span></div>

            {report.metadata && (
              <div className={`rounded-lg p-3 text-[11px] leading-relaxed ${tc.surfaceElevated} ${tc.textMuted}`}>
                <div className="font-semibold mb-1">{isAr ? 'عقد البيانات المعتمد' : 'Validated data contract'}</div>
                <div>
                  {report.metadata.primaryTimeframe} · {report.metadata.outcomeHorizonMs} ms · {report.metadata.costModelId}
                </div>
                <div className="font-mono break-all">
                  {report.metadata.datasetId} · {report.metadata.dataHash.slice(0, 18)}… · {report.metadata.universeSnapshotId} · key:{report.metadata.universeManifestKeyId}
                </div>
              </div>
            )}
          </div>

          <div className={`border rounded-xl p-5 space-y-3 ${tc.surface}`}>
            <h4 className={`text-xs font-bold ${tc.textPrimary}`}>{isAr ? 'نتائج المجموعات الأربع' : 'Four cohort outcomes'}</h4>
            <div className="overflow-x-auto">
              <table className="w-full text-[11px]">
                <thead><tr className={`border-b ${tc.border} ${tc.textMuted}`}>
                  <th className="py-2 text-start">{isAr ? 'المجموعة' : 'Cohort'}</th>
                  <th className="py-2 text-end">n</th>
                  <th className="py-2 text-end">{isAr ? 'موجب' : 'Positive'}</th>
                  <th className="py-2 text-end">{isAr ? 'متوسط العائد %' : 'Mean outcome %'}</th>
                  <th className="py-2 text-end">{isAr ? 'نطاق Wilson 95%' : 'Wilson 95%'}</th>
                </tr></thead>
                <tbody>
                  {COHORTS.map((cohort) => {
                    const stats = report.cohorts[cohort.key];
                    return (
                      <tr key={cohort.key} className={`border-b ${tc.border}`}>
                        <td className={`py-2 ${tc.textPrimary}`}>{isAr ? cohort.ar : cohort.en}</td>
                        <td className={`py-2 text-end font-mono ${tc.textSecondary}`}>{stats.count}</td>
                        <td className={`py-2 text-end font-mono ${tc.textSecondary}`}>{stats.wins}</td>
                        <td className={`py-2 text-end font-mono ${tc.textSecondary}`}>{stats.meanNetOutcomePct === null ? '—' : stats.meanNetOutcomePct}</td>
                        <td className={`py-2 text-end font-mono ${tc.textSecondary}`}>{stats.hitRateWilson95Pct ? `${stats.hitRateWilson95Pct.lower}–${stats.hitRateWilson95Pct.upper}%` : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {renderGroupTable(isAr ? 'حسب الطيات الزمنية' : 'By chronological fold', report.byFold)}
            {renderGroupTable(isAr ? 'حسب نظام السوق' : 'By market regime', report.byRegime)}
          </div>
          <div className={`rounded-xl border p-4 text-[11px] space-y-1 ${tc.surface} ${tc.textMuted}`}>
            {report.notes.map((note) => <p key={note}>• {note}</p>)}
          </div>
        </div>
      )}
    </div>
  );
};
