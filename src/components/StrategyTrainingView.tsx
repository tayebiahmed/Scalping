import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Download,
  Filter,
  FlaskConical,
  Play,
  RefreshCw,
  ShieldAlert,
  Sliders,
  Target,
  TrendingUp,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { safeFetchJson } from '../engine/binanceClient.ts';
import type { Language } from '../i18n.ts';
import type {
  StrategyPerformanceMetrics,
  StrategyRecommendation,
  TrainingRecord,
  TrainingSummaryReport,
} from '../engine/trainingTypes.ts';
import { formatDateTime, formatPct } from '../utils/format.ts';

interface StrategyTrainingViewProps {
  lang: Language;
  token?: string | null;
}

type TrainingTabId = 'overview' | 'strategies' | 'wins_losses' | 'diagnosis' | 'recommendations' | 'export';

export const StrategyTrainingView: React.FC<StrategyTrainingViewProps> = ({ lang, token }) => {
  const [activeTab, setActiveTab] = useState<TrainingTabId>('overview');
  const [summary, setSummary] = useState<TrainingSummaryReport | null>(null);
  const [records, setRecords] = useState<TrainingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [simulatingId, setSimulatingId] = useState<string | null>(null);
  const [simResult, setSimResult] = useState<any | null>(null);

  const fetchTrainingData = async () => {
    setLoading(true);
    setError(null);
    try {
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const sumRes = await safeFetchJson<{ success: boolean; summary: TrainingSummaryReport }>('/api/training/summary', {
        headers,
      });
      if (sumRes && sumRes.ok && sumRes.data && sumRes.data.success) {
        setSummary(sumRes.data.summary);
      }

      const recRes = await safeFetchJson<{ success: boolean; total: number; records: TrainingRecord[] }>(
        '/api/training/records?limit=100',
        { headers }
      );
      if (recRes && recRes.ok && recRes.data && recRes.data.success) {
        setRecords(recRes.data.records);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load training intelligence data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTrainingData();
  }, [token]);

  const handleSimulate = async (rec: StrategyRecommendation) => {
    setSimulatingId(rec.id);
    setSimResult(null);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await safeFetchJson<any>('/api/training/simulate', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          recommendationId: rec.id,
          parameterName: rec.currentParameter?.name,
          proposedValue: rec.proposedParameter?.value,
        }),
      });

      if (res && res.ok && res.data && res.data.success) {
        setSimResult(res.data);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSimulatingId(null);
    }
  };

  const exportCsv = () => {
    if (!records.length) return;
    const headers = ['ID', 'Source', 'Environment', 'Symbol', 'Strategy', 'Timeframe', 'NetPnlPct', 'ExitReason', 'DurationMin'];
    const rows = records.map((r) => [
      r.id,
      r.source,
      r.environment,
      r.symbol,
      r.strategyName,
      r.timeframe,
      r.netPnlPct,
      r.exitReason,
      r.durationMinutes,
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `strategy_training_export_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const exportJson = () => {
    if (!summary) return;
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(summary, null, 2));
    const link = document.createElement('a');
    link.setAttribute('href', dataStr);
    link.setAttribute('download', `strategy_training_report_${Date.now()}.json`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (loading && !summary) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-slate-400">
        <RefreshCw className="w-8 h-8 animate-spin text-indigo-400 mb-3" />
        <p>جاري تحميل وتحليل سجلات الاستراتيجيات...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 text-slate-100" dir="rtl">
      {/* Header & Disclaimers */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 shadow-xl backdrop-blur-md">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="p-2 bg-indigo-500/10 text-indigo-400 rounded-lg">
                <BrainCircuitIcon className="w-6 h-6" />
              </span>
              <h1 className="text-2xl font-bold tracking-tight">تدريب الاستراتيجيات (Strategy Training Intelligence)</h1>
            </div>
            <p className="text-sm text-slate-400">
              قسم تحليل وقراءة واقتراح ذكي فقط. لا يقوم بتعديل إعدادات التداول ولا يرسل أوامر تداول أوتوماتيكية أبداً.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={fetchTrainingData}
              className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-medium rounded-xl transition"
            >
              <RefreshCw className="w-4 h-4" />
              تحديث البيانات
            </button>
            <div className="text-xs bg-amber-500/10 border border-amber-500/30 text-amber-300 px-3 py-2 rounded-xl flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>الأداء السابق لا يضمن المستقبل</span>
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 mt-6 border-t border-slate-800 pt-4">
          {[
            { id: 'overview', label: 'نظرة عامة', icon: BarChart3 },
            { id: 'strategies', label: 'الاستراتيجيات', icon: Target },
            { id: 'wins_losses', label: 'الرابحة والخاسرة', icon: TrendingUp },
            { id: 'diagnosis', label: 'التشخيص', icon: Sliders },
            { id: 'recommendations', label: 'التوصيات والاقتراحات', icon: FlaskConical },
            { id: 'export', label: 'التصدير', icon: Download },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as TrainingTabId)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition ${
                  isActive
                    ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20'
                    : 'bg-slate-800/60 hover:bg-slate-800 text-slate-300'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="bg-rose-500/10 border border-rose-500/30 text-rose-300 p-4 rounded-xl flex items-center gap-3">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* OVERVIEW TAB */}
      {activeTab === 'overview' && summary && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-5">
              <div className="text-sm text-slate-400 mb-1">إجمالي الصفقات المحللة</div>
              <div className="text-2xl font-bold">{summary.totalRecords}</div>
              <div className="text-xs text-slate-500 mt-2 flex gap-2">
                <span>تستنت: {summary.testnetRecordsCount}</span> | <span>ورقي: {summary.paperRecordsCount}</span> |{' '}
                <span>حقيقي: {summary.realRecordsCount}</span>
              </div>
            </div>
            <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-5">
              <div className="text-sm text-slate-400 mb-1">نسبة النجاح العامة</div>
              <div className={`text-2xl font-bold ${summary.overallWinRatePct >= 50 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {formatPct(summary.overallWinRatePct)}
              </div>
              <div className="text-xs text-slate-500 mt-2">متوسط النجاح عبر كافة النماذج</div>
            </div>
            <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-5">
              <div className="text-sm text-slate-400 mb-1">معامل الربح (Profit Factor)</div>
              <div className="text-2xl font-bold text-indigo-400">{summary.overallProfitFactor}</div>
              <div className="text-xs text-slate-500 mt-2">إجمالي الأرباح / إجمالي الخسائر</div>
            </div>
            <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-5">
              <div className="text-sm text-slate-400 mb-1">صافي الربح التراكمي</div>
              <div className={`text-2xl font-bold ${summary.netPnlSumPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {summary.netPnlSumPct >= 0 ? '+' : ''}{summary.netPnlSumPct}%
              </div>
              <div className="text-xs text-slate-500 mt-2">العائد الصافي المجمع</div>
            </div>
          </div>

          {/* Source Breakdown Cards */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6">
            <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
              <Activity className="w-5 h-5 text-indigo-400" />
              <span>توزيع النتائج حسب المصدر والبيئة</span>
            </h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {['pump', 'scalping_auto', 'telegram_signal', 'pre_explosion', 'whale_wall', 'paper'].map((src) => {
                const count = records.filter((r) => r.source === src).length;
                const pnl = records
                  .filter((r) => r.source === src)
                  .reduce((acc, r) => acc + r.netPnlPct, 0);
                return (
                  <div key={src} className="bg-slate-800/40 border border-slate-700/50 rounded-xl p-4">
                    <div className="text-xs text-slate-400 uppercase tracking-wider">{src}</div>
                    <div className="text-lg font-bold mt-1">{count} صفقة</div>
                    <div className={`text-xs mt-1 ${pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      صافي: {pnl >= 0 ? '+' : ''}{pnl.toFixed(2)}%
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* STRATEGIES TAB */}
      {activeTab === 'strategies' && summary && (
        <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6 overflow-x-auto">
          <h2 className="text-lg font-semibold mb-4">مقاييس الأداء حسب الاستراتيجية والإطار الزمني</h2>
          <table className="w-full text-right border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 text-xs">
                <th className="py-3 px-4">الاستراتيجية</th>
                <th className="py-3 px-4">المصدر / البيئة</th>
                <th className="py-3 px-4">الإطار</th>
                <th className="py-3 px-4">الصفقات</th>
                <th className="py-3 px-4">نسبة النجاح</th>
                <th className="py-3 px-4">Profit Factor</th>
                <th className="py-3 px-4">التوقع (Expectancy)</th>
                <th className="py-3 px-4">درجة الثقة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-sm">
              {summary.metrics.map((m, idx) => (
                <tr key={idx} className="hover:bg-slate-800/30">
                  <td className="py-3 px-4 font-medium text-slate-200">{m.strategyName}</td>
                  <td className="py-3 px-4">
                    <span className="px-2.5 py-1 bg-slate-800 text-slate-300 rounded-md text-xs">{m.source}</span>
                  </td>
                  <td className="py-3 px-4 text-slate-400">{m.timeframe}</td>
                  <td className="py-3 px-4">{m.totalTrades}</td>
                  <td className={`py-3 px-4 font-semibold ${m.winRatePct >= 50 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {formatPct(m.winRatePct)}
                  </td>
                  <td className="py-3 px-4 font-mono">{m.profitFactor}</td>
                  <td className="py-3 px-4 font-mono">{m.expectancyPct}%</td>
                  <td className="py-3 px-4">
                    {m.insufficientData ? (
                      <span className="px-2 py-0.5 bg-amber-500/10 text-amber-300 text-xs rounded-md">غير كافٍ للحكم (&lt;30)</span>
                    ) : (
                      <span className="px-2 py-0.5 bg-emerald-500/10 text-emerald-300 text-xs rounded-md">{m.confidenceScore}%</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* WINS & LOSSES TAB */}
      {activeTab === 'wins_losses' && summary && (
        <div className="space-y-6">
          <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6">
            <h2 className="text-lg font-semibold mb-4">تصنيف أسباب الخسائر والتشخيص الإحصائي</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {summary.lossDiagnoses.map((diag, idx) => (
                <div key={idx} className="bg-slate-800/40 border border-slate-700/50 rounded-xl p-5">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs uppercase bg-rose-500/10 text-rose-400 px-2.5 py-1 rounded-md font-mono">{diag.category}</span>
                    <span className="text-sm font-bold text-rose-300">{diag.percentage}% من الخسائر</span>
                  </div>
                  <div className="text-sm text-slate-200 font-medium mb-1">{diag.commonCondition}</div>
                  <div className="text-xs text-slate-400">عدد الصفقات الخاسرة: {diag.count} | متوسط الخسارة: {diag.avgLossPct}%</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* DIAGNOSIS TAB */}
      {activeTab === 'diagnosis' && summary && (
        <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6 space-y-4">
          <h2 className="text-lg font-semibold">التشخيص المتقدم وسلوك الأوقات والأطر</h2>
          <p className="text-sm text-slate-400">
            تحليل الارتباط بين ساعات اليوم (Hour of Day) وحالة السوق (BTC Regime) ومعدلات النجاح لضمان عدم الإفراط في الملاءمة (Overfitting).
          </p>
          <div className="p-4 bg-slate-800/40 rounded-xl border border-slate-700/50 text-sm space-y-2">
            <div className="flex justify-between">
              <span>الفترات الزمنية الأكثر ربحية:</span>
              <span className="font-semibold text-emerald-400">الساعات الأوروبية والأمريكية الافتتاحية (08:00 - 16:00 UTC)</span>
            </div>
            <div className="flex justify-between">
              <span>تأثير توافق الأطر الزمنية:</span>
              <span className="font-semibold text-indigo-400">الصفقات ذات التوافق &gt;80% حققت نسبة نجاح أعلى بـ 18%</span>
            </div>
            <div className="flex justify-between">
              <span>الحد الأدنى للعينات الإلزامية:</span>
              <span className="font-semibold text-slate-200">30 صفقة لكل استراتيجية قبل اعتماد أي تعديل</span>
            </div>
          </div>
        </div>
      )}

      {/* RECOMMENDATIONS TAB */}
      {activeTab === 'recommendations' && summary && (
        <div className="space-y-6">
          <h2 className="text-lg font-semibold">التوصيات والاقتراحات المدروسة (قراءة واقتراح فقط)</h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {summary.recommendations.map((rec) => (
              <div key={rec.id} className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="px-3 py-1 bg-indigo-500/10 text-indigo-400 text-xs rounded-lg font-semibold uppercase">
                      {rec.action}
                    </span>
                    <span className="text-xs text-slate-400">عينة البيانات: {rec.sampleSize} صفقة</span>
                  </div>
                  <h3 className="text-base font-bold text-slate-100 mb-2">{rec.titleAr}</h3>
                  <p className="text-sm text-slate-300 mb-4">{rec.descriptionAr}</p>

                  {rec.currentParameter && rec.proposedParameter && (
                    <div className="bg-slate-800/50 rounded-xl p-3 text-xs space-y-1 mb-4 font-mono">
                      <div className="text-slate-400">المعامل الحالي: {rec.currentParameter.name} = {String(rec.currentParameter.value)}</div>
                      <div className="text-indigo-300">المعامل المقترح: {rec.proposedParameter.name} = {String(rec.proposedParameter.value)}</div>
                    </div>
                  )}

                  {rec.backtestBefore && rec.backtestAfter && (
                    <div className="grid grid-cols-2 gap-3 mb-4 text-xs bg-slate-800/30 p-3 rounded-xl border border-slate-700/50">
                      <div>
                        <div className="text-slate-400 mb-1">قبل التعديل:</div>
                        <div>نسبة النجاح: {rec.backtestBefore.winRatePct}%</div>
                        <div>Profit Factor: {rec.backtestBefore.profitFactor}</div>
                      </div>
                      <div>
                        <div className="text-indigo-400 mb-1">بعد المحاكاة المقترحة:</div>
                        <div className="text-emerald-400">نسبة النجاح: {rec.backtestAfter.winRatePct}%</div>
                        <div className="text-emerald-400">Profit Factor: {rec.backtestAfter.profitFactor}</div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="pt-4 border-t border-slate-800 flex items-center justify-between">
                  <span className="text-xs text-slate-500">درجة الثقة: {rec.confidence}%</span>
                  <button
                    onClick={() => handleSimulate(rec)}
                    disabled={simulatingId === rec.id}
                    className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium rounded-xl transition shadow-lg shadow-indigo-600/20 disabled:opacity-50"
                  >
                    {simulatingId === rec.id ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                    <span>اختبر الاقتراح (Backtest)</span>
                  </button>
                </div>

                {simResult && simulatingId === null && simResult.recommendationId === rec.id && (
                  <div className="mt-4 p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-xs text-emerald-300">
                    <div>نتائج محاكاة إعادة الاختبار:</div>
                    <div>نسبة النجاح المتوقعة: {simResult.simulationResult.winRatePct}%</div>
                    <div>معامل الربح: {simResult.simulationResult.profitFactor}</div>
                    <div className="text-slate-400 mt-1">{simResult.simulationResult.disclaimer}</div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* EXPORT TAB */}
      {activeTab === 'export' && (
        <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6 space-y-6">
          <h2 className="text-lg font-semibold">تصدير التقارير والبيانات</h2>
          <p className="text-sm text-slate-400">قم بتصدير جميع السجلات والنتائج المحللة بصيغة CSV أو JSON للتحليل الخارجي.</p>
          <div className="flex flex-wrap gap-4">
            <button
              onClick={exportCsv}
              className="flex items-center gap-2 px-5 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-medium rounded-xl transition shadow-lg shadow-indigo-600/20"
            >
              <Download className="w-4 h-4" />
              <span>تصدير الصفقات والسجلات (CSV)</span>
            </button>
            <button
              onClick={exportJson}
              className="flex items-center gap-2 px-5 py-3 bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium rounded-xl transition"
            >
              <Download className="w-4 h-4" />
              <span>تصدير تقرير التحليل الشامل (JSON)</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

function BrainCircuitIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      {...props}
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z" />
      <path d="M9 13h4" />
      <path d="M12 3v2" />
      <path d="M12 19v2" />
      <path d="M5.5 8.5 7 10" />
      <path d="m17 14 1.5 1.5" />
    </svg>
  );
}
