import { Resvg } from '@resvg/resvg-js';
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
  if (v >= 1000) {
    return `$${v.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  if (v >= 1) return `$${v.toFixed(4)}`;
  if (v >= 0.01) return `$${v.toFixed(5)}`;
  return `$${v.toFixed(7)}`;
}

function fmtCompactPrice(v: number | undefined): string {
  if (v === undefined || !Number.isFinite(v)) return '—';
  if (v >= 1000) {
    return v.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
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

function fmtCompactUsdCard(amount: number | undefined): string {
  if (amount === undefined || !Number.isFinite(amount) || amount <= 0) return '—';
  if (amount >= 1_000_000_000) return `$${(amount / 1_000_000_000).toFixed(2)}B`;
  if (amount >= 1_000_000) return `$${(amount / 1_000_000).toFixed(2)}M`;
  if (amount >= 1_000) return `$${(amount / 1_000).toFixed(1)}K`;
  return `$${amount.toFixed(0)}`;
}

function localizeTimeframeAr(tf: string): { num: string; unit: string } {
  const clean = tf.trim().toLowerCase();
  if (clean === '1m') return { num: '1', unit: 'دقيقة' };
  if (clean === '3m') return { num: '3', unit: 'دقائق' };
  if (clean === '5m') return { num: '5', unit: 'دقائق' };
  if (clean === '15m') return { num: '15', unit: 'دقيقة' };
  if (clean === '30m') return { num: '30', unit: 'دقيقة' };
  if (clean === '1h') return { num: '1', unit: 'ساعة' };
  if (clean === '2h') return { num: '2', unit: 'ساعتان' };
  if (clean === '4h') return { num: '4', unit: 'ساعات' };
  if (clean === '1d') return { num: '1', unit: 'يوم' };
  return { num: tf.toUpperCase(), unit: '' };
}

function stripMixedSymbolsForArabic(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/[·|•]+/g, '، ')
    .replace(/[.。]+$/g, '')
    .trim();
}

function wrapLines(text: string, maxChars: number, maxLines: number): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (lines.length >= maxLines) break;
      current = word.length > maxChars ? `${word.slice(0, maxChars - 1)}…` : word;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && words.length > 0) {
    const joined = lines.join(' ');
    if (joined.length + 2 < clean.length) {
      lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, Math.max(4, maxChars - 2))}…`;
    }
  }
  return lines;
}

export type TelegramCardGrade = 'A' | 'B' | 'C' | 'REJECT';

export interface TelegramGradePalette {
  grade: TelegramCardGrade;
  arcLetter: string;
  primary: string;
  strong: string;
  secondary: string;
  glowA: string;
  glowB: string;
  cardBg: string;
  boxBg: string;
  innerBg: string;
  boxBorder: string;
  frameBorder: string;
  pillBg: string;
  pillBorder: string;
  adviceBg: string;
  adviceBorder: string;
  arcStops: [string, string, string];
  gradeTagAr: string;
  gradeTagEn: string;
  gaugeLabelAr: string;
  gaugeLabelEn: string;
  riskLabelAr: string;
  riskLabelEn: string;
  marketStatusAr: string;
  marketStatusEn: string;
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
    payload.proGrade === 'REJECT' ||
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
    payload.proGrade === 'A' ||
    payload.importanceTier === 'elite' ||
    aligned >= 5 ||
    (rel >= 78 && score >= 82) ||
    (aligned >= 4 && rel >= 75 && taker >= 56 && volRatio >= 1.5)
  ) {
    tier = 'elite';
  } else if (
    payload.proGrade === 'B' ||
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
      secondaryAccent: '#22D3EE',
      badgeBg: '#09271F',
      badgeBorder: '#10B981',
      cardBorder: '#10B981',
      labelAr: 'درجة A · أهمية قصوى',
      labelEn: 'GRADE A · ELITE IMPORTANCE',
      oppAr: quoteVol >= 25_000_000 ? 'فرصة صاعدة قوية عالية السيولة' : 'فرصة نخبة مؤكدة',
      oppEn: quoteVol >= 25_000_000 ? 'Grade A High-Liquidity Setup' : 'Grade A Confirmed Setup',
      advAr: 'مراقبة الدخول عند إعادة اختبار منطقة الدخول مع تأكيد الحجم.',
      advEn: 'Monitor entry near the optimal zone with volume confirmation.',
    },
    verified: {
      emoji: '🔵⭐',
      accent: '#38BDF8',
      secondaryAccent: '#818CF8',
      badgeBg: '#0C213D',
      badgeBorder: '#38BDF8',
      cardBorder: '#38BDF8',
      labelAr: 'درجة B · فرصة موثوقة',
      labelEn: 'GRADE B · HIGH IMPORTANCE',
      oppAr: 'فرصة موثوقة قيد التكوّن',
      oppEn: 'Grade B Verified Opportunity',
      advAr:
        (payload.rsi ?? 55) >= 72
          ? 'انتظر تراجعاً بسيطاً نحو منطقة الدخول ثم ادخل.'
          : 'راقب نقطة الدخول بدقة مع الالتزام بوقف الخسارة.',
      advEn:
        (payload.rsi ?? 55) >= 72
          ? 'Wait for a minor pullback toward entry before executing.'
          : 'Track the entry zone closely with strict stop discipline.',
    },
    standard: {
      emoji: '🟡📊',
      accent: '#F0B90B',
      secondaryAccent: '#FB923C',
      badgeBg: '#271E0B',
      badgeBorder: '#F0B90B',
      cardBorder: '#F59E0B',
      labelAr: 'درجة C · متابعة مشروطة',
      labelEn: 'GRADE C · WATCH PRIORITY',
      oppAr: 'مرشح متابعة فنية',
      oppEn: 'Grade C Watch Candidate',
      advAr: 'تريث حتى يظهر تأكيد إضافي للحجم والزخم قبل الدخول.',
      advEn: 'Wait — awaiting additional volume and momentum confirmation.',
    },
    warning: {
      emoji: '🔴⚠️',
      accent: '#EF4444',
      secondaryAccent: '#F97316',
      badgeBg: '#2A0F18',
      badgeBorder: '#EF4444',
      cardBorder: '#EF4444',
      labelAr: 'تحذير · مرفوضة فنياً',
      labelEn: 'REJECT · RISK WARNING',
      oppAr: 'مخاطر كسر كاذب أو تعارض استراتيجيات',
      oppEn: 'High Risk / False Breakout Warning',
      advAr: 'تجنب الدخول حالياً والتزم بحماية رأس المال حتى يتضح الاتجاه.',
      advEn: 'Avoid entry now — protect capital until market structure clears.',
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

export function resolveTelegramGradePalette(
  payload: TelegramAlertPayload,
  theme?: TelegramCardTheme
): TelegramGradePalette {
  const imp = resolveTelegramImportanceMeta(payload);
  let grade: TelegramCardGrade;
  if (payload.proGrade) {
    grade = payload.proGrade;
  } else if (imp.tier === 'warning') {
    grade = 'REJECT';
  } else if (imp.tier === 'elite') {
    grade = 'A';
  } else if (imp.tier === 'verified') {
    grade = 'B';
  } else {
    grade = 'C';
  }

  const baseDark =
    theme === 'emerald_pro'
      ? '#05100D'
      : theme === 'terminal_slate'
        ? '#080E1A'
        : '#070D1D';

  const palettes: Record<TelegramCardGrade, TelegramGradePalette> = {
    A: {
      grade: 'A',
      arcLetter: 'A',
      primary: '#34D399',
      strong: '#10B981',
      secondary: '#22D3EE',
      glowA: '#10B981',
      glowB: '#22D3EE',
      cardBg: baseDark,
      boxBg: '#0D172B',
      innerBg: '#091122',
      boxBorder: '#1D494E',
      frameBorder: '#10B981',
      pillBg: '#0A2922',
      pillBorder: '#34D399',
      adviceBg: '#0A2521',
      adviceBorder: '#34D399',
      arcStops: ['#84CC16', '#10B981', '#22D3EE'],
      gradeTagAr: 'فرصة نخبة مؤكدة',
      gradeTagEn: 'ELITE CONFIRMED',
      gaugeLabelAr: 'جودة الأدلة',
      gaugeLabelEn: 'Evidence Grade',
      riskLabelAr: 'منخفضة إلى متوسطة',
      riskLabelEn: 'Low - Medium',
      marketStatusAr: 'مناسب للدخول',
      marketStatusEn: 'Favorable Entry',
    },
    B: {
      grade: 'B',
      arcLetter: 'B',
      primary: '#38BDF8',
      strong: '#0EA5E9',
      secondary: '#818CF8',
      glowA: '#38BDF8',
      glowB: '#6366F1',
      cardBg: baseDark,
      boxBg: '#0D172E',
      innerBg: '#091124',
      boxBorder: '#1E3C66',
      frameBorder: '#38BDF8',
      pillBg: '#0B223D',
      pillBorder: '#38BDF8',
      adviceBg: '#0B203A',
      adviceBorder: '#38BDF8',
      arcStops: ['#22D3EE', '#38BDF8', '#818CF8'],
      gradeTagAr: 'فرصة موثوقة',
      gradeTagEn: 'VERIFIED SETUP',
      gaugeLabelAr: 'جودة الأدلة',
      gaugeLabelEn: 'Evidence Grade',
      riskLabelAr: 'متوسطة',
      riskLabelEn: 'Medium',
      marketStatusAr: 'مراقبة نقطة الدخول',
      marketStatusEn: 'Monitor Entry',
    },
    C: {
      grade: 'C',
      arcLetter: 'C',
      primary: '#FBBF24',
      strong: '#F59E0B',
      secondary: '#FB923C',
      glowA: '#F59E0B',
      glowB: '#FB923C',
      cardBg: '#0E0B06',
      boxBg: '#17130B',
      innerBg: '#110E08',
      boxBorder: '#4E3B16',
      frameBorder: '#F59E0B',
      pillBg: '#2A1F0A',
      pillBorder: '#FBBF24',
      adviceBg: '#261C09',
      adviceBorder: '#F59E0B',
      arcStops: ['#FDE047', '#F59E0B', '#FB923C'],
      gradeTagAr: 'متابعة مشروطة',
      gradeTagEn: 'CONDITIONAL WATCH',
      gaugeLabelAr: 'جودة الأدلة',
      gaugeLabelEn: 'Evidence Grade',
      riskLabelAr: 'متوسطة إلى مرتفعة',
      riskLabelEn: 'Medium - High',
      marketStatusAr: 'انتظار تأكيد إضافي',
      marketStatusEn: 'Await Confirmation',
    },
    REJECT: {
      grade: 'REJECT',
      arcLetter: '!',
      primary: '#FB7185',
      strong: '#EF4444',
      secondary: '#F97316',
      glowA: '#EF4444',
      glowB: '#F97316',
      cardBg: '#13070C',
      boxBg: '#1D0C14',
      innerBg: '#15080F',
      boxBorder: '#5C1E2F',
      frameBorder: '#EF4444',
      pillBg: '#2E0F1A',
      pillBorder: '#FB7185',
      adviceBg: '#290D17',
      adviceBorder: '#FB7185',
      arcStops: ['#FCA5A5', '#EF4444', '#F97316'],
      gradeTagAr: 'تحذير ومستبعدة',
      gradeTagEn: 'RISK WARNING',
      gaugeLabelAr: 'تحذير الجودة',
      gaugeLabelEn: 'Quality Warning',
      riskLabelAr: 'مرتفعة',
      riskLabelEn: 'High Risk',
      marketStatusAr: 'تجنب الدخول حالياً',
      marketStatusEn: 'Avoid Entry',
    },
  };

  return palettes[grade];
}

function localizeAlertTypeAr(alertType: string): string {
  const upper = alertType.toUpperCase();
  if (upper.includes('IGNITION ENTRY')) return 'بداية انفجار وتوافق شامل';
  if (upper.includes('EXPLODING NOW')) return 'سكالبينغ قيد الانفجار الآن';
  if (upper.includes('SCALPING IGNITION')) return 'شرارة انفجار سكالبينغ';
  if (upper.includes('BREAKOUT CONFIRMED')) return 'اختراق مؤكد';
  if (upper.includes('FAILED BREAKOUT')) return 'تحذير فشل اختراق';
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

function normalizeStrategyVotes(payload: TelegramAlertPayload): IgnitionStrategyVote[] {
  if (payload.strategyVotes && payload.strategyVotes.length > 0) {
    return [...payload.strategyVotes].sort((a, b) => b.score - a.score).slice(0, 5);
  }
  const s = payload.score;
  return [
    { id: 'scalpingExplosion', labelAr: 'انفجار سكالب', labelEn: 'Scalp Explosion', score: s, aligned: s >= 60 },
    { id: 'momentum', labelAr: 'الزخم السريع', labelEn: 'Momentum', score: Math.max(35, s - 4), aligned: s >= 62 },
    { id: 'breakout', labelAr: 'الاختراق', labelEn: 'Breakout', score: Math.max(35, s - 6), aligned: s >= 60 },
    { id: 'scalping', labelAr: 'سكالبينغ', labelEn: 'Scalping', score: Math.max(30, s - 8), aligned: s >= 62 },
    { id: 'preBreakout', labelAr: 'قبل الاختراق', labelEn: 'Pre-Breakout', score: Math.max(35, s - 12), aligned: s >= 60 },
  ];
}

function localizeBtcVerdictAr(raw: string | undefined): { label: string; tag: string; negative: boolean } {
  if (!raw?.trim()) {
    return { label: 'مستقر', tag: 'LIVE', negative: false };
  }
  const lower = raw.toLowerCase();
  const negative = /bearish|caution|risk_off|volatile|هابط|حذر/.test(lower);
  const label = /bearish|هابط/.test(lower)
    ? 'هابط'
    : /caution|risk_off|volatile|حذر/.test(lower)
      ? 'حذر ومتقلب'
      : /neutral|محايد/.test(lower)
        ? 'محايد'
        : 'صاعد داعم';
  const tfMatch = raw.match(/\(([^)]+)\)/);
  const tag = tfMatch ? tfMatch[1].slice(0, 14) : '15m / 1h';
  return { label, tag, negative };
}

function iconBulb(x: number, y: number, color: string): string {
  return `<g transform="translate(${x},${y})">
    <circle cx="11" cy="10" r="7" fill="${color}" fill-opacity="0.18" stroke="${color}" stroke-width="1.8"/>
    <path d="M8.5 16.5h5M9.5 19.5h3" stroke="${color}" stroke-width="1.8" stroke-linecap="round"/>
  </g>`;
}

function iconTarget(x: number, y: number, color: string): string {
  return `<g transform="translate(${x},${y})">
    <circle cx="11" cy="11" r="8.5" fill="none" stroke="${color}" stroke-width="1.8"/>
    <circle cx="11" cy="11" r="4.5" fill="none" stroke="${color}" stroke-width="1.6"/>
    <circle cx="11" cy="11" r="1.8" fill="${color}"/>
  </g>`;
}

function iconSignalBars(x: number, y: number, color: string): string {
  return `<g transform="translate(${x},${y})">
    <rect x="2" y="13" width="3.5" height="6" rx="1" fill="${color}"/>
    <rect x="7.5" y="9" width="3.5" height="10" rx="1" fill="${color}"/>
    <rect x="13" y="5" width="3.5" height="14" rx="1" fill="${color}"/>
    <rect x="18.5" y="1" width="3.5" height="18" rx="1" fill="${color}"/>
  </g>`;
}

function iconChart(x: number, y: number, color: string): string {
  return `<g transform="translate(${x},${y})">
    <rect x="1" y="1" width="20" height="20" rx="4" fill="${color}" fill-opacity="0.14" stroke="${color}" stroke-width="1.6"/>
    <path d="M5 14l4-4 3 3 5-6" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  </g>`;
}

function iconGlobe(x: number, y: number, color: string): string {
  return `<g transform="translate(${x},${y})">
    <circle cx="11" cy="11" r="8.5" fill="${color}" fill-opacity="0.12" stroke="${color}" stroke-width="1.7"/>
    <ellipse cx="11" cy="11" rx="4" ry="8.5" fill="none" stroke="${color}" stroke-width="1.4"/>
    <line x1="2.8" y1="11" x2="19.2" y2="11" stroke="${color}" stroke-width="1.4"/>
  </g>`;
}

function iconCheck(x: number, y: number, color: string): string {
  return `<path d="M${x} ${y + 5}l3.5 3.5L${x + 10} ${y + 1}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`;
}

function iconWarn(x: number, y: number, color: string): string {
  return `<g transform="translate(${x},${y})">
    <path d="M6 1L11.5 10.5H0.5Z" fill="${color}" fill-opacity="0.2" stroke="${color}" stroke-width="1.4" stroke-linejoin="round"/>
    <line x1="6" y1="4.5" x2="6" y2="7.5" stroke="${color}" stroke-width="1.4" stroke-linecap="round"/>
    <circle cx="6" cy="9.2" r="0.7" fill="${color}"/>
  </g>`;
}

export function renderTelegramSignalCardSvg(
  payload: TelegramAlertPayload,
  format?: Partial<TelegramMessageFormatSettings>
): string {
  const W = 1200;
  const H = 1140;
  const gp = resolveTelegramGradePalette(payload, format?.cardTheme);
  const impMeta = resolveTelegramImportanceMeta(payload);
  const langMode = format?.messageLanguage || 'ar';
  const useArabic = langMode !== 'en';

  // Use weights 400 and 700 only for Noto Sans Arabic / Noto Kufi Arabic so Resvg never falls back to disconnected glyphs
  const uiFont = 'Noto Sans Arabic, Noto Kufi Arabic, sans-serif';
  const monoFont = 'JetBrains Mono, DejaVu Sans Mono, monospace';

  const showLevels = format?.includeEntryExitMatrix !== false;
  const showRR = format?.includeRiskRewardRatio !== false;
  const tpMode = format?.tpDisplayMode || 'all_3';
  const showIndicators = format?.includeIndicators !== false;
  const showConfluence = format?.includeStrategyConfluence !== false;

  const baseAsset = payload.symbol.endsWith('USDT')
    ? payload.symbol.slice(0, -4)
    : payload.symbol;
  const quoteAsset = payload.symbol.endsWith('USDT') ? 'USDT' : '';
  const pairTitle = quoteAsset ? `${baseAsset}/${quoteAsset}` : payload.symbol;
  const tfUpper = payload.timeframe.toUpperCase();
  const tfParts = localizeTimeframeAr(payload.timeframe);

  const nowDate = payload.detectedAtMs ? new Date(payload.detectedAtMs) : new Date();
  const isoStr = nowDate.toISOString();
  const datePart = isoStr.slice(0, 10).replace(/-/g, '/');
  const timePart = `${isoStr.slice(11, 16)} UTC`;

  const chg = payload.priceChangePercent;
  const chgStr =
    chg !== undefined ? `${chg >= 0 ? '+' : ''}${chg.toFixed(2)}% ${chg >= 0 ? '▲' : '▼'}` : '—';
  const chgColor = chg === undefined ? '#94A3B8' : chg >= 0 ? '#34D399' : '#FB7185';
  const chgBg = chg === undefined ? gp.innerBg : chg >= 0 ? '#0A2720' : '#2C0E18';
  const chgBorder = chg === undefined ? gp.boxBorder : chg >= 0 ? '#34D399' : '#FB7185';

  const displayStageLabel = useArabic
    ? stripMixedSymbolsForArabic(payload.alertTypeAr || localizeAlertTypeAr(payload.alertType))
    : payload.alertType;

  const reliabilityPct = Math.round(
    Math.max(0, Math.min(100, payload.reliabilityScore ?? payload.score))
  );
  const scoreVal = Math.round(Math.max(0, Math.min(100, payload.score)));

  const headerSub = format?.customHeaderTag?.trim()
    ? format.customHeaderTag.trim().slice(0, 42)
    : useArabic
      ? 'تحليل شامل وتوصيات مدروسة ومتابعة دقيقة'
      : 'Full Analysis • Verified Setups • Live Tracking';
  const footerNote = format?.customFooterNote?.trim()
    ? format.customFooterNote.trim().slice(0, 74)
    : useArabic
      ? 'ملاحظة: هذه التحليلات لأغراض تعليمية وتوعوية فقط ولا تشكل نصيحة مالية'
      : 'Note: Technical monitoring and simulated levels only — not financial advice.';

  // Arc Gauge progress along semicircle (M 20 100 A 76 76 0 0 1 172 100)
  const arcRadius = 76;
  const arcLen = Math.PI * arcRadius;
  const arcProgress = Math.max(
    0.2,
    Math.min(1, (gp.grade === 'REJECT' ? 28 : reliabilityPct) / 100)
  );
  const arcDash = (arcLen * arcProgress).toFixed(1);

  const isBtc = baseAsset === 'BTC';
  const coinCircleFill = isBtc ? '#F7931A' : gp.strong;
  const coinGlyph = isBtc ? '₿' : baseAsset.slice(0, 3);
  const coinFontSize = isBtc ? 56 : baseAsset.length <= 2 ? 40 : 30;

  // Analysis Summary + Advice text (pure Arabic lines without mixed LTR tokens that confuse Resvg bidi)
  const votes = normalizeStrategyVotes(payload);
  const alignedCount =
    payload.alignedStrategiesCount ?? votes.filter((v) => v.aligned).length;
  const totalStrat = payload.totalStrategies ?? 8;
  const rawSummary = useArabic
    ? stripMixedSymbolsForArabic(
        payload.reasonAr ||
          payload.statusAr ||
          'إشارات متوافقة مع زخم قوي وزيادة ملحوظة في حجم التداول.'
      )
    : payload.reason ||
      payload.status ||
      'Aligned multi-strategy signals with strong momentum and volume expansion.';
  const summaryLines = wrapLines(rawSummary, 48, 3);

  const rawAdvice = useArabic
    ? stripMixedSymbolsForArabic(payload.adviceAr || impMeta.adviceAr)
    : payload.adviceEn || impMeta.adviceEn;
  const adviceLines = wrapLines(rawAdvice, 44, 2);

  // Important Levels Panel (Left column of Row 1): separate pure Arabic label + pure LTR tag pill + LTR price
  const entryP = payload.entryPrice;
  const levelRows: Array<{
    dotCol: string;
    tag: string;
    label: string;
    value: string;
    diff: string;
    diffCol: string;
  }> = showLevels
    ? [
        {
          dotCol: '#3B82F6',
          tag: 'ENTRY',
          label: useArabic ? 'منطقة الدخول' : 'Optimal Entry',
          value: fmtUsd(payload.entryPrice),
          diff: payload.closedCandlePrice ? fmtCompactPrice(payload.closedCandlePrice) : '',
          diffCol: '#60A5FA',
        },
        {
          dotCol: '#34D399',
          tag: 'TP1',
          label: useArabic ? 'الهدف الأول' : 'Target 1',
          value: fmtUsd(payload.tp1),
          diff: fmtPctDiff(payload.tp1, entryP),
          diffCol: '#34D399',
        },
        ...(tpMode !== 'tp1_only'
          ? [
              {
                dotCol: '#10B981',
                tag: 'TP2',
                label: useArabic ? 'الهدف الثاني' : 'Target 2',
                value: fmtUsd(payload.tp2),
                diff: fmtPctDiff(payload.tp2, entryP),
                diffCol: '#34D399',
              },
            ]
          : []),
        ...(tpMode === 'all_3'
          ? [
              {
                dotCol: '#22C55E',
                tag: 'TP3',
                label: useArabic ? 'الهدف الثالث' : 'Target 3',
                value: fmtUsd(payload.tp3),
                diff: fmtPctDiff(payload.tp3, entryP),
                diffCol: '#4ADE80',
              },
            ]
          : []),
        {
          dotCol: '#FB7185',
          tag: 'SL',
          label: useArabic ? 'مستوى الإبطال' : 'Invalidation / SL',
          value: fmtUsd(payload.stopLoss),
          diff: fmtPctDiff(payload.stopLoss, entryP),
          diffCol: '#FB7185',
        },
      ]
    : [
        {
          dotCol: '#38BDF8',
          tag: 'LIVE',
          label: useArabic ? 'السعر المباشر' : 'Live Spot Price',
          value: fmtUsd(payload.price),
          diff: chgStr,
          diffCol: chgColor,
        },
        {
          dotCol: '#94A3B8',
          tag: 'ENTRY',
          label: useArabic ? 'إغلاق الشمعة' : 'Closed Candle',
          value: fmtUsd(payload.closedCandlePrice),
          diff: tfUpper,
          diffCol: '#94A3B8',
        },
      ];

  // Live Price Track coordinates (y=556..692)
  const trackX = 68;
  const trackW = 1064;
  const slP = payload.stopLoss ?? payload.price * 0.985;
  const enP = payload.entryPrice ?? payload.price;
  const tp1P = payload.tp1 ?? payload.price * 1.015;
  const tp2P = payload.tp2 ?? payload.price * 1.03;
  const tp3P = payload.tp3 ?? payload.price * 1.045;

  const trackStations = [
    { price: slP, sub: useArabic ? 'إبطال' : 'SL', col: '#FB7185', pctX: 0.05 },
    { price: enP, sub: useArabic ? 'دخول' : 'ENTRY', col: '#60A5FA', pctX: 0.27 },
    { price: tp1P, sub: 'TP1', col: '#34D399', pctX: 0.50 },
    ...(tpMode !== 'tp1_only' ? [{ price: tp2P, sub: 'TP2', col: '#34D399', pctX: 0.72 }] : []),
    ...(tpMode === 'all_3' ? [{ price: tp3P, sub: 'TP3', col: '#4ADE80', pctX: 0.94 }] : []),
  ];

  const topTargetP = tpMode === 'all_3' ? tp3P : tpMode === 'tp1_tp2' ? tp2P : tp1P;
  let liveDotRatio = 0.27;
  if (Number.isFinite(payload.price) && topTargetP > slP) {
    if (payload.price <= slP) liveDotRatio = 0.05;
    else if (payload.price <= enP && enP > slP) {
      liveDotRatio = 0.05 + ((payload.price - slP) / (enP - slP)) * 0.22;
    } else if (payload.price <= tp1P && tp1P > enP) {
      liveDotRatio = 0.27 + ((payload.price - enP) / (tp1P - enP)) * 0.23;
    } else {
      liveDotRatio =
        0.5 +
        Math.min(1, (payload.price - tp1P) / Math.max(1e-9, topTargetP - tp1P)) * 0.44;
    }
  }
  const liveDotX = trackX + Math.max(0.03, Math.min(0.97, liveDotRatio)) * trackW;

  // Strategy Votes rows
  const strategyRowsSvg = votes
    .map((v, idx) => {
      const ry = 768 + idx * 32;
      const barX = 696;
      const barW = 290;
      const fillW = Math.max(8, Math.min(barW, (v.score / 100) * barW));
      const isOk = v.aligned || v.score >= 60;
      const scoreColor = isOk ? gp.primary : '#FBBF24';
      const barGradId = isOk ? 'stratBarGood' : 'stratBarWarn';
      const voteLabel = useArabic && v.labelAr ? v.labelAr : v.labelEn;
      return [
        `<text x="1142" y="${ry}" text-anchor="end" fill="#E2E8F0" font-size="16" font-weight="700" font-family="${uiFont}">${escXml(voteLabel.slice(0, 18))}</text>`,
        `<rect x="${barX}" y="${ry - 12}" width="${barW}" height="12" rx="6" fill="#14203A"/>`,
        `<rect x="${barX + (barW - fillW)}" y="${ry - 12}" width="${fillW.toFixed(1)}" height="12" rx="6" fill="url(#${barGradId})"/>`,
        `<text x="676" y="${ry}" text-anchor="end" fill="${scoreColor}" font-size="16" font-weight="700" font-family="${monoFont}">${Math.round(v.score)}</text>`,
        isOk ? iconCheck(632, ry - 11, gp.primary) : iconWarn(630, ry - 11, '#FBBF24'),
      ].join('');
    })
    .join('');

  // Market Context rows (pure Arabic labels on right, clean LTR or pure Arabic values on left)
  const btcInfo = localizeBtcVerdictAr(payload.proBtcContextText);
  const volText = fmtCompactUsdCard(payload.quoteVolumeUsd);
  const rsiVal = payload.rsi !== undefined ? payload.rsi.toFixed(1) : '—';
  const volRatioVal =
    payload.volumeRatio !== undefined ? `${payload.volumeRatio.toFixed(2)}x` : '—';
  const takerVal =
    payload.takerBuyPct !== undefined ? `${payload.takerBuyPct.toFixed(0)}%` : '—';
  const compactTelemetry = showIndicators
    ? `RSI ${rsiVal} | Vol ${volRatioVal} | Buy ${takerVal}`
    : `${reliabilityPct}%`;

  const marketRows = [
    {
      label: useArabic ? 'اتجاه البيتكوين' : 'BTC Regime',
      value: useArabic ? btcInfo.label : btcInfo.tag,
      subMono: useArabic ? `(${btcInfo.tag})` : '',
      valCol: btcInfo.negative ? '#FB7185' : gp.primary,
      isMono: false,
    },
    {
      label: useArabic ? 'حجم التداول اليومي' : '24h Liquidity',
      value: volText,
      subMono: '',
      valCol: '#E2E8F0',
      isMono: true,
    },
    {
      label: useArabic ? 'السيولة والزخم' : 'Flow & RSI',
      value: compactTelemetry,
      subMono: '',
      valCol: '#38BDF8',
      isMono: true,
    },
    {
      label: useArabic ? 'حالة السوق والتقييم' : 'Market Verdict',
      value: useArabic ? gp.marketStatusAr : gp.marketStatusEn,
      subMono: '',
      valCol: gp.primary,
      isMono: false,
    },
  ];

  // Warm indicator cache cleanly if candles exist
  const candles =
    payload.candles && payload.candles.length >= 16
      ? payload.candles.slice(-24)
      : [];
  if (candles.length > 0) {
    const closes = candles.map((c) => c.c);
    emaSeries(closes, 9);
    calculateBollingerSeries(closes, 20, 2);
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <radialGradient id="bgGlowA" cx="85%" cy="8%" r="58%">
      <stop offset="0%" stop-color="${gp.glowA}" stop-opacity="0.24"/>
      <stop offset="100%" stop-color="${gp.cardBg}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="bgGlowB" cx="14%" cy="92%" r="55%">
      <stop offset="0%" stop-color="${gp.glowB}" stop-opacity="0.20"/>
      <stop offset="100%" stop-color="${gp.cardBg}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="boxGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.06"/>
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0.02"/>
    </linearGradient>
    <linearGradient id="gradeArcGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${gp.arcStops[0]}"/>
      <stop offset="50%" stop-color="${gp.arcStops[1]}"/>
      <stop offset="100%" stop-color="${gp.arcStops[2]}"/>
    </linearGradient>
    <linearGradient id="trackGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#EF4444"/>
      <stop offset="25%" stop-color="#F59E0B"/>
      <stop offset="52%" stop-color="#34D399"/>
      <stop offset="100%" stop-color="#10B981"/>
    </linearGradient>
    <linearGradient id="stratBarGood" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${gp.strong}"/>
      <stop offset="100%" stop-color="${gp.primary}"/>
    </linearGradient>
    <linearGradient id="stratBarWarn" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#D97706"/>
      <stop offset="100%" stop-color="#FBBF24"/>
    </linearGradient>
  </defs>

  <!-- Canvas & Grade-Tinted Ambient Card Shell -->
  <rect width="${W}" height="${H}" fill="#050914"/>
  <rect x="14" y="14" width="${W - 28}" height="${H - 28}" rx="26" fill="${gp.cardBg}" stroke="${gp.frameBorder}" stroke-opacity="0.58" stroke-width="1.8"/>
  <rect x="14" y="14" width="${W - 28}" height="${H - 28}" rx="26" fill="url(#bgGlowA)"/>
  <rect x="14" y="14" width="${W - 28}" height="${H - 28}" rx="26" fill="url(#bgGlowB)"/>
  <!-- Top Grade Accent Ribbon -->
  <rect x="44" y="14" width="${W - 88}" height="5" rx="2.5" fill="${gp.primary}"/>

  <!-- 1. TOP HEADER BAR (y=32..126) -->
  <rect x="34" y="32" width="${W - 68}" height="94" rx="18" fill="${gp.boxBg}" stroke="${gp.boxBorder}" stroke-width="1.2"/>
  <rect x="34" y="32" width="${W - 68}" height="94" rx="18" fill="url(#boxGrad)"/>

  <!-- Right Brand Lockup + Logo -->
  <g transform="translate(1062, 43)">
    <circle cx="36" cy="36" r="34" fill="#06130F" stroke="${gp.primary}" stroke-width="2.6"/>
    <rect x="19" y="39" width="8" height="15" rx="1.5" fill="${gp.strong}"/>
    <rect x="32" y="29" width="8" height="25" rx="1.5" fill="${gp.primary}"/>
    <rect x="45" y="18" width="8" height="36" rx="1.5" fill="${gp.secondary}"/>
  </g>
  <text x="1046" y="72" text-anchor="end" fill="#FFFFFF" font-size="27" font-weight="700" font-family="${monoFont}">ScalpingDZ</text>
  <text x="1046" y="99" text-anchor="end" fill="#94A3B8" font-size="13" font-weight="700" font-family="${monoFont}">BINANCE SMART SCANNER AI</text>

  <!-- Center Title & Subtitle (pure Arabic, separated cleanly from right logo and left timestamp) -->
  <text x="580" y="70" text-anchor="middle" fill="#FFFFFF" font-size="31" font-weight="700" font-family="${uiFont}">${useArabic ? 'إشارات ذكية' : 'Smart Signals'}</text>
  <text x="580" y="102" text-anchor="middle" fill="#94A3B8" font-size="16" font-weight="400" font-family="${uiFont}">${escXml(headerSub)}</text>

  <!-- Grade Pill on Left-Center of Header -->
  <rect x="200" y="51" width="174" height="50" rx="12" fill="${gp.pillBg}" stroke="${gp.pillBorder}" stroke-width="1.4"/>
  <text x="287" y="73" text-anchor="middle" fill="${gp.primary}" font-size="15.5" font-weight="700" font-family="${uiFont}">${escXml(useArabic ? gp.gradeTagAr : gp.gradeTagEn)}</text>
  <text x="287" y="94" text-anchor="middle" fill="#E2E8F0" font-size="13" font-weight="700" font-family="${monoFont}">GRADE ${escXml(gp.grade)}</text>

  <!-- Left Timestamp -->
  <text x="56" y="70" text-anchor="start" fill="#94A3B8" font-size="17" font-weight="700" font-family="${monoFont}">${escXml(datePart)}</text>
  <text x="56" y="98" text-anchor="start" fill="${gp.primary}" font-size="17" font-weight="700" font-family="${monoFont}">${escXml(timePart)}</text>

  <!-- 2. HERO SYMBOL, PRICE & GRADE GAUGE STRIP (y=142..286) -->
  <rect x="34" y="142" width="${W - 68}" height="144" rx="18" fill="${gp.boxBg}" stroke="${gp.frameBorder}" stroke-opacity="0.48" stroke-width="1.3"/>
  <rect x="34" y="142" width="${W - 68}" height="144" rx="18" fill="url(#boxGrad)"/>

  <!-- Right: Coin Emblem + Pair + Signal Stage Pill -->
  <circle cx="1086" cy="214" r="52" fill="${coinCircleFill}" stroke="#FFFFFF" stroke-opacity="0.18" stroke-width="2"/>
  <text x="1086" y="232" text-anchor="middle" fill="#FFFFFF" font-size="${coinFontSize}" font-weight="700" font-family="${monoFont}">${escXml(coinGlyph)}</text>

  <text x="1014" y="198" text-anchor="end" fill="#FFFFFF" font-size="42" font-weight="700" font-family="${monoFont}">${escXml(pairTitle)}</text>
  <rect x="742" y="216" width="272" height="44" rx="12" fill="${gp.pillBg}" stroke="${gp.pillBorder}" stroke-width="1.4"/>
  <text x="878" y="245" text-anchor="middle" fill="${gp.primary}" font-size="18" font-weight="700" font-family="${uiFont}">${escXml(displayStageLabel.slice(0, 24))}</text>

  <!-- Center: Price + 24h % Card -->
  <rect x="348" y="160" width="366" height="108" rx="16" fill="${chgBg}" stroke="${chgBorder}" stroke-opacity="0.7" stroke-width="1.4"/>
  <text x="531" y="212" text-anchor="middle" fill="${chgColor}" font-size="42" font-weight="700" font-family="${monoFont}">${escXml(fmtUsd(payload.price))}</text>
  <text x="531" y="250" text-anchor="middle" fill="${chgColor}" font-size="26" font-weight="700" font-family="${monoFont}">${escXml(chgStr)}</text>

  <!-- Left: Arc Grade Gauge (A / B / C / !) -->
  <g transform="translate(88, 150)">
    <path d="M 20 100 A 76 76 0 0 1 172 100" fill="none" stroke="#18243E" stroke-width="14" stroke-linecap="round"/>
    <path d="M 20 100 A 76 76 0 0 1 172 100" fill="none" stroke="url(#gradeArcGrad)" stroke-width="14" stroke-linecap="round" stroke-dasharray="${arcDash} ${arcLen.toFixed(1)}"/>
    <text x="96" y="92" text-anchor="middle" fill="${gp.primary}" font-size="56" font-weight="700" font-family="${monoFont}">${escXml(gp.arcLetter)}</text>
    <text x="172" y="122" text-anchor="end" fill="#CBD5E1" font-size="15.5" font-weight="700" font-family="${uiFont}">${escXml(useArabic ? gp.gaugeLabelAr : gp.gaugeLabelEn)}</text>
    <text x="16" y="122" text-anchor="start" fill="${gp.primary}" font-size="15.5" font-weight="700" font-family="${monoFont}">${reliabilityPct}%</text>
  </g>

  <!-- 3. ROW 1: ANALYSIS SUMMARY (RIGHT) + IMPORTANT LEVELS (LEFT) (y=302..540) -->
  <!-- Right Box: Analysis Summary + Advice -->
  <rect x="610" y="302" width="556" height="238" rx="18" fill="${gp.boxBg}" stroke="${gp.boxBorder}" stroke-width="1.2"/>
  <rect x="610" y="302" width="556" height="238" rx="18" fill="url(#boxGrad)"/>
  ${iconBulb(1118, 322, gp.primary)}
  <text x="1106" y="340" text-anchor="end" fill="#FFFFFF" font-size="22" font-weight="700" font-family="${uiFont}">${useArabic ? 'ملخص التحليل' : 'Analysis Summary'}</text>
  <rect x="632" y="317" width="132" height="28" rx="8" fill="${gp.pillBg}" stroke="${gp.pillBorder}" stroke-opacity="0.7" stroke-width="1"/>
  <text x="698" y="336" text-anchor="middle" fill="${gp.primary}" font-size="13.5" font-weight="700" font-family="${monoFont}">${alignedCount}/${totalStrat} ENGINES</text>
  <line x1="632" y1="354" x2="1144" y2="354" stroke="#FFFFFF" stroke-opacity="0.10" stroke-width="1"/>
  ${summaryLines
    .map(
      (line, idx) =>
        `<text x="1142" y="${384 + idx * 27}" text-anchor="end" fill="#E2E8F0" font-size="17.5" font-weight="400" font-family="${uiFont}">${escXml(line)}</text>`
    )
    .join('')}
  <rect x="632" y="460" width="512" height="64" rx="12" fill="${gp.adviceBg}" stroke="${gp.adviceBorder}" stroke-opacity="0.7" stroke-width="1.2"/>
  <text x="1128" y="486" text-anchor="end" fill="${gp.primary}" font-size="16" font-weight="700" font-family="${uiFont}">${useArabic ? 'النصيحة:' : 'Advice:'}</text>
  ${adviceLines
    .map(
      (line, idx) =>
        `<text x="${idx === 0 ? 1054 : 1128}" y="${486 + idx * 24}" text-anchor="end" fill="#FFFFFF" font-size="15.5" font-weight="400" font-family="${uiFont}">${escXml(line)}</text>`
    )
    .join('')}

  <!-- Left Box: Important Levels -->
  <rect x="34" y="302" width="556" height="238" rx="18" fill="${gp.boxBg}" stroke="${gp.boxBorder}" stroke-width="1.2"/>
  <rect x="34" y="302" width="556" height="238" rx="18" fill="url(#boxGrad)"/>
  ${iconTarget(542, 322, '#FB7185')}
  <text x="530" y="340" text-anchor="end" fill="#FFFFFF" font-size="22" font-weight="700" font-family="${uiFont}">${useArabic ? 'مستويات مهمة' : 'Key Levels'}</text>
  ${
    showLevels && showRR && payload.riskRewardRatio !== undefined
      ? `<text x="56" y="339" text-anchor="start" fill="${gp.primary}" font-size="15" font-weight="700" font-family="${monoFont}">R:R 1:${payload.riskRewardRatio.toFixed(2)}</text>`
      : ''
  }
  ${levelRows
    .map((lv, idx) => {
      const ly = 376 + idx * 33;
      return [
        idx > 0
          ? `<line x1="56" y1="${ly - 22}" x2="568" y2="${ly - 22}" stroke="#FFFFFF" stroke-opacity="0.07" stroke-width="1"/>`
          : '',
        `<circle cx="556" cy="${ly - 6}" r="5.5" fill="${lv.dotCol}"/>`,
        `<text x="540" y="${ly}" text-anchor="end" fill="#E2E8F0" font-size="16.5" font-weight="700" font-family="${uiFont}">${escXml(lv.label)}</text>`,
        `<rect x="332" y="${ly - 15}" width="54" height="20" rx="5" fill="${lv.dotCol}" fill-opacity="0.16" stroke="${lv.dotCol}" stroke-opacity="0.55" stroke-width="0.9"/>`,
        `<text x="359" y="${ly - 1}" text-anchor="middle" fill="${lv.dotCol}" font-size="11" font-weight="700" font-family="${monoFont}">${escXml(lv.tag)}</text>`,
        `<text x="56" y="${ly}" text-anchor="start" fill="#FFFFFF" font-size="17" font-weight="700" font-family="${monoFont}">${escXml(lv.value)}${
          lv.diff ? `<tspan fill="${lv.diffCol}" font-size="14.5" font-weight="700"> (${escXml(lv.diff)})</tspan>` : ''
        }</text>`,
      ].join('');
    })
    .join('')}

  <!-- 4. LIVE PRICE TRACK BAR (y=556..692) -->
  <rect x="34" y="556" width="${W - 68}" height="136" rx="18" fill="${gp.boxBg}" stroke="${gp.boxBorder}" stroke-width="1.2"/>
  <rect x="34" y="556" width="${W - 68}" height="136" rx="18" fill="url(#boxGrad)"/>
  ${iconSignalBars(1118, 574, gp.primary)}
  <text x="1106" y="592" text-anchor="end" fill="#FFFFFF" font-size="22" font-weight="700" font-family="${uiFont}">${useArabic ? 'متابعة السعر الحي' : 'Live Price Track'}</text>
  <text x="58" y="591" text-anchor="start" fill="${gp.secondary}" font-size="15" font-weight="700" font-family="${monoFont}">LIVE ${escXml(fmtCompactPrice(payload.price))}</text>

  ${trackStations
    .map((st) => {
      const sx = (trackX + st.pctX * trackW).toFixed(1);
      return [
        `<text x="${sx}" y="622" text-anchor="middle" fill="${st.col}" font-size="17.5" font-weight="700" font-family="${monoFont}">${escXml(fmtCompactPrice(st.price))}</text>`,
        `<text x="${sx}" y="643" text-anchor="middle" fill="${st.col}" font-size="14" font-weight="700" font-family="${uiFont}">${escXml(st.sub)}</text>`,
      ].join('');
    })
    .join('')}
  <rect x="${trackX}" y="658" width="${trackW}" height="14" rx="7" fill="url(#trackGrad)"/>
  <circle cx="${liveDotX.toFixed(1)}" cy="665" r="13" fill="#3B82F6" stroke="#FFFFFF" stroke-width="3.5"/>

  <!-- 5. ROW 2: STRATEGY CONTRIBUTION (RIGHT) + MARKET CONTEXT (LEFT) (y=708..934) -->
  <!-- Right Box: Strategy Contribution -->
  <rect x="610" y="708" width="556" height="226" rx="18" fill="${gp.boxBg}" stroke="${gp.boxBorder}" stroke-width="1.2"/>
  <rect x="610" y="708" width="556" height="226" rx="18" fill="url(#boxGrad)"/>
  ${iconChart(1118, 725, gp.primary)}
  <text x="1106" y="743" text-anchor="end" fill="#FFFFFF" font-size="22" font-weight="700" font-family="${uiFont}">${useArabic ? 'مساهمة الاستراتيجيات' : 'Strategy Confluence'}</text>
  <text x="632" y="742" text-anchor="start" fill="#64748B" font-size="11.5" font-weight="700" font-family="${monoFont}">8-ENGINE CONFLUENCE MATRIX</text>
  ${
    showConfluence
      ? strategyRowsSvg
      : `<text x="1142" y="810" text-anchor="end" fill="#64748B" font-size="16" font-weight="400" font-family="${uiFont}">${useArabic ? 'مصفوفة الاستراتيجيات مخفية حسب الإعداد' : 'Strategy matrix hidden by preset'}</text>`
  }

  <!-- Left Box: Market Context -->
  <rect x="34" y="708" width="556" height="226" rx="18" fill="${gp.boxBg}" stroke="${gp.boxBorder}" stroke-width="1.2"/>
  <rect x="34" y="708" width="556" height="226" rx="18" fill="url(#boxGrad)"/>
  ${iconGlobe(542, 725, '#38BDF8')}
  <text x="530" y="743" text-anchor="end" fill="#FFFFFF" font-size="22" font-weight="700" font-family="${uiFont}">${useArabic ? 'سياق السوق' : 'Market Context'}</text>
  ${marketRows
    .map((mr, idx) => {
      const my = 784 + idx * 38;
      return [
        idx > 0
          ? `<line x1="56" y1="${my - 25}" x2="568" y2="${my - 25}" stroke="#FFFFFF" stroke-opacity="0.07" stroke-width="1"/>`
          : '',
        `<text x="566" y="${my}" text-anchor="end" fill="#94A3B8" font-size="16.5" font-weight="400" font-family="${uiFont}">${escXml(mr.label)}</text>`,
        mr.subMono
          ? `<text x="56" y="${my}" text-anchor="start" fill="#94A3B8" font-size="13.5" font-weight="700" font-family="${monoFont}">${escXml(mr.subMono)}</text>
             <text x="160" y="${my}" text-anchor="start" fill="${mr.valCol}" font-size="16.5" font-weight="700" font-family="${uiFont}">${escXml(mr.value)}</text>`
          : `<text x="56" y="${my}" text-anchor="start" fill="${mr.valCol}" font-size="16.5" font-weight="700" font-family="${mr.isMono ? monoFont : uiFont}">${escXml(mr.value)}</text>`,
      ].join('');
    })
    .join('')}

  <!-- 6. FOOTER 4 KPI CARDS (y=950..1054) -->
  <!-- Card 1 (Right): Timeframe -->
  <rect x="894" y="950" width="272" height="104" rx="16" fill="${gp.boxBg}" stroke="${gp.boxBorder}" stroke-width="1.2"/>
  <text x="1030" y="984" text-anchor="middle" fill="#94A3B8" font-size="16" font-weight="400" font-family="${uiFont}">${useArabic ? 'الإطار الزمني' : 'Timeframe'}</text>
  ${
    useArabic && tfParts.unit
      ? `<text x="1036" y="1026" text-anchor="end" fill="#FFFFFF" font-size="26" font-weight="700" font-family="${uiFont}">${escXml(tfParts.unit)}</text>
         <text x="1044" y="1026" text-anchor="start" fill="${gp.primary}" font-size="27" font-weight="700" font-family="${monoFont}">${escXml(tfParts.num)}</text>`
      : `<text x="1030" y="1026" text-anchor="middle" fill="#FFFFFF" font-size="27" font-weight="700" font-family="${monoFont}">${escXml(tfUpper)}</text>`
  }

  <!-- Card 2: Risk Level -->
  <rect x="608" y="950" width="270" height="104" rx="16" fill="${gp.boxBg}" stroke="${gp.boxBorder}" stroke-width="1.2"/>
  <text x="743" y="984" text-anchor="middle" fill="#94A3B8" font-size="16" font-weight="400" font-family="${uiFont}">${useArabic ? 'مستوى المخاطرة' : 'Risk Level'}</text>
  <text x="743" y="1026" text-anchor="middle" fill="${gp.grade === 'REJECT' ? '#FB7185' : gp.grade === 'C' ? '#FBBF24' : gp.primary}" font-size="22" font-weight="700" font-family="${uiFont}">${escXml(useArabic ? gp.riskLabelAr : gp.riskLabelEn)}</text>

  <!-- Card 3: Confluence Score -->
  <rect x="322" y="950" width="270" height="104" rx="16" fill="${gp.boxBg}" stroke="${gp.boxBorder}" stroke-width="1.2"/>
  <text x="457" y="984" text-anchor="middle" fill="#94A3B8" font-size="16" font-weight="400" font-family="${uiFont}">${useArabic ? 'درجة التوافق' : 'Confluence Score'}</text>
  <text x="457" y="1026" text-anchor="middle" fill="${gp.primary}" font-size="27" font-weight="700" font-family="${monoFont}">${scoreVal} / 100</text>

  <!-- Card 4 (Left): Grade & Reliability -->
  <rect x="34" y="950" width="272" height="104" rx="16" fill="${gp.boxBg}" stroke="${gp.frameBorder}" stroke-opacity="0.65" stroke-width="1.4"/>
  <text x="170" y="984" text-anchor="middle" fill="#94A3B8" font-size="16" font-weight="400" font-family="${uiFont}">${useArabic ? 'التصنيف والاعتمادية' : 'Grade &amp; Reliability'}</text>
  <text x="170" y="1026" text-anchor="middle" fill="${gp.primary}" font-size="25" font-weight="700" font-family="${monoFont}">${escXml(gp.grade)} · ${reliabilityPct}%</text>

  <!-- 7. DISCLAIMER FOOTER BAR (y=1070..1114) -->
  <rect x="34" y="1070" width="${W - 68}" height="44" rx="12" fill="${gp.innerBg}" stroke="${gp.boxBorder}" stroke-width="1"/>
  <text x="1144" y="1098" text-anchor="end" fill="#94A3B8" font-size="15" font-weight="400" font-family="${uiFont}">${escXml(footerNote)}</text>
  <text x="58" y="1098" text-anchor="start" fill="${gp.primary}" font-size="16" font-weight="700" font-family="${monoFont}">ScalpingDZ · ${escXml(gp.grade)}</text>
</svg>`;
}

export function renderTelegramSignalCardPng(
  payload: TelegramAlertPayload,
  format?: Partial<TelegramMessageFormatSettings>
): Buffer {
  const svg = renderTelegramSignalCardSvg(payload, format);
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: 1200 },
  });
  return Buffer.from(resvg.render().asPng());
}
