import React, { useCallback, useEffect, useState } from 'react';
import {
  Database,
  Download,
  FileClock,
  FlaskConical,
  RefreshCw,
  RotateCcw,
  Save,
  Settings2,
  ShieldCheck,
} from 'lucide-react';
import { platformApi } from '../../engine/platformClient.ts';
import type {
  AuditLogEntry,
  DemoConfig,
  PlatformSettings,
  PlatformSignal,
} from '../../engine/platformTypes.ts';
import type { BinanceSpotStatus } from '../PaperPortfolioView.tsx';
import type { Language } from '../../i18n.ts';
import { formatDateTime } from '../../utils/format.ts';

interface AdminPlatformOpsViewProps {
  lang: Language;
  initialTab?: 'demo' | 'audit' | 'data' | 'settings';
  binanceSpotStatus?: BinanceSpotStatus | null;
  onRefreshBinanceStatus?: (forceRefresh?: boolean) => Promise<void>;
}

export const AdminPlatformOpsView: React.FC<AdminPlatformOpsViewProps> = ({
  lang,
  initialTab = 'demo',
  binanceSpotStatus,
  onRefreshBinanceStatus,
}) => {
  const isAr = lang === 'ar';
  const [tab, setTab] = useState<'demo' | 'audit' | 'data' | 'settings'>(initialTab);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Demo state
  const [demoCfg, setDemoCfg] = useState<DemoConfig | null>(null);
  const [demoSignals, setDemoSignals] = useState<PlatformSignal[]>([]);

  // Audit state
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);

  // Data state
  const [dataSummary, setDataSummary] = useState<{
    storageEngine: string;
    filePath: string;
    counts: Record<string, number>;
    latestBackupExportNote: string;
  } | null>(null);

  // Governance settings state
  const [platSettings, setPlatSettings] = useState<PlatformSettings | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const loadTab = useCallback(async () => {
    setError(null);
    if (tab === 'demo') {
      const res = await platformApi.getAdminDemo();
      if (res.ok && res.data) {
        setDemoCfg(res.data.config);
        setDemoSignals(res.data.demoSignals);
      } else {
        setError(res.error || 'Failed to load demo config');
      }
    } else if (tab === 'audit') {
      const res = await platformApi.getAuditLogs(250);
      if (res.ok && res.data) setLogs(res.data.logs);
      else setError(res.error || 'Failed to load audit logs');
    } else if (tab === 'data') {
      const res = await platformApi.getDataSummary();
      if (res.ok && res.data) setDataSummary(res.data.summary);
      else setError(res.error || 'Failed to load data summary');
    } else if (tab === 'settings') {
      const res = await platformApi.getPlatformSettings();
      if (res.ok && res.data) setPlatSettings(res.data.settings);
      else setError(res.error || 'Failed to load settings');
    }
  }, [tab]);

  useEffect(() => {
    loadTab();
  }, [loadTab]);

  const handleSaveDemo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!demoCfg) return;
    const res = await platformApi.updateAdminDemo(demoCfg);
    if (!res.ok) {
      setError(res.error || 'Failed to update demo settings');
      return;
    }
    setFeedback(isAr ? 'تم حفظ إعدادات الوضع التجريبي' : 'Demo configuration saved');
    await loadTab();
  };

  const handleResetDemo = async () => {
    const res = await platformApi.resetAdminDemo();
    if (!res.ok) {
      setError(res.error || 'Demo reset failed');
      return;
    }
    setFeedback(
      isAr
        ? `تمت إعادة تهيئة بيانات Demo المعزولة (${res.data?.demoSignalsCount ?? 0} إشارات)`
        : `Reset isolated demo dataset (${res.data?.demoSignalsCount ?? 0} signals)`
    );
    await loadTab();
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!platSettings) return;
    const res = await platformApi.updatePlatformSettings(platSettings);
    if (!res.ok) {
      setError(res.error || 'Failed to save platform settings');
      return;
    }
    setFeedback(isAr ? 'تم حفظ إعدادات حوكمة المنصة' : 'Platform governance settings saved');
    await loadTab();
  };

  return (
    <div className="space-y-5">
      {/* Header & Tabs */}
      <div className="bg-[#FFFFFF] border border-[#DCE4EF] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            {isAr ? 'إدارة الوضع التجريبي، السجلات والنسخ الاحتياطي' : 'Demo, Audit Logs, Data & Platform Governance'}
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            {isAr
              ? 'إدارة البيئة التجريبية المعزولة، مراقبة العمليات الحساسة، وتصدير نسخة احتياطية آمنة.'
              : 'Control isolated Demo environment, inspect security audit logs, and export sanitized backups.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {(
            [
              ['demo', isAr ? 'الوضع التجريبي Demo' : 'Demo Control', FlaskConical],
              ['audit', isAr ? 'سجل التدقيق Audit' : 'Audit Logs', FileClock],
              ['data', isAr ? 'البيانات والنسخ' : 'Data & Export', Database],
              ['settings', isAr ? 'حوكمة المنصة' : 'Platform Settings', Settings2],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg font-medium whitespace-nowrap ${
                tab === id
                  ? 'bg-[#C58B16] text-[#F3F6FB]'
                  : 'bg-[#F3F6FB] border border-[#DCE4EF] text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-500/40 text-xs text-rose-700">
          {error}
        </div>
      )}
      {feedback && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-500/40 text-xs text-emerald-700">
          {feedback}
        </div>
      )}

      {tab === 'demo' && demoCfg && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handleSaveDemo}
            className="lg:col-span-6 bg-[#FFFFFF] border border-[#DCE4EF] rounded-xl p-5 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between border-b border-[#DCE4EF] pb-3">
              <h3 className="text-sm font-semibold text-slate-900">
                {isAr ? 'إعدادات الوضع التجريبي المعزول' : 'Isolated Demo Mode Settings'}
              </h3>
              <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={demoCfg.enabled}
                  onChange={(e) => setDemoCfg({ ...demoCfg, enabled: e.target.checked })}
                  className="accent-[#C58B16]"
                />
                <span>{isAr ? 'تفعيل زر الدخول التجريبي' : 'Enable Demo Login'}</span>
              </label>
            </div>

            <div>
              <label className="block text-slate-600 mb-1">{isAr ? 'نص الشريط التحذيري (عربي)' : 'Banner Text (AR)'}</label>
              <input
                type="text"
                value={demoCfg.bannerTextAr}
                onChange={(e) => setDemoCfg({ ...demoCfg, bannerTextAr: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900"
              />
            </div>

            <div>
              <label className="block text-slate-600 mb-1">{isAr ? 'نص الشريط التحذيري (إنجليزي)' : 'Banner Text (EN)'}</label>
              <input
                type="text"
                value={demoCfg.bannerTextEn}
                onChange={(e) => setDemoCfg({ ...demoCfg, bannerTextEn: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900"
              />
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#C58B16] text-[#F3F6FB] font-semibold"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isAr ? 'حفظ الإعدادات' : 'Save Demo Settings'}</span>
              </button>
              <button
                type="button"
                onClick={handleResetDemo}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-300 font-medium"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{isAr ? 'إعادة تهيئة بيانات Demo' : 'Reset Demo Data'}</span>
              </button>
            </div>
          </form>

          <div className="lg:col-span-6 bg-[#FFFFFF] border border-[#DCE4EF] rounded-xl p-5 space-y-3 text-xs">
            <h3 className="text-sm font-semibold text-slate-900">
              {isAr ? 'الإشارات التجريبية المعزولة' : 'Isolated Demo Signals'} ({demoSignals.length})
            </h3>
            <p className="text-slate-500">
              {isAr
                ? 'لا تؤثر هذه الإشارات على تقييم الاستراتيجيات الحقيقي ولا ترسل تنبيهات تليجرام أبداً.'
                : 'These records never touch real Strategy Intelligence metrics and never trigger Telegram dispatches.'}
            </p>
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {demoSignals.map((s) => (
                <div
                  key={s.id}
                  className="p-3 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] flex items-center justify-between"
                >
                  <div>
                    <div className="font-semibold text-slate-900">
                      {s.symbol} · {s.timeframe}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {s.strategyId} · {s.status}
                    </div>
                  </div>
                  <div className="font-mono tabular-nums text-amber-300 font-semibold">
                    {s.score}/100
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="bg-[#FFFFFF] border border-[#DCE4EF] rounded-xl overflow-x-auto">
          <div className="p-4 border-b border-[#DCE4EF] flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              {isAr ? 'سجل التدقيق الأمني والتشغيلي' : 'Audit Log'} ({logs.length})
            </h3>
            <button
              type="button"
              onClick={loadTab}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-[#DCE4EF] text-slate-600"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isAr ? 'تحديث' : 'Refresh'}</span>
            </button>
          </div>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#DCE4EF] text-slate-500">
                <th className="py-2.5 px-4 text-start font-medium">{isAr ? 'الوقت' : 'Timestamp'}</th>
                <th className="py-2.5 px-4 text-start font-medium">{isAr ? 'المنفّذ' : 'Actor'}</th>
                <th className="py-2.5 px-4 text-start font-medium">{isAr ? 'الإجراء' : 'Action'}</th>
                <th className="py-2.5 px-4 text-start font-medium">{isAr ? 'الملخص' : 'Summary'}</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id} className="border-b border-[#DCE4EF]/50 last:border-0">
                  <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                    {formatDateTime(l.createdAt, lang)}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-900">{l.actorUsername}</td>
                  <td className="py-2.5 px-4 font-mono text-[#C58B16]">{l.action}</td>
                  <td className="py-2.5 px-4 text-slate-600">{l.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'data' && dataSummary && (
        <div className="bg-[#FFFFFF] border border-[#DCE4EF] rounded-xl p-5 space-y-5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#DCE4EF] pb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">{dataSummary.storageEngine}</h3>
              <p className="text-slate-500 font-mono mt-1">{dataSummary.filePath}</p>
            </div>
            <a
              href="/api/admin/data/export"
              download
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#C58B16] text-[#F3F6FB] font-semibold"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isAr ? 'تصدير نسخة احتياطية آمنة (JSON)' : 'Export Sanitized Backup JSON'}</span>
            </a>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
            {Object.entries(dataSummary.counts).map(([k, val]) => (
              <div key={k} className="p-3 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF]">
                <div className="text-slate-500">{k}</div>
                <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">{val}</div>
              </div>
            ))}
          </div>
          <p className="text-slate-500">{dataSummary.latestBackupExportNote}</p>
        </div>
      )}

      {tab === 'settings' && platSettings && (
        <form
          onSubmit={handleSaveSettings}
          className="bg-[#FFFFFF] border border-[#DCE4EF] rounded-xl p-5 space-y-4 text-xs"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-slate-600 mb-1">
                {isAr ? 'وضع نشر الإشارات للأعضاء' : 'Member Signal Publish Mode'}
              </label>
              <select
                value={platSettings.publishMode}
                onChange={(e) =>
                  setPlatSettings({
                    ...platSettings,
                    publishMode: e.target.value as 'auto_qualified' | 'manual_review',
                  })
                }
                className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900"
              >
                <option value="auto_qualified">
                  {isAr ? 'نشر تلقائي للإشارات المؤهلة' : 'Auto-Publish Qualified Signals'}
                </option>
                <option value="manual_review">
                  {isAr ? 'مراجعة يدوية قبل النشر' : 'Manual Admin Review First'}
                </option>
              </select>
            </div>

            <div>
              <label className="block text-slate-600 mb-1">
                {isAr ? 'الحد الأدنى لنشر الإشارة التلقائي' : 'Auto-Publish Min Score'}
              </label>
              <input
                type="number"
                min={50}
                max={99}
                value={platSettings.autoPublishMinScore}
                onChange={(e) =>
                  setPlatSettings({
                    ...platSettings,
                    autoPublishMinScore: Number(e.target.value) || 72,
                  })
                }
                className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900 font-mono"
              />
            </div>

            <div>
              <label className="block text-slate-600 mb-1">
                {isAr ? 'نافذة منع التكرار (بالدقائق)' : 'Dedup Window (minutes)'}
              </label>
              <input
                type="number"
                min={5}
                max={1440}
                value={platSettings.dedupWindowMinutes}
                onChange={(e) =>
                  setPlatSettings({
                    ...platSettings,
                    dedupWindowMinutes: Number(e.target.value) || 45,
                  })
                }
                className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900 font-mono"
              />
            </div>

            <div>
              <label className="block text-slate-600 mb-1">
                {isAr ? 'تردد البث الحي للأعضاء (ms)' : 'Member SSE Refresh (ms)'}
              </label>
              <input
                type="number"
                min={500}
                max={10000}
                step={100}
                value={platSettings.streamRefreshRateMs}
                onChange={(e) =>
                  setPlatSettings({
                    ...platSettings,
                    streamRefreshRateMs: Number(e.target.value) || 1200,
                  })
                }
                className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900 font-mono"
              />
            </div>

            <div>
              <label className="block text-slate-600 mb-1">
                {isAr ? 'الحد الأدنى للعينة في المقارنة' : 'Min Sample Size for Comparison'}
              </label>
              <input
                type="number"
                min={3}
                max={500}
                value={platSettings.minSampleSizeForComparison}
                onChange={(e) =>
                  setPlatSettings({
                    ...platSettings,
                    minSampleSizeForComparison: Number(e.target.value) || 10,
                  })
                }
                className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900 font-mono"
              />
            </div>

            <div>
              <label className="block text-slate-600 mb-1">
                {isAr ? 'ساعات تقييم النتيجة القصوى' : 'Max Outcome Evaluation Hours'}
              </label>
              <input
                type="number"
                min={1}
                max={168}
                value={platSettings.successDefinition.maxEvaluationHours}
                onChange={(e) =>
                  setPlatSettings({
                    ...platSettings,
                    successDefinition: {
                      ...platSettings.successDefinition,
                      maxEvaluationHours: Number(e.target.value) || 24,
                    },
                  })
                }
                className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900 font-mono"
              />
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#C58B16] text-[#F3F6FB] font-semibold"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isAr ? 'حفظ إعدادات المنصة' : 'Save Governance Settings'}</span>
            </button>
          </div>
        </form>
      )}

      {tab === 'settings' && (
        <section className="bg-[#FFFFFF] border border-[#DCE4EF] rounded-xl p-5 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE4EF] pb-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#0F9D78]" />
              <h3 className="text-sm font-semibold text-slate-900">
                {isAr
                  ? 'حالة مفاتيح Binance Spot المحمية في أسرار الخادم (Secrets)'
                  : 'Server-Side Binance Spot Secrets Status'}
              </h3>
            </div>
            {onRefreshBinanceStatus && (
              <button
                type="button"
                onClick={() => void onRefreshBinanceStatus(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCE4EF] bg-[#F3F6FB] text-slate-700 hover:border-[#0F9D78]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{isAr ? 'تحديث الحالة' : 'Refresh'}</span>
              </button>
            )}
          </div>

          <p className="text-slate-600">
            {isAr
              ? 'لأمان المنصة ومنع الاختراق، تبقى مفاتيح BINANCE_API_KEY و BINANCE_API_SECRET و BINANCE_USE_TESTNET داخل إعدادات أسرار الخادم فقط ولا تُخزن أو تُعرض كاملة في المتصفح.'
              : 'For platform security, BINANCE_API_KEY, BINANCE_API_SECRET, and BINANCE_USE_TESTNET stay strictly in server Secrets.'}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] p-3">
              <div className="font-mono text-[11px] text-slate-500">BINANCE_API_KEY</div>
              <div className="mt-1 font-semibold text-slate-900">
                {binanceSpotStatus?.configured ? binanceSpotStatus.maskedKey : isAr ? 'غير مضاف' : 'Not configured'}
              </div>
            </div>
            <div className="rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] p-3">
              <div className="font-mono text-[11px] text-slate-500">BINANCE_API_SECRET</div>
              <div className="mt-1 font-semibold text-slate-900">
                {binanceSpotStatus?.configured ? (isAr ? 'مشفر بالخادم' : 'Secured on server') : isAr ? 'غير مضاف' : 'Not configured'}
              </div>
            </div>
            <div className="rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] p-3">
              <div className="font-mono text-[11px] text-slate-500">BINANCE_USE_TESTNET</div>
              <div className="mt-1 font-mono font-semibold text-slate-900">
                {binanceSpotStatus?.testnet ? 'true (Testnet)' : 'false (Mainnet)'}
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
