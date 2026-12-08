import React, { useState } from 'react';
import { Bell, Check, LayoutGrid, Moon, Save, Sliders, Volume2, X } from 'lucide-react';
import { DEFAULT_PRO_OPERATIONS_CONFIG, DEFAULT_TELEGRAM_FORMAT } from '../../engine/defaultSettings.ts';
import type {
  Language,
  ProOperationsAlertCategory,
  ProOperationsVisualConfig,
  ScannerSettings,
  TelegramTemplateStyle,
} from '../../engine/types.ts';
import { ALERT_CATEGORY_TOKENS } from '../styles/operationsTokens.ts';

interface ProVisualConfigDrawerProps {
  open: boolean;
  settings: ScannerSettings | null;
  lang: Language;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<ScannerSettings>) => Promise<void>;
  onToggleLanguage: () => void;
}

const ALERT_CATEGORIES: ProOperationsAlertCategory[] = [
  'high_priority_opportunity',
  'early_activity',
  'momentum_building',
  'breakout_pending',
  'strategy_conflict',
  'signal_invalidated',
  'telegram_success',
  'telegram_failure',
  'system_warning',
];

export const ProVisualConfigDrawer: React.FC<ProVisualConfigDrawerProps> = ({
  open,
  settings,
  lang,
  onClose,
  onUpdateSettings,
  onToggleLanguage,
}) => {
  const ar = lang === 'ar';
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  if (!open) return null;

  const cfg: ProOperationsVisualConfig = {
    ...DEFAULT_PRO_OPERATIONS_CONFIG,
    ...(settings?.proOperationsConfig || {}),
    enabledAlertCategories: {
      ...DEFAULT_PRO_OPERATIONS_CONFIG.enabledAlertCategories,
      ...(settings?.proOperationsConfig?.enabledAlertCategories || {}),
    },
    visibleCardMetrics: {
      ...DEFAULT_PRO_OPERATIONS_CONFIG.visibleCardMetrics,
      ...(settings?.proOperationsConfig?.visibleCardMetrics || {}),
    },
  };

  const tgTemplateStyle: TelegramTemplateStyle =
    settings?.telegram?.format?.templateStyle || 'detailed';

  const patchProConfig = async (patch: Partial<ProOperationsVisualConfig>) => {
    setSaving(true);
    try {
      await onUpdateSettings({
        proOperationsConfig: {
          ...cfg,
          ...patch,
          enabledAlertCategories: {
            ...cfg.enabledAlertCategories,
            ...(patch.enabledAlertCategories || {}),
          },
          visibleCardMetrics: {
            ...cfg.visibleCardMetrics,
            ...(patch.visibleCardMetrics || {}),
          },
        },
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 1400);
    } finally {
      setSaving(false);
    }
  };

  const patchTelegramTemplate = async (templateStyle: TelegramTemplateStyle) => {
    if (!settings) return;
    setSaving(true);
    try {
      await onUpdateSettings({
        telegram: {
          ...settings.telegram,
          format: {
            ...DEFAULT_TELEGRAM_FORMAT,
            ...(settings.telegram.format || {}),
            templateStyle,
          },
        },
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 1400);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      dir={ar ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-xs"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={ar ? 'تفضيلات غرفة العمليات' : 'Operations Visual Preferences'}
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-xl flex-col border-s border-[#1A2740] bg-[#070D19] text-slate-100 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-[#1A2740] px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Sliders className="h-4 w-4 text-cyan-300" />
              <h2 className="text-sm font-bold text-white">
                {ar ? 'إعدادات وتفضيلات غرفة العمليات' : 'Operations Room Visual & Alert Preferences'}
              </h2>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-400">
              {ar
                ? 'تخصيص الواجهة والتنبيهات الفورية وقوالب تيليغرام دون كشف أي مفاتيح سرية.'
                : 'Customize popup categories, layout density, motion, and Telegram layout safely.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#1A2740] p-2 text-slate-400 hover:text-white"
            aria-label={ar ? 'إغلاق' : 'Close'}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs">
          {/* 1. Layout & Display Density */}
          <section className="space-y-3 rounded-xl border border-[#1A2740] bg-[#0A1222] p-4">
            <h3 className="flex items-center gap-2 font-bold text-white">
              <LayoutGrid className="h-4 w-4 text-emerald-300" />
              <span>{ar ? 'تخطيط العرض والحركة واللغة' : 'Display, Density, Motion & Language'}</span>
            </h3>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <span className="text-[11px] text-slate-400">{ar ? 'كثافة البطاقات' : 'Card Density'}</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['comfortable', 'compact'] as const).map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => void patchProConfig({ cardDensity: val })}
                      className={`rounded-lg border px-2.5 py-1.5 font-semibold ${
                        cfg.cardDensity === val
                          ? 'border-cyan-400/50 bg-cyan-400/15 text-cyan-200'
                          : 'border-[#1A2740] bg-[#060B16] text-slate-400'
                      }`}
                    >
                      {val === 'comfortable' ? (ar ? 'تفصيلي' : 'Comfortable') : ar ? 'مضغوط' : 'Compact'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] text-slate-400">{ar ? 'كثافة الشبكة' : 'Layout Density'}</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['balanced', 'dense'] as const).map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => void patchProConfig({ layoutDensity: val })}
                      className={`rounded-lg border px-2.5 py-1.5 font-semibold ${
                        cfg.layoutDensity === val
                          ? 'border-cyan-400/50 bg-cyan-400/15 text-cyan-200'
                          : 'border-[#1A2740] bg-[#060B16] text-slate-400'
                      }`}
                    >
                      {val === 'balanced' ? (ar ? 'متوازن' : 'Balanced') : ar ? 'مكثف' : 'Dense'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] text-slate-400">{ar ? 'تفضيل الحركة' : 'Motion Preference'}</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['full', 'reduced'] as const).map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => void patchProConfig({ motionPreference: val })}
                      className={`rounded-lg border px-2.5 py-1.5 font-semibold ${
                        cfg.motionPreference === val
                          ? 'border-cyan-400/50 bg-cyan-400/15 text-cyan-200'
                          : 'border-[#1A2740] bg-[#060B16] text-slate-400'
                      }`}
                    >
                      {val === 'full' ? (ar ? 'حركة كاملة' : 'Full Motion') : ar ? 'تقليل الحركة' : 'Reduced'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] text-slate-400">{ar ? 'اللغة والشريط المتحرك' : 'Language & Live Ticker'}</span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={onToggleLanguage}
                    className="rounded-lg border border-[#1A2740] bg-[#060B16] px-2.5 py-1.5 font-semibold text-slate-200 hover:border-cyan-400/40"
                  >
                    {ar ? 'English (EN)' : 'العربية (AR)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void patchProConfig({ showLiveTicker: !cfg.showLiveTicker })}
                    className={`rounded-lg border px-2.5 py-1.5 font-semibold ${
                      cfg.showLiveTicker
                        ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200'
                        : 'border-[#1A2740] bg-[#060B16] text-slate-400'
                    }`}
                  >
                    {cfg.showLiveTicker ? (ar ? 'الشريط: مفعّل' : 'Ticker: ON') : ar ? 'الشريط: مخفي' : 'Ticker: OFF'}
                  </button>
                </div>
              </div>
            </div>

            {/* Visible Card Metrics */}
            <div className="pt-2 border-t border-[#1A2740]">
              <div className="mb-2 text-[11px] font-semibold text-slate-300">
                {ar ? 'العناصر المرئية داخل بطاقة الفرصة' : 'Visible Card Metrics'}
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {(
                  [
                    { key: 'volume', label: ar ? 'السيولة (24س)' : '24h Volume' },
                    { key: 'spread', label: ar ? 'السبريد (Spread)' : 'Spread %' },
                    { key: 'btcContext', label: ar ? 'سياق BTC' : 'BTC Context' },
                    { key: 'strategyVotes', label: ar ? 'تصويت المحركات' : 'Strategy Votes' },
                    { key: 'levelsLadder', label: ar ? 'مستويات المحاكاة' : 'Sim Levels' },
                    { key: 'educationalNote', label: ar ? 'الشرح التعليمي' : 'Edu Summary' },
                  ] as const
                ).map((item) => (
                  <label
                    key={item.key}
                    className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#1A2740] bg-[#060B16] px-2.5 py-1.5 text-[11px]"
                  >
                    <input
                      type="checkbox"
                      checked={cfg.visibleCardMetrics[item.key]}
                      onChange={(e) =>
                        void patchProConfig({
                          visibleCardMetrics: {
                            ...cfg.visibleCardMetrics,
                            [item.key]: e.target.checked,
                          },
                        })
                      }
                      className="accent-emerald-400"
                    />
                    <span className="text-slate-200">{item.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </section>

          {/* 2. Telegram Template Mode */}
          <section className="space-y-3 rounded-xl border border-[#1A2740] bg-[#0A1222] p-4">
            <h3 className="font-bold text-white">
              {ar ? 'قالب رسائل Telegram الموحد (3 طبقات)' : 'Telegram 3-Layer Signal Template'}
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {(['compact', 'detailed'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => void patchTelegramTemplate(mode)}
                  className={`rounded-lg border px-3 py-2 text-start ${
                    tgTemplateStyle === mode
                      ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                      : 'border-[#1A2740] bg-[#060B16] text-slate-400'
                  }`}
                >
                  <div className="font-bold">
                    {mode === 'compact' ? (ar ? 'الوضع المختصر' : 'Compact Mode') : ar ? 'الوضع التفصيلي' : 'Detailed Mode'}
                  </div>
                  <div className="mt-0.5 text-[10px] opacity-80">
                    {mode === 'compact'
                      ? ar
                        ? 'ملخص 3 طبقات سريع للقراءة الفورية'
                        : 'Concise 3-layer brief for quick mobile scan'
                      : ar
                        ? 'شامل المؤشرات وتوافق الاستراتيجيات والسياق'
                        : 'Full indicators, confluence & BTC MTF context'}
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* 3. Real-Time Alert Controls & Quiet Hours */}
          <section className="space-y-3 rounded-xl border border-[#1A2740] bg-[#0A1222] p-4">
            <h3 className="flex items-center gap-2 font-bold text-white">
              <Bell className="h-4 w-4 text-amber-300" />
              <span>{ar ? 'النوافذ المنبثقة وساعات الهدوء والصوت' : 'Popups, Quiet Hours & Sound'}</span>
            </h3>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[#1A2740] bg-[#060B16] px-3 py-2">
                <span>{ar ? 'تفعيل النوافذ المنبثقة الحية' : 'Enable Floating Popups'}</span>
                <input
                  type="checkbox"
                  checked={cfg.popupsEnabled}
                  onChange={(e) => void patchProConfig({ popupsEnabled: e.target.checked })}
                  className="accent-emerald-400"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[#1A2740] bg-[#060B16] px-3 py-2">
                <span className="inline-flex items-center gap-1.5">
                  <Volume2 className="h-3.5 w-3.5 text-cyan-300" />
                  <span>{ar ? 'تنبيه صوتي' : 'Audio Tone'}</span>
                </span>
                <input
                  type="checkbox"
                  checked={cfg.soundEnabled}
                  onChange={(e) => void patchProConfig({ soundEnabled: e.target.checked })}
                  className="accent-emerald-400"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">{ar ? 'أقل مستوى أولوية' : 'Minimum Priority'}</span>
                <select
                  value={cfg.minAlertPriority}
                  onChange={(e) =>
                    void patchProConfig({
                      minAlertPriority: e.target.value as ProOperationsVisualConfig['minAlertPriority'],
                    })
                  }
                  className="w-full rounded-lg border border-[#1A2740] bg-[#060B16] px-2.5 py-2 text-slate-200"
                >
                  <option value="low">{ar ? 'الكل (منخفضة فأعلى)' : 'All (Low+)'}</option>
                  <option value="medium">{ar ? 'متوسطة فأعلى' : 'Medium+'}</option>
                  <option value="high">{ar ? 'عالية فأعلى' : 'High+'}</option>
                  <option value="critical">{ar ? 'حرجة / أولوية قصوى فقط' : 'Critical Only'}</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">{ar ? 'مدة بقاء النافذة' : 'Popup Duration'}</span>
                <select
                  value={cfg.popupDurationMs}
                  onChange={(e) => void patchProConfig({ popupDurationMs: Number(e.target.value) })}
                  className="w-full rounded-lg border border-[#1A2740] bg-[#060B16] px-2.5 py-2 font-mono text-slate-200"
                >
                  <option value={5000}>5s</option>
                  <option value={7500}>7.5s</option>
                  <option value={10000}>10s</option>
                  <option value={15000}>15s</option>
                </select>
              </label>
            </div>

            {/* Quiet Hours */}
            <div className="space-y-2 rounded-lg border border-[#1A2740] bg-[#060B16] p-3">
              <label className="flex cursor-pointer items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-semibold text-purple-200">
                  <Moon className="h-3.5 w-3.5" />
                  <span>{ar ? 'ساعات الهدوء (تمنع غير الحرج)' : 'Quiet Hours (suppresses non-critical popups)'}</span>
                </span>
                <input
                  type="checkbox"
                  checked={cfg.quietHoursEnabled}
                  onChange={(e) => void patchProConfig({ quietHoursEnabled: e.target.checked })}
                  className="accent-purple-400"
                />
              </label>
              {cfg.quietHoursEnabled && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <label className="space-y-1 text-[11px]">
                    <span className="text-slate-400">{ar ? 'من الساعة (0-23)' : 'Start Hour (0-23)'}</span>
                    <input
                      type="number"
                      min={0}
                      max={23}
                      value={cfg.quietHoursStart}
                      onChange={(e) =>
                        void patchProConfig({ quietHoursStart: Math.max(0, Math.min(23, Number(e.target.value) || 0)) })
                      }
                      className="w-full rounded border border-[#1A2740] bg-[#0A1222] px-2 py-1 font-mono text-white"
                    />
                  </label>
                  <label className="space-y-1 text-[11px]">
                    <span className="text-slate-400">{ar ? 'إلى الساعة (0-23)' : 'End Hour (0-23)'}</span>
                    <input
                      type="number"
                      min={0}
                      max={23}
                      value={cfg.quietHoursEnd}
                      onChange={(e) =>
                        void patchProConfig({ quietHoursEnd: Math.max(0, Math.min(23, Number(e.target.value) || 0)) })
                      }
                      className="w-full rounded border border-[#1A2740] bg-[#0A1222] px-2 py-1 font-mono text-white"
                    />
                  </label>
                </div>
              )}
            </div>

            {/* 9 Alert Categories */}
            <div className="space-y-2 pt-1">
              <div className="text-[11px] font-semibold text-slate-300">
                {ar ? 'أنواع التنبيهات المفعّلة' : 'Enabled Alert Categories'}
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {ALERT_CATEGORIES.map((cat) => {
                  const tok = ALERT_CATEGORY_TOKENS[cat];
                  return (
                    <label
                      key={cat}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-[#1A2740] bg-[#060B16] px-2.5 py-1.5 text-[11px]"
                    >
                      <span className={`truncate font-medium ${tok.textClass}`}>
                        {ar ? tok.titleAr : tok.titleEn}
                      </span>
                      <input
                        type="checkbox"
                        checked={cfg.enabledAlertCategories[cat] !== false}
                        onChange={(e) =>
                          void patchProConfig({
                            enabledAlertCategories: {
                              ...cfg.enabledAlertCategories,
                              [cat]: e.target.checked,
                            },
                          })
                        }
                        className="accent-emerald-400"
                      />
                    </label>
                  );
                })}
              </div>
            </div>
          </section>
        </div>

        <div className="flex items-center justify-between border-t border-[#1A2740] bg-[#050912] px-5 py-3 text-xs">
          <span className="text-slate-400">
            {saving
              ? ar
                ? 'جاري الحفظ...'
                : 'Saving...'
              : savedNotice
                ? ar
                  ? 'تم الحفظ وتطبيق التغييرات'
                  : 'Preferences saved'
                : ar
                  ? 'تُحفظ التغييرات تلقائياً'
                  : 'Changes sync automatically'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-1.5 font-bold text-[#050912] hover:bg-emerald-400"
          >
            {savedNotice ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
            <span>{ar ? 'إغلاق' : 'Done'}</span>
          </button>
        </div>
      </aside>
    </div>
  );
};
