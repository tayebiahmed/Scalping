import {
  Check,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Sliders,
  X,
} from 'lucide-react';
import React, { useState } from 'react';
import { DEFAULT_PRE_EXPLOSION_WEIGHTS } from '../engine/defaultSettings.ts';
import {
  ALL_TIMEFRAMES,
  type ConnectionDiagnostics,
  type Language,
  type PreExplosionWeights,
  type ScannerSettings,
  type StrategyId,
  type Timeframe,
} from '../engine/types.ts';
import { formatDateTime } from '../utils/format.ts';

interface SettingsAndHealthViewProps {
  settings: ScannerSettings;
  diagnostics: ConnectionDiagnostics | null;
  lang: Language;
  onUpdateSettings: (patch: Partial<ScannerSettings>) => Promise<void>;
  onResetSettings: (preserveTelegramConnection?: boolean) => Promise<ScannerSettings>;
  onToggleScheduler: (pause: boolean) => Promise<void>;
  onRefreshDiagnostics: () => Promise<void>;
}

export const SettingsAndHealthView: React.FC<SettingsAndHealthViewProps> = ({
  settings,
  diagnostics,
  lang,
  onUpdateSettings,
  onResetSettings,
  onToggleScheduler,
  onRefreshDiagnostics,
}) => {
  const isAr = lang === 'ar';
  const [newExcluded, setNewExcluded] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const savePatch = async (patch: Partial<ScannerSettings>, label?: string) => {
    setSaving(true);
    setStatusMsg(null);
    try {
      await onUpdateSettings(patch);
      setStatusMsg(label || (isAr ? 'تم تحديث الإعدادات بنجاح.' : 'Settings saved.'));
    } finally {
      setSaving(false);
    }
  };

  const applyGlobalPreset = async (presetId: 'balanced' | 'scalping' | 'full_market') => {
    if (presetId === 'balanced') {
      await savePatch(
        {
          pairLimit: 150,
          minQuoteVolume: 500_000,
          refreshRateSec: 90,
          minScoreFilter: 0,
          timeframes: {
            ...settings.timeframes,
            earlyDetection: '1h',
            earlyConfirm: '4h',
            explosion: '1h',
            preBreakout: '4h',
            momentum: '1h',
            scalping: '5m',
            breakout: '1h',
            mtfPrimary: '1h',
            mtfConfirm: '4h',
          },
          telegram: {
            ...settings.telegram,
            minScore: 70,
            cooldownMinutes: 30,
            maxAlertsPerHour: 25,
            highReliabilityOnly: true,
          },
        },
        isAr ? 'تم تطبيق الوضع العالمي المتوازن.' : 'Applied Global Balanced Profile.'
      );
    } else if (presetId === 'scalping') {
      await savePatch(
        {
          pairLimit: 120,
          minQuoteVolume: 1_000_000,
          refreshRateSec: 60,
          minScoreFilter: 0,
          timeframes: {
            ...settings.timeframes,
            earlyDetection: '15m',
            earlyConfirm: '1h',
            explosion: '15m',
            preBreakout: '1h',
            momentum: '15m',
            scalping: '5m',
            breakout: '15m',
            mtfPrimary: '15m',
            mtfConfirm: '1h',
          },
          telegram: {
            ...settings.telegram,
            minScore: 68,
            cooldownMinutes: 20,
            maxAlertsPerHour: 35,
            highReliabilityOnly: true,
          },
        },
        isAr ? 'تم تطبيق وضع السكالبينغ العالمي السريع.' : 'Applied Fast Global Scalping Profile.'
      );
    } else {
      await savePatch(
        {
          pairLimit: 0,
          minQuoteVolume: 500_000,
          refreshRateSec: 120,
          minScoreFilter: 0,
          telegram: {
            ...settings.telegram,
            minScore: 72,
            cooldownMinutes: 45,
            maxAlertsPerHour: 25,
            highReliabilityOnly: true,
          },
        },
        isAr ? 'تم تطبيق وضع الفحص الشامل لجميع أزواج السوق.' : 'Applied Full Market Sweep Profile.'
      );
    }
  };

  const handleConfirmReset = async () => {
    setSaving(true);
    setStatusMsg(null);
    try {
      await onResetSettings(true);
      setConfirmReset(false);
      setStatusMsg(
        isAr
          ? 'تمت إعادة ضبط كافة الإعدادات للوضع العالمي الافتراضي مع الحفاظ على ربط تيليجرام.'
          : 'All settings reset to Global Pro Defaults (Telegram connection preserved).'
      );
    } finally {
      setSaving(false);
    }
  };

  const addExcludedAsset = () => {
    const clean = newExcluded.trim().toUpperCase();
    if (!clean || settings.excludedAssets.includes(clean)) return;
    setNewExcluded('');
    savePatch({
      excludedAssets: [...settings.excludedAssets, clean],
    });
  };

  const removeExcludedAsset = (asset: string) => {
    savePatch({
      excludedAssets: settings.excludedAssets.filter((a) => a !== asset),
    });
  };

  return (
    <div className="space-y-5">
      {/* 1. Live API & Scheduler Health Diagnostics */}
      <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-white">
              {isAr
                ? 'تشخيص الاتصال والمراقبة الخلفية'
                : 'API Health, WebSocket & Scheduler Telemetry'}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {isAr
                ? 'حالة الربط المباشر مع Binance Spot والمجدول التلقائي في الوقت الفعلي.'
                : 'Live Binance Spot REST/WebSocket telemetry and background scheduler state.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRefreshDiagnostics}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] text-xs text-white border border-[#283B5E] whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isAr ? 'تحديث' : 'Refresh'}</span>
            </button>

            <button
              type="button"
              onClick={() => onToggleScheduler(!diagnostics?.schedulerPaused)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 ${
                diagnostics?.schedulerPaused
                  ? 'bg-[#10B981] text-[#060A13]'
                  : 'bg-[#162238] text-[#F0B90B] border border-[#F0B90B]/40'
              }`}
            >
              {diagnostics?.schedulerPaused ? (
                <>
                  <Play className="w-3.5 h-3.5" />
                  <span>{isAr ? 'استئناف المجدول' : 'Resume Scheduler'}</span>
                </>
              ) : (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  <span>{isAr ? 'إيقاف المجدول مؤقتاً' : 'Pause Scheduler'}</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 border border-[#1E2D47] rounded-lg bg-[#060A13] divide-y md:divide-y-0 md:divide-x divide-[#1E2D47] rtl:md:divide-x-reverse text-xs">
          <div className="p-3.5">
            <div className="text-slate-500">Binance REST</div>
            <div className="font-mono text-slate-200 mt-1 truncate">
              {diagnostics?.binanceEndpoint || '—'}
            </div>
            <div
              className={`mt-1 font-semibold ${
                diagnostics?.binanceRestConnected ? 'text-[#10B981]' : 'text-[#EF4444]'
              }`}
            >
              {diagnostics?.binanceRestConnected
                ? isAr
                  ? 'متصل'
                  : 'Connected'
                : isAr
                  ? 'غير متصل'
                  : 'Disconnected'}
            </div>
          </div>

          <div className="p-3.5">
            <div className="text-slate-500">Stream & Weight</div>
            <div className="font-mono text-slate-200 mt-1">
              {diagnostics?.wsMode || '—'}
            </div>
            <div className="text-slate-400 mt-1 font-mono tabular-nums">
              {diagnostics?.rateLimitUsedWeight ?? '—'} / 1200
            </div>
          </div>

          <div className="p-3.5">
            <div className="text-slate-500">
              {isAr ? 'آخر جلب للأسعار' : 'Last Ticker Update'}
            </div>
            <div className="font-mono tabular-nums text-slate-200 mt-1">
              {formatDateTime(diagnostics?.lastTickerUpdateAt || null, lang)}
            </div>
            <div className="text-slate-400 mt-1 font-mono tabular-nums">
              {isAr ? 'آخر مسح:' : 'Scan:'}{' '}
              {formatDateTime(diagnostics?.lastScanCompletedAt || null, lang)}
            </div>
          </div>

          <div className="p-3.5">
            <div className="text-slate-500">
              {isAr ? 'المسح المجدول القادم' : 'Next Scheduled Scan'}
            </div>
            <div className="font-mono tabular-nums text-slate-200 mt-1">
              {diagnostics?.schedulerPaused
                ? isAr
                  ? 'متوقف مؤقتاً'
                  : 'Paused'
                : formatDateTime(diagnostics?.nextScheduledScanAt || null, lang)}
            </div>
            <div className="text-slate-400 mt-1 font-mono tabular-nums">
              {diagnostics?.lastScanDurationMs
                ? `${(diagnostics.lastScanDurationMs / 1000).toFixed(1)}s`
                : '—'}{' '}
              {diagnostics?.dataLatencyMs !== null && diagnostics?.dataLatencyMs !== undefined && (
                <span className="text-slate-500">· {diagnostics.dataLatencyMs}ms</span>
              )}
            </div>
            <div
              className={`mt-0.5 text-[11px] font-semibold ${
                diagnostics?.dataFresh === false ? 'text-[#F97316]' : 'text-[#10B981]'
              }`}
            >
              {diagnostics?.dataFresh === false
                ? isAr
                  ? 'تحذير: تأخر تحديث البيانات'
                  : 'Stale Feed Warning'
                : isAr
                  ? 'بيانات حية محدثة'
                  : 'Feed Fresh'}
            </div>
          </div>
        </div>

        {diagnostics?.staleWarning && diagnostics?.dataFresh === false && (
          <div className="p-3 rounded-lg bg-[#F97316]/10 border border-[#F97316]/30 text-xs text-[#FB923C]">
            {isAr ? 'ملاحظة الحداثة:' : 'Freshness Guard:'} {diagnostics.staleWarning}
          </div>
        )}

        {diagnostics?.lastApiError && (
          <div className="p-3 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#EF4444]">
            {isAr ? 'آخر خطأ API:' : 'Last API Error:'} {diagnostics.lastApiError}
          </div>
        )}
      </section>

      {/* 2. Global Operating Profiles & Reset Control */}
      <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Sliders className="w-4 h-4 text-[#F0B90B] mt-0.5 shrink-0" />
            <div>
              <h3 className="text-base font-bold text-white">
                {isAr
                  ? 'أوضاع التشغيل العالمية وإعادة الضبط'
                  : 'Global Operating Profiles & Factory Reset'}
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {isAr
                  ? 'اختر ملف تشغيل جاهز بمقاييس مؤسسية أو أعد ضبط جميع الإعدادات للوضع العالمي الموصى به دون فقدان ربط تيليجرام.'
                  : 'Switch between institutional scanner presets or reset all settings to global defaults while preserving Telegram bot connection.'}
              </p>
            </div>
          </div>

          {!confirmReset ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] text-[#F0B90B] border border-[#F0B90B]/40 text-xs font-bold whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>
                {isAr ? 'إعادة ضبط للوضع العالمي' : 'Reset to Global Defaults'}
              </span>
            </button>
          ) : (
            <div className="flex items-center gap-2 bg-[#060A13] border border-[#F0B90B]/50 rounded-lg px-3 py-1.5">
              <span className="text-xs text-slate-200 whitespace-nowrap">
                {isAr ? 'تأكيد إعادة الضبط؟' : 'Confirm reset?'}
              </span>
              <button
                type="button"
                disabled={saving}
                onClick={handleConfirmReset}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#10B981] text-[#060A13] text-xs font-bold whitespace-nowrap shrink-0"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{isAr ? 'نعم، أعد الضبط' : 'Reset'}</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => setConfirmReset(false)}
                className="px-2.5 py-1 rounded bg-[#162238] text-slate-300 text-xs whitespace-nowrap shrink-0"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <button
            type="button"
            disabled={saving}
            onClick={() => applyGlobalPreset('balanced')}
            className={`text-start p-3.5 rounded-lg border transition-colors ${
              settings.pairLimit === 150 && settings.refreshRateSec === 90
                ? 'bg-[#121D33] border-[#F0B90B]/60'
                : 'bg-[#060A13] border-[#1E2D47] hover:border-[#283B5E]'
            }`}
          >
            <div className="font-bold text-white">
              {isAr ? 'الوضع العالمي المتوازن (موصى به)' : 'Global Balanced (Recommended)'}
            </div>
            <div className="text-slate-400 mt-1 font-mono tabular-nums">
              150 Pairs · $500K+ · 90s · Score ≥ 70
            </div>
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => applyGlobalPreset('scalping')}
            className={`text-start p-3.5 rounded-lg border transition-colors ${
              settings.pairLimit === 120 && settings.refreshRateSec === 60
                ? 'bg-[#121D33] border-[#10B981]/60'
                : 'bg-[#060A13] border-[#1E2D47] hover:border-[#283B5E]'
            }`}
          >
            <div className="font-bold text-white">
              {isAr ? 'وضع السكالبينغ الفائق السريع' : 'Ultra-Fast Global Scalping'}
            </div>
            <div className="text-slate-400 mt-1 font-mono tabular-nums">
              120 Pairs · $1M+ · 60s · 5m/15m
            </div>
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => applyGlobalPreset('full_market')}
            className={`text-start p-3.5 rounded-lg border transition-colors ${
              settings.pairLimit === 0
                ? 'bg-[#121D33] border-[#38BDF8]/60'
                : 'bg-[#060A13] border-[#1E2D47] hover:border-[#283B5E]'
            }`}
          >
            <div className="font-bold text-white">
              {isAr ? 'مسح السوق الكامل (كل الأزواج)' : 'Full Market Sweep (All USDT)'}
            </div>
            <div className="text-slate-400 mt-1 font-mono tabular-nums">
              All Pairs · $500K+ · 120s · Score ≥ 72
            </div>
          </button>
        </div>

        {statusMsg && (
          <div className="text-xs text-[#10B981] font-medium">{statusMsg}</div>
        )}
      </section>

      {/* 3. Universe, Independent Strategy Timeframes & Engine Parameters */}
      <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 space-y-5">
        <div>
          <h3 className="text-base font-bold text-white">
            {isAr ? 'نطاق المسح والأطر الزمنية والمعاملات' : 'Scanner Universe, Timeframes & Engine Calibration'}
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            {isAr
              ? 'إعدادات دقيقة تتحكم بحجم السيولة، سرعة التحديث الخلفي، والإطار الزمني لكل محرك.'
              : 'Granular controls for market liquidity depth, scan cadence, and per-engine timeframe assignment.'}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div>
            <label className="block text-slate-400 mb-1">
              {isAr ? 'عدد الأزواج المفحوصة' : 'Pairs to Scan'}
            </label>
            <select
              value={settings.pairLimit}
              disabled={saving}
              onChange={(e) => savePatch({ pairLimit: Number(e.target.value) })}
              className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-2 text-white font-mono tabular-nums"
            >
              <option value={30}>30</option>
              <option value={50}>50</option>
              <option value={80}>80</option>
              <option value={120}>120</option>
              <option value={150}>150</option>
              <option value={200}>200</option>
              <option value={250}>250</option>
              <option value={0}>
                {isAr ? 'الكل (مع احترام حدود API)' : 'All USDT Pairs (Rate-Limited)'}
              </option>
            </select>
          </div>

          <div>
            <label className="block text-slate-400 mb-1">
              {isAr ? 'الحد الأدنى لحجم التداول (USDT)' : 'Min 24h Volume (USDT)'}
            </label>
            <select
              value={settings.minQuoteVolume}
              disabled={saving}
              onChange={(e) =>
                savePatch({ minQuoteVolume: Number(e.target.value) })
              }
              className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-2 text-white font-mono tabular-nums"
            >
              <option value={250000}>$250K+</option>
              <option value={500000}>$500K+</option>
              <option value={1000000}>$1M+</option>
              <option value={1500000}>$1.5M+</option>
              <option value={5000000}>$5M+</option>
              <option value={15000000}>$15M+</option>
              <option value={50000000}>$50M+</option>
            </select>
          </div>

          <div>
            <label className="block text-slate-400 mb-1">
              {isAr ? 'معدل الفحص المجدول بالخلفية' : 'Background Scan Interval'}
            </label>
            <select
              value={settings.refreshRateSec}
              disabled={saving}
              onChange={(e) =>
                savePatch({ refreshRateSec: Number(e.target.value) })
              }
              className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-2 text-white"
            >
              <option value={0}>{isAr ? 'يدوي فقط' : 'Manual Only'}</option>
              <option value={60}>{isAr ? 'كل 1 دقيقة' : 'Every 1 min'}</option>
              <option value={90}>{isAr ? 'كل 90 ثانية (عالمي)' : 'Every 90 sec (Global)'}</option>
              <option value={120}>{isAr ? 'كل 2 دقيقة' : 'Every 2 min'}</option>
              <option value={180}>{isAr ? 'كل 3 دقائق' : 'Every 3 min'}</option>
              <option value={300}>{isAr ? 'كل 5 دقائق' : 'Every 5 min'}</option>
              <option value={600}>{isAr ? 'كل 10 دقائق' : 'Every 10 min'}</option>
            </select>
          </div>

          <div>
            <label className="block text-slate-400 mb-1">
              {isAr ? 'الحد الأدنى لعرض الدرجات' : 'Minimum Display Score'}
            </label>
            <input
              type="number"
              min={0}
              max={90}
              value={settings.minScoreFilter}
              onChange={(e) =>
                savePatch({ minScoreFilter: Number(e.target.value) })
              }
              className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-2 text-white font-mono tabular-nums"
            />
          </div>
        </div>

        {/* Timeframes per Engine */}
        <div className="pt-4 border-t border-[#1E2D47]">
          <h4 className="text-xs font-bold text-slate-200 mb-3">
            {isAr
              ? 'الأطر الزمنية المستقلة لكل استراتيجية'
              : 'Independent Timeframes per Strategy Engine'}
          </h4>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 text-xs">
            {(
              [
                ['earlyDetection', isAr ? 'الكشف المبكر' : 'Early Detect'],
                ['earlyConfirm', isAr ? 'تأكيد الكشف' : 'Early Confirm'],
                ['preBreakout', isAr ? 'ما قبل الاختراق' : 'Pre-Breakout'],
                ['momentum', isAr ? 'الزخم' : 'Momentum'],
                ['scalping', isAr ? 'السكالبينج' : 'Scalping'],
                ['breakout', isAr ? 'الاختراق' : 'Breakout'],
                ['mtfPrimary', isAr ? 'MTF رئيسي' : 'MTF Primary'],
                ['mtfConfirm', isAr ? 'MTF تأكيد' : 'MTF Confirm'],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <label className="block text-slate-400 mb-1 truncate">{label}</label>
                <select
                  value={settings.timeframes[key]}
                  onChange={(e) =>
                    savePatch({
                      timeframes: {
                        ...settings.timeframes,
                        [key]: e.target.value as Timeframe,
                      },
                    })
                  }
                  className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-2.5 py-1.5 text-white font-mono"
                >
                  {ALL_TIMEFRAMES.map((tf) => (
                    <option key={tf} value={tf}>
                      {tf}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>

        {/* Explosion / Rebound Tunable Parameters */}
        <div className="pt-4 border-t border-[#1E2D47]">
          <h4 className="text-xs font-bold text-slate-200 mb-3">
            {isAr
              ? 'معاملات محرك الانفجارات والارتداد (Explosion / Rebound)'
              : 'Explosion / Rebound Engine Parameters'}
          </h4>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
            <div>
              <label className="block text-slate-400 mb-1">
                {isAr ? 'الإطار الزمني' : 'Timeframe'}
              </label>
              <select
                value={settings.explosionConfig.timeframe}
                onChange={(e) =>
                  savePatch({
                    explosionConfig: {
                      ...settings.explosionConfig,
                      timeframe: e.target.value as Timeframe,
                    },
                  })
                }
                className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-2.5 py-1.5 text-white font-mono"
              >
                {ALL_TIMEFRAMES.map((tf) => (
                  <option key={tf} value={tf}>
                    {tf}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-slate-400 mb-1">RSI Threshold</label>
              <input
                type="number"
                min={5}
                max={40}
                value={settings.explosionConfig.rsiThreshold}
                onChange={(e) =>
                  savePatch({
                    explosionConfig: {
                      ...settings.explosionConfig,
                      rsiThreshold: Number(e.target.value),
                    },
                  })
                }
                className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-2.5 py-1.5 text-white font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">BB Period</label>
              <input
                type="number"
                min={10}
                max={50}
                value={settings.explosionConfig.bbPeriod}
                onChange={(e) =>
                  savePatch({
                    explosionConfig: {
                      ...settings.explosionConfig,
                      bbPeriod: Number(e.target.value),
                    },
                  })
                }
                className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-2.5 py-1.5 text-white font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">BB StdDev</label>
              <input
                type="number"
                step="0.1"
                min={1}
                max={4}
                value={settings.explosionConfig.bbStdDev}
                onChange={(e) =>
                  savePatch({
                    explosionConfig: {
                      ...settings.explosionConfig,
                      bbStdDev: Number(e.target.value),
                    },
                  })
                }
                className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-2.5 py-1.5 text-white font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Stoch RSI Period</label>
              <input
                type="number"
                min={5}
                max={30}
                value={settings.explosionConfig.stochPeriod}
                onChange={(e) =>
                  savePatch({
                    explosionConfig: {
                      ...settings.explosionConfig,
                      stochPeriod: Number(e.target.value),
                    },
                  })
                }
                className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-2.5 py-1.5 text-white font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Rel Vol Min</label>
              <input
                type="number"
                step="0.1"
                min={1}
                max={5}
                value={settings.explosionConfig.relVolThreshold}
                onChange={(e) =>
                  savePatch({
                    explosionConfig: {
                      ...settings.explosionConfig,
                      relVolThreshold: Number(e.target.value),
                    },
                  })
                }
                className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-2.5 py-1.5 text-white font-mono tabular-nums"
              />
            </div>
          </div>
        </div>

        {/* Pre-Explosion Engine Weights & Primary Timeframe Calibration */}
        <div className="pt-4 border-t border-[#1E2D47] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-bold text-slate-200">
                {isAr
                  ? 'أوزان تقييم محرك ما قبل الانفجار (Pre-Explosion Score 0–100)'
                  : 'Pre-Explosion Score Pillar Weights (Normalized to 100 pts)'}
              </h4>
              <p className="text-[11px] text-slate-400">
                {isAr
                  ? 'عدّل أوزان المكونات السبعة المستقلة أو الإطار الزمني الرئيسي وأولوية الفرص المبكرة.'
                  : 'Configure the 7 orthogonal weights, primary timeframe, and early-opportunity priority mode.'}
              </p>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() =>
                savePatch({
                  primaryTimeframe: '1h',
                  earlyOpportunityPriority: true,
                  preExplosionWeights: { ...DEFAULT_PRE_EXPLOSION_WEIGHTS },
                })
              }
              className="px-2.5 py-1 rounded bg-[#162238] border border-[#283B5E] text-[11px] text-[#F0B90B] hover:bg-[#1E2E4A]"
            >
              {isAr ? 'استعادة الأوزان الافتراضية' : 'Reset Weights'}
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-9 gap-3 text-xs">
            <div>
              <label className="block text-slate-400 mb-1 truncate">
                {isAr ? 'الإطار الرئيسي' : 'Primary TF'}
              </label>
              <select
                value={settings.primaryTimeframe || settings.timeframes.earlyDetection}
                onChange={(e) =>
                  savePatch({ primaryTimeframe: e.target.value as Timeframe })
                }
                className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-2 py-1.5 text-[#F0B90B] font-mono"
              >
                {(['1m', '3m', '5m', '15m', '30m', '1h', '4h', '1d'] as Timeframe[]).map(
                  (tf) => (
                    <option key={tf} value={tf}>
                      {tf}
                    </option>
                  )
                )}
              </select>
            </div>

            <div>
              <label className="block text-slate-400 mb-1 truncate">
                {isAr ? 'أولوية المبكر' : 'Early Priority'}
              </label>
              <button
                type="button"
                onClick={() =>
                  savePatch({
                    earlyOpportunityPriority:
                      settings.earlyOpportunityPriority === false,
                  })
                }
                className={`w-full py-1.5 rounded-lg border font-semibold text-xs ${
                  settings.earlyOpportunityPriority !== false
                    ? 'bg-[#10B981]/15 border-[#10B981]/50 text-[#10B981]'
                    : 'bg-[#060A13] border-[#1E2D47] text-slate-400'
                }`}
              >
                {settings.earlyOpportunityPriority !== false
                  ? isAr
                    ? 'مفعّل'
                    : 'ON'
                  : isAr
                    ? 'متوقف'
                    : 'OFF'}
              </button>
            </div>

            {(
              [
                ['accumulation', isAr ? 'التجميع' : 'Accumulation'],
                ['squeeze', isAr ? 'الانضغاط' : 'Squeeze'],
                ['orderFlow', isAr ? 'التدفق' : 'Order Flow'],
                ['structure', isAr ? 'الهيكل' : 'Structure'],
                ['momentum', isAr ? 'الزخم' : 'Momentum'],
                ['mtf', isAr ? 'توافق الأطر' : 'MTF'],
                ['liquidity', isAr ? 'السيولة' : 'Liquidity'],
              ] as Array<[keyof PreExplosionWeights, string]>
            ).map(([wKey, wLabel]) => {
              const weights = {
                ...DEFAULT_PRE_EXPLOSION_WEIGHTS,
                ...(settings.preExplosionWeights || {}),
              };
              return (
                <div key={wKey}>
                  <label className="block text-slate-400 mb-1 truncate">
                    {wLabel}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={weights[wKey]}
                    onChange={(e) =>
                      savePatch({
                        preExplosionWeights: {
                          ...weights,
                          [wKey]: Math.max(0, Math.min(60, Number(e.target.value) || 0)),
                        },
                      })
                    }
                    className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-2 py-1.5 text-white font-mono tabular-nums"
                  />
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. Enabled Strategies & Excluded Assets */}
      <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 space-y-5">
        <div>
          <h4 className="text-xs font-bold text-slate-200 mb-2.5">
            {isAr ? 'تشغيل / إيقاف الاستراتيجيات' : 'Enable / Disable Strategies'}
          </h4>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['scalpingExplosion', isAr ? 'سكالبينغ قيد الانفجار' : 'Exploding Scalps'],
                ['earlyDetection', isAr ? 'الكشف المبكر' : 'Early Detection'],
                ['explosion', isAr ? 'الانفجارات' : 'Explosion'],
                ['preBreakout', isAr ? 'ما قبل الاختراق' : 'Pre-Breakout'],
                ['momentum', isAr ? 'الزخم' : 'Momentum'],
                ['scalping', isAr ? 'السكالبينج' : 'Scalping'],
                ['breakout', isAr ? 'الاختراق' : 'Breakout'],
                ['mtf', 'MTF'],
              ] as Array<[StrategyId, string]>
            ).map(([id, label]) => {
              const active = settings.enabledStrategies[id];
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() =>
                    savePatch({
                      enabledStrategies: {
                        ...settings.enabledStrategies,
                        [id]: !active,
                      },
                    })
                  }
                  className={`px-3 py-1.5 rounded-lg text-xs border whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-[#162238] border-[#10B981]/60 text-white'
                      : 'bg-[#060A13] border-[#1E2D47] text-slate-500'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="pt-4 border-t border-[#1E2D47] space-y-2.5">
          <h4 className="text-xs font-bold text-slate-200">
            {isAr
              ? 'العملات المستقرة والأزواج المستبعدة'
              : 'Excluded Stablecoins & Assets'}
          </h4>
          <div className="flex items-center gap-2 max-w-xs">
            <input
              type="text"
              value={newExcluded}
              onChange={(e) => setNewExcluded(e.target.value)}
              placeholder="e.g. FDUSD"
              className="flex-1 bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-1.5 text-xs text-white uppercase font-mono"
            />
            <button
              type="button"
              onClick={addExcludedAsset}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] text-xs text-white border border-[#283B5E] whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isAr ? 'إضافة' : 'Add'}</span>
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {settings.excludedAssets.map((asset) => (
              <button
                key={asset}
                type="button"
                onClick={() => removeExcludedAsset(asset)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#060A13] border border-[#1E2D47] text-xs font-mono text-slate-300 hover:border-[#EF4444] hover:text-[#EF4444]"
                title={isAr ? 'إزالة من الاستبعاد' : 'Remove from exclusion'}
              >
                <span>{asset}</span>
                <X className="w-3 h-3" />
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
