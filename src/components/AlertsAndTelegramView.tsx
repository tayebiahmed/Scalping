import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Volume2,
  XCircle,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { safeFetchJson } from '../engine/binanceClient.ts';
import type {
  AlertLogEntry,
  ConnectionDiagnostics,
  Language,
  ScannerSettings,
  SignalHistoryEntry,
  StrategyId,
  TelegramMessageFormatSettings,
} from '../engine/types.ts';
import { formatDateTime, formatPrice } from '../utils/format.ts';

interface BotDiscoveryInfo {
  ok: boolean;
  tokenConfigured: boolean;
  botUsername: string | null;
  botName: string | null;
  botUrl: string | null;
  detectedChats: Array<{ chatId: string; label: string; type: string }>;
  error?: string;
}

interface AlertsAndTelegramViewProps {
  settings: ScannerSettings;
  diagnostics: ConnectionDiagnostics | null;
  alerts: AlertLogEntry[];
  signalHistory: SignalHistoryEntry[];
  availableSymbols?: string[];
  lang: Language;
  onUpdateSettings: (patch: Partial<ScannerSettings>) => Promise<void>;
  onRefreshAlerts: () => Promise<void>;
  onClearAlerts: () => Promise<void>;
  soundEnabled?: boolean;
  onToggleSound?: (enabled: boolean) => void;
}

const STRATEGY_LABELS: Array<{ id: StrategyId; ar: string; en: string }> = [
  { id: 'scalpingExplosion', ar: 'سكالبينغ قيد الانفجار', en: 'Exploding Scalps' },
  { id: 'earlyDetection', ar: 'الكشف المبكر المتقدم', en: 'Early Detection' },
  { id: 'preBreakout', ar: 'ما قبل الاختراق', en: 'Pre-Breakout' },
  { id: 'explosion', ar: 'الانفجارات / الارتداد', en: 'Explosion / Rebound' },
  { id: 'momentum', ar: 'الزخم', en: 'Momentum' },
  { id: 'breakout', ar: 'الاختراق', en: 'Breakout' },
  { id: 'scalping', ar: 'السكالبينج', en: 'Scalping' },
];

export const AlertsAndTelegramView: React.FC<AlertsAndTelegramViewProps> = ({
  settings,
  diagnostics,
  alerts,
  signalHistory,
  availableSymbols = [],
  lang,
  onUpdateSettings,
  onRefreshAlerts,
  onClearAlerts,
  soundEnabled = true,
  onToggleSound,
}) => {
  const isAr = lang === 'ar';
  const tg = settings.telegram;

  const [chatId, setChatId] = useState(tg.chatId);
  const [minScore, setMinScore] = useState(tg.minScore);
  const [cooldownMinutes, setCooldownMinutes] = useState(tg.cooldownMinutes);
  const [maxAlertsPerHour, setMaxAlertsPerHour] = useState(tg.maxAlertsPerHour);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [botInfo, setBotInfo] = useState<BotDiscoveryInfo | null>(null);
  const [loadingBotInfo, setLoadingBotInfo] = useState(false);
  const [previewSymbol, setPreviewSymbol] = useState<string>('');
  const [previewNonce, setPreviewNonce] = useState<number>(() => Date.now());
  const [notifPerm, setNotifPerm] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );

  const [search, setSearch] = useState('');
  const [strategyFilter, setStrategyFilter] = useState<string>('all');
  const [deliveryFilter, setDeliveryFilter] = useState<'all' | 'sent' | 'failed'>('all');

  const fetchBotInfo = useCallback(async () => {
    setLoadingBotInfo(true);
    try {
      const res = await safeFetchJson<BotDiscoveryInfo>('/api/telegram/bot-info', undefined, 4000);
      if (res.ok && res.data) {
        setBotInfo(res.data);
      }
    } catch {
      // Ignore transient network errors
    } finally {
      setLoadingBotInfo(false);
    }
  }, []);

  useEffect(() => {
    fetchBotInfo();
  }, [fetchBotInfo]);

  const handleRequestBrowserNotif = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    const perm = await Notification.requestPermission();
    setNotifPerm(perm);
  };

  const handleSelectDetectedChat = async (detectedId: string) => {
    setChatId(detectedId);
    setSaving(true);
    setSaveMsg(null);
    try {
      await onUpdateSettings({
        telegram: {
          ...tg,
          enabled: true,
          chatId: detectedId,
          minScore,
          cooldownMinutes,
          maxAlertsPerHour,
        },
      });
      setSaveMsg(
        isAr
          ? `تم اختيار Chat ID (${detectedId}) وتفعيل تنبيهات Telegram.`
          : `Selected Chat ID (${detectedId}) and enabled Telegram alerts.`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveTelegram = async () => {
    setSaving(true);
    setSaveMsg(null);
    try {
      await onUpdateSettings({
        telegram: {
          ...tg,
          chatId: chatId.trim(),
          minScore,
          cooldownMinutes,
          maxAlertsPerHour,
        },
      });
      setSaveMsg(
        isAr ? 'تم حفظ إعدادات Telegram بأمان على الخادم.' : 'Telegram settings saved securely on server.'
      );
    } catch (err) {
      setSaveMsg(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateFormat = async (patch: Partial<TelegramMessageFormatSettings>) => {
    const existing: TelegramMessageFormatSettings = {
      deliveryMode: tg.format?.deliveryMode || 'photo_and_caption',
      messageLanguage: tg.format?.messageLanguage || 'ar',
      cardTheme: tg.format?.cardTheme || 'obsidian_gold',
      includeEntryExitMatrix: tg.format?.includeEntryExitMatrix ?? true,
      includeIndicators: tg.format?.includeIndicators ?? true,
      includeStrategyConfluence: tg.format?.includeStrategyConfluence ?? true,
      includeRiskAndReasons: tg.format?.includeRiskAndReasons ?? true,
      includeBinanceButton: tg.format?.includeBinanceButton ?? true,
      customHeaderTag: tg.format?.customHeaderTag || '',
      customFooterNote: tg.format?.customFooterNote || '',
      ...(tg.format || {}),
      ...patch,
    };
    await onUpdateSettings({
      telegram: {
        ...tg,
        format: existing,
      },
    });
  };

  const handleTestTelegram = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await safeFetchJson<{ ok: boolean; error?: string }>(
        '/api/telegram/test',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chatId: chatId.trim(),
            symbol: previewSymbol || undefined,
          }),
        },
        8000
      );

      if (res.ok && res.data) {
        setTestResult({
          ok: Boolean(res.data.ok),
          message: res.data.ok
            ? isAr
              ? 'تم إرسال بطاقة الإشارة بالصورة بنجاح إلى Telegram.'
              : 'Signal photo card test delivered successfully via Telegram API.'
            : res.data.error || 'Telegram API rejected request',
        });
        await onRefreshAlerts();
      } else {
        setTestResult({
          ok: false,
          message: isAr
            ? 'يتطلب اختبار الإرسال تشغيل خادم Node.js مع توكن البوت. في النسخ الثابتة (GitHub Pages)، انسخ نص البطاقة مباشرة.'
            : 'Telegram bot testing requires the Node.js backend. On static hosts, use Copy Signal.',
        });
      }
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Network error',
      });
    } finally {
      setTesting(false);
    }
  };

  const filteredAlerts = useMemo(() => {
    const q = search.trim().toUpperCase();
    return alerts.filter((a) => {
      if (q && !a.symbol.includes(q) && !a.alertType.toUpperCase().includes(q)) {
        return false;
      }
      if (strategyFilter !== 'all' && a.strategy !== strategyFilter) {
        return false;
      }
      if (deliveryFilter === 'sent' && !a.telegramSent) return false;
      if (deliveryFilter === 'failed' && a.telegramSent) return false;
      return true;
    });
  }, [alerts, search, strategyFilter, deliveryFilter]);

  const previewUrl = `/api/telegram/preview-card?${
    previewSymbol ? `symbol=${encodeURIComponent(previewSymbol)}&` : ''
  }v=${previewNonce}`;

  return (
    <div className="space-y-5">
      {/* Telegram Status Strip */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4">
          <div className="text-xs text-slate-400">
            {isAr ? 'حالة Token الخادم' : 'Server Token Status'}
          </div>
          <div
            className={`text-sm font-bold mt-1 ${
              diagnostics?.telegramTokenConfigured
                ? 'text-[#10B981]'
                : 'text-[#F0B90B]'
            }`}
          >
            {diagnostics?.telegramTokenConfigured
              ? isAr
                ? 'مُعدّ في البيئة الآمنة'
                : 'Configured in Server Env'
              : isAr
                ? 'غير مُعدّ (TELEGRAM_BOT_TOKEN)'
                : 'Not Set (TELEGRAM_BOT_TOKEN)'}
          </div>
        </div>

        <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4">
          <div className="text-xs text-slate-400">
            {isAr ? 'حالة الإشعارات' : 'Alerts Delivery'}
          </div>
          <div
            className={`text-sm font-bold mt-1 ${
              tg.enabled ? 'text-[#10B981]' : 'text-slate-400'
            }`}
          >
            {tg.enabled
              ? isAr
                ? 'مفعّلة'
                : 'Enabled'
              : isAr
                ? 'متوقفة'
                : 'Paused'}
          </div>
        </div>

        <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4">
          <div className="text-xs text-slate-400">
            {isAr ? 'تنبيهات اليوم المرسلة' : "Today's Sent Alerts"}
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-white mt-1">
            {diagnostics?.telegramTodayCount ?? 0}
          </div>
        </div>

        <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4">
          <div className="text-xs text-slate-400">
            {isAr ? 'آخر رسالة ناجحة' : 'Last Successful Send'}
          </div>
          <div className="text-xs font-mono text-slate-200 mt-1.5">
            {formatDateTime(diagnostics?.telegramLastSuccessAt || null, lang)}
          </div>
        </div>

        <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4">
          <div className="text-xs text-slate-400">
            {isAr ? 'المعلق / آخر خطأ' : 'Pending / Last Error'}
          </div>
          <div className="text-xs text-slate-300 mt-1 truncate">
            {diagnostics?.telegramLastError ||
              `${isAr ? 'معلق:' : 'Queue:'} ${diagnostics?.telegramPendingQueue ?? 0}`}
          </div>
        </div>
      </div>

      {/* Live Visual Telegram PNG Card Preview */}
      <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-white">
              {isAr
                ? 'معاينة حية لبطاقة Telegram الاحترافية (PNG Chart Card)'
                : 'Live Telegram Visual Signal Card Preview (PNG Chart Card)'}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {isAr
                ? 'يُرسل هذا القالب بالصورة مع الشارت والشموع ومستويات Entry / SL / TP1-3 وتوافق 8 استراتيجيات مع أزرار الفتح المباشر.'
                : 'Delivered automatically as an HD candlestick PNG card with ATR levels, order-flow telemetry, 8-engine confluence bars, and instant Binance Spot button.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {availableSymbols.length > 0 && (
              <select
                value={previewSymbol}
                onChange={(e) => {
                  setPreviewSymbol(e.target.value);
                  setPreviewNonce(Date.now());
                }}
                className="bg-[#060A13] border border-[#1B2942] rounded-lg px-2.5 py-1.5 text-white font-mono"
              >
                <option value="">
                  {isAr ? 'أقوى إشارة حالية' : 'Top Live Signal'}
                </option>
                {availableSymbols.slice(0, 30).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => setPreviewNonce(Date.now())}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] text-slate-200 border border-[#283B5E]"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isAr ? 'تحديث الصورة' : 'Refresh Preview'}</span>
            </button>
          </div>
        </div>
        <div className="rounded-lg overflow-hidden border border-[#1B2942] bg-[#060A13]">
          <img
            src={previewUrl}
            alt="Telegram Signal Card Preview"
            className="w-full h-auto block"
          />
        </div>
      </div>

      {/* Actionable Diagnostic Banner if Telegram fails (e.g. chat not found) + In-App Alert Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-white">
              <AlertTriangle className="w-4 h-4 text-[#F0B90B]" />
              <span>
                {isAr
                  ? 'تشخيص البوت واكتشاف Chat ID التلقائي'
                  : 'Bot Verification & Automatic Chat ID Discovery'}
              </span>
            </div>
            <button
              type="button"
              onClick={fetchBotInfo}
              disabled={loadingBotInfo}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#162238] hover:bg-[#1E2E4A] text-slate-200 border border-[#283B5E]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingBotInfo ? 'animate-spin' : ''}`} />
              <span>{isAr ? 'فحص البوت والمحادثات' : 'Scan Bot & Chats'}</span>
            </button>
          </div>

          {botInfo?.ok && botInfo.botUsername ? (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-2">
              <div className="text-slate-300">
                {isAr ? 'البوت المرتبط:' : 'Connected Bot:'}{' '}
                <span className="font-mono font-bold text-[#F0B90B]">
                  @{botInfo.botUsername}
                </span>
              </div>
              {botInfo.botUrl && (
                <a
                  href={botInfo.botUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/40 font-semibold hover:bg-[#10B981]/25"
                >
                  <span>
                    {isAr ? 'افتح البوت واضغط Start (/start)' : 'Open Bot & Tap /start'}
                  </span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          ) : botInfo?.error ? (
            <div className="text-[#EF4444] bg-[#EF4444]/10 border border-[#EF4444]/30 rounded-lg px-3 py-2">
              {botInfo.error}
            </div>
          ) : null}

          {(diagnostics?.telegramLastError?.toLowerCase().includes('chat not found') ||
            testResult?.message?.toLowerCase().includes('chat not found')) && (
            <div className="bg-[#F0B90B]/10 border border-[#F0B90B]/40 rounded-lg p-3 text-[#FDE68A] leading-relaxed">
              {isAr
                ? `سبب عدم وصول الرسائل: خطأ "chat not found" يعني أن البوت ${botInfo?.botUsername ? `@${botInfo.botUsername}` : ''} لم يسبق لك فتحه والضغط على زر Start (/start) منه، أو أن Chat ID يخص بوتاً أو حساباً آخر. افتح رابط البوت أعلاه واضغط /start ثم اضغط "فحص البوت والمحادثات".`
                : `Why alerts aren't arriving: "chat not found" means you haven't opened ${botInfo?.botUsername ? `@${botInfo.botUsername}` : 'this bot'} and tapped /start yet, or the Chat ID belongs to a different bot/account. Open the bot link above, send /start, then click "Scan Bot & Chats".`}
            </div>
          )}

          {botInfo?.detectedChats && botInfo.detectedChats.length > 0 ? (
            <div className="space-y-1.5">
              <div className="text-slate-400">
                {isAr
                  ? 'المحادثات المكتشفة لهذا البوت (اضغط لاختيار المعرف تلقائياً):'
                  : 'Detected chats for this bot (click to apply automatically):'}
              </div>
              <div className="flex flex-wrap gap-2">
                {botInfo.detectedChats.map((c) => (
                  <button
                    key={c.chatId}
                    type="button"
                    onClick={() => handleSelectDetectedChat(c.chatId)}
                    className={`px-3 py-1.5 rounded-lg border font-mono text-xs transition-colors ${
                      chatId.trim() === c.chatId
                        ? 'bg-[#10B981]/15 border-[#10B981] text-[#10B981]'
                        : 'bg-[#060A13] border-[#283B5E] text-white hover:border-[#F0B90B]'
                    }`}
                  >
                    {c.label} · {c.chatId}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="text-slate-400">
              {isAr
                ? 'لم يرصد البوت أي رسائل /start حديثة بعد — أرسل /start للبوت في تيليجرام ثم اضغط "فحص البوت والمحادثات" ليظهر معرفك هنا تلقائياً.'
                : 'No recent /start messages detected yet — send /start to the bot on Telegram then click "Scan Bot & Chats" to auto-detect your Chat ID.'}
            </div>
          )}
        </div>

        {/* In-App + Browser Notifications Control */}
        <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-3 text-xs">
          <div className="flex items-center gap-2 font-bold text-white">
            <Volume2 className="w-4 h-4 text-[#3B82F6]" />
            <span>
              {isAr ? 'إشعارات المتصفح والصوت الفورية' : 'In-App & Browser Notifications'}
            </span>
          </div>
          <p className="text-slate-400 leading-relaxed">
            {isAr
              ? 'تصلك التنبيهات مباشرة داخل التطبيق مع صوت تنبيه وإشعارات المتصفح فور رصد بداية انفجار أو إشارة قوية، حتى أثناء إعداد Telegram.'
              : 'Receive instant in-app alert banners, subtle audio chime, and desktop notifications whenever signals fire.'}
          </p>
          <div className="space-y-2 pt-1">
            {onToggleSound && (
              <label className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#060A13] border border-[#1E2D47] cursor-pointer">
                <span className="text-slate-200">
                  {isAr ? 'صوت التنبيه الفوري' : 'Alert Audio Chime'}
                </span>
                <input
                  type="checkbox"
                  checked={soundEnabled}
                  onChange={(e) => onToggleSound(e.target.checked)}
                  className="accent-[#F0B90B]"
                />
              </label>
            )}
            <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#060A13] border border-[#1E2D47]">
              <span className="text-slate-300">
                {isAr ? 'إشعارات المتصفح:' : 'Browser Push:'}{' '}
                <strong
                  className={
                    notifPerm === 'granted'
                      ? 'text-[#10B981]'
                      : notifPerm === 'denied'
                        ? 'text-[#EF4444]'
                        : 'text-[#F0B90B]'
                  }
                >
                  {notifPerm === 'granted'
                    ? isAr
                      ? 'مفعّلة'
                      : 'Granted'
                    : notifPerm === 'denied'
                      ? isAr
                        ? 'مرفوضة'
                        : 'Blocked'
                      : isAr
                        ? 'غير مفعّلة'
                        : 'Not Enabled'}
                </strong>
              </span>
              {notifPerm !== 'granted' && notifPerm !== 'unsupported' && (
                <button
                  type="button"
                  onClick={handleRequestBrowserNotif}
                  className="px-2.5 py-1 rounded bg-[#3B82F6] text-white font-semibold hover:bg-[#2563EB]"
                >
                  {isAr ? 'تفعيل' : 'Allow'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Secure Telegram Configuration + Setup Guide */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white">
                {isAr
                  ? 'إعدادات تكامل Telegram الآمنة'
                  : 'Secure Telegram Integration Control'}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {isAr
                  ? 'يُخزّن Bot Token حصراً في متغيرات البيئة على الخادم (TELEGRAM_BOT_TOKEN) ولا يظهر أو يُحفظ في المتصفح مطلقاً.'
                  : 'Bot Token is strictly held in server-side environment variables (TELEGRAM_BOT_TOKEN) and is never exposed to the browser.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  telegram: { ...tg, enabled: !tg.enabled },
                })
              }
              className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
                tg.enabled
                  ? 'bg-[#EF4444]/15 text-[#EF4444] border border-[#EF4444]/40'
                  : 'bg-[#10B981] text-[#060A13]'
              }`}
            >
              {tg.enabled
                ? isAr
                  ? 'إيقاف التنبيهات مؤقتاً'
                  : 'Pause Telegram Alerts'
                : isAr
                  ? 'تفعيل التنبيهات'
                  : 'Enable Telegram Alerts'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="sm:col-span-2">
              <label className="block text-slate-400 mb-1">
                {isAr ? 'معرّف المحادثة (Chat ID)' : 'Authorized Chat ID'}
              </label>
              <input
                type="text"
                value={chatId}
                onChange={(e) => setChatId(e.target.value)}
                placeholder="e.g. 123456789 or -1001234567890"
                className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-2 text-white font-mono"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1">
                {isAr ? 'الحد الأدنى للدرجة' : 'Min Score'}
              </label>
              <input
                type="number"
                min={40}
                max={99}
                value={minScore}
                onChange={(e) => setMinScore(Number(e.target.value))}
                className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-2 text-white font-mono"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1">
                {isAr ? 'فترة التهدئة (دقيقة)' : 'Cooldown (min)'}
              </label>
              <input
                type="number"
                min={1}
                max={1440}
                value={cooldownMinutes}
                onChange={(e) => setCooldownMinutes(Number(e.target.value))}
                className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-2 text-white font-mono"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1">
                {isAr ? 'الحد الأقصى/ساعة' : 'Max Alerts / Hour'}
              </label>
              <input
                type="number"
                min={1}
                max={100}
                value={maxAlertsPerHour}
                onChange={(e) => setMaxAlertsPerHour(Number(e.target.value))}
                className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-2 text-white font-mono"
              />
            </div>
          </div>

          {/* High-Reliability Gate + Event Trigger Checkboxes */}
          <div className="space-y-3 pt-1">
            <label className="flex items-start gap-2.5 p-3 rounded-lg bg-[#060A13] border border-[#10B981]/40 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={tg.highReliabilityOnly !== false}
                onChange={(e) =>
                  onUpdateSettings({
                    telegram: { ...tg, highReliabilityOnly: e.target.checked },
                  })
                }
                className="accent-[#10B981] mt-0.5"
              />
              <div>
                <div className="font-bold text-[#10B981]">
                  {isAr
                    ? 'إرسال الصفقات الأكثر موثوقية واعتمادية فقط (فلتر الدقة العالية)'
                    : 'Send High-Reliability Dependable Setups Only (Verified Gate)'}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {isAr
                    ? 'يستبعد تلقائياً الإشارات عالية المخاطر، الاختراقات الفاشلة، المطاردة المتأخرة، والصفقات ذات العائد للمخاطرة الأقل من 1.5:1.'
                    : 'Automatically blocks high-risk, false breakout, late-chasing, and low Risk:Reward (< 1.5:1) alerts before Telegram dispatch.'}
                </div>
              </div>
            </label>

            <div className="flex flex-wrap gap-4 text-xs">
              <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={tg.alertOnNewStrong}
                  onChange={(e) =>
                    onUpdateSettings({
                      telegram: { ...tg, alertOnNewStrong: e.target.checked },
                    })
                  }
                  className="accent-[#F0B90B]"
                />
                <span>
                  {isAr ? 'عند ظهور مرشح قوي جديد' : 'Alert on new strong candidate'}
                </span>
              </label>

              <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={tg.alertOnStateChange}
                  onChange={(e) =>
                    onUpdateSettings({
                      telegram: { ...tg, alertOnStateChange: e.target.checked },
                    })
                  }
                  className="accent-[#F0B90B]"
                />
                <span>
                  {isAr
                    ? 'عند تغير الحالة إلى اختراق مؤكد'
                    : 'Alert on state change (e.g. Watch → Confirmed)'}
                </span>
              </label>

              <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={tg.alertOnFailure}
                  onChange={(e) =>
                    onUpdateSettings({
                      telegram: { ...tg, alertOnFailure: e.target.checked },
                    })
                  }
                  className="accent-[#F0B90B]"
                />
                <span>
                  {isAr
                    ? 'عند تدهور الشروط أو فشل الاختراق'
                    : 'Alert on condition failure / failed breakout'}
                </span>
              </label>
            </div>
          </div>

          {/* Per-strategy toggles */}
          <div>
            <div className="text-xs text-slate-400 mb-2">
              {isAr
                ? 'الاستراتيجيات المفعّلة لإرسال التنبيهات:'
                : 'Strategies enabled for Telegram alerts:'}
            </div>
            <div className="flex flex-wrap gap-2">
              {STRATEGY_LABELS.map((st) => {
                const enabled = tg.enabledStrategies[st.id];
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        telegram: {
                          ...tg,
                          enabledStrategies: {
                            ...tg.enabledStrategies,
                            [st.id]: !enabled,
                          },
                        },
                      })
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs border transition-colors ${
                      enabled
                        ? 'bg-[#162238] border-[#F0B90B]/60 text-white'
                        : 'bg-[#060A13] border-[#1E2D47] text-slate-500'
                    }`}
                  >
                    {isAr ? st.ar : st.en}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={handleSaveTelegram}
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-[#F0B90B] hover:bg-[#e5ae06] text-[#060A13] font-bold text-xs"
            >
              {saving
                ? isAr
                  ? 'جارٍ الحفظ...'
                  : 'Saving...'
                : isAr
                  ? 'حفظ الإعدادات'
                  : 'Save Telegram Settings'}
            </button>

            <button
              type="button"
              onClick={handleTestTelegram}
              disabled={testing}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] text-white border border-[#283B5E] text-xs font-medium"
            >
              <Send className="w-3.5 h-3.5 text-[#F0B90B]" />
              <span>
                {testing
                  ? isAr
                    ? 'جارٍ الإرسال...'
                    : 'Sending...'
                  : isAr
                    ? 'اختبار الاتصال (Test Telegram)'
                    : 'Test Telegram'}
              </span>
            </button>

            {saveMsg && <span className="text-xs text-[#10B981]">{saveMsg}</span>}
          </div>

          {testResult && (
            <div
              className={`text-xs p-3 rounded-lg border flex items-center gap-2 ${
                testResult.ok
                  ? 'bg-[#10B981]/10 border-[#10B981]/30 text-[#10B981]'
                  : 'bg-[#EF4444]/10 border-[#EF4444]/30 text-[#EF4444]'
              }`}
            >
              {testResult.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <XCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{testResult.message}</span>
            </div>
          )}
        </div>

        {/* Telegram Message Format & Detailed Card Designer */}
        <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-bold text-white">
            {isAr ? 'مصمم رسائل وبطاقات تيليجرام بالتفصيل (Message Format & Card Designer)' : 'Detailed Telegram Message & Card Designer'}
          </h3>
          <p className="text-xs text-slate-400">
            {isAr
              ? 'تحكم بشكل الرسائل والصور التي تصل إلى تيليجرام: نمط التسليم، لغة التنبيه، سمة البطاقة، وعرض المكونات بدقة.'
              : 'Control exact Telegram message and photo card layout: delivery mode, language, card theme, and component visibility.'}
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block text-slate-400 mb-1">{isAr ? 'طريقة التسليم' : 'Delivery Mode'}</label>
              <select
                value={tg.format?.deliveryMode || 'photo_and_caption'}
                onChange={(e) => handleUpdateFormat({ deliveryMode: e.target.value as any })}
                className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-2 text-white"
              >
                <option value="photo_and_caption">{isAr ? 'صورة بطاقة مع ملخص' : 'Photo Card + Caption'}</option>
                <option value="text_only">{isAr ? 'نص منسق فقط (HTML)' : 'Formatted Text Only'}</option>
                <option value="photo_then_full_text">{isAr ? 'صورة بطاقة ثم نص مفصل' : 'Photo Card + Full Text'}</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-400 mb-1">{isAr ? 'لغة الرسالة' : 'Message Language'}</label>
              <select
                value={tg.format?.messageLanguage || 'ar'}
                onChange={(e) => handleUpdateFormat({ messageLanguage: e.target.value as any })}
                className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-2 text-white"
              >
                <option value="ar">{isAr ? 'العربية فقط' : 'Arabic Only'}</option>
                <option value="en">{isAr ? 'الإنجليزية فقط' : 'English Only'}</option>
                <option value="bilingual">{isAr ? 'ثنائي اللغة (عربي / إنجليزي)' : 'Bilingual (AR / EN)'}</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-400 mb-1">{isAr ? 'سمة ألوان البطاقة' : 'Card Theme'}</label>
              <select
                value={tg.format?.cardTheme || 'obsidian_gold'}
                onChange={(e) => handleUpdateFormat({ cardTheme: e.target.value as any })}
                className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-2 text-white"
              >
                <option value="obsidian_gold">Obsidian Gold</option>
                <option value="emerald_pro">Emerald Pro</option>
                <option value="terminal_slate">Terminal Slate</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-slate-400 mb-1">{isAr ? 'وسم مخصص في الترويسة (Header Tag)' : 'Custom Header Tag'}</label>
              <input
                type="text"
                value={tg.format?.customHeaderTag || ''}
                onChange={(e) => handleUpdateFormat({ customHeaderTag: e.target.value })}
                placeholder={isAr ? 'مثال: 🔥 صفقات VIP مضمونة' : 'e.g. VIP Channel'}
                className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-2 text-white font-mono"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1">{isAr ? 'ملاحظة مخصصة في التذييل (Footer Note)' : 'Custom Footer Note'}</label>
              <input
                type="text"
                value={tg.format?.customFooterNote || ''}
                onChange={(e) => handleUpdateFormat({ customFooterNote: e.target.value })}
                placeholder={isAr ? 'مثال: قناة التحليل الفني الرسمية' : 'e.g. Official Technical Channel'}
                className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-2 text-white font-mono"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-4 text-xs pt-1">
            <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={tg.format?.includeEntryExitMatrix !== false}
                onChange={(e) => handleUpdateFormat({ includeEntryExitMatrix: e.target.checked })}
                className="accent-[#F0B90B]"
              />
              <span>{isAr ? 'إظهار مصفوفة الدخول والهدف (Entry/SL/TP)' : 'Include Entry/Exit Matrix'}</span>
            </label>

            <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={tg.format?.includeIndicators !== false}
                onChange={(e) => handleUpdateFormat({ includeIndicators: e.target.checked })}
                className="accent-[#F0B90B]"
              />
              <span>{isAr ? 'إظهار المؤشرات وتدفق الأوامر' : 'Include Indicators & Order-Flow'}</span>
            </label>

            <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={tg.format?.includeStrategyConfluence !== false}
                onChange={(e) => handleUpdateFormat({ includeStrategyConfluence: e.target.checked })}
                className="accent-[#F0B90B]"
              />
              <span>{isAr ? 'إظهار توافق الاستراتيجيات' : 'Include Strategy Confluence'}</span>
            </label>

            <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={tg.format?.includeBinanceButton !== false}
                onChange={(e) => handleUpdateFormat({ includeBinanceButton: e.target.checked })}
                className="accent-[#F0B90B]"
              />
              <span>{isAr ? 'زر فتح Binance Spot مباشر' : 'Include Binance Spot Button'}</span>
            </label>
          </div>
        </div>

        {/* Setup Guide */}
        <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 space-y-3 text-xs">
          <h3 className="text-sm font-bold text-white">
            {isAr ? 'خطوات ربط Telegram بأمان' : 'Telegram Bot Setup Guide'}
          </h3>
          <ol className="space-y-2 text-slate-300 leading-relaxed list-decimal list-inside">
            <li>
              {isAr
                ? 'أنشئ بوتاً جديداً عبر @BotFather في Telegram باستخدام الأمر /newbot واحصل على Token.'
                : 'Message @BotFather on Telegram, run /newbot, and copy your Bot Token.'}
            </li>
            <li>
              {isAr
                ? 'أضف المتغير TELEGRAM_BOT_TOKEN إلى أسرار بيئة الاستضافة (Secrets / Environment Variables) ولا تضعه في الكود.'
                : 'Add TELEGRAM_BOT_TOKEN to your hosting Secret Manager / Environment Variables (never in client code).'}
            </li>
            <li>
              {isAr
                ? 'ابدأ محادثة مع البوت ثم احصل على Chat ID الخاص بك عبر @userinfobot أو @RawDataBot.'
                : 'Start a chat with your bot and get your Chat ID via @userinfobot or @RawDataBot.'}
            </li>
            <li>
              {isAr
                ? 'اختياري: حدد TELEGRAM_ALLOWED_CHAT_IDS على الخادم لمنع الإرسال إلى أي معرّف غير مصرح به.'
                : 'Optional: set TELEGRAM_ALLOWED_CHAT_IDS on the server to restrict delivery strictly to approved IDs.'}
            </li>
            <li>
              {isAr
                ? 'أدخل Chat ID هنا واضغط Test Telegram للتحقق الفعلي من الإرسال.'
                : 'Enter your Chat ID here and click Test Telegram to verify real delivery.'}
            </li>
          </ol>
        </div>
      </div>

      {/* Alert History Log */}
      <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#F0B90B]" />
            <h3 className="text-base font-bold text-white">
              {isAr ? 'سجل التنبيهات والإشعارات' : 'Alert Management & Delivery Log'}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute top-1/2 -translate-y-1/2 start-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isAr ? 'بحث بالزوج...' : 'Search symbol...'}
                className="bg-[#060A13] border border-[#1E2D47] rounded-lg ps-8 pe-3 py-1.5 text-xs text-white"
              />
            </div>

            <select
              value={strategyFilter}
              onChange={(e) => setStrategyFilter(e.target.value)}
              className="bg-[#060A13] border border-[#1E2D47] rounded-lg px-2.5 py-1.5 text-xs text-white"
            >
              <option value="all">{isAr ? 'كل الاستراتيجيات' : 'All Strategies'}</option>
              {STRATEGY_LABELS.map((s) => (
                <option key={s.id} value={s.id}>
                  {isAr ? s.ar : s.en}
                </option>
              ))}
            </select>

            <select
              value={deliveryFilter}
              onChange={(e) =>
                setDeliveryFilter(e.target.value as 'all' | 'sent' | 'failed')
              }
              className="bg-[#060A13] border border-[#1E2D47] rounded-lg px-2.5 py-1.5 text-xs text-white"
            >
              <option value="all">{isAr ? 'كل الحالات' : 'All Statuses'}</option>
              <option value="sent">{isAr ? 'تم الإرسال' : 'Telegram Sent'}</option>
              <option value="failed">{isAr ? 'لم يُرسل' : 'Not Sent'}</option>
            </select>

            <button
              type="button"
              onClick={onClearAlerts}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] text-xs text-slate-300 border border-[#283B5E]"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{isAr ? 'مسح السجل' : 'Clear'}</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs min-w-[920px]">
            <thead>
              <tr className="text-slate-400 border-b border-[#1E2D47]">
                <th className="py-2 text-start">{isAr ? 'التاريخ والوقت' : 'Timestamp'}</th>
                <th className="py-2 text-start">{isAr ? 'الزوج' : 'Pair'}</th>
                <th className="py-2 text-start">{isAr ? 'الاستراتيجية' : 'Strategy'}</th>
                <th className="py-2 text-end">{isAr ? 'الدرجة' : 'Score'}</th>
                <th className="py-2 text-end">{isAr ? 'السعر' : 'Price'}</th>
                <th className="py-2 text-center">TF</th>
                <th className="py-2 text-start">{isAr ? 'الحالة' : 'Status'}</th>
                <th className="py-2 text-start">Telegram</th>
                <th className="py-2 text-start">{isAr ? 'ملاحظات' : 'Notes'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#152036]">
              {filteredAlerts.map((a) => (
                <tr key={a.id} className="hover:bg-[#131E34]">
                  <td className="py-2 font-mono text-slate-400">
                    {formatDateTime(a.timestamp, lang)}
                  </td>
                  <td className="py-2 font-bold text-white">{a.symbol}</td>
                  <td className="py-2 text-slate-300">{a.strategy}</td>
                  <td className="py-2 text-end font-mono tabular-nums text-[#F0B90B]">
                    {a.score}
                  </td>
                  <td className="py-2 text-end font-mono tabular-nums text-slate-200">
                    {a.price ? `$${formatPrice(a.price)}` : '—'}
                  </td>
                  <td className="py-2 text-center font-mono text-slate-300">
                    {a.timeframe}
                  </td>
                  <td className="py-2 text-slate-200">{a.statusAtAlert}</td>
                  <td className="py-2">
                    {a.telegramSent ? (
                      <span className="text-[#10B981]">✓ {isAr ? 'أُرسل' : 'Sent'}</span>
                    ) : a.rateLimited ? (
                      <span className="text-[#F0B90B]">
                        {isAr ? 'حد الساعة' : 'Rate Cap'}
                      </span>
                    ) : (
                      <span className="text-slate-400">
                        {isAr ? 'محلي / غير مرسل' : 'Logged only'}
                      </span>
                    )}
                  </td>
                  <td className="py-2 text-slate-400 max-w-xs truncate">
                    {a.errorMessage || a.reasonSummary}
                  </td>
                </tr>
              ))}
              {filteredAlerts.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-400">
                    {isAr
                      ? 'لا توجد تنبيهات مسجلة بعد.'
                      : 'No alerts logged yet.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Signal Transition History */}
      {signalHistory.length > 0 && (
        <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5">
          <h3 className="text-sm font-bold text-white mb-3">
            {isAr ? 'سجل تغير حالة الإشارات' : 'Historical Signal State Transitions'}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
            {signalHistory.slice(0, 12).map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between py-2 px-3 rounded-lg bg-[#060A13] border border-[#1E2D47]"
              >
                <div>
                  <span className="font-bold text-white">{s.symbol}</span>
                  <span className="text-slate-400 mx-1.5">
                    {s.previousStatus} → {s.status}
                  </span>
                </div>
                <span className="font-mono text-[#F0B90B]">{s.score}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
