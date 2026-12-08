import type { ProInsightsSnapshot, ProOpportunityGrade, ProOpportunityInsight } from './proInsights.ts';
import type {
  AlertLogEntry,
  ConnectionDiagnostics,
  ProOperationsAlertCategory,
  ProOperationsVisualConfig,
} from './types.ts';
import { DEFAULT_PRO_OPERATIONS_CONFIG } from './defaultSettings.ts';

export type ProNotificationPriority = 'low' | 'medium' | 'high' | 'critical';

export interface ProNotificationEvent {
  id: string;
  signature: string;
  category: ProOperationsAlertCategory;
  priority: ProNotificationPriority;
  symbol: string;
  timeframe: string;
  price?: number;
  priceChangePercent?: number;
  grade?: ProOpportunityGrade;
  score?: number;
  alignedCount?: number;
  conflictingCount?: number;
  volumeRatio?: number;
  titleAr: string;
  titleEn: string;
  statusAr: string;
  statusEn: string;
  adviceAr: string;
  adviceEn: string;
  createdAt: number;
  read: boolean;
  canInspect: boolean;
  canRetryTelegram?: boolean;
  sourceAlertId?: string;
}

const PRIORITY_ORDER: Record<ProNotificationPriority, number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

export function getNotificationPriorityRank(p: ProNotificationPriority): number {
  return PRIORITY_ORDER[p] || 1;
}

export function isWithinQuietHours(
  config: ProOperationsVisualConfig,
  nowMs: number = Date.now()
): boolean {
  if (!config.quietHoursEnabled) return false;
  const start = ((Math.trunc(config.quietHoursStart) % 24) + 24) % 24;
  const end = ((Math.trunc(config.quietHoursEnd) % 24) + 24) % 24;
  if (start === end) return false;
  const hour = new Date(nowMs).getHours();
  if (start < end) {
    return hour >= start && hour < end;
  }
  return hour >= start || hour < end;
}

export function shouldDeliverPopupNotification(
  event: ProNotificationEvent,
  config: ProOperationsVisualConfig,
  muted: boolean,
  nowMs: number = Date.now()
): boolean {
  if (muted || !config.popupsEnabled) return false;
  if (config.enabledAlertCategories[event.category] === false) return false;
  if (
    getNotificationPriorityRank(event.priority) <
    getNotificationPriorityRank(config.minAlertPriority)
  ) {
    return false;
  }
  if (isWithinQuietHours(config, nowMs) && event.priority !== 'critical') {
    return false;
  }
  return true;
}

function buildAdviceForInsight(insight: ProOpportunityInsight): { ar: string; en: string } {
  if (insight.grade === 'A') {
    return {
      ar: 'مراقبة التماسك أو الدخول ضمن نطاق المراقبة — تجنب مطاردة القمم.',
      en: 'Monitor consolidation inside watch zone — avoid chasing spikes.',
    };
  }
  if (insight.grade === 'REJECT') {
    return {
      ar: insight.rejectionReasonsAr[0] || 'تم إبطال الجاهزية — انتظر إعادة التشكل.',
      en: insight.rejectionReasonsEn[0] || 'Setup invalidated — wait for structure reset.',
    };
  }
  if (insight.conflictingStrategies.length >= 2) {
    return {
      ar: 'يوجد تعارض بين المحركات — خفّض الأولوية حتى تتضح السيولة.',
      en: 'Strategy conflict detected — defer until directional alignment clarifies.',
    };
  }
  return {
    ar: 'الزخم في طور التشكّل — راقب الإغلاق مع ثبات السيولة.',
    en: 'Momentum developing — confirm closed candle with steady volume.',
  };
}

function makeOppEvent(
  category: ProOperationsAlertCategory,
  priority: ProNotificationPriority,
  insight: ProOpportunityInsight,
  titleAr: string,
  titleEn: string,
  statusAr: string,
  statusEn: string,
  nowMs: number
): ProNotificationEvent {
  const advice = buildAdviceForInsight(insight);
  const signature = `opp:${insight.symbol}:${category}:${insight.grade}:${insight.lifecycleStageEn}`;
  return {
    id: `${signature}:${nowMs}`,
    signature,
    category,
    priority,
    symbol: insight.symbol,
    timeframe: insight.primaryTimeframe,
    price: insight.price,
    priceChangePercent: insight.priceChangePercent,
    grade: insight.grade,
    score: insight.compositeScore,
    alignedCount: insight.alignedStrategies.length,
    conflictingCount: insight.conflictingStrategies.length,
    volumeRatio: insight.volumeRatio20,
    titleAr,
    titleEn,
    statusAr,
    statusEn,
    adviceAr: advice.ar,
    adviceEn: advice.en,
    createdAt: nowMs,
    read: false,
    canInspect: true,
  };
}

export interface DetectProNotificationsInput {
  prevSnapshot: ProInsightsSnapshot | null;
  nextSnapshot: ProInsightsSnapshot | null;
  incomingAlerts: AlertLogEntry[];
  seenAlertIds: Set<string>;
  prevDiagnostics: ConnectionDiagnostics | null;
  nextDiagnostics: ConnectionDiagnostics | null;
  seenSignatures: Record<string, number>;
  config?: ProOperationsVisualConfig | null;
  nowMs?: number;
  cooldownMs?: number;
}

export function detectProNotificationEvents(
  input: DetectProNotificationsInput
): {
  events: ProNotificationEvent[];
  nextSeenSignatures: Record<string, number>;
  newlySeenAlertIds: string[];
} {
  const nowMs = input.nowMs ?? Date.now();
  const cooldownMs = input.cooldownMs ?? 12 * 60_000;
  const cfg = input.config ?? DEFAULT_PRO_OPERATIONS_CONFIG;
  const nextSeenSignatures: Record<string, number> = { ...input.seenSignatures };
  const events: ProNotificationEvent[] = [];
  const newlySeenAlertIds: string[] = [];

  const pushIfFresh = (ev: ProNotificationEvent) => {
    if (cfg.enabledAlertCategories[ev.category] === false) return;
    const prevAt = nextSeenSignatures[ev.signature];
    if (typeof prevAt === 'number' && nowMs - prevAt < cooldownMs) {
      return;
    }
    nextSeenSignatures[ev.signature] = nowMs;
    events.push(ev);
  };

  // 1. Snapshot transitions (only emit when comparing against an earlier snapshot, preventing flood on reload)
  if (input.prevSnapshot && input.nextSnapshot && input.nextSnapshot.totalAnalyzed > 0) {
    const prevBySymbol = new Map(
      input.prevSnapshot.items.map((item) => [item.symbol, item])
    );

    for (const item of input.nextSnapshot.items) {
      const prev = prevBySymbol.get(item.symbol);
      const stageLower = item.lifecycleStageEn.toLowerCase();
      const prevStageLower = prev?.lifecycleStageEn.toLowerCase() ?? '';

      // A. High priority Grade A upgrade / arrival
      if (item.grade === 'A' && (!prev || prev.grade !== 'A')) {
        pushIfFresh(
          makeOppEvent(
            'high_priority_opportunity',
            'critical',
            item,
            `${item.baseAsset}/USDT · فرصة أولوية قصوى (A)`,
            `${item.baseAsset}/USDT · High Priority Opportunity (A)`,
            item.lifecycleStageAr,
            item.lifecycleStageEn,
            nowMs
          )
        );
        continue;
      }

      // B. Signal invalidated (downgraded to REJECT or Failed Breakout)
      if (
        prev &&
        prev.grade !== 'REJECT' &&
        (item.grade === 'REJECT' || stageLower.includes('failed'))
      ) {
        pushIfFresh(
          makeOppEvent(
            'signal_invalidated',
            'critical',
            item,
            `${item.baseAsset}/USDT · إبطال الإشارة (${prev.grade} → ${item.grade})`,
            `${item.baseAsset}/USDT · Signal Invalidated (${prev.grade} → ${item.grade})`,
            item.rejectionReasonsAr[0] || 'تم استبعاد الزوج حالياً',
            item.rejectionReasonsEn[0] || 'Setup excluded by gate rules',
            nowMs
          )
        );
        continue;
      }

      // C. Breakout confirmation pending
      if (
        (stageLower.includes('pre-breakout') || stageLower.includes('confirmation')) &&
        prevStageLower !== stageLower &&
        item.grade !== 'REJECT'
      ) {
        pushIfFresh(
          makeOppEvent(
            'breakout_pending',
            'high',
            item,
            `${item.baseAsset}/USDT · اختراق بانتظار التأكيد`,
            `${item.baseAsset}/USDT · Breakout Confirmation Pending`,
            item.lifecycleStageAr,
            item.lifecycleStageEn,
            nowMs
          )
        );
        continue;
      }

      // D. Momentum building or promoted to Grade B
      if (
        ((stageLower.includes('momentum') && prevStageLower !== stageLower) ||
          (item.grade === 'B' && prev && prev.grade !== 'B')) &&
        item.grade !== 'REJECT'
      ) {
        pushIfFresh(
          makeOppEvent(
            'momentum_building',
            'high',
            item,
            `${item.baseAsset}/USDT · تسارع وبناء زخم`,
            `${item.baseAsset}/USDT · Momentum Building`,
            item.lifecycleStageAr,
            item.lifecycleStageEn,
            nowMs
          )
        );
        continue;
      }

      // E. Strategy conflict detected
      if (
        item.conflictingStrategies.length >= 2 &&
        (!prev || prev.conflictingStrategies.length < 2) &&
        (item.grade === 'B' || item.grade === 'C' || item.compositeScore >= 55)
      ) {
        pushIfFresh(
          makeOppEvent(
            'strategy_conflict',
            'medium',
            item,
            `${item.baseAsset}/USDT · تعارض بين الاستراتيجيات`,
            `${item.baseAsset}/USDT · Strategy Conflict Detected`,
            `${item.alignedStrategies.length} مؤيدة مقابل ${item.conflictingStrategies.length} مخالفة`,
            `${item.alignedStrategies.length} aligned vs ${item.conflictingStrategies.length} conflicting`,
            nowMs
          )
        );
        continue;
      }

      // F. Early activity / unusual volume spike
      if (
        (item.unusualVolume && (!prev || !prev.unusualVolume)) ||
        (item.grade === 'C' && !prev && item.preExplosionScore >= 60)
      ) {
        pushIfFresh(
          makeOppEvent(
            'early_activity',
            'medium',
            item,
            `${item.baseAsset}/USDT · نشاط مبكر وسيولة غير معتادة`,
            `${item.baseAsset}/USDT · Early Activity & Unusual Volume`,
            `حجم ${item.volumeRatio20.toFixed(1)}x · ${item.lifecycleStageAr}`,
            `Vol ${item.volumeRatio20.toFixed(1)}x · ${item.lifecycleStageEn}`,
            nowMs
          )
        );
      }
    }
  }

  // 2. Real Telegram delivery events from AlertLogEntry
  for (const alert of input.incomingAlerts) {
    if (input.seenAlertIds.has(alert.id)) continue;
    newlySeenAlertIds.push(alert.id);
    if (alert.symbol === 'SYSTEM' && !alert.errorMessage) continue;

    if (alert.telegramSent) {
      pushIfFresh({
        id: `tg-ok-${alert.id}`,
        signature: `tg:ok:${alert.id}`,
        category: 'telegram_success',
        priority: 'low',
        symbol: alert.symbol,
        timeframe: alert.timeframe,
        price: alert.price,
        score: alert.score,
        titleAr: `Telegram · تم إرسال تنبيه ${alert.symbol}`,
        titleEn: `Telegram · Alert Delivered (${alert.symbol})`,
        statusAr: alert.statusAtAlert || 'تم التسليم بنجاح',
        statusEn: alert.statusAtAlert || 'Delivered to configured chats',
        adviceAr: `درجة الإشارة ${alert.score}/100 على إطار ${alert.timeframe}`,
        adviceEn: `Signal score ${alert.score}/100 on ${alert.timeframe}`,
        createdAt: alert.timestamp || nowMs,
        read: false,
        canInspect: alert.symbol !== 'SYSTEM',
        sourceAlertId: alert.id,
      });
    } else if (alert.errorMessage) {
      pushIfFresh({
        id: `tg-fail-${alert.id}`,
        signature: `tg:fail:${alert.id}`,
        category: 'telegram_failure',
        priority: 'critical',
        symbol: alert.symbol,
        timeframe: alert.timeframe,
        price: alert.price,
        score: alert.score,
        titleAr: `فشل تسليم Telegram (${alert.symbol})`,
        titleEn: `Telegram Delivery Failed (${alert.symbol})`,
        statusAr: alert.errorMessage,
        statusEn: alert.errorMessage,
        adviceAr: 'يمكنك إعادة محاولة التسليم الآمنة أو فحص إعدادات البوت في النظام.',
        adviceEn: 'You can trigger a safe retry or inspect bot settings in System.',
        createdAt: alert.timestamp || nowMs,
        read: false,
        canInspect: alert.symbol !== 'SYSTEM',
        canRetryTelegram: alert.symbol !== 'SYSTEM',
        sourceAlertId: alert.id,
      });
    }
  }

  // 3. System connection warnings
  const nextDiag = input.nextDiagnostics;
  const prevDiag = input.prevDiagnostics;
  if (nextDiag) {
    if (!nextDiag.binanceRestConnected && (prevDiag === null || prevDiag.binanceRestConnected)) {
      pushIfFresh({
        id: `sys-rest-down-${nowMs}`,
        signature: 'sys:binance_rest_down',
        category: 'system_warning',
        priority: 'high',
        symbol: 'SYSTEM',
        timeframe: '1h',
        titleAr: 'انقطاع اتصال بيانات Binance REST',
        titleEn: 'Binance REST Feed Disconnected',
        statusAr: nextDiag.lastApiError || 'تعذر تحديث بيانات السوق الحية حالياً',
        statusEn: nextDiag.lastApiError || 'Unable to reach public Binance market feed',
        adviceAr: 'يتم عرض آخر لقطة سوق متوفرة مع محاولة استعادة الاتصال تلقائياً.',
        adviceEn: 'Displaying latest cached snapshot while reconnecting automatically.',
        createdAt: nowMs,
        read: false,
        canInspect: false,
      });
    } else if (
      nextDiag.lastApiError &&
      nextDiag.lastApiError !== prevDiag?.lastApiError
    ) {
      pushIfFresh({
        id: `sys-api-err-${nowMs}`,
        signature: `sys:api_err:${nextDiag.lastApiError.slice(0, 64)}`,
        category: 'system_warning',
        priority: 'high',
        symbol: 'SYSTEM',
        timeframe: '1h',
        titleAr: 'تحذير اتصال API في النظام',
        titleEn: 'System API Connection Warning',
        statusAr: nextDiag.lastApiError,
        statusEn: nextDiag.lastApiError,
        adviceAr: 'افحص تشخيص البث المباشر وحدود الطلبات في لوحة النظام.',
        adviceEn: 'Review feed diagnostics and rate-limit weight in System Health.',
        createdAt: nowMs,
        read: false,
        canInspect: false,
      });
    }
  }

  if (
    input.prevSnapshot &&
    !input.prevSnapshot.isStale &&
    input.nextSnapshot?.isStale &&
    input.nextSnapshot.totalAnalyzed > 0
  ) {
    pushIfFresh({
      id: `sys-stale-${nowMs}`,
      signature: 'sys:snapshot_stale',
      category: 'system_warning',
      priority: 'high',
      symbol: 'SYSTEM',
      timeframe: '1h',
      titleAr: 'تحذير: البيانات المعروضة أقدم من المعتاد',
      titleEn: 'System Warning: Market Snapshot Stale',
      statusAr: 'لم يكتمل فحص جديد خلال الدقائق الأخيرة',
      statusEn: 'No fresh scan completed in the last interval',
      adviceAr: 'نفّذ فحصاً يدوياً أو تحقق من المجدول التلقائي.',
      adviceEn: 'Run a manual scan or inspect scheduler state.',
      createdAt: nowMs,
      read: false,
      canInspect: false,
    });
  }

  // Prune signatures older than 24h to keep memory/storage clean
  const cutoff = nowMs - 24 * 60 * 60_000;
  for (const key of Object.keys(nextSeenSignatures)) {
    if (nextSeenSignatures[key] < cutoff) {
      delete nextSeenSignatures[key];
    }
  }

  return {
    events: events.slice(0, 8),
    nextSeenSignatures,
    newlySeenAlertIds,
  };
}

export function mergeNotificationHistory(
  existing: ProNotificationEvent[],
  fresh: ProNotificationEvent[],
  maxCount = 80
): ProNotificationEvent[] {
  if (fresh.length === 0) return existing.slice(0, maxCount);
  const map = new Map<string, ProNotificationEvent>();
  for (const item of [...fresh, ...existing]) {
    if (!map.has(item.id)) {
      map.set(item.id, item);
    }
  }
  return Array.from(map.values())
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, maxCount);
}
