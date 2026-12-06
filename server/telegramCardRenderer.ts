import { createRequire } from 'module';
import { calculateBollingerSeries, emaSeries } from '../src/engine/indicators.ts';
import type {
  Candle,
  IgnitionStrategyVote,
  TelegramCardTheme,
  TelegramMessageFormatSettings,
} from '../src/engine/types.ts';
import type { TelegramAlertPayload } from './telegramService.ts';

function escXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function fmtUsd(v: number | undefined): string {
  if (v === undefined || !Number.isFinite(v)) return '—';
  if (v >= 1000) return `$${v.toFixed(2)}`;
  if (v >= 1) return `$${v.toFixed(4)}`;
  if (v >= 0.01) return `$${v.toFixed(5)}`;
  return `$${v.toFixed(7)}`;
}

function fmtCompactPrice(v: number | undefined): string {
  if (v === undefined || !Number.isFinite(v)) return '—';
  if (v >= 1000) return v.toFixed(2);
  if (v >= 1) return v.toFixed(4);
  if (v >= 0.01) return v.toFixed(5);
  return v.toFixed(6);
}

function fmtPctDiff(target: number | undefined, base: number | undefined): string {
  if (
    target === undefined ||
    base === undefined ||
    !Number.isFinite(target) ||
    !Number.isFinite(base) ||
    base <= 0
  ) {
    return '';
  }
  const d = ((target - base) / base) * 100;
  return `${d >= 0 ? '+' : ''}${d.toFixed(2)}%`;
}

function buildFallbackCandles(payload: TelegramAlertPayload): Candle[] {
  const base =
    payload.closedCandlePrice || payload.entryPrice || payload.price || 100;
  const sl = payload.stopLoss ?? base * 0.98;
  const atrEst = Math.max(base * 0.006, Math.abs(base - sl) * 0.55);
  const count = 40;
  const out: Candle[] = [];
  const start = Date.now() - count * 300_000;
  let cur = base * 0.978;

  for (let i = 0; i < count; i++) {
    const progress = i / (count - 1);
    let targetClose = cur;
    if (progress < 0.65) {
      const wave = Math.sin(i * 0.9) * atrEst * 0.45;
      targetClose = base * 0.985 + wave;
    } else if (progress < 0.9) {
      targetClose = base * 0.988 + ((progress - 0.65) / 0.25) * (base * 0.012);
    } else {
      targetClose = i === count - 1 ? payload.price || base : base;
    }

    const o = cur;
    const c = targetClose;
    const h = Math.max(o, c) + atrEst * (0.28 + ((i % 3) * 0.1));
    const l = Math.min(o, c) - atrEst * (0.25 + (((i + 1) % 3) * 0.08));
    const v =
      i >= count - 3
        ? 2600 + (i - (count - 4)) * 700
        : 900 + ((i * 173) % 450);

    out.push({
      openTime: start + i * 300_000,
      closeTime: start + (i + 1) * 300_000 - 1,
      o,
      h,
      l,
      c,
      v,
    });
    cur = c;
  }
  return out;
}

function fmtCompactUsdCard(amount: number | undefined): string {
  if (amount === undefined || !Number.isFinite(amount) || amount <= 0) return '—';
  if (amount >= 1_000_000_000) return `$${(amount / 1_000_000_000).toFixed(2)}B`;
  if (amount >= 1_000_000) return `$${(amount / 1_000_000).toFixed(2)}M`;
  if (amount >= 1_000) return `$${(amount / 1_000).toFixed(1)}K`;
  return `$${amount.toFixed(0)}`;
}

export interface TelegramImportanceMeta {
  tier: 'elite' | 'verified' | 'standard' | 'warning';
  emoji: string;
  accent: string;
  secondaryAccent: string;
  badgeBg: string;
  badgeBorder: string;
  cardBorder: string;
  labelAr: string;
  labelEn: string;
  opportunityGradeAr: string;
  opportunityGradeEn: string;
  adviceAr: string;
  adviceEn: string;
}

export function resolveTelegramImportanceMeta(
  payload: TelegramAlertPayload
): TelegramImportanceMeta {
  const upper = `${payload.alertType} ${payload.alertTypeAr || ''}`.toUpperCase();
  const isWarning =
    payload.importanceTier === 'warning' ||
    upper.includes('FAILED') ||
    upper.includes('OVEREXTENDED') ||
    upper.includes('فشل');

  const votesAligned = payload.strategyVotes
    ? payload.strategyVotes.filter((v) => v.aligned || v.score >= 60).length
    : undefined;
  const aligned = Math.max(votesAligned ?? 0, payload.alignedStrategiesCount ?? 0);
  const rel = payload.reliabilityScore ?? payload.score;
  const score = payload.score;
  const taker = payload.takerBuyPct ?? 50;
  const volRatio = payload.volumeRatio ?? 1;
  const quoteVol = payload.quoteVolumeUsd ?? 0;

  let tier: TelegramImportanceMeta['tier'] = 'standard';
  if (isWarning) {
    tier = 'warning';
  } else if (
    payload.importanceTier === 'elite' ||
    aligned >= 5 ||
    (rel >= 78 && score >= 82) ||
    (aligned >= 4 && rel >= 75 && taker >= 56 && volRatio >= 1.5)
  ) {
    tier = 'elite';
  } else if (
    payload.importanceTier === 'verified' ||
    aligned >= 3 ||
    rel >= 65 ||
    score >= 74 ||
    upper.includes('PRE-BREAKOUT') ||
    upper.includes('EARLY') ||
    upper.includes('PRE-PUMP') ||
    upper.includes('UNUSUAL VOLUME')
  ) {
    tier = 'verified';
  }

  const defaultLabels: Record<
    TelegramImportanceMeta['tier'],
    {
      emoji: string;
      accent: string;
      secondaryAccent: string;
      badgeBg: string;
      badgeBorder: string;
      cardBorder: string;
      labelAr: string;
      labelEn: string;
      oppAr: string;
      oppEn: string;
      advAr: string;
      advEn: string;
    }
  > = {
    elite: {
      emoji: '🟢💎',
      accent: '#10B981',
      secondaryAccent: '#F0B90B',
      badgeBg: '#09271F',
      badgeBorder: '#10B981',
      cardBorder: '#10B981',
      labelAr: 'أهمية قصوى · نخبة',
      labelEn: 'ELITE IMPORTANCE',
      oppAr: quoteVol >= 25_000_000 ? 'فرصة ذهبية عالية السيولة' : 'فرصة نخبة مؤكدة',
      oppEn: quoteVol >= 25_000_000 ? 'Elite High-Liquidity Setup' : 'Elite Confirmed Setup',
      advAr: 'ادخل الآن — فرصة جاهزة ومؤكدة',
      advEn: 'Enter Now — Confirmed Opportunity',
    },
    verified: {
      emoji: '🔵⭐',
      accent: '#38BDF8',
      secondaryAccent: '#10B981',
      badgeBg: '#0C213D',
      badgeBorder: '#38BDF8',
      cardBorder: '#38BDF8',
      labelAr: 'أهمية عالية · موثوقة',
      labelEn: 'HIGH IMPORTANCE',
      oppAr: 'فرصة موثوقة قيد التكوّن',
      oppEn: 'Verified Developing Opportunity',
      advAr: (payload.rsi ?? 55) >= 72 ? 'انتظر تراجعاً بسيطاً ثم ادخل' : 'راقب نقطة الدخول بدقة',
      advEn: (payload.rsi ?? 55) >= 72 ? 'Wait Minor Pullback' : 'Track Entry Zone Closely',
    },
    standard: {
      emoji: '🟡📊',
      accent: '#F0B90B',
      secondaryAccent: '#F59E0B',
      badgeBg: '#271E0B',
      badgeBorder: '#F0B90B',
      cardBorder: '#F0B90B',
      labelAr: 'أهمية متوسطة · متابعة',
      labelEn: 'WATCH PRIORITY',
      oppAr: 'مرشح متابعة فنية',
      oppEn: 'Technical Watch Candidate',
      advAr: 'تريث — بانتظار تأكيد إضافي',
      advEn: 'Wait — Awaiting Extra Confirmation',
    },
    warning: {
      emoji: '🔴⚠️',
      accent: '#EF4444',
      secondaryAccent: '#F97316',
      badgeBg: '#2A0F18',
      badgeBorder: '#EF4444',
      cardBorder: '#EF4444',
      labelAr: 'تحذير فني · حذر',
      labelEn: 'RISK WARNING',
      oppAr: 'مخاطر كسر كاذب أو تشبع',
      oppEn: 'False Breakout / High Risk Alert',
      advAr: 'تجنب الدخول حالياً — راقب الحماية',
      advEn: 'Hold Off — Protect Capital',
    },
  };

  const cfg = defaultLabels[tier];
  return {
    tier,
    emoji: cfg.emoji,
    accent: cfg.accent,
    secondaryAccent: cfg.secondaryAccent,
    badgeBg: cfg.badgeBg,
    badgeBorder: cfg.badgeBorder,
    cardBorder: cfg.cardBorder,
    labelAr: payload.importanceLabelAr || cfg.labelAr,
    labelEn: payload.importanceLabelEn || cfg.labelEn,
    opportunityGradeAr: payload.opportunityGradeAr || cfg.oppAr,
    opportunityGradeEn: payload.opportunityGradeEn || cfg.oppEn,
    adviceAr: payload.adviceAr || cfg.advAr,
    adviceEn: payload.adviceEn || cfg.advEn,
  };
}

function localizeAlertTypeAr(alertType: string): string {
  const upper = alertType.toUpperCase();
  if (upper.includes('IGNITION ENTRY')) return 'بداية انفجار وتوافق شامل';
  if (upper.includes('EXPLODING NOW')) return 'سكالبينغ قيد الانفجار الآن';
  if (upper.includes('SCALPING IGNITION')) return 'شرارة انفجار سكالبينغ';
  if (upper.includes('BREAKOUT CONFIRMED')) return 'اختراق مؤكد';
  if (upper.includes('FAILED BREAKOUT')) return 'تحذير: فشل اختراق';
  if (upper.includes('PRE-PUMP')) return 'تهيؤ ما قبل الضخ';
  if (upper.includes('PRE-BREAKOUT')) return 'ما قبل الاختراق';
  if (upper.includes('EARLY DETECTION')) return 'كشف مبكر للزخم';
  if (upper.includes('STRONG MOMENTUM')) return 'زخم صاعد قوي';
  if (upper.includes('BREAKOUT SIGNAL')) return 'إشارة اختراق فني';
  if (upper.includes('SCALPING SETUP')) return 'فرصة سكالبينغ قوية';
  if (upper.includes('REBOUND')) return 'تشبع بيعي وارتداد';
  if (upper.includes('ELITE HIGH-RELIABILITY')) return 'صفقة مميزة عالية الاعتمادية';
  if (upper.includes('STRONG VERIFIED')) return 'توافق قوي موثوق';
  if (upper.includes('UNUSUAL VOLUME')) return 'ارتفاع حجم تداول غير معتاد';
  if (upper.includes('CONNECTION TEST')) return 'اختبار البطاقة المباشر';
  return alertType;
}

function getStageColors(
  payload: TelegramAlertPayload,
  displayLabel?: string
): {
  accent: string;
  badgeBg: string;
  badgeBorder: string;
  label: string;
} {
  const meta = resolveTelegramImportanceMeta(payload);
  return {
    accent: meta.accent,
    badgeBg: meta.badgeBg,
    badgeBorder: meta.badgeBorder,
    label: displayLabel || payload.alertType,
  };
}

function normalizeStrategyVotes(payload: TelegramAlertPayload): IgnitionStrategyVote[] {
  if (payload.strategyVotes && payload.strategyVotes.length > 0) {
    return payload.strategyVotes.slice(0, 8);
  }
  const s = payload.score;
  return [
    { id: 'scalpingExplosion', labelAr: 'انفجار سكالب', labelEn: 'Scalp Explosion', score: s, aligned: s >= 60 },
    { id: 'scalping', labelAr: 'سكالبينغ', labelEn: 'Scalping', score: Math.max(30, s - 6), aligned: s >= 62 },
    { id: 'preBreakout', labelAr: 'قبل الاختراق', labelEn: 'Pre-Breakout', score: Math.max(35, s - 4), aligned: s >= 60 },
    { id: 'earlyDetection', labelAr: 'كشف مبكر', labelEn: 'Early Detect', score: Math.max(40, s - 2), aligned: s >= 58 },
    { id: 'explosion', labelAr: 'ارتداد', labelEn: 'Rebound', score: Math.max(25, s - 24), aligned: s >= 80 },
    { id: 'momentum', labelAr: 'الزخم', labelEn: 'Momentum', score: Math.max(35, s - 8), aligned: s >= 62 },
    { id: 'breakout', labelAr: 'الاختراق', labelEn: 'Breakout', score: Math.max(35, s - 5), aligned: s >= 60 },
    { id: 'mtf', labelAr: 'توافق الفريمات', labelEn: 'MTF Align', score: Math.max(40, s - 10), aligned: s >= 65 },
  ];
}

function getThemePalette(theme: TelegramCardTheme | undefined) {
  if (theme === 'emerald_pro') {
    return {
      bg: '#040E0C',
      cardBg: '#081815',
      innerBg: '#05120F',
      border: '#153830',
      grid: '#0E2822',
      footerBg: '#061310',
      brandAccent: '#10B981',
    };
  }
  if (theme === 'terminal_slate') {
    return {
      bg: '#080D16',
      cardBg: '#0E1625',
      innerBg: '#09101C',
      border: '#23334D',
      grid: '#172338',
      footerBg: '#0A101B',
      brandAccent: '#38BDF8',
    };
  }
  return {
    bg: '#060A13',
    cardBg: '#0B1220',
    innerBg: '#070C16',
    border: '#1B2942',
    grid: '#162238',
    footerBg: '#080D18',
    brandAccent: '#F0B90B',
  };
}

export function renderTelegramSignalCardSvg(
  payload: TelegramAlertPayload,
  format?: Partial<TelegramMessageFormatSettings>
): string {
  const W = 1200;
  const H = 675;
  const pal = getThemePalette(format?.cardTheme);
  const langMode = format?.messageLanguage || 'ar';
  const useArabic = langMode !== 'en';
  const uiFont = 'Noto Kufi Arabic, Noto Sans Arabic, Noto Sans, DejaVu Sans, sans-serif';
  const monoFont = 'JetBrains Mono, Liberation Mono, monospace';

  const showLevels = format?.includeEntryExitMatrix !== false;
  const showWatchZone = format?.includeWatchZone !== false;
  const showRR = format?.includeRiskRewardRatio !== false;
  const tpMode = format?.tpDisplayMode || 'all_3';
  const showIndicators = format?.includeIndicators !== false;
  const showConfluence = format?.includeStrategyConfluence !== false;
  const headerBrand = format?.customHeaderTag?.trim()
    ? `BINANCE SMART SCANNER AI · ${format.customHeaderTag.trim().slice(0, 32)}`
    : 'BINANCE SMART SCANNER AI';
  const footerNote = format?.customFooterNote?.trim()
    ? format.customFooterNote.trim().slice(0, 44)
    : useArabic
      ? 'تحليل فني فقط'
      : 'Technical Analysis Only';

  const displayStageLabel = useArabic
    ? payload.alertTypeAr || localizeAlertTypeAr(payload.alertType)
    : payload.alertType;
  const impMeta = resolveTelegramImportanceMeta(payload);
  const stage = getStageColors(payload, displayStageLabel);

  const baseAsset = payload.symbol.endsWith('USDT')
    ? payload.symbol.slice(0, -4)
    : payload.symbol;
  const quoteAsset = payload.symbol.endsWith('USDT') ? 'USDT' : '';
  const tfUpper = payload.timeframe.toUpperCase();
  const timeUtc = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';

  const chg = payload.priceChangePercent;
  const chgStr =
    chg !== undefined ? `${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%` : '—';
  const chgColor = chg === undefined ? '#94A3B8' : chg >= 0 ? '#10B981' : '#EF4444';
  const chgBg = chg === undefined ? pal.innerBg : chg >= 0 ? '#0A2720' : '#2A1018';
  const chgBorder = chg === undefined ? pal.border : chg >= 0 ? '#10B981' : '#EF4444';

  const candles =
    payload.candles && payload.candles.length >= 16
      ? payload.candles.slice(-45)
      : buildFallbackCandles(payload);

  const closes = candles.map((c) => c.c);
  const ema9 = emaSeries(closes, 9);
  const ema21 = emaSeries(closes, 21);
  const bb = calculateBollingerSeries(closes, 20, 2);

  // Chart Box coordinates
  const CX = 24;
  const CY = 104;
  const CW = 696;
  const CH = 518;
  const plotLeft = CX + 14;
  const plotRight = CX + CW - 92;
  const plotTop = CY + 42;
  const plotBottom = CY + CH - 90;
  const volTop = plotBottom + 14;
  const volBottom = CY + CH - 14;

  // Determine vertical price domain spanning candles + key nearby levels
  let minP = Math.min(...candles.map((c) => c.l));
  let maxP = Math.max(...candles.map((c) => c.h));
  const includePrices: number[] = [];
  if (payload.price) includePrices.push(payload.price);
  if (payload.entryPrice) includePrices.push(payload.entryPrice);
  if (payload.stopLoss) includePrices.push(payload.stopLoss);
  if (payload.tp1) includePrices.push(payload.tp1);
  if (tpMode !== 'tp1_only' && payload.tp2) includePrices.push(payload.tp2);
  if (tpMode === 'all_3' && payload.tp3 && payload.tp3 <= maxP * 1.12) includePrices.push(payload.tp3);

  for (const p of includePrices) {
    if (Number.isFinite(p) && p > 0) {
      if (p < minP) minP = p;
      if (p > maxP) maxP = p;
    }
  }
  const pad = Math.max((maxP - minP) * 0.1, maxP * 0.003);
  minP -= pad;
  maxP += pad;
  const span = Math.max(maxP - minP, 1e-9);

  const toY = (p: number) =>
    plotTop + ((maxP - p) / span) * (plotBottom - plotTop);
  const stepX = (plotRight - plotLeft) / Math.max(candles.length, 1);
  const candleW = Math.max(4, Math.min(11, stepX * 0.62));
  const maxVol = Math.max(...candles.map((c) => c.v), 1);

  // Build SVG gridlines
  const gridParts: string[] = [];
  for (let g = 0; g <= 4; g++) {
    const gy = plotTop + (g / 4) * (plotBottom - plotTop);
    const gp = maxP - (g / 4) * span;
    gridParts.push(
      `<line x1="${plotLeft}" y1="${gy.toFixed(1)}" x2="${plotRight}" y2="${gy.toFixed(1)}" stroke="${pal.grid}" stroke-width="1"/>`
    );
    gridParts.push(
      `<text x="${plotRight + 8}" y="${(gy + 4).toFixed(1)}" fill="#64748B" font-size="11" font-family="${monoFont}">${escXml(fmtCompactPrice(gp))}</text>`
    );
  }

  // Bollinger Channel Polygon + Upper/Lower lines
  const bbUpperPts: string[] = [];
  const bbLowerPts: string[] = [];
  const ema9Pts: string[] = [];
  const ema21Pts: string[] = [];

  candles.forEach((_, idx) => {
    const x = (plotLeft + idx * stepX + stepX / 2).toFixed(1);
    bbUpperPts.push(`${x},${toY(bb[idx].upper).toFixed(1)}`);
    bbLowerPts.push(`${x},${toY(bb[idx].lower).toFixed(1)}`);
    ema9Pts.push(`${x},${toY(ema9[idx]).toFixed(1)}`);
    ema21Pts.push(`${x},${toY(ema21[idx]).toFixed(1)}`);
  });
  const bbPolygonPts = [...bbUpperPts, ...bbLowerPts.slice().reverse()].join(' ');

  // Candlesticks + Volume Bars
  const candleSvgs: string[] = [];
  const volSvgs: string[] = [];
  candles.forEach((c, idx) => {
    const cx = plotLeft + idx * stepX + stepX / 2;
    const isUp = c.c >= c.o;
    const col = isUp ? '#10B981' : '#EF4444';
    const yH = toY(c.h);
    const yL = toY(c.l);
    const yO = toY(c.o);
    const yC = toY(c.c);
    const topBody = Math.min(yO, yC);
    const bodyH = Math.max(1.8, Math.abs(yC - yO));

    candleSvgs.push(
      `<line x1="${cx.toFixed(1)}" y1="${yH.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${yL.toFixed(1)}" stroke="${col}" stroke-width="1.3"/>`
    );
    candleSvgs.push(
      `<rect x="${(cx - candleW / 2).toFixed(1)}" y="${topBody.toFixed(1)}" width="${candleW.toFixed(1)}" height="${bodyH.toFixed(1)}" rx="1" fill="${col}"/>`
    );

    const vh = Math.max(2, (c.v / maxVol) * (volBottom - volTop));
    volSvgs.push(
      `<rect x="${(cx - candleW / 2).toFixed(1)}" y="${(volBottom - vh).toFixed(1)}" width="${candleW.toFixed(1)}" height="${vh.toFixed(1)}" fill="${col}" fill-opacity="0.38"/>`
    );
  });

  // Reference Price Level Lines (Entry, SL, TP1, TP2, TP3, Live)
  interface LevelLine {
    label: string;
    price: number;
    color: string;
    textCol: string;
    dashed: boolean;
  }
  const levels: LevelLine[] = [];
  if (tpMode === 'all_3' && payload.tp3 && payload.tp3 <= maxP) {
    levels.push({ label: 'TP3', price: payload.tp3, color: '#10B981', textCol: '#060A13', dashed: true });
  }
  if (tpMode !== 'tp1_only' && payload.tp2 && payload.tp2 <= maxP) {
    levels.push({ label: 'TP2', price: payload.tp2, color: '#10B981', textCol: '#060A13', dashed: true });
  }
  if (payload.tp1 && payload.tp1 <= maxP) {
    levels.push({ label: 'TP1', price: payload.tp1, color: '#34D399', textCol: '#060A13', dashed: true });
  }
  if (payload.entryPrice) {
    levels.push({ label: 'ENTRY', price: payload.entryPrice, color: '#F0B90B', textCol: '#060A13', dashed: true });
  }
  if (payload.stopLoss) {
    levels.push({ label: 'SL', price: payload.stopLoss, color: '#EF4444', textCol: '#FFFFFF', dashed: true });
  }
  if (payload.price) {
    levels.push({ label: 'LIVE', price: payload.price, color: '#38BDF8', textCol: '#060A13', dashed: false });
  }

  // De-overlap right-axis price tags cleanly
  const sortedLevels = levels
    .map((lv) => ({ ...lv, rawY: Math.max(plotTop + 8, Math.min(plotBottom - 8, toY(lv.price))) }))
    .sort((a, b) => a.rawY - b.rawY);

  const labelYPositions: number[] = [];
  for (let i = 0; i < sortedLevels.length; i++) {
    let yPos = sortedLevels[i].rawY;
    if (i > 0 && yPos - labelYPositions[i - 1] < 19) {
      yPos = labelYPositions[i - 1] + 19;
    }
    labelYPositions.push(Math.min(plotBottom - 6, yPos));
  }

  const levelSvgs = sortedLevels
    .map((lv, idx) => {
      const ly = lv.rawY.toFixed(1);
      const tagY = labelYPositions[idx];
      const dash = lv.dashed ? ' stroke-dasharray="5,4"' : '';
      return [
        `<line x1="${plotLeft}" y1="${ly}" x2="${plotRight}" y2="${ly}" stroke="${lv.color}" stroke-width="${lv.dashed ? '1.2' : '1.6'}"${dash} stroke-opacity="0.9"/>`,
        `<rect x="${plotRight + 2}" y="${(tagY - 9).toFixed(1)}" width="84" height="17" rx="3" fill="${lv.color}"/>`,
        `<text x="${plotRight + 44}" y="${(tagY + 3).toFixed(1)}" text-anchor="middle" fill="${lv.textCol}" font-size="10" font-weight="700" font-family="${monoFont}">${lv.label} ${escXml(fmtCompactPrice(lv.price))}</text>`,
      ].join('');
    })
    .join('');

  // Right Panel: Trade Ticket & Metrics & 8-Strategy Heatmap
  const RX = 736;
  const RW = 440;
  const entryP = payload.entryPrice;

  const ticketRows: Array<{
    tag: string;
    label: string;
    value: string;
    diff: string;
    color: string;
    rowBg?: string;
    rowBorder?: string;
  }> = showLevels
    ? [
        {
          tag: 'ENTRY',
          label: useArabic ? 'منطقة الدخول' : 'ENTRY ZONE',
          value: fmtUsd(payload.entryPrice),
          diff: payload.closedCandlePrice
            ? `${useArabic ? 'إغلاق' : 'CLOSE'} ${fmtUsd(payload.closedCandlePrice)}`
            : '',
          color: '#F0B90B',
          rowBg: '#16140A',
          rowBorder: '#57430D',
        },
        {
          tag: 'SL',
          label: useArabic ? 'وقف الخسارة' : 'STOP LOSS',
          value: fmtUsd(payload.stopLoss),
          diff: fmtPctDiff(payload.stopLoss, entryP),
          color: '#EF4444',
          rowBg: '#1C0D14',
          rowBorder: '#5C1B29',
        },
        {
          tag: 'TP1',
          label: useArabic ? 'الهدف الأول' : 'TARGET 1',
          value: fmtUsd(payload.tp1),
          diff: fmtPctDiff(payload.tp1, entryP),
          color: '#34D399',
          rowBg: '#091E19',
          rowBorder: '#134E3F',
        },
        ...(tpMode !== 'tp1_only'
          ? [
              {
                tag: 'TP2',
                label: useArabic ? 'الهدف الثاني' : 'TARGET 2',
                value: fmtUsd(payload.tp2),
                diff: fmtPctDiff(payload.tp2, entryP),
                color: '#10B981',
                rowBg: '#09221C',
                rowBorder: '#155E4B',
              },
            ]
          : []),
        ...(tpMode === 'all_3'
          ? [
              {
                tag: 'TP3',
                label: useArabic ? 'الهدف الثالث' : 'TARGET 3',
                value: fmtUsd(payload.tp3),
                diff: fmtPctDiff(payload.tp3, entryP),
                color: '#22C55E',
                rowBg: '#0B2820',
                rowBorder: '#19755C',
              },
            ]
          : []),
      ]
    : [
        {
          tag: 'LIVE',
          label: useArabic ? 'السعر المباشر' : 'LIVE PRICE',
          value: fmtUsd(payload.price),
          diff: chgStr,
          color: '#FFFFFF',
        },
        {
          tag: 'CLOSE',
          label: useArabic ? 'إغلاق الشمعة' : 'CLOSED BAR',
          value: fmtUsd(payload.closedCandlePrice),
          diff: tfUpper,
          color: '#94A3B8',
        },
      ];

  const ticketSvgs = ticketRows
    .map((row, idx) => {
      const boxY = 140 + idx * 31;
      const textY = boxY + 18;
      return [
        row.rowBg
          ? `<rect x="${RX + 14}" y="${boxY}" width="${RW - 28}" height="26" rx="5" fill="${row.rowBg}" stroke="${row.rowBorder || pal.border}" stroke-width="0.9"/>`
          : '',
        `<rect x="${RX + 20}" y="${boxY + 4}" width="46" height="18" rx="4" fill="${row.color}" fill-opacity="0.16" stroke="${row.color}" stroke-opacity="0.55" stroke-width="0.8"/>`,
        `<text x="${RX + 43}" y="${boxY + 16.5}" text-anchor="middle" fill="${row.color}" font-size="10" font-weight="800" font-family="${monoFont}">${row.tag}</text>`,
        `<text x="${RX + 74}" y="${textY}" fill="#CBD5E1" font-size="11" font-weight="600" font-family="${uiFont}">${escXml(row.label)}</text>`,
        `<text x="${RX + RW - 92}" y="${textY}" text-anchor="end" fill="#FFFFFF" font-size="13.5" font-weight="800" font-family="${monoFont}">${escXml(row.value)}</text>`,
        `<text x="${RX + RW - 20}" y="${textY}" text-anchor="end" fill="${row.color}" font-size="11.5" font-weight="700" font-family="${monoFont}">${escXml(row.diff)}</text>`,
      ].join('');
    })
    .join('');

  // Order-Flow & Indicator Metrics Grid (3 cols x 2 rows)
  const metricCells = [
    {
      label: useArabic ? 'مؤشر RSI' : 'RSI (14)',
      val: payload.rsi !== undefined ? payload.rsi.toFixed(1) : '—',
      col:
        payload.rsi !== undefined && payload.rsi >= 50 && payload.rsi <= 74
          ? '#10B981'
          : '#E2E8F0',
    },
    {
      label: useArabic ? 'انضغاط BB' : 'BB SQUEEZE',
      val:
        payload.bbWidthPercentile !== undefined
          ? `P${Math.round(payload.bbWidthPercentile)}`
          : '—',
      col:
        payload.bbWidthPercentile !== undefined && payload.bbWidthPercentile <= 30
          ? '#3B82F6'
          : '#E2E8F0',
    },
    {
      label: useArabic ? 'قفزة الفوليوم' : 'VOL SURGE',
      val:
        payload.volumeRatio !== undefined
          ? `${payload.volumeRatio.toFixed(2)}x`
          : '—',
      col:
        payload.volumeRatio !== undefined && payload.volumeRatio >= 1.6
          ? '#F0B90B'
          : '#E2E8F0',
    },
    {
      label: useArabic ? 'سيولة الشراء' : 'TAKER BUY',
      val:
        payload.takerBuyPct !== undefined
          ? `${payload.takerBuyPct.toFixed(1)}%`
          : '—',
      col:
        payload.takerBuyPct !== undefined && payload.takerBuyPct >= 56
          ? '#10B981'
          : '#E2E8F0',
    },
    {
      label: useArabic ? 'تسارع الصفقات' : 'TRADES SURGE',
      val:
        payload.tradesSurgeRatio !== undefined
          ? `${payload.tradesSurgeRatio.toFixed(2)}x`
          : '—',
      col:
        payload.tradesSurgeRatio !== undefined && payload.tradesSurgeRatio >= 1.7
          ? '#F0B90B'
          : '#E2E8F0',
    },
    {
      label: useArabic ? 'السبريد' : 'SPREAD',
      val:
        payload.spreadPct !== undefined && payload.spreadPct !== null
          ? `${payload.spreadPct.toFixed(3)}%`
          : '—',
      col: '#94A3B8',
    },
  ];

  const metricsSvgs = metricCells
    .map((m, idx) => {
      const colIdx = idx % 3;
      const rowIdx = Math.floor(idx / 3);
      const cellW = 132;
      const cellH = 42;
      const mx = RX + 14 + colIdx * (cellW + 8);
      const my = 304 + rowIdx * (cellH + 6);
      return [
        `<rect x="${mx}" y="${my}" width="${cellW}" height="${cellH}" rx="6" fill="${pal.innerBg}" stroke="${pal.border}" stroke-width="1"/>`,
        `<text x="${mx + 9}" y="${my + 15}" fill="#64748B" font-size="9.5" font-weight="600" font-family="${uiFont}">${escXml(m.label)}</text>`,
        `<text x="${mx + 9}" y="${my + 33}" fill="${m.col}" font-size="13" font-weight="700" font-family="${monoFont}">${escXml(m.val)}</text>`,
      ].join('');
    })
    .join('');

  // Opportunity Intelligence & Beginner Advice Banner inside Right Panel (y = 400..440)
  const oppGradeLabel = useArabic ? impMeta.opportunityGradeAr : impMeta.opportunityGradeEn;
  const adviceBannerLabel = useArabic ? impMeta.adviceAr : impMeta.adviceEn;
  const liqLabel = payload.quoteVolumeUsd ? fmtCompactUsdCard(payload.quoteVolumeUsd) : '';
  const windowBannerLabel = useArabic
    ? payload.entryWindowTextAr || `${tfUpper} قيد الرصد`
    : payload.entryWindowTextEn || `${tfUpper} Live Window`;

  // 8-Strategy Confluence Bars (tiered color coding by strategy score)
  const votes = normalizeStrategyVotes(payload);
  const votesSvgs = votes
    .map((v, idx) => {
      const colIdx = idx % 2;
      const rowIdx = Math.floor(idx / 2);
      const boxW = 198;
      const vx = RX + 14 + colIdx * (boxW + 14);
      const vy = 481 + rowIdx * 34;
      const fillW = Math.max(2, Math.min(boxW, (v.score / 100) * boxW));
      const barCol =
        v.score >= 75
          ? '#10B981'
          : v.score >= 60
            ? '#38BDF8'
            : v.score >= 45
              ? '#F0B90B'
              : '#475569';
      const voteName = useArabic && v.labelAr ? v.labelAr : v.labelEn;
      return [
        `<text x="${vx}" y="${vy}" fill="#CBD5E1" font-size="10.5" font-weight="600" font-family="${uiFont}">${escXml(voteName.slice(0, 16))}</text>`,
        `<text x="${vx + boxW}" y="${vy}" text-anchor="end" fill="${barCol}" font-size="10.5" font-weight="700" font-family="${monoFont}">${Math.round(v.score)}</text>`,
        `<rect x="${vx}" y="${vy + 5}" width="${boxW}" height="6" rx="3" fill="#0F182A"/>`,
        `<rect x="${vx}" y="${vy + 5}" width="${fillW.toFixed(1)}" height="6" rx="3" fill="${barCol}"/>`,
      ].join('');
    })
    .join('');

  const rawReason = useArabic
    ? payload.reasonAr || payload.statusAr || payload.reason || payload.status
    : payload.reason || payload.status;
  const reasonLine = (rawReason || 'إشارة فنية متعددة المؤشرات')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 74);

  const alignedLabel =
    payload.alignedStrategiesCount !== undefined && payload.totalStrategies
      ? useArabic
        ? `توافق ${payload.alignedStrategiesCount}/${payload.totalStrategies}`
        : `${payload.alignedStrategiesCount}/${payload.totalStrategies} ALIGNED`
      : 'MULTI-ENGINE';

  const rrLabel =
    payload.riskRewardRatio !== undefined
      ? useArabic
        ? `العائد 1 : ${payload.riskRewardRatio}`
        : `R:R ${payload.riskRewardRatio}:1`
      : '';

  const tpRangeTag =
    tpMode === 'tp1_only' ? 'TP1' : tpMode === 'tp1_tp2' ? 'TP1–TP2' : 'TP1–TP3';
  const watchLabel =
    showWatchZone && payload.entryProximity
      ? ` · ${payload.entryProximity.slice(0, 24)}`
      : '';
  const rightTopTag = [showLevels && showRR ? rrLabel : '', watchLabel ? watchLabel.replace(/^ · /, '') : '']
    .filter(Boolean)
    .join(' · ');

  const importanceTagText = useArabic ? impMeta.labelAr : impMeta.labelEn;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <!-- Background Canvas -->
  <rect width="${W}" height="${H}" fill="${pal.bg}"/>
  <!-- Outer Importance Accent Frame -->
  <rect x="6" y="6" width="${W - 12}" height="${H - 12}" rx="14" fill="none" stroke="${impMeta.cardBorder}" stroke-opacity="0.35" stroke-width="1.5"/>

  <!-- Top Institutional Header Bar -->
  <rect x="24" y="14" width="${W - 48}" height="78" rx="10" fill="${pal.cardBg}" stroke="${impMeta.cardBorder}" stroke-opacity="0.6" stroke-width="1.2"/>
  <rect x="24" y="14" width="${W - 48}" height="4" rx="2" fill="${impMeta.accent}"/>
  <text x="42" y="34" fill="${impMeta.secondaryAccent}" font-size="10.5" font-weight="700" letter-spacing="1" font-family="${uiFont}">${escXml(headerBrand)}</text>

  <!-- Clear Coin Name Badge -->
  <text x="42" y="70" fill="#FFFFFF" font-size="27" font-weight="900" font-family="${monoFont}">${escXml(baseAsset)}<tspan fill="${pal.brandAccent}" font-size="16" font-weight="700">${quoteAsset ? ` / ${quoteAsset}` : ''}</tspan></text>

  <!-- Timeframe, Alert Stage & Importance Tier Tags -->
  <rect x="242" y="44" width="48" height="28" rx="6" fill="${pal.innerBg}" stroke="${pal.border}" stroke-width="1"/>
  <text x="266" y="62" text-anchor="middle" fill="#E2E8F0" font-size="12" font-weight="800" font-family="${monoFont}">${escXml(tfUpper)}</text>

  <rect x="296" y="44" width="184" height="28" rx="6" fill="${stage.badgeBg}" stroke="${stage.badgeBorder}" stroke-width="1.1"/>
  <text x="388" y="62" text-anchor="middle" fill="${stage.accent}" font-size="11" font-weight="700" font-family="${uiFont}">${escXml(stage.label.slice(0, 22))}</text>

  <rect x="486" y="44" width="144" height="28" rx="6" fill="${impMeta.badgeBg}" stroke="${impMeta.secondaryAccent}" stroke-width="1"/>
  <text x="558" y="62" text-anchor="middle" fill="${impMeta.secondaryAccent}" font-size="10.5" font-weight="800" font-family="${uiFont}">${escXml(importanceTagText.slice(0, 20))}</text>

  <!-- Live Price -->
  <text x="752" y="36" text-anchor="end" fill="#64748B" font-size="10" font-weight="600" font-family="${uiFont}">${useArabic ? 'السعر المباشر' : 'LIVE SPOT PRICE'}</text>
  <text x="752" y="69" text-anchor="end" fill="#FFFFFF" font-size="21" font-weight="800" font-family="${monoFont}">${escXml(fmtUsd(payload.price))}</text>

  <!-- LARGE Distinctive Percentage Highlight Box -->
  <rect x="766" y="21" width="186" height="62" rx="9" fill="${chgBg}" stroke="${chgBorder}" stroke-width="1.5"/>
  <text x="859" y="38" text-anchor="middle" fill="#CBD5E1" font-size="10" font-weight="700" font-family="${uiFont}">${useArabic ? 'التغيّر 24س' : '24H CHANGE'}</text>
  <text x="859" y="70" text-anchor="middle" fill="${chgColor}" font-size="26" font-weight="900" font-family="${monoFont}">${escXml(chgStr)}</text>

  <!-- Score & Reliability Box -->
  <rect x="964" y="21" width="196" height="62" rx="9" fill="${pal.innerBg}" stroke="${impMeta.accent}" stroke-width="1.5"/>
  <text x="1062" y="38" text-anchor="middle" fill="#94A3B8" font-size="10" font-weight="700" font-family="${uiFont}">${useArabic ? 'الدرجة · الاعتمادية' : 'SCORE · RELIABILITY'}</text>
  <text x="1062" y="69" text-anchor="middle" fill="${impMeta.accent}" font-size="22" font-weight="900" font-family="${monoFont}">${payload.score}<tspan fill="#64748B" font-size="12">/100</tspan>${payload.reliabilityScore !== undefined ? `<tspan fill="#38BDF8" font-size="16" font-weight="800"> · ${payload.reliabilityScore}%</tspan>` : ''}</text>

  <!-- Left Candlestick Chart Panel -->
  <rect x="${CX}" y="${CY}" width="${CW}" height="${CH}" rx="10" fill="${pal.cardBg}" stroke="${pal.border}" stroke-width="1"/>
  <text x="${CX + 16}" y="${CY + 24}" fill="#E2E8F0" font-size="12.5" font-weight="700" font-family="${uiFont}">${escXml(payload.symbol)} · ${escXml(tfUpper)} ${useArabic ? 'الشموع المغلقة والمستويات' : 'CLOSED CANDLES + LEVELS'}</text>

  <!-- Legend inside chart header -->
  <circle cx="${CX + 408}" cy="${CY + 20}" r="3.5" fill="#F0B90B"/>
  <text x="${CX + 416}" y="${CY + 24}" fill="#94A3B8" font-size="10.5" font-family="${monoFont}">EMA 9</text>
  <circle cx="${CX + 468}" cy="${CY + 20}" r="3.5" fill="#3B82F6"/>
  <text x="${CX + 476}" y="${CY + 24}" fill="#94A3B8" font-size="10.5" font-family="${monoFont}">EMA 21</text>
  <rect x="${CX + 530}" y="${CY + 16}" width="10" height="8" rx="2" fill="#3B82F6" fill-opacity="0.3" stroke="#3B82F6" stroke-width="0.8"/>
  <text x="${CX + 545}" y="${CY + 24}" fill="#94A3B8" font-size="10.5" font-family="${monoFont}">BB(20,2)</text>

  <!-- Plot Grid & Bollinger Envelope & EMA Lines -->
  ${gridParts.join('')}
  <polygon points="${bbPolygonPts}" fill="#3B82F6" fill-opacity="0.06"/>
  <polyline points="${bbUpperPts.join(' ')}" fill="none" stroke="#3B82F6" stroke-opacity="0.35" stroke-width="1" stroke-dasharray="3,3"/>
  <polyline points="${bbLowerPts.join(' ')}" fill="none" stroke="#3B82F6" stroke-opacity="0.35" stroke-width="1" stroke-dasharray="3,3"/>
  <polyline points="${ema21Pts.join(' ')}" fill="none" stroke="#3B82F6" stroke-width="1.6"/>
  <polyline points="${ema9Pts.join(' ')}" fill="none" stroke="#F0B90B" stroke-width="1.8"/>

  <!-- Volume Separator & Bars -->
  <line x1="${plotLeft}" y1="${plotBottom + 6}" x2="${plotRight}" y2="${plotBottom + 6}" stroke="${pal.grid}" stroke-width="1"/>
  ${volSvgs.join('')}

  <!-- Candlesticks & Level Lines -->
  ${candleSvgs.join('')}
  ${showLevels ? levelSvgs : ''}

  <!-- Right Panel: Trade Levels, Opportunity Intelligence & 8-Strategy Confluence -->
  <rect x="${RX}" y="${CY}" width="${RW}" height="${CH}" rx="10" fill="${pal.cardBg}" stroke="${impMeta.cardBorder}" stroke-opacity="0.5" stroke-width="1"/>
  <text x="${RX + 14}" y="${CY + 24}" fill="${pal.brandAccent}" font-size="12" font-weight="700" font-family="${uiFont}">${showLevels ? (useArabic ? `المستويات والأهداف (${tpRangeTag})` : `ATR LEVELS (${tpRangeTag})`) : (useArabic ? 'ملخص السعر' : 'PRICE SNAPSHOT')}</text>
  <text x="${RX + RW - 14}" y="${CY + 24}" text-anchor="end" fill="${impMeta.accent}" font-size="10.5" font-weight="700" font-family="${uiFont}">${escXml(rightTopTag)}</text>

  ${ticketSvgs}

  <line x1="${RX + 14}" y1="297" x2="${RX + RW - 14}" y2="297" stroke="${pal.border}" stroke-width="1"/>
  ${showIndicators ? metricsSvgs : `<text x="${RX + 14}" y="355" fill="#64748B" font-size="11.5" font-family="${uiFont}">${useArabic ? 'المؤشرات مخفية حسب الإعداد' : 'Indicator telemetry hidden by user format preset'}</text>`}

  <!-- Opportunity Intelligence & Decision Advice Strip -->
  <rect x="${RX + 14}" y="401" width="${RW - 28}" height="40" rx="6" fill="${impMeta.badgeBg}" stroke="${impMeta.accent}" stroke-opacity="0.65" stroke-width="1"/>
  <text x="${RX + 24}" y="417" fill="${impMeta.accent}" font-size="10.5" font-weight="800" font-family="${uiFont}">${escXml((useArabic ? `مركز الفرص: ${oppGradeLabel}` : `OPPORTUNITY INTEL: ${oppGradeLabel}`).slice(0, 38))}${liqLabel ? ` · ${escXml(liqLabel)}` : ''}</text>
  <text x="${RX + 24}" y="433" fill="#E2E8F0" font-size="10" font-weight="700" font-family="${uiFont}">${escXml(adviceBannerLabel.slice(0, 36))}</text>
  <text x="${RX + RW - 22}" y="433" text-anchor="end" fill="${impMeta.secondaryAccent}" font-size="9.5" font-weight="700" font-family="${monoFont}">${escXml(windowBannerLabel.slice(0, 26))}</text>

  <line x1="${RX + 14}" y1="448" x2="${RX + RW - 14}" y2="448" stroke="${pal.border}" stroke-width="1"/>
  <text x="${RX + 14}" y="464" fill="#E2E8F0" font-size="11" font-weight="700" font-family="${uiFont}">${useArabic ? 'توافق 8 استراتيجيات · 8-ENGINE CONFLUENCE MATRIX' : '8-ENGINE CONFLUENCE MATRIX'}</text>
  <text x="${RX + RW - 14}" y="464" text-anchor="end" fill="${impMeta.accent}" font-size="11" font-weight="700" font-family="${monoFont}">${escXml(alignedLabel)}</text>

  ${showConfluence ? votesSvgs : `<text x="${RX + 14}" y="500" fill="#64748B" font-size="11.5" font-family="${uiFont}">${useArabic ? 'مصفوفة الاستراتيجيات مخفية' : 'Strategy confluence matrix hidden by format preset'}</text>`}

  <!-- Bottom Analytical Footer Strip -->
  <rect x="24" y="632" width="${W - 48}" height="30" rx="6" fill="${pal.footerBg}" stroke="${pal.grid}" stroke-width="1"/>
  <text x="38" y="651" fill="#CBD5E1" font-size="11" font-family="${uiFont}"><tspan fill="${impMeta.accent}" font-weight="700">${useArabic ? 'الإشارة:' : 'SIGNAL:'}</tspan> ${escXml(reasonLine)}</text>
  <text x="${W - 38}" y="651" text-anchor="end" fill="#64748B" font-size="10.5" font-family="${monoFont}">${escXml(timeUtc)} · ${escXml(footerNote)}</text>
</svg>`;
}

export function renderTelegramSignalCardPng(
  payload: TelegramAlertPayload,
  format?: Partial<TelegramMessageFormatSettings>
): Buffer {
  const require = createRequire(import.meta.url);
  const { Resvg } = require('@resvg/resvg-js') as typeof import('@resvg/resvg-js');
  const svg = renderTelegramSignalCardSvg(payload, format);
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: 1200 },
  });
  return Buffer.from(resvg.render().asPng());
}
