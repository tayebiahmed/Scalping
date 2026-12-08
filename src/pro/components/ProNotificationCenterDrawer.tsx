import React, { useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  CheckCheck,
  Eye,
  Moon,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type { ProNotificationEvent } from '../../engine/proNotifications.ts';
import type { Language, ProOperationsVisualConfig } from '../../engine/types.ts';
import { ALERT_CATEGORY_TOKENS } from '../styles/operationsTokens.ts';

interface ProNotificationCenterDrawerProps {
  open: boolean;
  notifications: ProNotificationEvent[];
  lang: Language;
  muted: boolean;
  quietHoursActive: boolean;
  config?: ProOperationsVisualConfig;
  onClose: () => void;
  onMarkAllRead: () => void;
  onClearHistory: () => void;
  onToggleMute: () => void;
  onInspectSymbol: (symbol: string) => void;
  onRetryTelegram?: (event: ProNotificationEvent) => void;
  onOpenSettings?: () => void;
}

type FilterGroup = 'all' | 'opportunities' | 'risk' | 'telegram' | 'system';

export const ProNotificationCenterDrawer: React.FC<ProNotificationCenterDrawerProps> = ({
  open,
  notifications,
  lang,
  muted,
  quietHoursActive,
  onClose,
  onMarkAllRead,
  onClearHistory,
  onToggleMute,
  onInspectSymbol,
  onRetryTelegram,
  onOpenSettings,
}) => {
  const [filter, setFilter] = useState<FilterGroup>('all');
  const ar = lang === 'ar';

  const filtered = useMemo(() => {
    if (filter === 'all') return notifications;
    return notifications.filter((n) => {
      if (filter === 'opportunities') {
        return (
          n.category === 'high_priority_opportunity' ||
          n.category === 'early_activity' ||
          n.category === 'momentum_building' ||
          n.category === 'breakout_pending'
        );
      }
      if (filter === 'risk') {
        return n.category === 'strategy_conflict' || n.category === 'signal_invalidated';
      }
      if (filter === 'telegram') {
        return n.category === 'telegram_success' || n.category === 'telegram_failure';
      }
      return n.category === 'system_warning';
    });
  }, [notifications, filter]);

  if (!open) return null;

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div
      dir={ar ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-xs"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={ar ? 'مركز التنبيهات والأحداث' : 'Notification Center'}
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-lg flex-col border-s border-[#1A2740] bg-[#070D19] text-slate-100 shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#1A2740] px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-emerald-300" />
              <h2 className="text-sm font-bold text-white">
                {ar ? 'مركز الإشعارات والتنبيهات المباشرة' : 'Operations Notification Center'}
              </h2>
              {unreadCount > 0 && (
                <span className="font-mono text-[11px] font-bold text-emerald-300">
                  ({unreadCount})
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[11px] text-slate-400">
              {ar
                ? 'سجل محفوظ عبر الجلسات لأحداث السوق وتوصيل Telegram وصحة النظام.'
                : 'Persisted history of market transitions, Telegram delivery, and system health.'}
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

        {/* Status & Controls Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1A2740] bg-[#091120] px-5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onToggleMute}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
                muted
                  ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                  : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              }`}
            >
              {muted ? <BellOff className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}
              <span>{muted ? (ar ? 'النوافذ مكتومة' : 'Popups Muted') : (ar ? 'التنبيهات نشطة' : 'Alerts Active')}</span>
            </button>
            {quietHoursActive && (
              <span className="inline-flex items-center gap-1 text-[11px] text-purple-300">
                <Moon className="h-3.5 w-3.5" />
                <span>{ar ? 'ساعات الهدوء نشطة' : 'Quiet Hours Active'}</span>
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {onOpenSettings && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSettings();
                }}
                className="rounded-lg border border-[#1A2740] px-2.5 py-1.5 text-[11px] text-slate-300 hover:text-white"
              >
                {ar ? 'التفضيلات' : 'Preferences'}
              </button>
            )}
            <button
              type="button"
              onClick={onMarkAllRead}
              disabled={unreadCount === 0}
              className="inline-flex items-center gap-1 rounded-lg border border-[#1A2740] px-2.5 py-1.5 text-[11px] text-slate-300 hover:text-white disabled:opacity-40"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              <span>{ar ? 'قراءة الكل' : 'Mark Read'}</span>
            </button>
            <button
              type="button"
              onClick={onClearHistory}
              disabled={notifications.length === 0}
              className="inline-flex items-center gap-1 rounded-lg border border-[#1A2740] px-2.5 py-1.5 text-[11px] text-rose-300 hover:border-rose-500/40 disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{ar ? 'مسح' : 'Clear'}</span>
            </button>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-[#1A2740] px-5 py-2.5">
          {(
            [
              { id: 'all', label: ar ? 'الكل' : 'All' },
              { id: 'opportunities', label: ar ? 'الفرص والزخم' : 'Opportunities' },
              { id: 'risk', label: ar ? 'تعارض/إبطال' : 'Conflict/Invalid' },
              { id: 'telegram', label: 'Telegram' },
              { id: 'system', label: ar ? 'النظام' : 'System' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                filter === tab.id
                  ? 'border border-cyan-400/40 bg-cyan-400/15 text-cyan-200'
                  : 'border border-transparent text-slate-400 hover:bg-white/5 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* History Stream */}
        <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
          {filtered.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#1A2740] p-8 text-center text-xs text-slate-500">
              {ar
                ? 'لا توجد أحداث مسجلة ضمن هذا التصنيف حتى الآن. ستظهر هنا التحديثات الحقيقية للسوق وTelegram فور حدوثها.'
                : 'No events recorded in this category yet. Real market state transitions and Telegram deliveries appear here automatically.'}
            </div>
          ) : (
            filtered.map((ev) => {
              const tok = ALERT_CATEGORY_TOKENS[ev.category];
              return (
                <article
                  key={ev.id}
                  className={`rounded-xl border p-3.5 transition-colors ${tok.surfaceClass} ${tok.borderClass} ${
                    ev.read ? 'opacity-80' : 'ring-1 ring-white/10'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className={`text-[10px] font-bold ${tok.textClass}`}>
                        {ar ? tok.titleAr : tok.titleEn}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-white">{ev.symbol}</span>
                        {ev.grade && (
                          <span className={`font-mono text-[11px] font-bold ${tok.textClass}`}>
                            Grade {ev.grade}
                          </span>
                        )}
                        {ev.score !== undefined && (
                          <span className="font-mono text-[11px] text-slate-300">
                            {ev.score}/100
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="shrink-0 font-mono tabular-nums text-[10px] text-slate-500">
                      {new Date(ev.createdAt).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>

                  <div className="mt-1.5 text-xs text-slate-200">
                    {ar ? ev.statusAr : ev.statusEn}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-400">
                    {ar ? ev.adviceAr : ev.adviceEn}
                  </div>

                  {(ev.canInspect || ev.canRetryTelegram) && (
                    <div className="mt-2.5 flex items-center gap-2">
                      {ev.canInspect && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onInspectSymbol(ev.symbol);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/35 bg-cyan-400/10 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-400/20"
                        >
                          <Eye className="h-3 w-3" />
                          <span>{ar ? 'فتح التفاصيل' : 'Open Detail'}</span>
                        </button>
                      )}
                      {ev.canRetryTelegram && onRetryTelegram && (
                        <button
                          type="button"
                          onClick={() => onRetryTelegram(ev)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-400/35 bg-rose-500/15 px-2.5 py-1 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/25"
                        >
                          <RefreshCw className="h-3 w-3" />
                          <span>{ar ? 'إعادة محاولة Telegram' : 'Retry Telegram'}</span>
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
};
