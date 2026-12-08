import {
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  MessageSquareText,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_PRE_EXPLOSION_WEIGHTS,
  normalizeScannerSettings,
} from '../engine/defaultSettings.ts';
import {
  ALL_TIMEFRAMES,
  type ConnectionDiagnostics,
  type AlertLogEntry,
  type SignalHistoryEntry,
  type Language,
  type PaperPortfolioConfig,
  type PreExplosionWeights,
  type ScannerSettings,
  type StrategyId,
  type Timeframe,
} from '../engine/types.ts';
import type { BinanceSpotStatus } from './PaperPortfolioView.tsx';
import { formatDateTime } from '../utils/format.ts';
import { ApiKeyManager } from './ApiKeyManager.tsx';
import { GeminiConnectionPanel } from './strategy-intelligence/GeminiConnectionPanel.tsx';
import { AlertsAndTelegramView } from './AlertsAndTelegramView.tsx';
import { safeFetchJson } from '../engine/binanceClient.ts';
import { platformApi } from '../engine/platformClient.ts';
import type { TrainingParameterSuggestion } from '../engine/trainingTypes.ts';

interface SettingsAndHealthViewProps {
  settings: ScannerSettings;
  diagnostics: ConnectionDiagnostics | null;
  binanceSpotStatus?: BinanceSpotStatus | null;
  paperConfig?: PaperPortfolioConfig;
  lang: Language;
  readOnly?: boolean;
  pendingTrainingProposal?: TrainingParameterSuggestion | null;
  onClearPendingTrainingProposal?: () => void;
  onUpdateSettings: (patch: Partial<ScannerSettings>) => Promise<void>;
  onResetSettings: (preserveTelegramConnection?: boolean) => Promise<ScannerSettings>;
  onToggleScheduler: (pause: boolean) => Promise<void>;
  onRefreshDiagnostics: () => Promise<void>;
  onUpdatePaperConfig?: (
    patch: Partial<PaperPortfolioConfig>
  ) => Promise<{ ok: boolean; error?: string } | void>;
  onRefreshBinanceStatus?: (forceRefresh?: boolean) => Promise<void>;
  onOpenTelegramSettings?: () => void;
  alerts?: AlertLogEntry[];
  signalHistory?: SignalHistoryEntry[];
  availableSymbols?: string[];
  onRefreshAlerts?: () => Promise<void>;
  onClearAlerts?: () => Promise<void>;
  soundEnabled?: boolean;
  onToggleSound?: (enabled: boolean) => void;
}

export const SettingsAndHealthView: React.FC<SettingsAndHealthViewProps> = ({
  settings: rawSettings,
  diagnostics,
  binanceSpotStatus,
  paperConfig,
  lang,
  readOnly = false,
  pendingTrainingProposal = null,
  onClearPendingTrainingProposal,
  onUpdateSettings,
  onResetSettings,
  onToggleScheduler,
  onRefreshDiagnostics,
  onUpdatePaperConfig,
  onRefreshBinanceStatus,
  onOpenTelegramSettings,
  alerts = [],
  signalHistory = [],
  availableSymbols = [],
  onRefreshAlerts = async () => {},
  onClearAlerts = async () => {},
  soundEnabled = true,
  onToggleSound = () => {},
}) => {
  const settings = useMemo(() => normalizeScannerSettings(rawSettings), [rawSettings]);
  const isAr = lang === 'ar';
  const [newExcluded, setNewExcluded] = useState('');
  const [saving, setSaving] = useState(false);
  const [savingExecution, setSavingExecution] = useState(false);
  const [refreshingSpot, setRefreshingSpot] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [spotFeedback, setSpotFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showApiKeyModal, setShowApiKeyModal] = useState(false);
  const [showTelegramSettings, setShowTelegramSettings] = useState(false);

  // Direct In-App Binance Key Management state
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [apiSecretDraft, setApiSecretDraft] = useState('');
  const [testnetDraft, setTestnetDraft] = useState(false);
  const [showApiSecret, setShowApiSecret] = useState(false);
  const [savingKeys, setSavingKeys] = useState(false);
  const [deletingKeys, setDeletingKeys] = useState(false);
  const [confirmDeleteKeys, setConfirmDeleteKeys] = useState(false);
  const [keysFeedback, setKeysFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const [sizeUsdDraft, setSizeUsdDraft] = useState(paperConfig?.positionSizeUsd ?? 100);
  const [maxSingleOrderDraft, setMaxSingleOrderDraft] = useState(
    paperConfig?.maxSingleOrderUsd ?? 250
  );
  const [dailyLossDraft, setDailyLossDraft] = useState(paperConfig?.dailyLossLimitUsd ?? 50);
  const [targetPctDraft, setTargetPctDraft] = useState(paperConfig?.targetProfitPct ?? 2);
  const [stopPctDraft, setStopPctDraft] = useState(paperConfig?.stopLossPct ?? 1.5);

  useEffect(() => {
    if (!paperConfig) return;
    setSizeUsdDraft(paperConfig.positionSizeUsd ?? 100);
    setMaxSingleOrderDraft(paperConfig.maxSingleOrderUsd ?? 250);
    setDailyLossDraft(paperConfig.dailyLossLimitUsd ?? 50);
    setTargetPctDraft(paperConfig.targetProfitPct ?? 2);
    setStopPctDraft(paperConfig.stopLossPct ?? 1.5);
  }, [
    paperConfig?.positionSizeUsd,
    paperConfig?.maxSingleOrderUsd,
    paperConfig?.dailyLossLimitUsd,
    paperConfig?.targetProfitPct,
    paperConfig?.stopLossPct,
  ]);

  const [applyingProposal, setApplyingProposal] = useState(false);

  useEffect(() => {
    if (!pendingTrainingProposal) return;
    if (
      pendingTrainingProposal.paramKey === 'stopLossPct' &&
      typeof pendingTrainingProposal.suggestedValue === 'number'
    ) {
      setStopPctDraft(pendingTrainingProposal.suggestedValue);
    }
  }, [pendingTrainingProposal]);

  const handleConfirmPendingProposal = async () => {
    if (!pendingTrainingProposal || readOnly) return;
    setApplyingProposal(true);
    setSpotFeedback(null);
    try {
      const p = pendingTrainingProposal;
      let appliedOk = false;

      if (p.configScope === 'paperConfig' && onUpdatePaperConfig) {
        if (p.paramKey === 'minEntryScore' && typeof p.suggestedValue === 'number') {
          const res = await onUpdatePaperConfig({ minEntryScore: p.suggestedValue });
          appliedOk = !res || res.ok;
        } else if (p.paramKey === 'stopLossPct' && typeof p.suggestedValue === 'number') {
          const res = await onUpdatePaperConfig({ stopLossPct: p.suggestedValue });
          appliedOk = !res || res.ok;
        } else if (p.paramKey === 'respectBtcGuard' && typeof p.suggestedValue === 'boolean') {
          const res = await onUpdatePaperConfig({ respectBtcGuard: p.suggestedValue });
          appliedOk = !res || res.ok;
        }
      } else if (p.configScope === 'scannerSettings') {
        if (
          (p.paramKey === 'minScoreFilter' || p.paramKey === 'minScoreAlert') &&
          typeof p.suggestedValue === 'number'
        ) {
          await onUpdateSettings({ minScoreFilter: p.suggestedValue });
          appliedOk = true;
        }
      }

      if (appliedOk) {
        await safeFetchJson('/api/training/applied-log', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            suggestionId: p.id,
            strategy: p.strategy,
            paramKey: p.paramKey,
            previousValue: p.currentValue,
            appliedValue: p.suggestedValue,
            note: isAr
              ? 'تم تأكيد وتطبيق التعديل يدوياً من صفحة الإعدادات'
              : 'Explicitly confirmed and applied from Settings',
            baselineExpectancyPct: p.beforeOos.expectancyPct,
            baselineWinRatePct: p.beforeOos.winRatePct,
            baselineClosedCount: p.trainSampleCount + p.oosSampleCount,
          }),
        });
        setStatusMsg(
          isAr
            ? `تم تطبيق التعديل المقترح يدوياً: ${p.paramLabelAr} → ${String(p.suggestedValue)}`
            : `Confirmed and applied suggestion: ${p.paramLabelEn} -> ${String(p.suggestedValue)}`
        );
        onClearPendingTrainingProposal?.();
      } else {
        setStatusMsg(
          isAr
            ? 'هذا الاقتراح يتطلب مراجعة يدوية للحقول أدناه قبل الحفظ.'
            : 'Please adjust the corresponding manual fields below to apply this guidance.'
        );
      }
    } finally {
      setApplyingProposal(false);
    }
  };

  const handleCopyText = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(id);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === id ? null : prev));
      }, 1800);
    } catch {
      // Ignore clipboard failures in restricted iframes
    }
  };

  const handleSaveBinanceKeys = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!apiKeyDraft.trim() || !apiSecretDraft.trim()) {
      setKeysFeedback({
        ok: false,
        message: isAr
          ? 'يرجى إدخال كل من API Key و API Secret معاً.'
          : 'Please enter both Binance API Key and Secret.',
      });
      return;
    }
    setSavingKeys(true);
    setKeysFeedback(null);
    try {
      const res = await platformApi.saveBinanceCredentials({
        apiKey: apiKeyDraft.trim(),
        apiSecret: apiSecretDraft.trim(),
        testnet: testnetDraft,
      });

      if (!res.ok || !res.data?.ok) {
        setKeysFeedback({
          ok: false,
          message:
            res.error ||
            res.data?.error ||
            (isAr
              ? 'فشل الاتصال بـ Binance. تحقق من صحة المفاتيح وصلاحيات Spot وإعدادات IP.'
              : 'Failed to verify Binance credentials. Check Spot permissions or IP restrictions.'),
        });
      } else {
        const freeUsdt = res.data?.status?.usdtFreeBalance;
        setKeysFeedback({
          ok: true,
          message: isAr
            ? `تم حفظ واختبار الاتصال بنجاح! الرصيد المتاح: $${
                freeUsdt !== null && freeUsdt !== undefined ? freeUsdt.toFixed(2) : '0.00'
              } USDT.`
            : `Binance credentials verified and saved! Free balance: $${
                freeUsdt !== null && freeUsdt !== undefined ? freeUsdt.toFixed(2) : '0.00'
              } USDT.`,
        });
        setApiKeyDraft('');
        setApiSecretDraft('');
        if (onRefreshBinanceStatus) {
          await onRefreshBinanceStatus(true);
        }
      }
    } catch (err: any) {
      setKeysFeedback({
        ok: false,
        message: err?.message || (isAr ? 'حدث خطأ أثناء الاتصال بالخادم.' : 'Error contacting server.'),
      });
    } finally {
      setSavingKeys(false);
    }
  };

  const handleDeleteBinanceKeys = async () => {
    setDeletingKeys(true);
    setKeysFeedback(null);
    try {
      const res = await platformApi.deleteBinanceCredentials();
      if (res.ok) {
        setKeysFeedback({
          ok: true,
          message: isAr
            ? 'تم حذف مفاتيح Binance من الخادم بأمان والعودة للوضع الافتراضي.'
            : 'Binance credentials removed from server.',
        });
        setConfirmDeleteKeys(false);
        if (onRefreshBinanceStatus) {
          await onRefreshBinanceStatus(true);
        }
      } else {
        setKeysFeedback({
          ok: false,
          message: res.error || (isAr ? 'فشل حذف المفاتيح.' : 'Failed to delete credentials.'),
        });
      }
    } catch (err: any) {
      setKeysFeedback({
        ok: false,
        message: err?.message || 'Error deleting credentials',
      });
    } finally {
      setDeletingKeys(false);
    }
  };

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

  const isLiveMode = paperConfig?.executionMode === 'live_binance';
  const envTemplateSnippet = [
    'BINANCE_API_KEY=your_spot_only_api_key',
    'BINANCE_API_SECRET=your_spot_only_api_secret',
    'BINANCE_USE_TESTNET=false',
  ].join('\n');

  return (
    <div className="settings-integrations-page space-y-5">
      {!readOnly && (
        <ApiKeyManager
          isOpen={showApiKeyModal}
          onClose={() => setShowApiKeyModal(false)}
          lang={lang}
          binanceSpotStatus={binanceSpotStatus}
          onRefreshBinanceStatus={onRefreshBinanceStatus}
        />
      )}
      {!readOnly && (
        <section dir={isAr ? "rtl" : "ltr"} className="settings-integrations-panel rounded-2xl border border-emerald-400/20 bg-[#0A1421]/90 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="grid h-10 w-10 place-items-center rounded-xl border border-emerald-400/25 bg-emerald-400/10 text-emerald-300"><Sliders className="h-5 w-5" /></div>
              <div><h2 className="text-sm font-black text-white">{isAr ? "مركز التكاملات والذكاء الاصطناعي" : "Integrations & AI Settings"}</h2><p className="mt-1 text-xs text-slate-400">{isAr ? "إدارة الخدمات المتصلة من مكان واحد" : "Manage connected services from one place"}</p></div>
            </div>
            <span className="rounded-full border border-emerald-400/20 bg-emerald-400/10 px-2.5 py-1 text-[10px] font-bold text-emerald-200">{isAr ? "إعدادات المسؤول" : "Admin settings"}</span>
          </div>
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
            <div className="min-w-0"><GeminiConnectionPanel lang={lang} /></div>
            <button type="button" onClick={() => setShowTelegramSettings((value) => !value)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-sky-400/25 bg-sky-400/[0.08] px-4 py-3 text-xs font-bold text-sky-200 transition-all hover:border-sky-300/50 hover:bg-sky-400/15"><MessageSquareText className="h-4 w-4" />{isAr ? (showTelegramSettings ? "إخفاء إعدادات Telegram" : "إعدادات Telegram والتنسيق") : (showTelegramSettings ? "Hide Telegram settings" : "Telegram settings & formatting")}</button>
          </div>
          <p className="text-[11px] leading-6 text-slate-400">{isAr ? "حالة Gemini لا تكشف المفاتيح السرية. إعدادات Telegram التفصيلية وقوالب الرسائل محفوظة في مركز التنبيهات الحالي." : "Gemini status never exposes secret keys. Detailed Telegram settings and message templates remain in the existing Alerts center."}</p>
        </section>
      )}
      {!readOnly && showTelegramSettings && (
        <section className="settings-telegram-embedded rounded-2xl border border-sky-400/20 bg-[#081321]/90 p-3 sm:p-4">
          <div className="mb-3 flex items-center gap-2 px-1"><MessageSquareText className="h-4 w-4 text-sky-300" /><h2 className="text-sm font-bold text-white">{isAr ? 'إعدادات Telegram' : 'Telegram settings'}</h2></div>
          <AlertsAndTelegramView settings={settings} diagnostics={diagnostics} alerts={alerts} signalHistory={signalHistory} availableSymbols={availableSymbols} lang={lang} onUpdateSettings={onUpdateSettings} onResetSettings={onResetSettings} onRefreshAlerts={onRefreshAlerts} onClearAlerts={onClearAlerts} soundEnabled={soundEnabled} onToggleSound={onToggleSound} readOnly={readOnly} />
        </section>
      )}
      {!readOnly && pendingTrainingProposal && (
        <section
          dir={isAr ? 'rtl' : 'ltr'}
          className="bg-[#0B1220] border border-[#F0B90B]/60 rounded-xl p-4 space-y-3"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="text-xs font-bold text-[#F0B90B]">
                {isAr
                  ? 'مقترح من قسم تدريب الاستراتيجيات (بانتظار تأكيدك اليدوي)'
                  : 'Proposal from Strategy Training (Awaiting Your Explicit Confirmation)'}
              </div>
              <div className="text-sm font-bold text-white">
                {isAr ? pendingTrainingProposal.titleAr : pendingTrainingProposal.titleEn}
              </div>
              <p className="text-xs text-slate-300">
                {isAr
                  ? pendingTrainingProposal.descriptionAr
                  : pendingTrainingProposal.descriptionEn}
              </p>
              <div className="text-[11px] font-mono tabular-nums text-slate-400">
                {pendingTrainingProposal.paramKey}: {String(pendingTrainingProposal.currentValue)} →{' '}
                <span className="text-emerald-400 font-bold">
                  {String(pendingTrainingProposal.suggestedValue)}
                </span>{' '}
                · OOS Exp: {pendingTrainingProposal.beforeOos.expectancyPct}% →{' '}
                {pendingTrainingProposal.afterOos.expectancyPct}%
              </div>
            </div>
            <div className="flex items-center gap-2">
              {typeof pendingTrainingProposal.suggestedValue !== 'string' && (
                <button
                  type="button"
                  disabled={applyingProposal}
                  onClick={() => void handleConfirmPendingProposal()}
                  className="px-3.5 py-2 rounded-lg bg-[#F0B90B] hover:bg-[#D9A709] text-[#060A13] text-xs font-bold disabled:opacity-50"
                >
                  {applyingProposal
                    ? isAr
                      ? 'جارٍ الحفظ...'
                      : 'Applying...'
                    : isAr
                      ? 'تأكيد وتطبيق التعديل الآن'
                      : 'Confirm & Apply Now'}
                </button>
              )}
              <button
                type="button"
                onClick={() => onClearPendingTrainingProposal?.()}
                className="px-3 py-2 rounded-lg bg-[#10192D] border border-[#1E2D47] text-xs text-slate-300 hover:text-white"
              >
                {isAr ? 'إلغاء' : 'Dismiss'}
              </button>
            </div>
          </div>
        </section>
      )}
      {/* 1. Unified Spot Execution Center: Real vs Paper Switcher, Risk Guard & Zero-GitHub Secrets Vault (Admin Only) */}
      {!readOnly && (
      <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl overflow-hidden">
        {/* Top Mode & Balance Header */}
        <div className="p-5 border-b border-[#182436] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div
              className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
                isLiveMode
                  ? 'bg-amber-500/10 border-amber-500/40 text-amber-400'
                  : 'bg-[#10B981]/10 border-[#10B981]/40 text-[#10B981]'
              }`}
            >
              {isLiveMode ? <Zap className="w-4 h-4" /> : <ShieldCheck className="w-4 h-4" />}
            </div>
            <div>
              <h2 className="text-base font-bold text-white">
                {isAr
                  ? 'وضع التنفيذ الفوري (الافتراضي / الحقيقي) وخزنة أسرار الخادم'
                  : 'Spot Execution Mode (Paper / Live) & Server Secrets Vault'}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {isAr
                  ? 'بدّل مباشرة بين المحاكاة الافتراضية والتنفيذ الحقيقي بأوامر Market، واضبط حدود المخاطرة دون رفع أي مفاتيح إلى GitHub أو المتصفح.'
                  : 'Switch cleanly between Paper simulation and Live Binance Spot MARKET orders while keeping keys out of GitHub and browser inputs.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowApiKeyModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] text-xs font-semibold text-emerald-300 border border-emerald-500/30 whitespace-nowrap shrink-0"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{isAr ? 'دليل أمان مفاتيح API' : 'API Key Safety Guide'}</span>
            </button>

            {onRefreshBinanceStatus && (
              <button
                type="button"
                disabled={refreshingSpot}
                onClick={async () => {
                  setRefreshingSpot(true);
                  setSpotFeedback(null);
                  try {
                    await onRefreshBinanceStatus(true);
                  } finally {
                    setRefreshingSpot(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] text-xs font-medium text-white border border-[#283B5E] whitespace-nowrap disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshingSpot ? 'animate-spin' : ''}`} />
                <span>{isAr ? 'فحص المفاتيح والرصيد' : 'Verify Secrets & Balance'}</span>
              </button>
            )}
          </div>
        </div>

        <div className="p-5 space-y-5">
          {/* Interactive Mode Switcher Cards: Virtual Paper vs Real Binance Spot */}
          {paperConfig && onUpdatePaperConfig && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <button
                type="button"
                disabled={savingExecution}
                onClick={async () => {
                  setSavingExecution(true);
                  setSpotFeedback(null);
                  try {
                    const res = await onUpdatePaperConfig({ executionMode: 'paper' });
                    if (res && !res.ok && res.error) {
                      setSpotFeedback({ ok: false, text: res.error });
                    } else {
                      setSpotFeedback({
                        ok: true,
                        text: isAr
                          ? 'تم التبديل إلى الوضع الافتراضي (Paper Spot) بنجاح.'
                          : 'Switched to Paper Spot Simulation.',
                      });
                    }
                  } finally {
                    setSavingExecution(false);
                  }
                }}
                className={`text-start p-4 rounded-xl border transition-colors flex flex-col justify-between gap-2 ${
                  !isLiveMode
                    ? 'bg-[#0E1E1D] border-[#10B981]/60'
                    : 'bg-[#060A13] border-[#1E2D47] hover:border-[#2C4166]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-white">
                    {isAr ? 'الوضع الافتراضي (محاكاة Paper)' : 'Virtual Mode (Paper Spot)'}
                  </span>
                  <span
                    className={`text-[11px] font-mono px-2 py-0.5 rounded border ${
                      !isLiveMode
                        ? 'bg-[#10B981]/15 border-[#10B981]/40 text-[#10B981]'
                        : 'bg-[#0B1220] border-[#1E2D47] text-slate-400'
                    }`}
                  >
                    {!isLiveMode ? (isAr ? 'نشط الآن' : 'ACTIVE') : isAr ? 'اختيار' : 'SELECT'}
                  </span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {isAr
                    ? 'اختبار أقوى صفقة Spot بأسعار السوق الحية ورصيد افتراضي دون أي مخاطرة برأس المال.'
                    : 'Simulates the strongest Spot setup against live tickers with zero real capital at risk.'}
                </p>
              </button>

              <button
                type="button"
                disabled={savingExecution}
                onClick={async () => {
                  setSavingExecution(true);
                  setSpotFeedback(null);
                  try {
                    const res = await onUpdatePaperConfig({ executionMode: 'live_binance' });
                    if (res && !res.ok && res.error) {
                      setSpotFeedback({ ok: false, text: res.error });
                    } else {
                      setSpotFeedback({
                        ok: true,
                        text: isAr
                          ? 'تم تفعيل التداول الحقيقي بأوامر Market عبر Binance Spot.'
                          : 'Activated Live Binance Spot Market Execution.',
                      });
                    }
                  } finally {
                    setSavingExecution(false);
                  }
                }}
                className={`text-start p-4 rounded-xl border transition-colors flex flex-col justify-between gap-2 ${
                  isLiveMode
                    ? 'bg-[#1F170B] border-amber-400/70'
                    : 'bg-[#060A13] border-[#1E2D47] hover:border-[#2C4166]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-white">
                    {isAr ? 'التداول الحقيقي (Binance Spot Market)' : 'Live Mode (Binance Spot Market)'}
                  </span>
                  <span
                    className={`text-[11px] font-mono px-2 py-0.5 rounded border ${
                      isLiveMode
                        ? 'bg-amber-500/15 border-amber-400/50 text-amber-300'
                        : 'bg-[#0B1220] border-[#1E2D47] text-slate-400'
                    }`}
                  >
                    {isLiveMode ? (isAr ? 'نشط الآن' : 'ACTIVE') : isAr ? 'تفعيل' : 'ENABLE'}
                  </span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {isAr
                    ? 'شراء وبيع فوري (Spot Only) بأوامر Market مع تأكيد التنفيذ من Binance وتطبيق حد الخسارة اليومي.'
                    : 'Real Binance Spot MARKET buy/sell execution with fill verification and daily loss protection.'}
                </p>
              </button>
            </div>
          )}

          {/* Inline Execution & Risk Limits Controls (Same Page) */}
          {paperConfig && onUpdatePaperConfig && (
            <div className="bg-[#060A13] border border-[#1E2D47] rounded-xl p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-white">
                    {isAr
                      ? 'إعدادات التنفيذ وحدود المخاطرة المباشرة'
                      : 'Spot Execution Sizing & Safety Guardrails'}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {isAr
                      ? 'تُطبّق هذه الحدود على المحفظة الفورية في كلا الوضعين الافتراضي والحقيقي.'
                      : 'Applied immediately across both Paper and Live Binance Spot execution.'}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={savingExecution}
                  onClick={async () => {
                    setSavingExecution(true);
                    setSpotFeedback(null);
                    try {
                      const nextAuto = !paperConfig.autoTradingEnabled;
                      const res = await onUpdatePaperConfig({ autoTradingEnabled: nextAuto });
                      if (res && !res.ok && res.error) {
                        setSpotFeedback({ ok: false, text: res.error });
                      } else {
                        setSpotFeedback({
                          ok: true,
                          text: nextAuto
                            ? isAr
                              ? 'تم تشغيل التداول الآلي لأقوى صفقة Spot.'
                              : 'Auto Spot trading enabled.'
                            : isAr
                              ? 'تم إيقاف التداول الآلي مؤقتاً.'
                              : 'Auto Spot trading paused.',
                        });
                      }
                    } finally {
                      setSavingExecution(false);
                    }
                  }}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border text-xs font-bold whitespace-nowrap ${
                    paperConfig.autoTradingEnabled
                      ? 'bg-[#10B981]/15 border-[#10B981]/50 text-[#10B981]'
                      : 'bg-[#0B1220] border-[#283B5E] text-slate-300'
                  }`}
                >
                  {paperConfig.autoTradingEnabled ? (
                    <>
                      <Pause className="w-3.5 h-3.5" />
                      <span>{isAr ? 'التداول الآلي: مفعّل' : 'Auto Trading: ON'}</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      <span>{isAr ? 'التداول الآلي: متوقف' : 'Auto Trading: OFF'}</span>
                    </>
                  )}
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs items-end">
                <div>
                  <label className="block text-slate-400 mb-1">
                    {isAr ? 'حجم الصفقة (USDT)' : 'Order Size (USDT)'}
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={50000}
                    step={5}
                    value={sizeUsdDraft}
                    onChange={(e) => setSizeUsdDraft(Number(e.target.value))}
                    className="w-full bg-[#0B1220] border border-[#1E2D47] rounded-lg px-2.5 py-2 text-white font-mono tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">
                    {isAr ? 'أقصى أمر حقيقي ($)' : 'Max Live Order ($)'}
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={10000}
                    step={10}
                    value={maxSingleOrderDraft}
                    onChange={(e) => setMaxSingleOrderDraft(Number(e.target.value))}
                    className="w-full bg-[#0B1220] border border-[#1E2D47] rounded-lg px-2.5 py-2 text-white font-mono tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">
                    {isAr ? 'حد الخسارة اليومي ($)' : 'Daily Loss Limit ($)'}
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={10000}
                    step={5}
                    value={dailyLossDraft}
                    onChange={(e) => setDailyLossDraft(Number(e.target.value))}
                    className="w-full bg-[#0B1220] border border-[#1E2D47] rounded-lg px-2.5 py-2 text-white font-mono tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">
                    {isAr ? 'هدف الربح (%)' : 'Take Profit (%)'}
                  </label>
                  <input
                    type="number"
                    min={0.5}
                    max={50}
                    step={0.1}
                    value={targetPctDraft}
                    onChange={(e) => setTargetPctDraft(Number(e.target.value))}
                    className="w-full bg-[#0B1220] border border-[#1E2D47] rounded-lg px-2.5 py-2 text-[#10B981] font-mono tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">
                    {isAr ? 'وقف الخسارة (%)' : 'Stop Loss (%)'}
                  </label>
                  <input
                    type="number"
                    min={0.3}
                    max={25}
                    step={0.1}
                    value={stopPctDraft}
                    onChange={(e) => setStopPctDraft(Number(e.target.value))}
                    className="w-full bg-[#0B1220] border border-[#1E2D47] rounded-lg px-2.5 py-2 text-[#EF4444] font-mono tabular-nums"
                  />
                </div>

                <div>
                  <button
                    type="button"
                    disabled={savingExecution}
                    onClick={async () => {
                      setSavingExecution(true);
                      setSpotFeedback(null);
                      try {
                        const res = await onUpdatePaperConfig({
                          positionSizeUsd: Math.max(10, Number(sizeUsdDraft) || 100),
                          maxSingleOrderUsd: Math.max(10, Number(maxSingleOrderDraft) || 250),
                          dailyLossLimitUsd: Math.max(5, Number(dailyLossDraft) || 50),
                          targetProfitPct: Math.max(0.5, Number(targetPctDraft) || 2),
                          stopLossPct: Math.max(0.3, Number(stopPctDraft) || 1.5),
                        });
                        if (res && !res.ok && res.error) {
                          setSpotFeedback({ ok: false, text: res.error });
                        } else {
                          setSpotFeedback({
                            ok: true,
                            text: isAr
                              ? 'تم حفظ إعدادات التداول وحدود المخاطرة.'
                              : 'Execution and risk limits saved.',
                          });
                        }
                      } finally {
                        setSavingExecution(false);
                      }
                    }}
                    className="w-full py-2 px-3 rounded-lg bg-[#F0B90B] hover:bg-[#D9A709] text-[#060A13] font-bold text-xs whitespace-nowrap disabled:opacity-60"
                  >
                    {isAr ? 'حفظ حدود التنفيذ' : 'Save Risk Limits'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Interactive Server Secrets Vault + Direct In-App Form & Status Guide */}
          <div className="bg-[#060A13] border border-[#1E2D47] rounded-xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Lock className="w-4 h-4 text-[#F0B90B] mt-0.5 shrink-0" />
                <div>
                  <div className="text-xs font-bold text-white flex items-center gap-2">
                    <span>
                      {isAr
                        ? 'خزنة مفاتيح Binance والتداول المباشر (حماية تامة من التسريب على GitHub)'
                        : 'Binance Keys Vault & Live Execution (Zero GitHub Exposure)'}
                    </span>
                    {binanceSpotStatus?.configured && (
                      <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                        {binanceSpotStatus.source === 'custom'
                          ? isAr
                            ? 'خزنة الخادم المشفرة'
                            : 'Server Vault'
                          : isAr
                            ? 'متغيرات البيئة بالخادم'
                            : 'Env Secret'}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {isAr
                      ? 'يمكنك حفظ مفاتيحك مباشرة بالخادم هنا أو عبر متغيرات البيئة. يتم تشفيرها واستبعادها تلقائياً من Git (.gitignore).'
                      : 'Save credentials directly to local server storage or via environment secrets. Excluded from GitHub by .gitignore.'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowApiKeyModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] border border-emerald-500/30 text-[11px] font-semibold text-emerald-300 whitespace-nowrap"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{isAr ? 'دليل الصلاحيات والأمان' : 'Permissions & Safety Guide'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleCopyText('env-template', envTemplateSnippet)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] border border-[#283B5E] text-[11px] font-medium text-slate-200 whitespace-nowrap"
                >
                  {copiedKey === 'env-template' ? (
                    <Check className="w-3.5 h-3.5 text-[#10B981]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {copiedKey === 'env-template'
                      ? isAr
                        ? 'تم نسخ القالب'
                        : 'Template Copied'
                      : isAr
                        ? 'قالب .env'
                        : 'Copy .env Keys'}
                  </span>
                </button>
              </div>
            </div>

            {/* Live Key Status Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-3 border border-[#1B2942] rounded-lg bg-[#0B1220] divide-y sm:divide-y-0 sm:divide-x divide-[#1B2942] rtl:sm:divide-x-reverse text-xs">
              <div className="p-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-slate-400">BINANCE_API_KEY</span>
                  <button
                    type="button"
                    onClick={() => handleCopyText('k1', 'BINANCE_API_KEY')}
                    className="text-slate-500 hover:text-white"
                    title={isAr ? 'نسخ الاسم' : 'Copy key name'}
                  >
                    {copiedKey === 'k1' ? (
                      <Check className="w-3 h-3 text-[#10B981]" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                  </button>
                </div>
                <div
                  className={`font-semibold ${
                    binanceSpotStatus?.configured ? 'text-[#10B981]' : 'text-amber-300'
                  }`}
                >
                  {binanceSpotStatus?.configured
                    ? isAr
                      ? `محفوظ بالخادم (${binanceSpotStatus.maskedKey})`
                      : `Secured (${binanceSpotStatus.maskedKey})`
                    : isAr
                      ? 'غير مضاف حتى الآن'
                      : 'Not configured'}
                </div>
              </div>

              <div className="p-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-slate-400">BINANCE_API_SECRET</span>
                  <button
                    type="button"
                    onClick={() => handleCopyText('k2', 'BINANCE_API_SECRET')}
                    className="text-slate-500 hover:text-white"
                    title={isAr ? 'نسخ الاسم' : 'Copy key name'}
                  >
                    {copiedKey === 'k2' ? (
                      <Check className="w-3 h-3 text-[#10B981]" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                  </button>
                </div>
                <div
                  className={`font-semibold ${
                    binanceSpotStatus?.configured ? 'text-[#10B981]' : 'text-amber-300'
                  }`}
                >
                  {binanceSpotStatus?.configured
                    ? isAr
                      ? 'توقيع HMAC بالخادم فقط'
                      : 'Server-Only HMAC Signing'
                    : isAr
                      ? 'غير مضاف حتى الآن'
                      : 'Not configured'}
                </div>
              </div>

              <div className="p-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-slate-400">BINANCE_USE_TESTNET</span>
                  <button
                    type="button"
                    onClick={() => handleCopyText('k3', 'BINANCE_USE_TESTNET')}
                    className="text-slate-500 hover:text-white"
                    title={isAr ? 'نسخ الاسم' : 'Copy key name'}
                  >
                    {copiedKey === 'k3' ? (
                      <Check className="w-3 h-3 text-[#10B981]" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                  </button>
                </div>
                <div className="font-mono font-semibold text-sky-300">
                  {binanceSpotStatus?.testnet
                    ? isAr
                      ? 'true · شبكة Testnet التجريبية'
                      : 'true · Binance Testnet'
                    : isAr
                      ? 'false · الحساب الحقيقي Mainnet'
                      : 'false · Binance Mainnet'}
                </div>
              </div>
            </div>

            {/* Direct Interactive In-App Key Input Form */}
            <form
              onSubmit={handleSaveBinanceKeys}
              className="p-4 rounded-xl bg-[#0B1321] border border-[#1E2E4A] space-y-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Zap className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-xs font-bold text-white">
                    {binanceSpotStatus?.configured
                      ? isAr
                        ? 'تحديث بيانات مفاتيح Binance مباشرة'
                        : 'Update Binance Credentials Directly'
                      : isAr
                        ? 'إدخال مفاتيح Binance وتفعيل التداول الحقيقي فورياً'
                        : 'Enter Binance Keys & Activate Live Spot Now'}
                  </span>
                </div>

                {binanceSpotStatus?.configured && (
                  <div>
                    {!confirmDeleteKeys ? (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteKeys(true)}
                        className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>{isAr ? 'حذف المفاتيح من الخادم' : 'Remove Keys'}</span>
                      </button>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] text-rose-300 font-semibold">
                          {isAr ? 'تأكيد الحذف؟' : 'Confirm?'}
                        </span>
                        <button
                          type="button"
                          disabled={deletingKeys}
                          onClick={handleDeleteBinanceKeys}
                          className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
                        >
                          {isAr ? 'نعم، احذف' : 'Delete'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteKeys(false)}
                          className="px-2 py-0.5 rounded bg-[#162238] text-slate-300 text-xs"
                        >
                          {isAr ? 'إلغاء' : 'Cancel'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">
                    {isAr ? 'Binance API Key (المفتاح العام)' : 'Binance API Key'}
                  </label>
                  <input
                    type="text"
                    value={apiKeyDraft}
                    onChange={(e) => setApiKeyDraft(e.target.value)}
                    placeholder={
                      binanceSpotStatus?.configured
                        ? `${binanceSpotStatus.maskedKey} (${isAr ? 'أدخل جديد للتحديث' : 'Enter new to replace'})`
                        : 'vm3920xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx'
                    }
                    className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-2 text-white font-mono text-xs placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">
                    {isAr ? 'Binance API Secret (المفتاح السري)' : 'Binance API Secret'}
                  </label>
                  <div className="relative">
                    <input
                      type={showApiSecret ? 'text' : 'password'}
                      value={apiSecretDraft}
                      onChange={(e) => setApiSecretDraft(e.target.value)}
                      placeholder={
                        binanceSpotStatus?.configured
                          ? `•••••••••••••••••••••••••••••••• (${isAr ? 'أدخل جديد للتحديث' : 'Enter new'})`
                          : 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx'
                      }
                      className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-2 text-white font-mono text-xs placeholder:text-slate-600 focus:outline-none focus:border-emerald-500 ltr:pr-9 rtl:pl-9"
                    />
                    <button
                      type="button"
                      onClick={() => setShowApiSecret(!showApiSecret)}
                      className="absolute top-1/2 -translate-y-1/2 ltr:right-2.5 rtl:left-2.5 text-slate-400 hover:text-white"
                    >
                      {showApiSecret ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={testnetDraft}
                    onChange={(e) => setTestnetDraft(e.target.checked)}
                    className="rounded border-[#1E2E4A] bg-[#060A13] text-emerald-500 focus:ring-0"
                  />
                  <span className="text-xs text-slate-300">
                    {isAr
                      ? 'استخدام شبكة Binance Testnet التجريبية'
                      : 'Use Binance Spot Testnet (Test only)'}
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={savingKeys}
                  className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#04110E] font-bold text-xs shadow-md shadow-emerald-500/20 transition-colors inline-flex items-center gap-2 disabled:opacity-60"
                >
                  {savingKeys ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>{isAr ? 'جاري التحقق والاتصال...' : 'Testing Live Connection...'}</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>{isAr ? 'حفظ واختبار الاتصال فورياً' : 'Save & Verify Connection'}</span>
                    </>
                  )}
                </button>
              </div>

              {keysFeedback && (
                <div
                  role="status"
                  className={`p-3 rounded-lg border text-xs ${
                    keysFeedback.ok
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                      : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                  }`}
                >
                  {keysFeedback.message}
                </div>
              )}
            </form>

            {/* Guides for hosting & cloud secrets */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-[#0B1220] border border-[#1B2942] space-y-1">
                <div className="font-semibold text-white">
                  {isAr ? '1. هنا على AI Studio / Cloud Run' : '1. On AI Studio / Cloud Run'}
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {isAr
                    ? 'يمكنك حفظ المفاتيح مباشرة في النموذج أعلاه (تُحفظ في خزانة الخادم)، أو إضافتها في Secrets عبر أيقونة الإعدادات (⚙️).'
                    : 'Save directly via the form above (stored in server vault) or add in Settings (⚙️) → Secrets.'}
                </p>
              </div>

              <div className="p-3 rounded-lg bg-[#0B1220] border border-[#1B2942] space-y-1">
                <div className="font-semibold text-white">
                  {isAr ? '2. مع GitHub أو الاستضافة الخاصة' : '2. With GitHub or Self-Hosting'}
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {isAr
                    ? 'أدخلها في Environment Variables لدى الاستضافة (Render/Railway/VPS) أو في ملف .env.local؛ ملف .gitignore يمنع رفعها تلقائياً.'
                    : 'Set them in your host Environment Variables or local .env.local; .gitignore automatically prevents committing them.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 text-xs pt-1">
              {binanceSpotStatus?.configured ? (
                <div className="flex flex-wrap items-center gap-4">
                  <span
                    className={
                      binanceSpotStatus.canTrade && !binanceSpotStatus.error
                        ? 'text-[#10B981] font-semibold flex items-center gap-1.5'
                        : 'text-amber-300 font-semibold flex items-center gap-1.5'
                    }
                  >
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    <span>
                      {binanceSpotStatus.canTrade && !binanceSpotStatus.error
                        ? isAr
                          ? 'صلاحية التداول الفوري (Spot) جاهزة ومؤكدة مع Binance'
                          : 'Spot Trading Permission Verified with Binance'
                        : binanceSpotStatus.error || (isAr ? 'تحقق من صلاحية Spot' : 'Check Spot Permissions')}
                    </span>
                  </span>
                  {binanceSpotStatus.usdtFreeBalance !== null && (
                    <span className="font-mono tabular-nums text-white font-bold bg-[#0B1321] px-2.5 py-1 rounded-md border border-[#1E2E4A]">
                      USDT Free: ${binanceSpotStatus.usdtFreeBalance.toFixed(2)}
                    </span>
                  )}
                </div>
              ) : (
                <div className="flex items-start gap-2 text-amber-200">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                  <span>
                    {isAr
                      ? 'بمجرد إدخال المفاتيح في النموذج أعلاه والضغط على «حفظ واختبار الاتصال فورياً»، سيظهر رصيد USDT الحر وصلاحية Spot هنا مباشرة.'
                      : 'Enter your keys above and click Save & Verify Connection to inspect your live free USDT balance.'}
                  </span>
                </div>
              )}
            </div>
          </div>

          {spotFeedback && (
            <div
              role="status"
              className={`rounded-lg border px-3 py-2 text-xs ${
                spotFeedback.ok
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
              }`}
            >
              {spotFeedback.text}
            </div>
          )}
        </div>
      </section>
      )}

      {/* 2. Live API & Scheduler Health Diagnostics */}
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

            {!readOnly && (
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
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 border border-[#1E2D47] rounded-lg bg-[#060A13] divide-y md:divide-y-0 md:divide-x divide-[#1E2D47] rtl:md:divide-x-reverse text-xs">
          <div className="p-3.5">
            <div className="text-slate-500">Binance REST</div>
            {!readOnly && (
              <div className="font-mono text-slate-200 mt-1 truncate">
                {diagnostics?.binanceEndpoint || '—'}
              </div>
            )}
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
            <div className="text-slate-500">{readOnly ? (isAr ? 'وضع البث' : 'Feed Mode') : 'Stream & Weight'}</div>
            <div className="font-mono text-slate-200 mt-1">
              {diagnostics?.wsMode || '—'}
            </div>
            {!readOnly && (
              <div className="text-slate-400 mt-1 font-mono tabular-nums">
                {diagnostics?.rateLimitUsedWeight ?? '—'} / 1200
              </div>
            )}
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

        {!readOnly && diagnostics?.lastApiError && (
          <div className="p-3 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#EF4444]">
            {isAr ? 'آخر خطأ API:' : 'Last API Error:'} {diagnostics.lastApiError}
          </div>
        )}
      </section>

      {readOnly ? (
        <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 space-y-5">
          <div>
            <h3 className="text-base font-bold text-white">
              {isAr ? 'مواصفات الماسح والأطر الزمنية النشطة' : 'Active Scanner Configuration & Timeframes'}
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {isAr
                ? 'عرض شفاف لقواعد الفحص الحالية والأطر الزمنية المعتمدة في المنصة.'
                : 'Live read-only summary of current market coverage, cadence, and active timeframes.'}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="bg-[#060A13] border border-[#1E2D47] rounded-lg p-3">
              <div className="text-slate-400">{isAr ? 'نطاق الأزواج' : 'Pairs Covered'}</div>
              <div className="font-mono tabular-nums font-bold text-white mt-1">
                {settings.pairLimit === 0 ? (isAr ? 'كل أزواج USDT' : 'All USDT') : settings.pairLimit}
              </div>
            </div>
            <div className="bg-[#060A13] border border-[#1E2D47] rounded-lg p-3">
              <div className="text-slate-400">{isAr ? 'أدنى سيولة 24س' : 'Min 24h Volume'}</div>
              <div className="font-mono tabular-nums font-bold text-[#10B981] mt-1">
                ${(settings.minQuoteVolume / 1000).toFixed(0)}K+
              </div>
            </div>
            <div className="bg-[#060A13] border border-[#1E2D47] rounded-lg p-3">
              <div className="text-slate-400">{isAr ? 'وتيرة الفحص التلقائي' : 'Auto Scan Cadence'}</div>
              <div className="font-mono tabular-nums font-bold text-[#F0B90B] mt-1">
                {settings.refreshRateSec === 0 ? (isAr ? 'يدوي' : 'Manual') : `${settings.refreshRateSec}s`}
              </div>
            </div>
            <div className="bg-[#060A13] border border-[#1E2D47] rounded-lg p-3">
              <div className="text-slate-400">{isAr ? 'أدنى تقييم للظهور' : 'Min Display Score'}</div>
              <div className="font-mono tabular-nums font-bold text-slate-200 mt-1">
                {settings.minScoreFilter}/100
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-[#1E2D47]">
            <div className="text-xs font-bold text-slate-200 mb-2.5">
              {isAr ? 'الأطر الزمنية المعتمدة لكل محرك' : 'Active Strategy Timeframes'}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 text-xs">
              {(
                [
                  ['earlyDetection', isAr ? 'الكشف المبكر' : 'Early Detect'],
                  ['earlyConfirm', isAr ? 'تأكيد الكشف' : 'Early Confirm'],
                  ['preBreakout', isAr ? 'قبل الاختراق' : 'Pre-Breakout'],
                  ['momentum', isAr ? 'الزخم' : 'Momentum'],
                  ['scalping', isAr ? 'السكالبينج' : 'Scalping'],
                  ['breakout', isAr ? 'الاختراق' : 'Breakout'],
                  ['mtfPrimary', isAr ? 'MTF رئيسي' : 'MTF Primary'],
                  ['mtfConfirm', isAr ? 'MTF تأكيد' : 'MTF Confirm'],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className="bg-[#060A13] border border-[#1E2D47] rounded-lg px-2.5 py-2">
                  <div className="text-[11px] text-slate-400 truncate">{label}</div>
                  <div className="font-mono font-bold text-white mt-0.5">{settings.timeframes[key]}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-[#1E2D47]">
            <div className="text-xs font-bold text-slate-200 mb-2.5">
              {isAr ? 'الاستراتيجيات المفعّلة في الماسح' : 'Active Scanner Engines'}
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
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
                  ['trendPullbackScalper', 'Trend Pullback Scalper'],
                ] as Array<[StrategyId, string]>
              ).map(([id, label]) => {
                const active = settings.enabledStrategies[id];
                return (
                  <span
                    key={id}
                    className={`px-3 py-1.5 rounded-lg border ${
                      active
                        ? 'bg-[#162238] border-[#10B981]/50 text-white'
                        : 'bg-[#060A13] border-[#1E2D47] text-slate-500'
                    }`}
                  >
                    {label}
                  </span>
                );
              })}
            </div>
          </div>
        </section>
      ) : (
      <>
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
        {/* Independent Standalone Toggle for Trend Pullback Scalper */}
        <div className="p-4 rounded-xl bg-[#060A13] border border-[#1E2D47] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-white">Trend Pullback Scalper</span>
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                    settings.enabledStrategies.trendPullbackScalper
                      ? 'bg-[#10B981]/15 border-[#10B981]/50 text-[#10B981]'
                      : 'bg-[#0B1220] border-[#1E2D47] text-slate-400'
                  }`}
                >
                  {settings.enabledStrategies.trendPullbackScalper
                    ? isAr
                      ? 'مفعّلة'
                      : 'Enabled'
                    : isAr
                      ? 'معطّلة'
                      : 'Disabled'}
                </span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                {isAr
                  ? 'استراتيجية مستقلة للتراجع على 5 دقائق مع اتجاه 15 دقيقة (EMA50 > EMA200 و VWAP) ووقف خسارة إلزامي وتعطيل DCA. تعطيلها يعيد كل شيء للوضع الافتراضي.'
                  : 'Standalone 5m pullback + 15m trend strategy (EMA50 > EMA200 & VWAP) with mandatory stop-loss and DCA disabled. Turning it off reverts cleanly.'}
              </p>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={Boolean(settings.enabledStrategies.trendPullbackScalper)}
              aria-label={isAr ? 'تفعيل أو تعطيل Trend Pullback Scalper' : 'Toggle Trend Pullback Scalper'}
              disabled={saving}
              onClick={async () => {
                const nextEnabled = !settings.enabledStrategies.trendPullbackScalper;
                await savePatch(
                  {
                    enabledStrategies: {
                      ...settings.enabledStrategies,
                      trendPullbackScalper: nextEnabled,
                    },
                  },
                  nextEnabled
                    ? isAr
                      ? 'تم تفعيل استراتيجية Trend Pullback Scalper وإضافتها لقائمة الاستراتيجيات المفعّلة.'
                      : 'Trend Pullback Scalper enabled.'
                    : isAr
                      ? 'تم تعطيل استراتيجية Trend Pullback Scalper والعودة للوضع السابق.'
                      : 'Trend Pullback Scalper disabled.'
                );
                if (!nextEnabled && paperConfig?.trendPullbackScalperEnabled && onUpdatePaperConfig) {
                  await onUpdatePaperConfig({ trendPullbackScalperEnabled: false });
                }
              }}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                settings.enabledStrategies.trendPullbackScalper
                  ? 'bg-[#10B981] border-[#10B981]'
                  : 'bg-[#162238] border-[#283B5E]'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  settings.enabledStrategies.trendPullbackScalper
                    ? 'ltr:translate-x-6 rtl:-translate-x-6'
                    : 'ltr:translate-x-1 rtl:-translate-x-1'
                }`}
              />
            </button>
          </div>

          {paperConfig && onUpdatePaperConfig && (
            <div className="pt-3 border-t border-[#162238] flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="text-slate-300">
                {isAr
                  ? 'تطبيق الاستراتيجية على محرك التداول الآلي (صفقة واحدة · بدون DCA):'
                  : 'Apply to Auto-Trading Engine (1 position · DCA OFF):'}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border border-[#1E2D47] bg-[#0B1220] p-0.5">
                  {([1, 2] as const).map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      disabled={savingExecution}
                      onClick={() => onUpdatePaperConfig({ trendPullbackTargetPct: pct })}
                      className={`px-2.5 py-1 rounded-md font-mono text-[11px] font-bold transition-colors ${
                        (paperConfig.trendPullbackTargetPct ?? 1) === pct
                          ? 'bg-[#F0B90B] text-[#060A13]'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      +{pct}%
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(paperConfig.trendPullbackScalperEnabled)}
                  disabled={savingExecution}
                  onClick={async () => {
                    const nextAuto = !paperConfig.trendPullbackScalperEnabled;
                    setSavingExecution(true);
                    try {
                      if (nextAuto && !settings.enabledStrategies.trendPullbackScalper) {
                        await savePatch({
                          enabledStrategies: {
                            ...settings.enabledStrategies,
                            trendPullbackScalper: true,
                          },
                        });
                      }
                      await onUpdatePaperConfig({
                        trendPullbackScalperEnabled: nextAuto,
                        ...(nextAuto ? { smartDcaEnabled: false, maxOpenPositions: 1 } : {}),
                      });
                    } finally {
                      setSavingExecution(false);
                    }
                  }}
                  className={`px-3 py-1.5 rounded-lg border font-bold text-xs transition-colors ${
                    paperConfig.trendPullbackScalperEnabled
                      ? 'bg-[#10B981]/20 border-[#10B981]/60 text-[#10B981]'
                      : 'bg-[#0B1220] border-[#283B5E] text-slate-300 hover:text-white'
                  }`}
                >
                  {paperConfig.trendPullbackScalperEnabled
                    ? isAr
                      ? 'مطبّقة في التداول الآلي (إلغاء)'
                      : 'Applied to Auto-Trade (Disable)'
                    : isAr
                      ? 'تطبيق على التداول الآلي'
                      : 'Apply to Auto-Trade'}
                </button>
              </div>
            </div>
          )}
        </div>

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
                ['trendPullbackScalper', 'Trend Pullback Scalper'],
              ] as Array<[StrategyId, string]>
            ).map(([id, label]) => {
              const active = Boolean(settings.enabledStrategies[id]);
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
      </>
      )}
    </div>
  );
};
