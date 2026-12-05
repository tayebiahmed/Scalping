export function formatPrice(price: number): string {
  if (!Number.isFinite(price)) return '—';
  if (price >= 1000) {
    return price.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
  if (price >= 1) {
    return price.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    });
  }
  if (price >= 0.01) {
    return price.toLocaleString('en-US', {
      minimumFractionDigits: 4,
      maximumFractionDigits: 6,
    });
  }
  return price.toLocaleString('en-US', {
    minimumFractionDigits: 6,
    maximumFractionDigits: 8,
  });
}

export function formatCompactUsd(amount: number): string {
  if (!Number.isFinite(amount)) return '—';
  if (amount >= 1_000_000_000) return `$${(amount / 1_000_000_000).toFixed(2)}B`;
  if (amount >= 1_000_000) return `$${(amount / 1_000_000).toFixed(2)}M`;
  if (amount >= 1_000) return `$${(amount / 1_000).toFixed(1)}K`;
  return `$${amount.toFixed(0)}`;
}

export function formatPct(val: number): string {
  if (!Number.isFinite(val)) return '—';
  return `${val >= 0 ? '+' : ''}${val.toFixed(2)}%`;
}

export function formatTime(ts: number | null, lang: 'ar' | 'en'): string {
  if (!ts) return '—';
  try {
    return new Date(ts).toLocaleTimeString(lang === 'ar' ? 'ar-EG' : 'en-US', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return new Date(ts).toISOString().slice(11, 19);
  }
}

export function formatDateTime(ts: number | null, lang: 'ar' | 'en'): string {
  if (!ts) return '—';
  try {
    return new Date(ts).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US', {
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return new Date(ts).toISOString();
  }
}

const TIMEFRAME_MS_MAP: Record<string, number> = {
  '1m': 60_000,
  '3m': 180_000,
  '5m': 300_000,
  '15m': 900_000,
  '30m': 1_800_000,
  '1h': 3_600_000,
  '2h': 7_200_000,
  '4h': 14_400_000,
  '6h': 21_600_000,
  '12h': 43_200_000,
  '1d': 86_400_000,
};

export function timeframeToMs(timeframe: string): number {
  return TIMEFRAME_MS_MAP[timeframe.toLowerCase()] ?? 3_600_000;
}

export function formatDurationShort(ms: number, lang: 'ar' | 'en'): string {
  const safeMs = Math.max(0, ms);
  const totalSec = Math.floor(safeMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hrs = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  if (lang === 'ar') {
    if (days > 0) return `${days}ي ${hrs}س`;
    if (hrs > 0) return `${hrs}س ${mins}د`;
    if (mins > 0) return `${mins}د ${secs}ث`;
    return `${secs}ث`;
  }
  if (days > 0) return `${days}d ${hrs}h`;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export interface CandleRemainingInfo {
  remainingMs: number;
  elapsedPct: number;
  closingSoon: boolean;
  text: string;
}

export function getCandleRemainingInfo(
  timeframe: string,
  nowMs = Date.now(),
  lang: 'ar' | 'en' = 'ar'
): CandleRemainingInfo {
  const tfMs = timeframeToMs(timeframe);
  const elapsedInCandle = ((nowMs % tfMs) + tfMs) % tfMs;
  const remainingMs = Math.max(1000, tfMs - elapsedInCandle);
  const elapsedPct = Math.min(100, Math.max(0, Math.round((elapsedInCandle / tfMs) * 100)));
  const closingSoon = remainingMs <= tfMs * 0.2;
  const short = formatDurationShort(remainingMs, lang);
  return {
    remainingMs,
    elapsedPct,
    closingSoon,
    text: lang === 'ar' ? `متبقي ${short}` : `${short} left`,
  };
}

export interface SignalElapsedInfo {
  elapsedMs: number;
  text: string;
  isFresh: boolean;
}

export function getSignalElapsedInfo(
  timestampMs: number | null | undefined,
  nowMs = Date.now(),
  lang: 'ar' | 'en' = 'ar'
): SignalElapsedInfo {
  if (!timestampMs || !Number.isFinite(timestampMs)) {
    return {
      elapsedMs: 0,
      text: '—',
      isFresh: true,
    };
  }
  const elapsedMs = Math.max(0, nowMs - timestampMs);
  const mins = Math.floor(elapsedMs / 60_000);
  const isFresh = mins <= 15;
  if (mins < 1) {
    return {
      elapsedMs,
      text: lang === 'ar' ? 'الآن' : 'Just now',
      isFresh: true,
    };
  }
  if (mins < 60) {
    return {
      elapsedMs,
      text: lang === 'ar' ? `منذ ${mins} د` : `${mins}m ago`,
      isFresh,
    };
  }
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hrs < 24) {
    return {
      elapsedMs,
      text:
        lang === 'ar'
          ? `منذ ${hrs}س${remMins > 0 ? ` ${remMins}د` : ''}`
          : `${hrs}h${remMins > 0 ? ` ${remMins}m` : ''} ago`,
      isFresh: false,
    };
  }
  const days = Math.floor(hrs / 24);
  return {
    elapsedMs,
    text: lang === 'ar' ? `منذ ${days} يوم` : `${days}d ago`,
    isFresh: false,
  };
}

export interface PumpWindowInfo {
  remainingCandleText: string;
  windowLabel: string;
  urgencyTone: 'emerald' | 'amber' | 'sky' | 'rose';
  remainingPct: number;
}

export function estimatePumpRemainingWindow(
  pump: {
    stage: string;
    distanceToBreakoutPct: number;
    timeframe: string;
    alreadyExtended?: boolean;
  },
  nowMs = Date.now(),
  lang: 'ar' | 'en' = 'ar'
): PumpWindowInfo {
  const candle = getCandleRemainingInfo(pump.timeframe, nowMs, lang);
  const remainingPct = Math.max(5, 100 - candle.elapsedPct);
  const absDist = Math.abs(pump.distanceToBreakoutPct);

  if (pump.alreadyExtended || pump.stage === 'already_pumped') {
    return {
      remainingCandleText: candle.text,
      windowLabel:
        lang === 'ar'
          ? `انتهت نافذة الدخول المبكر (${candle.text} للشمعة)`
          : `Initial window passed (${candle.text} candle)`,
      urgencyTone: 'rose',
      remainingPct,
    };
  }

  if (pump.stage === 'imminent_pump_setup' || absDist <= 1.25) {
    return {
      remainingCandleText: candle.text,
      windowLabel:
        lang === 'ar'
          ? `نافذة دخول قريبة جداً · ${candle.text} لإغلاق ${pump.timeframe}`
          : `Imminent entry window · ${candle.text} (${pump.timeframe})`,
      urgencyTone: 'emerald',
      remainingPct,
    };
  }

  if (pump.stage === 'early_surge') {
    return {
      remainingCandleText: candle.text,
      windowLabel:
        lang === 'ar'
          ? `انطلاقة نشطة · ${candle.text} لإغلاق ${pump.timeframe}`
          : `Active surge · ${candle.text} (${pump.timeframe})`,
      urgencyTone: 'amber',
      remainingPct,
    };
  }

  return {
    remainingCandleText: candle.text,
    windowLabel:
      lang === 'ar'
        ? `تراكم قبل الحركة · ${candle.text} لإغلاق ${pump.timeframe}`
        : `Pre-move coil · ${candle.text} (${pump.timeframe})`,
    urgencyTone: 'sky',
    remainingPct,
  };
}

