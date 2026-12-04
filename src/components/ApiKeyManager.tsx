import React, { useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import type { Language } from '../engine/types.ts';
import type { BinanceSpotStatus } from './PaperPortfolioView.tsx';
import { platformApi } from '../engine/platformClient.ts';

export interface ApiKeyManagerProps {
  isOpen: boolean;
  onClose: () => void;
  lang: Language;
  binanceSpotStatus?: BinanceSpotStatus | null;
  onRefreshBinanceStatus?: (forceRefresh?: boolean) => Promise<void>;
  onNavigateToSettings?: () => void;
}

export const ApiKeyManager: React.FC<ApiKeyManagerProps> = ({
  isOpen,
  onClose,
  lang,
  binanceSpotStatus,
  onRefreshBinanceStatus,
  onNavigateToSettings,
}) => {
  const isAr = lang === 'ar';
  const [copied, setCopied] = useState(false);
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [apiSecretDraft, setApiSecretDraft] = useState('');
  const [testnetDraft, setTestnetDraft] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  if (!isOpen) return null;

  const handleCopySnippet = async () => {
    try {
      await navigator.clipboard.writeText(
        'BINANCE_API_KEY=your_key_here\nBINANCE_API_SECRET=your_secret_here\nBINANCE_USE_TESTNET=false'
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore copy error
    }
  };

  const handleSaveCredentials = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!apiKeyDraft.trim() || !apiSecretDraft.trim()) {
      setFeedback({
        ok: false,
        message: isAr
          ? 'يرجى إدخال كل من API Key و API Secret معاً.'
          : 'Please enter both Binance API Key and Secret.',
      });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const res = await platformApi.saveBinanceCredentials({
        apiKey: apiKeyDraft.trim(),
        apiSecret: apiSecretDraft.trim(),
        testnet: testnetDraft,
      });

      if (!res.ok || !res.data?.ok) {
        setFeedback({
          ok: false,
          message:
            res.error ||
            res.data?.error ||
            (isAr
              ? 'فشل الاتصال بـ Binance. تحقق من صحة المفاتيح وصلاحية Spot وإعدادات IP.'
              : 'Failed to verify Binance credentials. Check Spot permissions or IP restrictions.'),
        });
      } else {
        const freeUsdt = res.data?.status?.usdtFreeBalance;
        setFeedback({
          ok: true,
          message: isAr
            ? `تم التحقق بنجاح وحفظ المفاتيح في الخادم! الرصيد المتاح: $${
                freeUsdt !== null && freeUsdt !== undefined ? freeUsdt.toFixed(2) : '0.00'
              } USDT.`
            : `Credentials verified and saved! Free balance: $${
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
      setFeedback({
        ok: false,
        message: err?.message || (isAr ? 'خطأ في الاتصال بالخادم.' : 'Server connection error.'),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCredentials = async () => {
    setDeleting(true);
    setFeedback(null);
    try {
      const res = await platformApi.deleteBinanceCredentials();
      if (res.ok) {
        setFeedback({
          ok: true,
          message: isAr
            ? 'تم حذف المفاتيح من الخادم بنجاح.'
            : 'Binance credentials removed from server.',
        });
        setConfirmDelete(false);
        if (onRefreshBinanceStatus) {
          await onRefreshBinanceStatus(true);
        }
      } else {
        setFeedback({
          ok: false,
          message: res.error || (isAr ? 'فشل حذف المفاتيح.' : 'Failed to delete credentials.'),
        });
      }
    } catch (err: any) {
      setFeedback({
        ok: false,
        message: err?.message || 'Error deleting credentials',
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200"
    >
      <div className="relative w-full max-w-2xl bg-[#0B1321] border border-[#1F2E4A] rounded-2xl shadow-[0_25px_70px_rgba(0,0,0,0.6)] overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#182436] flex items-center justify-between bg-[#070D17] shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">
                {isAr
                  ? 'خزنة مفاتيح بينانس والتداول المباشر'
                  : 'Binance API Keys Vault & Live Execution'}
              </h2>
              <p className="text-xs text-slate-400">
                {isAr
                  ? 'شرح بيانات API وتفعيل التداول الفوري الحقيقي بأمان كامل'
                  : 'API credentials explanation and live Spot trading activation'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
            aria-label={isAr ? 'إغلاق' : 'Close'}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-5 overflow-y-auto">
          {/* Status Banner */}
          {binanceSpotStatus?.configured ? (
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <div className="font-bold text-emerald-300 flex items-center gap-2">
                    <span>{isAr ? 'المفاتيح متصلة ومفعلة للتداول الحقيقي' : 'Binance Keys Active & Verified'}</span>
                    <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                      {binanceSpotStatus.source === 'custom'
                        ? isAr
                          ? 'خزنة الخادم المشفرة'
                          : 'Server Vault'
                        : isAr
                          ? 'متغيرات البيئة'
                          : 'Env Secret'}
                    </span>
                  </div>
                  <div className="text-slate-300 flex flex-wrap items-center gap-3">
                    <span className="font-mono text-slate-400">Key: {binanceSpotStatus.maskedKey}</span>
                    <span className="font-mono text-sky-400 font-semibold">
                      {binanceSpotStatus.testnet ? 'Testnet' : 'Mainnet'}
                    </span>
                    {binanceSpotStatus.usdtFreeBalance !== null && (
                      <span className="font-mono font-bold text-white bg-black/40 px-2 py-0.5 rounded border border-[#1E2E4A]">
                        USDT Free: ${binanceSpotStatus.usdtFreeBalance.toFixed(2)}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-xs font-semibold inline-flex items-center gap-1 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isAr ? 'حذف' : 'Remove'}</span>
                </button>
              ) : (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={handleDeleteCredentials}
                    className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
                  >
                    {isAr ? 'تأكيد الحذف' : 'Confirm'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-2 py-1 rounded-lg bg-[#162238] text-slate-300 text-xs"
                  >
                    {isAr ? 'إلغاء' : 'Cancel'}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs text-slate-200">
                <div className="font-bold text-amber-300">
                  {isAr ? 'التداول الحقيقي غير مفعل حالياً' : 'Live Trading Inactive'}
                </div>
                <p className="leading-relaxed text-slate-300">
                  {isAr
                    ? 'المنصة تعمل حالياً في وضع المحاكاة الافتراضية (Paper Trading). أدخل مفاتيح بينانس أدناه لتفعيل التداول الفوري الحقيقي على حسابك.'
                    : 'The platform is currently operating in Virtual Paper Trading. Enter your Binance keys below to enable real Spot market execution.'}
                </p>
              </div>
            </div>
          )}

          {/* Interactive Form: Enter keys directly */}
          <form
            onSubmit={handleSaveCredentials}
            className="p-4 rounded-xl bg-[#070D17] border border-[#182436] space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-white flex items-center gap-2">
                <Zap className="w-4 h-4 text-emerald-400" />
                <span>
                  {binanceSpotStatus?.configured
                    ? isAr
                      ? 'تحديث أو استبدال مفاتيح Binance'
                      : 'Update or Replace Binance Keys'
                    : isAr
                      ? 'إدخال مفاتيح Binance وتفعيل التداول الفوري الحقيقي'
                      : 'Enter Binance Keys & Activate Live Spot Trading'}
                </span>
              </h3>
              <span className="text-[10px] text-emerald-400 font-mono">
                {isAr ? 'مشفر ومحمي من Git' : 'Encrypted & Git-Ignored'}
              </span>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  {isAr ? 'Binance API Key (المفتاح العام)' : 'Binance API Key'}
                </label>
                <input
                  type="text"
                  value={apiKeyDraft}
                  onChange={(e) => setApiKeyDraft(e.target.value)}
                  placeholder="vm3920xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                  className="w-full bg-[#0B1321] border border-[#1E2E4A] rounded-lg px-3 py-2 text-xs text-white font-mono placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  {isAr ? 'Binance API Secret (المفتاح السري)' : 'Binance API Secret'}
                </label>
                <div className="relative">
                  <input
                    type={showSecret ? 'text' : 'password'}
                    value={apiSecretDraft}
                    onChange={(e) => setApiSecretDraft(e.target.value)}
                    placeholder="xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                    className="w-full bg-[#0B1321] border border-[#1E2E4A] rounded-lg px-3 py-2 text-xs text-white font-mono placeholder:text-slate-600 focus:outline-none focus:border-emerald-500 ltr:pr-10 rtl:pl-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSecret(!showSecret)}
                    className="absolute top-1/2 -translate-y-1/2 ltr:right-3 rtl:left-3 text-slate-400 hover:text-white"
                  >
                    {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="modal-testnet-check"
                  checked={testnetDraft}
                  onChange={(e) => setTestnetDraft(e.target.checked)}
                  className="rounded border-[#1E2E4A] bg-[#0B1321] text-emerald-500 focus:ring-0"
                />
                <label htmlFor="modal-testnet-check" className="text-xs text-slate-300 select-none cursor-pointer">
                  {isAr
                    ? 'استخدام شبكة Binance Testnet التجريبية (اتركه غير محدد للحساب الحقيقي)'
                    : 'Use Binance Spot Testnet (leave unchecked for real account)'}
                </label>
              </div>
            </div>

            {feedback && (
              <div
                role="status"
                className={`p-3 rounded-lg border text-xs ${
                  feedback.ok
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                }`}
              >
                {feedback.message}
              </div>
            )}

            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#04110E] font-bold text-xs shadow-lg shadow-emerald-500/20 transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {saving ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>{isAr ? 'جاري التحقق والاتصال بـ Binance...' : 'Testing connection with Binance...'}</span>
                </>
              ) : (
                <>
                  <Zap className="w-4 h-4" />
                  <span>{isAr ? 'حفظ واختبار الاتصال الفوري' : 'Save & Verify Live Connection'}</span>
                </>
              )}
            </button>
          </form>

          {/* Educational Breakdown: What are API Key & Secret? */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">
              {isAr ? 'ما هي بيانات API وكيف تعمل بأمان؟' : 'What Are API Keys & How Do They Stay Safe?'}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-[#070D17] border border-[#182436] space-y-1.5">
                <div className="font-bold text-sky-400 flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded-md bg-sky-500/20 text-sky-300 flex items-center justify-center font-mono text-[11px]">
                    1
                  </span>
                  <span>{isAr ? 'Binance API Key (المفتاح العام)' : 'Binance API Key'}</span>
                </div>
                <p className="text-slate-400 leading-relaxed text-[11px]">
                  {isAr
                    ? 'هو المعرّف العام لتطبيقك لدى Binance. يُشبه اسم المستخدم، ويُرسل في ترويسة الطلبات للتعرف على الحساب.'
                    : 'Public identifier for your API client. Like a username, it is sent in headers so Binance knows which account is calling.'}
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-[#070D17] border border-[#182436] space-y-1.5">
                <div className="font-bold text-[#F0B90B] flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded-md bg-[#F0B90B]/20 text-amber-300 flex items-center justify-center font-mono text-[11px]">
                    2
                  </span>
                  <span>{isAr ? 'Binance API Secret (المفتاح السري)' : 'Binance API Secret'}</span>
                </div>
                <p className="text-slate-400 leading-relaxed text-[11px]">
                  {isAr
                    ? 'هو المفتاح السري المستخدم لتوقيع الطلبات تشفيرياً بخوارزمية HMAC-SHA256. لا يُرسل عبر الشبكة أبداً بل يظل داخل الخادم فقط.'
                    : 'Cryptographic secret key used strictly inside the server to sign HMAC-SHA256 payloads. Never transmitted over the wire.'}
                </p>
              </div>
            </div>

            {/* Crucial Permissions Guide */}
            <div className="p-4 rounded-xl bg-[#070D17] border border-[#182436] space-y-2 text-xs">
              <div className="font-bold text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>{isAr ? 'الصلاحيات المطلوبة في إعدادات Binance API' : 'Required Binance API Permissions'}</span>
              </div>
              <ul className="space-y-1.5 text-[11px] text-slate-300 list-disc list-inside">
                <li>
                  <strong className="text-emerald-400">{isAr ? 'تفعيل القراءة (Enable Reading):' : 'Enable Reading:'}</strong>{' '}
                  {isAr ? 'مفعلة تلقائياً لقراءة الرصيد وأسعار السوق.' : 'Enabled by default to read balances and tickers.'}
                </li>
                <li>
                  <strong className="text-emerald-400">{isAr ? 'تفعيل التداول الفوري (Enable Spot & Margin Trading):' : 'Enable Spot Trading:'}</strong>{' '}
                  {isAr ? 'ضروري ومطلوب لتنفيذ صفقات الشراء والبيع الفوري.' : 'Mandatory to allow market buy and sell orders.'}
                </li>
                <li>
                  <strong className="text-rose-400">{isAr ? 'تعطيل السحب تماماً (Disable Withdrawals):' : 'Strictly Disable Withdrawals:'}</strong>{' '}
                  {isAr
                    ? 'لحماية أموالك بنسبة 100%، تأكد أن خيار السحب غير مفعّل نهائياً.'
                    : 'Guarantees 100% security by preventing any funds from ever being withdrawn.'}
                </li>
              </ul>
            </div>
          </div>

          {/* Alternative: Server Environment File Guide */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>{isAr ? 'أو يمكنك إضافتها في ملف الخادم (.env)' : 'Or set via Server Environment (.env)'}</span>
              <button
                type="button"
                onClick={handleCopySnippet}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] text-slate-200 border border-[#283B5E] text-[11px] font-medium"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? (isAr ? 'تم النسخ' : 'Copied') : (isAr ? 'نسخ القالب' : 'Copy Template')}</span>
              </button>
            </div>
            <pre className="p-3.5 rounded-xl bg-[#050914] border border-[#1E2D47] font-mono text-xs text-emerald-300 overflow-x-auto">
              {`BINANCE_API_KEY=your_spot_only_api_key\nBINANCE_API_SECRET=your_spot_only_api_secret\nBINANCE_USE_TESTNET=false`}
            </pre>
          </div>

          {/* Security Notice */}
          <div className="p-3.5 rounded-xl bg-[#070D17] border border-[#182436] flex items-center gap-3">
            <Lock className="w-4 h-4 text-[#F0B90B] shrink-0" />
            <p className="text-[11px] text-slate-400 leading-relaxed">
              {isAr
                ? 'ملف gitignore يستبعد تلقائياً ملفات الأسرار وقاعدة البيانات (data/* و .env*) لمنع أي تسريب إلى GitHub.'
                : 'The .gitignore automatically excludes local database and environment files to prevent accidental commits to GitHub.'}
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[#182436] bg-[#070D17] flex justify-between items-center shrink-0">
          {onNavigateToSettings ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onNavigateToSettings();
              }}
              className="text-xs text-emerald-400 hover:underline font-semibold"
            >
              {isAr ? 'الانتقال إلى الإعدادات العامة ←' : 'Go to General Settings →'}
            </button>
          ) : (
            <div />
          )}

          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-[#162238] hover:bg-[#1E2E4A] text-slate-200 font-bold text-xs border border-[#283B5E] transition-colors"
          >
            {isAr ? 'إغلاق' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
