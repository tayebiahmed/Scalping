import type {
  AlertLogEntry,
  Candle,
  IgnitionStrategyVote,
  StrategyId,
  TelegramMessageFormatSettings,
  TelegramUserSettings,
  Timeframe,
  TrackedSignalRecord,
} from '../src/engine/types.ts';
import { computeTrackedOutcomeStats } from '../src/engine/outcomes.ts';
import { DEFAULT_TELEGRAM_FORMAT, storage } from './storage.ts';
import { platformDatabase } from './platformDatabase.ts';
import { recordTelegramDeliveryLog } from './proDatabase.ts';
import {
  renderTelegramSignalCardPng,
  resolveTelegramImportanceMeta,
} from './telegramCardRenderer.ts';

export interface TelegramSendResult {
  ok: boolean;
  messageId?: number;
  messageIdsByChat?: Record<string, number>;
  deliveredCount?: number;
  failedCount?: number;
  failedTargets?: Array<{ chatId: string; error: string }>;
  error?: string;
}

export interface TelegramTargetChat {
  chatId: string;
  label: string;
  isPrimary: boolean;
}

export interface DetectedTelegramChat {
  chatId: string;
  label: string;
  type: string;
}

export interface TelegramBotDiscovery {
  ok: boolean;
  tokenConfigured: boolean;
  tokenSource?: 'env' | 'none';
  tokenMasked?: string | null;
  botUsername: string | null;
  botName: string | null;
  botUrl: string | null;
  detectedChats: DetectedTelegramChat[];
  error?: string;
}

export interface TelegramAlertPayload {
  symbol: string;
  strategy: StrategyId;
  alertType: string;
  score: number;
  price: number;
  timeframe: Timeframe;
  status: string;
  indicatorsSummary: string;
  reason: string;
  riskFactors: string;
  binanceUrl: string;
  priceChangePercent?: number;
  closedCandlePrice?: number;
  entryPrice?: number;
  stopLoss?: number;
  tp1?: number;
  tp2?: number;
  tp3?: number;
  riskRewardRatio?: number;
  rsi?: number;
  bbWidthPercentile?: number;
  volumeRatio?: number;
  takerBuyPct?: number;
  tradesSurgeRatio?: number;
  spreadPct?: number | null;
  alignedStrategiesCount?: number;
  totalStrategies?: number;
  reliabilityScore?: number;
  reliabilityLabel?: string;
  strategySummary?: string;
  entryProximity?: string;
  candles?: Candle[];
  strategyVotes?: IgnitionStrategyVote[];
  ladderLabelAr?: string;
  ladderLabelEn?: string;
  alertTypeAr?: string;
  statusAr?: string;
  reasonAr?: string;
  riskFactorsAr?: string;
  dedupKey?: string;
  isUnusualVolume?: boolean;
  importanceTier?: 'elite' | 'verified' | 'standard' | 'warning';
  importanceLabelAr?: string;
  importanceLabelEn?: string;
  opportunityGradeAr?: string;
  opportunityGradeEn?: string;
  quoteVolumeUsd?: number;
  adviceAr?: string;
  adviceEn?: string;
  entryWindowTextAr?: string;
  entryWindowTextEn?: string;
  detectedAtMs?: number;
  proGrade?: 'A' | 'B' | 'C' | 'REJECT';
  proAlignedCount?: number;
  proConflictingCount?: number;
  proBtcContextText?: string;
  proWarnings?: string[];
}

type FetchLike = typeof fetch;

export function isValidTelegramBotToken(token: string): boolean {
  return /^\d{6,15}:[A-Za-z0-9_-]{25,70}$/.test(token.trim());
}

export function isValidChatId(chatId: string): boolean {
  return /^-?\d{5,20}$/.test(chatId.trim());
}

export function isChatIdAuthorized(
  chatId: string,
  allowedEnv = process.env.TELEGRAM_ALLOWED_CHAT_IDS
): boolean {
  if (!isValidChatId(chatId)) return false;
  if (!allowedEnv || !allowedEnv.trim()) return true;
  const allowlist = allowedEnv
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return allowlist.includes(chatId.trim());
}

export function resolveActiveChatTargets(
  tg: Pick<TelegramUserSettings, 'chatId' | 'recipients'>,
  allowedEnv = process.env.TELEGRAM_ALLOWED_CHAT_IDS
): TelegramTargetChat[] {
  const seen = new Set<string>();
  const targets: TelegramTargetChat[] = [];

  const primaryId = String(tg.chatId || process.env.TELEGRAM_DEFAULT_CHAT_ID || '').trim();
  if (primaryId && isValidChatId(primaryId) && isChatIdAuthorized(primaryId, allowedEnv)) {
    seen.add(primaryId);
    targets.push({ chatId: primaryId, label: 'Primary', isPrimary: true });
  }

  for (const member of tg.recipients || []) {
    if (!member || member.enabled === false) continue;
    const cid = String(member.chatId || '').trim();
    if (!cid || seen.has(cid)) continue;
    if (!isValidChatId(cid) || !isChatIdAuthorized(cid, allowedEnv)) continue;
    seen.add(cid);
    targets.push({
      chatId: cid,
      label: member.label?.trim() || cid,
      isPrimary: false,
    });
  }

  return targets;
}

export function sanitizeTelegramError(
  rawError: string,
  token?: string
): string {
  let clean = rawError;
  if (token && token.length > 6) {
    clean = clean.split(token).join('[REDACTED]');
  }
  return clean.replace(/bot\d+:[A-Za-z0-9_-]+/g, 'bot[REDACTED]');
}

export function escapeTelegramHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtTgPrice(v: number | undefined): string {
  if (v === undefined || !Number.isFinite(v)) return '—';
  if (v >= 1000) return `$${v.toFixed(2)}`;
  if (v >= 1) return `$${v.toFixed(4)}`;
  if (v >= 0.01) return `$${v.toFixed(5)}`;
  return `$${v.toFixed(7)}`;
}

function fmtTgDiff(target: number | undefined, base: number | undefined): string {
  if (
    target === undefined ||
    base === undefined ||
    !Number.isFinite(target) ||
    !Number.isFinite(base) ||
    base <= 0
  ) {
    return '';
  }
  const diff = ((target - base) / base) * 100;
  return ` (${diff >= 0 ? '+' : ''}${diff.toFixed(2)}%)`;
}

function getCardBadge(alertType: string, score: number): { emoji: string; label: string } {
  const upper = alertType.toUpperCase();
  if (upper.includes('FAILED') || upper.includes('OVEREXTENDED')) {
    return { emoji: '🔴⚠️', label: alertType };
  }
  if (upper.includes('IGNITION ENTRY') || upper.includes('EXPLODING')) {
    return { emoji: '🟢🔥', label: alertType };
  }
  if (upper.includes('BREAKOUT CONFIRMED')) {
    return { emoji: '🟢🚀', label: alertType };
  }
  if (upper.includes('PRE-BREAKOUT') || upper.includes('PRE-IGNITION')) {
    return { emoji: '🔵⚡', label: alertType };
  }
  if (upper.includes('UNUSUAL VOLUME')) {
    return { emoji: '📊⚡', label: alertType };
  }
  if (score >= 80) return { emoji: '🟢📈', label: alertType };
  return { emoji: '🟡📊', label: alertType };
}

function formatCoinDisplayHtml(symbol: string): string {
  const sym = escapeTelegramHtml(symbol);
  if (symbol.endsWith('USDT') && symbol.length > 4) {
    const base = escapeTelegramHtml(symbol.slice(0, -4));
    return `<b>${base} / USDT</b> · <code>${sym}</code>`;
  }
  return `<b>${sym}</b>`;
}

function getDistinctivePctBadge(pct: number | undefined): string {
  if (pct === undefined || !Number.isFinite(pct)) return '⚪ <b>—</b>';
  const sign = pct >= 0 ? '+' : '';
  const icon = pct >= 5 ? '🟢🔥' : pct >= 0 ? '🟢' : '🔴';
  return `${icon} <b><u>${sign}${pct.toFixed(2)}%</u></b>`;
}

function fmtCompactUsd(usd: number | undefined): string | null {
  if (usd === undefined || !Number.isFinite(usd) || usd <= 0) return null;
  if (usd >= 1_000_000_000) return `$${(usd / 1_000_000_000).toFixed(2)}B`;
  if (usd >= 1_000_000) return `$${(usd / 1_000_000).toFixed(1)}M`;
  if (usd >= 1_000) return `$${(usd / 1_000).toFixed(0)}K`;
  return `$${usd.toFixed(0)}`;
}

function buildTelegramSignalId(payload: TelegramAlertPayload): string {
  if (payload.dedupKey?.trim()) {
    return escapeTelegramHtml(payload.dedupKey.trim().slice(0, 32));
  }
  const ts = payload.detectedAtMs ? Math.floor(payload.detectedAtMs / 60000).toString(36).toUpperCase() : 'LIVE';
  return escapeTelegramHtml(`${payload.symbol}-${payload.timeframe.toUpperCase()}-${ts}`);
}

function resolveEducationalTip(
  payload: TelegramAlertPayload,
  L: (ar: string, en: string) => string
): string {
  const upper = `${payload.alertType} ${payload.status}`.toUpperCase();
  if (payload.proGrade === 'REJECT' || upper.includes('FAILED') || upper.includes('OVEREXTENDED')) {
    return L(
      'ظهور تحذير أو تعارض يستدعي التمهّل وتجنب مطاردة السعر حتى تتضح البنية الفنية.',
      'Warning/conflict signals favor patience and avoiding impulsive chasing until structure resets.'
    );
  }
  if (upper.includes('PRE-BREAKOUT') || upper.includes('COMPRESSION') || upper.includes('ACCUMULATION')) {
    return L(
      'العملة في مرحلة تهيئة؛ القراءة تعتمد على انتظار تأكيد إغلاق الشمعة مع توسّع الحجم.',
      'Pre-breakout setup; confirmation relies on a clean candle close paired with volume expansion.'
    );
  }
  if (payload.proGrade === 'A' || upper.includes('IGNITION') || upper.includes('BREAKOUT CONFIRMED')) {
    return L(
      'توافق مرتفع بين المحركات والسيولة؛ راقب ثبات السعر فوق منطقة الاختراق والتزم بوقف الخسارة الافتراضي.',
      'Strong multi-engine alignment and liquidity; monitor price stability above breakout with strict stop discipline.'
    );
  }
  return L(
    'قراءة تعليمية لمتابعة الزخم؛ قارن اتجاه BTC والسيولة قبل اتخاذ أي قرار شخصي.',
    'Educational momentum reading; compare BTC regime and order-flow context before acting.'
  );
}

export function formatTelegramAlertText(
  payload: TelegramAlertPayload,
  format?: Partial<TelegramMessageFormatSettings>
): string {
  const fmt = { ...DEFAULT_TELEGRAM_FORMAT, ...(format || {}) };
  const isCompact = fmt.templateStyle === 'compact';
  const langMode = fmt.messageLanguage;
  const L = (ar: string, en: string) =>
    langMode === 'en' ? en : langMode === 'bilingual' ? `${ar} / ${en}` : ar;

  const detectedDate = payload.detectedAtMs ? new Date(payload.detectedAtMs) : new Date();
  const timeStr = detectedDate.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  const signalId = buildTelegramSignalId(payload);

  const rawTitle =
    langMode === 'ar'
      ? payload.alertTypeAr || payload.alertType
      : langMode === 'bilingual' && payload.alertTypeAr
        ? `${payload.alertTypeAr} | ${payload.alertType}`
        : payload.alertType;
  const badge = getCardBadge(rawTitle, payload.score);
  const impMeta = resolveTelegramImportanceMeta(payload);
  const impLabel = L(impMeta.labelAr, impMeta.labelEn);
  const oppGrade = L(impMeta.opportunityGradeAr, impMeta.opportunityGradeEn);
  const adviceText = L(impMeta.adviceAr, impMeta.adviceEn);
  const timingWindowText = L(
    payload.entryWindowTextAr || `${payload.timeframe.toUpperCase()} قيد الرصد`,
    payload.entryWindowTextEn || `${payload.timeframe.toUpperCase()} Active Window`
  );
  const sym = escapeTelegramHtml(payload.symbol);
  const coinDisplay = formatCoinDisplayHtml(payload.symbol);
  const tf = escapeTelegramHtml(payload.timeframe.toUpperCase());

  const statusText =
    langMode === 'ar'
      ? payload.statusAr || payload.status
      : langMode === 'bilingual' && payload.statusAr
        ? `${payload.statusAr} (${payload.status})`
        : payload.status;
  const reasonText =
    langMode === 'ar'
      ? payload.reasonAr || payload.reason
      : langMode === 'bilingual' && payload.reasonAr
        ? `${payload.reasonAr} | ${payload.reason}`
        : payload.reason;
  const riskText =
    langMode === 'ar'
      ? payload.riskFactorsAr || payload.riskFactors
      : langMode === 'bilingual' && payload.riskFactorsAr
        ? `${payload.riskFactorsAr} | ${payload.riskFactors}`
        : payload.riskFactors;

  const status = escapeTelegramHtml(statusText);
  const reason = escapeTelegramHtml(reasonText || '—');
  const risk = escapeTelegramHtml(
    riskText || (langMode === 'en' ? 'Standard market volatility' : 'تقلب السوق الاعتيادي')
  );
  const strat = escapeTelegramHtml(payload.strategy);

  // ── LAYER 1: HEADER (Brand + Priority/Grade + Pair + Timeframe) ──
  const lines: string[] = [];
  if (fmt.customHeaderTag?.trim()) {
    lines.push(`🏷 <b>${escapeTelegramHtml(fmt.customHeaderTag.trim())}</b>`);
  }
  const priorityTag =
    payload.proGrade === 'A'
      ? 'GRADE A · HIGH PRIORITY'
      : payload.proGrade === 'B'
        ? 'GRADE B · VERIFIED'
        : payload.proGrade === 'C'
          ? 'GRADE C · WATCH'
          : payload.proGrade === 'REJECT'
            ? 'FILTER WARNING'
            : impMeta.tier.toUpperCase();
  lines.push(
    `🛰 <b>SCALPINGDZ PRO • INTELLIGENCE</b> · <code>${priorityTag}</code>`,
    `${badge.emoji} <b>[${escapeTelegramHtml(badge.label)}]</b>`,
    `🪙 ${coinDisplay}  |  ⏱ <code>${tf}</code>`,
    `🎖 <b>${L('درجة الأهمية', 'Importance')}:</b> ${impMeta.emoji} <b>${escapeTelegramHtml(impLabel)}</b>`,
    `━━━━━━━━━━━━━━━━━━━━━━`
  );

  // ── LAYER 2: MARKET SNAPSHOT, INTELLIGENCE & SIMULATED LEVELS ──
  const liqStr = fmtCompactUsd(payload.quoteVolumeUsd);
  lines.push(
    `📈 <b>${L('التغيّر 24س', '24h Change')}:</b> ${getDistinctivePctBadge(payload.priceChangePercent)}   |   💵 <b>${L('السعر', 'Price')}:</b> <code>${fmtTgPrice(payload.price)}</code>${
      !isCompact && liqStr ? `   |   💧 <b>${L('السيولة', 'Liq')}:</b> <code>${liqStr}</code>` : ''
    }`
  );
  if (!isCompact && payload.closedCandlePrice !== undefined) {
    lines.push(
      `🕯 <b>${L('إغلاق الشمعة', 'Closed Candle')}:</b> <code>${fmtTgPrice(payload.closedCandlePrice)}</code>`
    );
  }
  lines.push(
    `🏆 <b>${L('التقييم', 'Score')}:</b> <code>${payload.score}/100</code>${
      payload.reliabilityScore !== undefined
        ? `   |   🛡 <b>${L('الاعتمادية', 'Reliability')}:</b> 🟦 <b><u>${payload.reliabilityScore}%</u></b>`
        : ''
    }${
      payload.alignedStrategiesCount !== undefined && payload.totalStrategies
        ? `   |   🧭 <code>${payload.alignedStrategiesCount}/${payload.totalStrategies}</code>`
        : ''
    }`
  );
  lines.push(
    `💎 <b>${L('مركز الفرص', 'Opportunity Intel')}:</b> ${escapeTelegramHtml(oppGrade)}   |   💡 <b>${escapeTelegramHtml(adviceText)}</b>`
  );
  if (payload.proGrade) {
    const gradeTag =
      payload.proGrade === 'A'
        ? L('🟢 الدرجة A · نخبة مؤكدة (PRO Grade A)', '🟢 PRO Grade A')
        : payload.proGrade === 'B'
          ? L('🔵 الدرجة B · فرصة موثوقة (PRO Grade B)', '🔵 PRO Grade B')
          : payload.proGrade === 'C'
            ? L('🟡 الدرجة C · متابعة مشروطة (PRO Grade C)', '🟡 PRO Grade C')
            : L('🔴 تحذير · درجة مستبعدة (PRO REJECT)', '🔴 PRO REJECT');
    const alignedTxt =
      payload.proAlignedCount !== undefined
        ? ` · ✅ ${payload.proAlignedCount} ${L('مؤيدة', 'Aligned')}${
            payload.proConflictingCount
              ? ` / ⚠️ ${payload.proConflictingCount} ${L('تعارض', 'Conflict')}`
              : ''
          }`
        : '';
    lines.push(`🏅 <b>${gradeTag}</b>${alignedTxt}`);
  }
  if (payload.proBtcContextText) {
    lines.push(`₿ <b>BTC:</b> <code>${escapeTelegramHtml(payload.proBtcContextText)}</code>`);
  }
  lines.push(`📌 <b>${L('الحالة', 'Status')}:</b> ${status}   |   ⏳ <code>${escapeTelegramHtml(timingWindowText)}</code>`);
  if (fmt.includeWatchZone !== false && payload.entryProximity) {
    lines.push(
      `🎯 <b>${L('نطاق الدخول الذكي', 'Smart Watch Zone')}:</b> <code>${escapeTelegramHtml(payload.entryProximity)}</code>`
    );
  }

  const tpMode = fmt.tpDisplayMode || 'all_3';
  const tpHeaderTag =
    tpMode === 'tp1_only' ? 'TP1' : tpMode === 'tp1_tp2' ? 'TP1–TP2' : 'TP1–TP3';

  if (
    fmt.includeEntryExitMatrix &&
    payload.entryPrice !== undefined &&
    payload.stopLoss !== undefined &&
    payload.tp1 !== undefined
  ) {
    lines.push('');
    lines.push(
      `🎯 <b>${L(`خطة المستويات الافتراضية (محاكاة · ${tpHeaderTag})`, `Simulated Reference Levels (${tpHeaderTag})`)}:</b>`
    );
    const entryNote = L('دخول مرجعي', 'Ref Entry');
    const pctCol = (target: number | undefined, base: number | undefined) =>
      fmtTgDiff(target, base).trim().replace(/[()]/g, '') || '—';
    const boxLines = [
      `ENTRY │ ${fmtTgPrice(payload.entryPrice)} │ ${entryNote}`,
      `SL    │ ${fmtTgPrice(payload.stopLoss)} │ ${pctCol(payload.stopLoss, payload.entryPrice)}`,
      `─────────────────────────────`,
      `TP1   │ ${fmtTgPrice(payload.tp1)} │ ${pctCol(payload.tp1, payload.entryPrice)}`,
      ...(tpMode !== 'tp1_only' && payload.tp2 !== undefined
        ? [`TP2   │ ${fmtTgPrice(payload.tp2)} │ ${pctCol(payload.tp2, payload.entryPrice)}`]
        : []),
      ...(tpMode === 'all_3' && payload.tp3 !== undefined
        ? [`TP3   │ ${fmtTgPrice(payload.tp3)} │ ${pctCol(payload.tp3, payload.entryPrice)}`]
        : []),
      ...(fmt.includeRiskRewardRatio !== false && payload.riskRewardRatio !== undefined
        ? [`R:R   │ 1 : ${payload.riskRewardRatio.toFixed(2)}  │ ${L('العائد', 'R:R')}`]
        : []),
    ];
    lines.push(`<pre>${boxLines.join('\n')}</pre>`);
  }

  if (!isCompact && fmt.includeIndicators) {
    lines.push('');
    lines.push(`📊 <b>${L('المؤشرات وتدفق السيولة', 'Indicators & Order-Flow')}:</b>`);
    const metricParts: string[] = [];
    if (payload.rsi !== undefined) metricParts.push(`RSI: <code>${payload.rsi.toFixed(1)}</code>`);
    if (payload.bbWidthPercentile !== undefined)
      metricParts.push(`BB: <code>P${Math.round(payload.bbWidthPercentile)}</code>`);
    if (payload.volumeRatio !== undefined)
      metricParts.push(`${L('الحجم', 'Vol')}: <code>${payload.volumeRatio.toFixed(2)}x</code>`);
    if (payload.takerBuyPct !== undefined)
      metricParts.push(`${L('سيولة الشراء', 'TakerBuy')}: <code>${payload.takerBuyPct.toFixed(1)}%</code>`);
    if (payload.tradesSurgeRatio !== undefined)
      metricParts.push(`${L('الصفقات', 'Trades')}: <code>${payload.tradesSurgeRatio.toFixed(2)}x</code>`);
    if (payload.spreadPct !== undefined && payload.spreadPct !== null)
      metricParts.push(`Spread: <code>${payload.spreadPct.toFixed(3)}%</code>`);

    if (metricParts.length > 0) {
      lines.push(`• ${metricParts.join('  |  ')}`);
    } else {
      lines.push(`• <code>${escapeTelegramHtml(payload.indicatorsSummary)}</code>`);
    }
  }

  if (!isCompact && fmt.includeStrategyConfluence) {
    if (payload.strategySummary) {
      lines.push(
        `• 🧩 <b>${L('تقييم المحركات', 'Engines')}:</b> <code>${escapeTelegramHtml(payload.strategySummary)}</code>`
      );
    } else {
      lines.push(`• 🏷 <b>${L('الاستراتيجية', 'Engine')}:</b> <code>${strat}</code>`);
    }
  }

  if (fmt.includeRiskAndReasons) {
    lines.push('');
    const warnLine =
      !isCompact && payload.proWarnings && payload.proWarnings.length > 0
        ? `\n🚧 <b>${L('تنبيه PRO', 'PRO Warning')}:</b> ${escapeTelegramHtml(payload.proWarnings[0])}`
        : '';
    lines.push(
      `<blockquote>🔍 <b>${L('السبب', 'Reason')}:</b> ${reason}\n⚠️ <b>${L('المخاطر', 'Risk')}:</b> ${risk}${warnLine}</blockquote>`
    );
  }

  // ── LAYER 3: EDUCATIONAL INSIGHT & FOOTER ──
  lines.push(
    `📘 <b>${L('نصيحة ScalpingDZ', 'ScalpingDZ Insight')}:</b> <i>${escapeTelegramHtml(resolveEducationalTip(payload, L))}</i>`
  );
  lines.push(
    `🕒 <code>${timeStr}</code> · 📡 <code>LIVE MARKET DATA</code> · 🆔 <code>${signalId}</code>`
  );
  lines.push(
    `🔗 <a href="${escapeTelegramHtml(payload.binanceUrl)}">${L(`فتح ${sym} في Binance`, `Open ${sym} on Binance`)}</a>`
  );
  if (fmt.customFooterNote?.trim()) {
    lines.push(`📌 <i>${escapeTelegramHtml(fmt.customFooterNote.trim())}</i>`);
  }
  lines.push(
    `ℹ️ <i>${L('إشارة مراقبة فنية ومستويات محاكاة افتراضية فقط — ليست توصية تداول أو ربحاً مضموناً.', 'Technical monitoring signal & simulated levels only — not financial advice.')}</i>`
  );

  return lines.join('\n');
}

export function formatTelegramCaptionHtml(
  payload: TelegramAlertPayload,
  format?: Partial<TelegramMessageFormatSettings>
): string {
  const fmt = { ...DEFAULT_TELEGRAM_FORMAT, ...(format || {}) };
  const isCompact = fmt.templateStyle === 'compact';
  const langMode = fmt.messageLanguage;
  const L = (ar: string, en: string) =>
    langMode === 'en' ? en : langMode === 'bilingual' ? `${ar}/${en}` : ar;

  const rawTitle =
    langMode === 'ar'
      ? payload.alertTypeAr || payload.alertType
      : langMode === 'bilingual' && payload.alertTypeAr
        ? `${payload.alertTypeAr} | ${payload.alertType}`
        : payload.alertType;
  const badge = getCardBadge(rawTitle, payload.score);
  const impMeta = resolveTelegramImportanceMeta(payload);
  const impLabel = L(impMeta.labelAr, impMeta.labelEn);
  const oppGrade = L(impMeta.opportunityGradeAr, impMeta.opportunityGradeEn);
  const adviceText = L(impMeta.adviceAr, impMeta.adviceEn);
  const coinDisplay = formatCoinDisplayHtml(payload.symbol);
  const tf = escapeTelegramHtml(payload.timeframe.toUpperCase());
  const signalId = buildTelegramSignalId(payload);

  const statusText =
    langMode === 'ar'
      ? payload.statusAr || payload.status
      : langMode === 'bilingual' && payload.statusAr
        ? `${payload.statusAr} (${payload.status})`
        : payload.status;
  const reasonText =
    langMode === 'ar'
      ? payload.reasonAr || payload.reason
      : langMode === 'bilingual' && payload.reasonAr
        ? `${payload.reasonAr} | ${payload.reason}`
        : payload.reason;
  const riskText =
    langMode === 'ar'
      ? payload.riskFactorsAr || payload.riskFactors
      : payload.riskFactors;

  const headerLines: string[] = [];
  if (fmt.customHeaderTag?.trim()) {
    headerLines.push(`🏷 <b>${escapeTelegramHtml(fmt.customHeaderTag.trim())}</b>`);
  }

  // Layer 1 (Compact Header)
  headerLines.push(
    `🛰 <b>SCALPINGDZ PRO</b> · ${badge.emoji} <b>[${escapeTelegramHtml(badge.label)}]</b>`,
    `🪙 ${coinDisplay}  ·  ⏱ <code>${tf}</code> · ${impMeta.emoji} <b>${escapeTelegramHtml(impLabel)}</b>`
  );

  // Layer 2 (Snapshot & Simulated Matrix)
  headerLines.push(
    `📈 <b>${L('النسبة 24س', '24h %')}:</b> ${getDistinctivePctBadge(payload.priceChangePercent)}   |   💵 <b>${L('السعر', 'Price')}:</b> <code>${fmtTgPrice(payload.price)}</code>`,
    `🏆 <b>${L('الدرجة', 'Score')}:</b> <code>${payload.score}/100</code>${
      payload.reliabilityScore !== undefined
        ? `   |   🛡 <b>${L('الموثوقية', 'Rel')}:</b> 🟦 <b><u>${payload.reliabilityScore}%</u></b>`
        : ''
    }${
      fmt.includeStrategyConfluence &&
      payload.alignedStrategiesCount &&
      payload.totalStrategies
        ? `   |   🧭 <code>${payload.alignedStrategiesCount}/${payload.totalStrategies}</code>`
        : ''
    }`,
    `💎 <b>${escapeTelegramHtml(oppGrade)}</b> · 💡 <b>${escapeTelegramHtml(adviceText)}</b>${
      payload.proGrade
        ? ` · <b>[${
            payload.proGrade === 'A'
              ? L('🟢 الدرجة A', 'PRO A')
              : payload.proGrade === 'B'
                ? L('🔵 الدرجة B', 'PRO B')
                : payload.proGrade === 'C'
                  ? L('🟡 الدرجة C', 'PRO C')
                  : L('🔴 تحذير REJECT', 'REJECT')
          }]</b>`
        : ''
    }`
  );
  if (!isCompact && payload.proBtcContextText) {
    headerLines.push(`₿ <code>${escapeTelegramHtml(payload.proBtcContextText)}</code>`);
  }

  if (fmt.includeWatchZone !== false && payload.entryProximity) {
    headerLines.push(
      `🎯 <b>${L('نطاق الدخول', 'Watch Zone')}:</b> <code>${escapeTelegramHtml(payload.entryProximity)}</code>`
    );
  }

  const tpModeCap = fmt.tpDisplayMode || 'all_3';
  if (
    fmt.includeEntryExitMatrix &&
    payload.entryPrice !== undefined &&
    payload.stopLoss !== undefined &&
    payload.tp1 !== undefined
  ) {
    const entryNote = L('مرجعي', 'Ref');
    const pctCol = (target: number | undefined, base: number | undefined) =>
      fmtTgDiff(target, base).trim().replace(/[()]/g, '') || '—';
    const ladderLines = [
      `ENTRY │ ${fmtTgPrice(payload.entryPrice)} │ ${entryNote}`,
      `SL    │ ${fmtTgPrice(payload.stopLoss)} │ ${pctCol(payload.stopLoss, payload.entryPrice)}`,
      `─────────────────────────────`,
      `TP1   │ ${fmtTgPrice(payload.tp1)} │ ${pctCol(payload.tp1, payload.entryPrice)}`,
      ...(tpModeCap !== 'tp1_only' && payload.tp2 !== undefined
        ? [`TP2   │ ${fmtTgPrice(payload.tp2)} │ ${pctCol(payload.tp2, payload.entryPrice)}`]
        : []),
      ...(tpModeCap === 'all_3' && payload.tp3 !== undefined
        ? [`TP3   │ ${fmtTgPrice(payload.tp3)} │ ${pctCol(payload.tp3, payload.entryPrice)}`]
        : []),
      ...(fmt.includeRiskRewardRatio !== false && payload.riskRewardRatio !== undefined
        ? [`R:R   │ 1 : ${payload.riskRewardRatio.toFixed(2)}  │ ${L('العائد', 'R:R')}`]
        : []),
    ];
    headerLines.push(`<pre>${ladderLines.join('\n')}</pre>`);
  }

  if (!isCompact && fmt.includeIndicators) {
    const metrics: string[] = [];
    if (payload.rsi !== undefined) metrics.push(`RSI ${payload.rsi.toFixed(1)}`);
    if (payload.bbWidthPercentile !== undefined)
      metrics.push(`BB P${Math.round(payload.bbWidthPercentile)}`);
    if (payload.volumeRatio !== undefined)
      metrics.push(`${L('الحجم', 'Vol')} ${payload.volumeRatio.toFixed(2)}x`);
    if (payload.takerBuyPct !== undefined)
      metrics.push(`${L('شراء', 'Buy')} ${payload.takerBuyPct.toFixed(1)}%`);
    if (payload.tradesSurgeRatio !== undefined)
      metrics.push(`${L('صفقات', 'Trades')} ${payload.tradesSurgeRatio.toFixed(2)}x`);

    if (metrics.length > 0) {
      headerLines.push(`📊 <code>${escapeTelegramHtml(metrics.join(' · '))}</code>`);
    }
  }

  if (!isCompact && fmt.includeRiskAndReasons) {
    const reasonClean = escapeTelegramHtml((reasonText || statusText).slice(0, 95));
    const riskClean = escapeTelegramHtml(
      (riskText || (langMode === 'en' ? 'Market volatility' : 'تقلب السوق الاعتيادي')).slice(0, 65)
    );
    headerLines.push(`📌 <b>${escapeTelegramHtml(statusText)}</b> — ${reasonClean}`);
    headerLines.push(`⚠️ <i>${riskClean}</i>`);
  }

  // Layer 3 (Footer)
  if (fmt.customFooterNote?.trim()) {
    headerLines.push(`📝 <i>${escapeTelegramHtml(fmt.customFooterNote.trim().slice(0, 80))}</i>`);
  }

  headerLines.push(
    `🆔 <code>${signalId}</code> · 🔗 <a href="${escapeTelegramHtml(payload.binanceUrl)}">Binance Spot</a> · <i>${L('محاكاة وتحليل فني فقط', 'Simulated & TA Only')}</i>`
  );

  let caption = headerLines.join('\n');
  if (caption.length > 1000) {
    const compact = headerLines.filter((_, idx) => idx !== headerLines.length - 2);
    caption = compact.join('\n');
    if (caption.length > 1000) {
      caption = caption.replace(/<[^>]+>/g, '').slice(0, 995) + '...';
    }
  }
  return caption;
}

export interface TelegramSendOptions {
  parseMode?: 'HTML';
  buttonUrl?: string;
  buttonText?: string;
  replyToMessageId?: number;
}

export async function sendTelegramMessageWithFetch(
  token: string | undefined,
  chatId: string,
  text: string,
  fetchFn: FetchLike = fetch,
  options?: TelegramSendOptions
): Promise<TelegramSendResult> {
  if (!token || !token.trim()) {
    return {
      ok: false,
      error: 'TELEGRAM_BOT_TOKEN is not configured on the server',
    };
  }
  if (!isValidChatId(chatId)) {
    return {
      ok: false,
      error: 'Invalid Telegram Chat ID format',
    };
  }
  if (!isChatIdAuthorized(chatId)) {
    return {
      ok: false,
      error: 'Chat ID is not in TELEGRAM_ALLOWED_CHAT_IDS allowlist',
    };
  }

  const sendOnce = async (useHtml: boolean) => {
    const bodyPayload: Record<string, unknown> = {
      chat_id: chatId.trim(),
      text: useHtml ? text : text.replace(/<[^>]+>/g, ''),
      disable_web_page_preview: true,
    };
    if (useHtml) {
      bodyPayload.parse_mode = 'HTML';
    }
    if (options?.replyToMessageId) {
      bodyPayload.reply_to_message_id = options.replyToMessageId;
      bodyPayload.allow_sending_without_reply = true;
    }
    if (options?.buttonUrl) {
      bodyPayload.reply_markup = {
        inline_keyboard: [
          [
            {
              text: options.buttonText || '📈 فتح الزوج على Binance Spot',
              url: options.buttonUrl,
            },
          ],
        ],
      };
    }

    const res = await fetchFn(
      `https://api.telegram.org/bot${token.trim()}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      }
    );

    const body = (await res.json().catch(() => null)) as {
      ok?: boolean;
      result?: { message_id?: number };
      description?: string;
    } | null;

    return { res, body };
  };

  try {
    let { res, body } = await sendOnce(options?.parseMode === 'HTML');

    // Fallback gracefully to plain text if Telegram rejects HTML entities
    if (
      options?.parseMode === 'HTML' &&
      !res.ok &&
      body?.description &&
      /parse entities/i.test(body.description)
    ) {
      ({ res, body } = await sendOnce(false));
    }

    if (!res.ok || !body?.ok) {
      const msg = sanitizeTelegramError(
        body?.description || `Telegram HTTP ${res.status}`,
        token
      );
      return { ok: false, error: msg };
    }

    return {
      ok: true,
      messageId: body.result?.message_id,
    };
  } catch (err) {
    const raw = err instanceof Error ? err.message : 'Telegram network failure';
    return {
      ok: false,
      error: sanitizeTelegramError(raw, token),
    };
  }
}

export async function sendTelegramPhotoWithFetch(
  token: string | undefined,
  chatId: string,
  pngBuffer: Buffer,
  caption: string,
  fetchFn: FetchLike = fetch,
  options?: TelegramSendOptions
): Promise<TelegramSendResult> {
  if (!token || !token.trim()) {
    return {
      ok: false,
      error: 'TELEGRAM_BOT_TOKEN is not configured on the server',
    };
  }
  if (!isValidChatId(chatId)) {
    return {
      ok: false,
      error: 'Invalid Telegram Chat ID format',
    };
  }
  if (!isChatIdAuthorized(chatId)) {
    return {
      ok: false,
      error: 'Chat ID is not in TELEGRAM_ALLOWED_CHAT_IDS allowlist',
    };
  }

  const sendOnce = async (useHtml: boolean) => {
    const form = new FormData();
    form.append('chat_id', chatId.trim());
    const cleanCaption = useHtml
      ? caption.slice(0, 1024)
      : caption.replace(/<[^>]+>/g, '').slice(0, 1024);
    form.append('caption', cleanCaption);
    if (useHtml) {
      form.append('parse_mode', 'HTML');
    }
    if (options?.replyToMessageId) {
      form.append('reply_to_message_id', String(options.replyToMessageId));
      form.append('allow_sending_without_reply', 'true');
    }
    if (options?.buttonUrl) {
      form.append(
        'reply_markup',
        JSON.stringify({
          inline_keyboard: [
            [
              {
                text: options.buttonText || '📈 فتح الزوج على Binance Spot',
                url: options.buttonUrl,
              },
            ],
          ],
        })
      );
    }
    const photoBlob = new Blob([new Uint8Array(pngBuffer)], {
      type: 'image/png',
    });
    form.append('photo', photoBlob, 'signal-card.png');

    const res = await fetchFn(
      `https://api.telegram.org/bot${token.trim()}/sendPhoto`,
      {
        method: 'POST',
        body: form,
      }
    );

    const body = (await res.json().catch(() => null)) as {
      ok?: boolean;
      result?: { message_id?: number };
      description?: string;
    } | null;

    return { res, body };
  };

  try {
    let { res, body } = await sendOnce(options?.parseMode === 'HTML');

    if (
      options?.parseMode === 'HTML' &&
      !res.ok &&
      body?.description &&
      /parse entities/i.test(body.description)
    ) {
      ({ res, body } = await sendOnce(false));
    }

    if (!res.ok || !body?.ok) {
      const msg = sanitizeTelegramError(
        body?.description || `Telegram HTTP ${res.status}`,
        token
      );
      return { ok: false, error: msg };
    }

    return {
      ok: true,
      messageId: body.result?.message_id,
    };
  } catch (err) {
    const raw = err instanceof Error ? err.message : 'Telegram photo network failure';
    return {
      ok: false,
      error: sanitizeTelegramError(raw, token),
    };
  }
}

export class TelegramService {
  private pendingQueue = 0;
  private localLogDedup = new Map<string, { status: string; at: number }>();
  private cachedBotMeta: {
    username: string | null;
    name: string | null;
    fetchedAt: number;
  } | null = null;

  getResolvedToken(): {
    token: string | undefined;
    source: 'env' | 'none';
  } {
    const env = process.env.TELEGRAM_BOT_TOKEN?.trim();
    if (env) return { token: env, source: 'env' };
    return { token: undefined, source: 'none' };
  }

  isTokenConfigured(): boolean {
    return Boolean(this.getResolvedToken().token);
  }

  clearCachedBotMeta(): void {
    this.cachedBotMeta = null;
  }

  getPendingQueue(): number {
    return this.pendingQueue;
  }

  clearLocalDedup(): void {
    this.localLogDedup.clear();
  }

  async verifyBotToken(
    rawToken: string,
    fetchFn: FetchLike = fetch
  ): Promise<{
    ok: boolean;
    botUsername: string | null;
    botName: string | null;
    error?: string;
  }> {
    const clean = rawToken.trim();
    if (!isValidTelegramBotToken(clean)) {
      return {
        ok: false,
        botUsername: null,
        botName: null,
        error: 'Invalid Telegram Bot Token format (expected digits:secret)',
      };
    }

    try {
      const meRes = await fetchFn(`https://api.telegram.org/bot${clean}/getMe`);
      const meJson = (await meRes.json().catch(() => null)) as {
        ok?: boolean;
        result?: { username?: string; first_name?: string };
        description?: string;
      } | null;

      if (!meRes.ok || !meJson?.ok) {
        return {
          ok: false,
          botUsername: null,
          botName: null,
          error: sanitizeTelegramError(
            meJson?.description || `Telegram HTTP ${meRes.status}`,
            clean
          ),
        };
      }

      const botUsername = meJson.result?.username || null;
      const botName = meJson.result?.first_name || null;
      this.cachedBotMeta = {
        username: botUsername,
        name: botName,
        fetchedAt: Date.now(),
      };
      return {
        ok: true,
        botUsername,
        botName,
      };
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Telegram verification failed';
      return {
        ok: false,
        botUsername: null,
        botName: null,
        error: sanitizeTelegramError(raw, clean),
      };
    }
  }

  async getBotDiscovery(): Promise<TelegramBotDiscovery> {
    const { token } = this.getResolvedToken();
    const meta = storage.getTelegramTokenMeta();
    if (!token) {
      return {
        ok: false,
        tokenConfigured: false,
        tokenSource: meta.source,
        tokenMasked: meta.masked,
        botUsername: null,
        botName: null,
        botUrl: null,
        detectedChats: [],
        error: 'Bot Token is not configured yet — add your Telegram Bot Token above',
      };
    }

    try {
      const [meRes, updRes] = await Promise.all([
        fetch(`https://api.telegram.org/bot${token}/getMe`),
        fetch(`https://api.telegram.org/bot${token}/getUpdates?limit=35`),
      ]);

      const meJson = (await meRes.json().catch(() => null)) as {
        ok?: boolean;
        result?: { username?: string; first_name?: string };
        description?: string;
      } | null;

      if (!meRes.ok || !meJson?.ok) {
        return {
          ok: false,
          tokenConfigured: true,
          tokenSource: meta.source,
          tokenMasked: meta.masked,
          botUsername: null,
          botName: null,
          botUrl: null,
          detectedChats: [],
          error: sanitizeTelegramError(
            meJson?.description || `Telegram HTTP ${meRes.status}`,
            token
          ),
        };
      }

      const botUsername = meJson.result?.username || null;
      const botName = meJson.result?.first_name || null;
      this.cachedBotMeta = {
        username: botUsername,
        name: botName,
        fetchedAt: Date.now(),
      };

      const updJson = (await updRes.json().catch(() => null)) as {
        ok?: boolean;
        result?: Array<{
          message?: {
            chat?: {
              id?: number | string;
              type?: string;
              username?: string;
              first_name?: string;
              title?: string;
            };
          };
          my_chat_member?: {
            chat?: {
              id?: number | string;
              type?: string;
              username?: string;
              first_name?: string;
              title?: string;
            };
          };
        }>;
      } | null;

      const chatMap = new Map<string, DetectedTelegramChat>();
      for (const upd of updJson?.result || []) {
        const chat = upd.message?.chat || upd.my_chat_member?.chat;
        if (!chat?.id) continue;
        const idStr = String(chat.id);
        if (!isChatIdAuthorized(idStr)) continue;
        const label =
          chat.title ||
          (chat.username ? `@${chat.username}` : chat.first_name) ||
          idStr;
        chatMap.set(idStr, {
          chatId: idStr,
          label,
          type: chat.type || 'private',
        });
      }

      return {
        ok: true,
        tokenConfigured: true,
        tokenSource: meta.source,
        tokenMasked: meta.masked,
        botUsername,
        botName,
        botUrl: botUsername ? `https://t.me/${botUsername}` : null,
        detectedChats: Array.from(chatMap.values()),
      };
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Telegram lookup failed';
      return {
        ok: false,
        tokenConfigured: true,
        tokenSource: meta.source,
        tokenMasked: meta.masked,
        botUsername: null,
        botName: null,
        botUrl: null,
        detectedChats: [],
        error: sanitizeTelegramError(raw, token),
      };
    }
  }

  private enrichError(rawError: string): string {
    if (/chat not found/i.test(rawError)) {
      const botHint = this.cachedBotMeta?.username
        ? ` (@${this.cachedBotMeta.username})`
        : '';
      return `Bad Request: chat not found — افتح البوت${botHint} في تيليجرام واضغط Start (/start) أو تحقق من Chat ID`;
    }
    return rawError;
  }

  private async deliverFormattedPayload(
    token: string | undefined,
    chatId: string,
    payload: TelegramAlertPayload,
    format: TelegramMessageFormatSettings
  ): Promise<TelegramSendResult> {
    const buttonOpts =
      format.includeBinanceButton !== false
        ? {
            buttonUrl: payload.binanceUrl,
            buttonText: `📈 ${
              format.messageLanguage === 'en' ? 'Open' : 'فتح'
            } ${payload.symbol} · Binance Spot`,
          }
        : {};

    if (format.deliveryMode === 'text_only') {
      const text = formatTelegramAlertText(payload, format);
      return sendTelegramMessageWithFetch(token, chatId, text, fetch, {
        parseMode: 'HTML',
        ...buttonOpts,
      });
    }

    let rawResult: TelegramSendResult;
    try {
      const pngBuffer = renderTelegramSignalCardPng(payload, format);
      const caption = formatTelegramCaptionHtml(payload, format);
      rawResult = await sendTelegramPhotoWithFetch(
        token,
        chatId,
        pngBuffer,
        caption,
        fetch,
        {
          parseMode: 'HTML',
          ...buttonOpts,
        }
      );
    } catch {
      rawResult = { ok: false, error: 'Image render failed' };
    }

    if (
      !rawResult.ok &&
      !/chat not found|invalid telegram chat|allowlist|not configured/i.test(
        rawResult.error || ''
      )
    ) {
      const text = formatTelegramAlertText(payload, format);
      rawResult = await sendTelegramMessageWithFetch(token, chatId, text, fetch, {
        parseMode: 'HTML',
        ...buttonOpts,
      });
    } else if (rawResult.ok && format.deliveryMode === 'photo_then_full_text') {
      const text = formatTelegramAlertText(payload, format);
      await sendTelegramMessageWithFetch(token, chatId, text, fetch, {
        parseMode: 'HTML',
        ...buttonOpts,
      });
    }

    return rawResult;
  }

  private async deliverToTargets(
    token: string | undefined,
    targets: TelegramTargetChat[],
    payload: TelegramAlertPayload,
    format: TelegramMessageFormatSettings
  ): Promise<TelegramSendResult> {
    if (!token || !token.trim()) {
      return {
        ok: false,
        deliveredCount: 0,
        failedCount: targets.length,
        error: 'TELEGRAM_BOT_TOKEN is not configured on the server',
      };
    }
    if (targets.length === 0) {
      return {
        ok: false,
        deliveredCount: 0,
        failedCount: 0,
        error: 'No valid authorized Chat ID or enabled Bot Members configured',
      };
    }

    const messageIdsByChat: Record<string, number> = {};
    const failedTargets: Array<{ chatId: string; error: string }> = [];
    let firstMessageId: number | undefined;

    for (const target of targets) {
      const res = await this.deliverFormattedPayload(
        token,
        target.chatId,
        payload,
        format
      );
      if (res.ok) {
        if (res.messageId) {
          messageIdsByChat[target.chatId] = res.messageId;
          if (firstMessageId === undefined || target.isPrimary) {
            firstMessageId = res.messageId;
          }
        }
      } else {
        failedTargets.push({
          chatId: target.chatId,
          error: res.error ? this.enrichError(res.error) : 'Delivery failed',
        });
      }
    }

    const deliveredCount = targets.length - failedTargets.length;
    if (deliveredCount > 0) {
      return {
        ok: true,
        messageId: firstMessageId,
        messageIdsByChat,
        deliveredCount,
        failedCount: failedTargets.length,
        failedTargets: failedTargets.length > 0 ? failedTargets : undefined,
      };
    }

    return {
      ok: false,
      deliveredCount: 0,
      failedCount: failedTargets.length,
      failedTargets,
      error: failedTargets[0]?.error || 'Delivery failed',
    };
  }

  async sendCustomSignal(
    payload: TelegramAlertPayload,
    chatIdOverride?: string
  ): Promise<TelegramSendResult> {
    const settings = storage.getSettings();
    const { token } = this.getResolvedToken();
    const format: TelegramMessageFormatSettings = {
      ...DEFAULT_TELEGRAM_FORMAT,
      ...(settings.telegram.format || {}),
    };

    const targets: TelegramTargetChat[] = chatIdOverride?.trim()
      ? [{ chatId: chatIdOverride.trim(), label: chatIdOverride.trim(), isPrimary: true }]
      : resolveActiveChatTargets(settings.telegram);

    const result = await this.deliverToTargets(token, targets, payload, format);
    if (result.ok) {
      storage.setTelegramSuccess(Date.now());
      storage.recordSentTimestamp(Date.now());
    } else if (result.error) {
      storage.setTelegramError(result.error);
    }

    storage.addAlertLog({
      id: `manual-${payload.symbol}-${Date.now()}`,
      timestamp: Date.now(),
      symbol: payload.symbol,
      strategy: payload.strategy,
      alertType: payload.alertType,
      score: payload.score,
      price: payload.price,
      timeframe: payload.timeframe,
      statusAtAlert: payload.status,
      currentStatus: payload.status,
      telegramSent: result.ok,
      telegramMessageId: result.messageId,
      telegramMessageIdsByChat: result.messageIdsByChat,
      deduplicated: false,
      rateLimited: false,
      errorMessage: result.error,
      reasonSummary: payload.reason,
    });

    return result;
  }

  async sendTestMessage(
    chatIdOverride?: string,
    previewPayload?: TelegramAlertPayload
  ): Promise<TelegramSendResult> {
    const settings = storage.getSettings();
    const { token } = this.getResolvedToken();
    const format: TelegramMessageFormatSettings = {
      ...DEFAULT_TELEGRAM_FORMAT,
      ...(settings.telegram.format || {}),
    };

    const samplePayload: TelegramAlertPayload = previewPayload || {
      symbol: 'SOLUSDT',
      strategy: 'scalpingExplosion',
      alertType: 'CONNECTION TEST · SIGNAL CARD',
      alertTypeAr: 'اختبار الاتصال · بطاقة الإشارة الاحترافية',
      score: 89,
      price: 185.4,
      priceChangePercent: 5.84,
      closedCandlePrice: 185.15,
      entryPrice: 184.95,
      stopLoss: 181.8,
      tp1: 188.6,
      tp2: 192.2,
      tp3: 196.8,
      riskRewardRatio: 2.3,
      rsi: 61.4,
      bbWidthPercentile: 16,
      volumeRatio: 2.42,
      takerBuyPct: 63.8,
      tradesSurgeRatio: 2.75,
      spreadPct: 0.032,
      alignedStrategiesCount: 6,
      totalStrategies: 8,
      reliabilityScore: 86,
      reliabilityLabel: 'الأكثر نجاحاً واعتمادية',
      entryProximity: 'جاهز ضمن نطاق الدخول (+0.24%)',
      importanceTier: 'elite',
      importanceLabelAr: 'أهمية قصوى · نخبة',
      importanceLabelEn: 'ELITE IMPORTANCE',
      opportunityGradeAr: 'فرصة ذهبية عالية السيولة',
      opportunityGradeEn: 'Elite High-Liquidity Setup',
      quoteVolumeUsd: 425_000_000,
      adviceAr: 'ادخل الآن — فرصة جاهزة ومؤكدة للقنص',
      adviceEn: 'Enter Now — Sniper Ready',
      entryWindowTextAr: 'متبقي 3د لإغلاق الشمعة',
      entryWindowTextEn: '3m left in 5m bar',
      timeframe: '5m',
      status: 'Ignition Entry Ready (Test)',
      statusAr: 'جاهز ضمن نطاق الدخول (رسالة اختبار)',
      indicatorsSummary: 'RSI 61.4 | BB P16 | Vol 2.42x | TakerBuy 63.8%',
      reason: 'BB squeeze release + 2.4x volume surge + 6/8 strategy confluence',
      reasonAr: 'انفراج ضغط بولينجر + قفزة سيولة 2.4x + توافق 6 من 8 استراتيجيات',
      riskFactors: 'Test signal preview — analytical monitoring only',
      riskFactorsAr: 'بطاقة اختبار فنية فقط — ليست توصية تداول',
      binanceUrl: 'https://www.binance.com/en/trade/SOL_USDT?type=spot',
    };

    const targets: TelegramTargetChat[] = chatIdOverride?.trim()
      ? [{ chatId: chatIdOverride.trim(), label: chatIdOverride.trim(), isPrimary: true }]
      : resolveActiveChatTargets(settings.telegram);

    const result = await this.deliverToTargets(token, targets, samplePayload, format);
    if (result.ok) {
      storage.setTelegramSuccess(Date.now());
      storage.clearDedupMap();
      this.localLogDedup.clear();
    } else if (result.error) {
      if (!this.cachedBotMeta && this.isTokenConfigured()) {
        await this.getBotDiscovery().catch(() => null);
        if (result.error) {
          result.error = this.enrichError(result.error);
        }
      }
      storage.setTelegramError(result.error);
    }

    storage.addAlertLog({
      id: `test-${Date.now()}`,
      timestamp: Date.now(),
      symbol: 'SYSTEM',
      strategy: 'earlyDetection',
      alertType: 'TELEGRAM TEST',
      score: 100,
      price: 0,
      timeframe: '1h',
      statusAtAlert: result.ok ? 'Connected' : 'Failed',
      currentStatus: result.ok ? 'Connected' : 'Failed',
      telegramSent: result.ok,
      telegramMessageId: result.messageId,
      telegramMessageIdsByChat: result.messageIdsByChat,
      deduplicated: false,
      rateLimited: false,
      errorMessage: result.error,
      reasonSummary: `Manual connection test (${result.deliveredCount ?? 0}/${targets.length} targets)`,
    });

    return result;
  }

  /**
   * Dispatches an alert with strict deduplication, state-change gating,
   * configurable cooldown, and hourly rate limits.
   */
  async dispatchAlert(
    payload: TelegramAlertPayload,
    options?: {
      forceOnStateChange?: boolean;
      enableUnusualVolumeTelegram?: boolean;
    }
  ): Promise<AlertLogEntry | null> {
    const settings = storage.getSettings();
    const tg = settings.telegram;
    const now = Date.now();

    const allowUnusualVolume =
      options?.enableUnusualVolumeTelegram ??
      (settings.enableUnusualVolumeTelegram !== false);
    if (
      (payload.isUnusualVolume || payload.dedupKey?.includes(':unusualVolume:')) &&
      !allowUnusualVolume
    ) {
      return null;
    }

    const alignedCount = Math.max(
      payload.alignedStrategiesCount || 0,
      payload.proAlignedCount || 0,
      payload.strategyVotes?.length || 0
    );
    if (tg.highReliabilityOnly !== false && alignedCount < 3 && !options?.forceOnStateChange) {
      return null;
    }

    const dedupKey =
      payload.dedupKey?.trim() ||
      `${payload.symbol}:${payload.strategy}:${payload.timeframe}`;
    const cooldownMs = Math.max(1, tg.cooldownMinutes) * 60_000;

    // 1. Check in-app alert log dedup separately from Telegram delivery dedup
    const prevLog = this.localLogDedup.get(dedupKey);
    const logSameStatus = prevLog && prevLog.status === payload.status;
    const logWithinCooldown = prevLog && now - prevLog.at < cooldownMs;
    const logStateChanged = Boolean(prevLog && prevLog.status !== payload.status);

    // 2. Check persisted Telegram delivery dedup (only blocks when a message WAS sent or intentionally disabled)
    const prevTg = storage.getDedupRecord(dedupKey);
    const tgSameStatus = prevTg && prevTg.lastStatus === payload.status;
    const tgWithinCooldown = prevTg && now - prevTg.lastSentAt < cooldownMs;
    const tgStateChanged = Boolean(prevTg && prevTg.lastStatus !== payload.status);

    const targets = resolveActiveChatTargets(tg);
    const { token } = this.getResolvedToken();
    const canSendTelegram =
      tg.enabled &&
      Boolean(token) &&
      targets.length > 0;

    if (canSendTelegram) {
      if (tgSameStatus && tgWithinCooldown) {
        return null;
      }
      if (
        prevTg &&
        !tgStateChanged &&
        tgWithinCooldown &&
        !options?.forceOnStateChange
      ) {
        return null;
      }
    } else {
      if (logSameStatus && logWithinCooldown) {
        return null;
      }
      if (
        prevLog &&
        !logStateChanged &&
        logWithinCooldown &&
        !options?.forceOnStateChange
      ) {
        return null;
      }
    }

    // Check hourly rate limit
    const sentThisHour = storage.getHourlySentTimestamps(now);
    const rateLimited = sentThisHour.length >= Math.max(1, tg.maxAlertsPerHour);

    let telegramSent = false;
    let telegramMessageId: number | undefined;
    let telegramMessageIdsByChat: Record<string, number> | undefined;
    let errorMessage: string | undefined;

    if (canSendTelegram && !rateLimited) {
      this.pendingQueue++;
      try {
        const format: TelegramMessageFormatSettings = {
          ...DEFAULT_TELEGRAM_FORMAT,
          ...(tg.format || {}),
        };
        const res = await this.deliverToTargets(token, targets, payload, format);
        telegramSent = res.ok;
        telegramMessageId = res.messageId;
        telegramMessageIdsByChat = res.messageIdsByChat;
        errorMessage = res.error;
        if (res.ok) {
          storage.setTelegramSuccess(now);
          storage.recordSentTimestamp(now);
          storage.setDedupRecord(dedupKey, {
            lastStatus: payload.status,
            lastSentAt: now,
            lastScore: payload.score,
          });
        } else if (errorMessage) {
          storage.setTelegramError(errorMessage);
        }
      } finally {
        this.pendingQueue = Math.max(0, this.pendingQueue - 1);
      }
    } else if (tg.enabled && rateLimited) {
      errorMessage = 'Hourly alert cap reached';
    } else if (tg.enabled && !token) {
      errorMessage = 'Telegram Bot Token is not configured on server';
    } else if (tg.enabled && targets.length === 0) {
      errorMessage = 'Telegram Chat ID & enabled members list are empty';
    }

    // Always record in-memory UI log dedup so in-app toast & log stay clean
    this.localLogDedup.set(dedupKey, { status: payload.status, at: now });

    // Avoid duplicating identical failed-delivery log spam within cooldown in the log table
    if (logSameStatus && logWithinCooldown && !telegramSent) {
      return null;
    }

    const entry: AlertLogEntry = {
      id: `${payload.symbol}-${payload.strategy}-${now}`,
      timestamp: now,
      symbol: payload.symbol,
      strategy: payload.strategy,
      alertType: payload.alertType,
      score: payload.score,
      price: payload.price,
      timeframe: payload.timeframe,
      statusAtAlert: payload.status,
      currentStatus: payload.status,
      telegramSent,
      telegramMessageId,
      telegramMessageIdsByChat,
      deduplicated: false,
      rateLimited,
      errorMessage,
      reasonSummary: payload.reason,
    };

    storage.addAlertLog(entry);
    if (tg.enabled) {
      void recordTelegramDeliveryLog(platformDatabase, {
        id: entry.id,
        symbol: payload.symbol,
        strategyId: payload.strategy,
        grade: payload.proGrade,
        chatId: Object.keys(telegramMessageIdsByChat || {})[0] || tg.chatId || '',
        status: telegramSent ? 'sent' : 'failed',
        messageId: telegramMessageId ? String(telegramMessageId) : undefined,
        errorMessage,
        payload: {
          score: payload.score,
          timeframe: payload.timeframe,
          proAlignedCount: payload.proAlignedCount,
          proConflictingCount: payload.proConflictingCount,
        },
      });
    }
    return entry;
  }

  async sendOutcomeMilestoneReply(
    record: TrackedSignalRecord,
    milestone: 'tp1' | 'tp2' | 'tp3' | 'sl',
    hitPrice: number
  ): Promise<TelegramSendResult> {
    const settings = storage.getSettings();
    const tg = settings.telegram;
    const { token } = this.getResolvedToken();
    const targets = resolveActiveChatTargets(tg);
    const format: TelegramMessageFormatSettings = {
      ...DEFAULT_TELEGRAM_FORMAT,
      ...(tg.format || {}),
    };

    if (format.includeOutcomeReplies === false) {
      return { ok: false, error: 'Outcome milestone replies disabled in format settings' };
    }
    if (!tg.enabled || !token || targets.length === 0) {
      return { ok: false, error: 'Telegram disabled or unconfigured' };
    }

    const langMode = format.messageLanguage;
    const L = (ar: string, en: string) =>
      langMode === 'en' ? en : langMode === 'bilingual' ? `${ar} / ${en}` : ar;

    const pnlPct =
      record.entryPrice > 0
        ? ((hitPrice - record.entryPrice) / record.entryPrice) * 100
        : 0;
    const pnlSign = pnlPct >= 0 ? '+' : '';
    const coinDisplay = formatCoinDisplayHtml(record.symbol);
    const stats = computeTrackedOutcomeStats(storage.getTrackedSignals());

    const badgeMap = {
      tp1: {
        emoji: '🎯✅',
        ar: 'تحقق الهدف الأول (TP1)',
        en: 'TARGET 1 HIT (TP1)',
      },
      tp2: {
        emoji: '🎯🔥',
        ar: 'تحقق الهدف الثاني (TP2)',
        en: 'TARGET 2 HIT (TP2)',
      },
      tp3: {
        emoji: '🏆🚀',
        ar: 'تحقق الهدف الثالث الكامل (TP3)',
        en: 'FULL TARGET 3 HIT (TP3)',
      },
      sl: {
        emoji: '🛑⚠️',
        ar: 'ملامسة مستوى الإبطال (SL)',
        en: 'STOP-LOSS TRIGGERED (SL)',
      },
    } as const;

    const badge = badgeMap[milestone];
    const headline =
      langMode === 'en'
        ? badge.en
        : langMode === 'bilingual'
          ? `${badge.ar} | ${badge.en}`
          : badge.ar;

    const rows = [
      `ENTRY │ ${fmtTgPrice(record.entryPrice)} │ ${L('الدخول', 'Entry')}`,
      `HIT   │ ${fmtTgPrice(hitPrice)} │ ${pnlSign}${pnlPct.toFixed(2)}%`,
      ...(milestone === 'tp1'
        ? [`NEXT  │ ${fmtTgPrice(record.tp2)} │ TP2 (${fmtTgDiff(record.tp2, record.entryPrice).trim().replace(/[()]/g, '')})`]
        : milestone === 'tp2'
          ? [`NEXT  │ ${fmtTgPrice(record.tp3)} │ TP3 (${fmtTgDiff(record.tp3, record.entryPrice).trim().replace(/[()]/g, '')})`]
          : []),
    ];

    const lines: string[] = [
      `${badge.emoji} <b>[${escapeTelegramHtml(headline)}]</b>`,
      `🪙 ${coinDisplay}  ·  ⏱ <code>${escapeTelegramHtml(record.timeframe.toUpperCase())}</code>`,
      `━━━━━━━━━━━━━━━━━━━━━━`,
      `📈 <b>${L('العائد المحقق', 'Move vs Entry')}:</b> ${getDistinctivePctBadge(pnlPct)}   |   💵 <code>${fmtTgPrice(hitPrice)}</code>`,
      `<pre>${rows.join('\n')}</pre>`,
    ];

    if (milestone === 'tp1') {
      lines.push(
        `🛡 <b>${L('إدارة المخاطر', 'Risk Note')}:</b> ${L('يُنصح برفع الوقف إلى نقطة الدخول (Breakeven) لحماية الصفقة.', 'Consider moving SL to Breakeven to protect gains.')}`
      );
    }

    lines.push(
      `📊 <b>${L('نسبة نجاح أهداف التطبيق', 'App Win Rate')}:</b> <code>${stats.overallWinRatePct}%</code> (${stats.tp1ReachedCount}/${stats.resolvedCount}) · <b>${L('تيليجرام', 'Telegram')}:</b> <code>${stats.telegramWinRatePct}%</code>`
    );

    const binanceUrl = `https://www.binance.com/en/trade/${escapeTelegramHtml(record.baseAsset)}_USDT?type=spot`;
    const msgText = lines.join('\n');
    const messageIdsByChat: Record<string, number> = {};
    let firstRes: TelegramSendResult | null = null;
    let delivered = 0;

    for (const target of targets) {
      const replyId =
        record.telegramMessageIdsByChat?.[target.chatId] ??
        (target.isPrimary ? record.telegramMessageId : undefined);
      const r = await sendTelegramMessageWithFetch(
        token,
        target.chatId,
        msgText,
        fetch,
        {
          parseMode: 'HTML',
          replyToMessageId: replyId,
          buttonUrl: format.includeBinanceButton !== false ? binanceUrl : undefined,
          buttonText: `📈 ${langMode === 'en' ? 'Open' : 'متابعة'} ${record.symbol}`,
        }
      );
      if (!firstRes) firstRes = r;
      if (r.ok) {
        delivered++;
        if (r.messageId) messageIdsByChat[target.chatId] = r.messageId;
      }
    }

    const res: TelegramSendResult = {
      ok: delivered > 0,
      messageId: Object.values(messageIdsByChat)[0],
      messageIdsByChat,
      deliveredCount: delivered,
      failedCount: targets.length - delivered,
      error: delivered > 0 ? undefined : firstRes?.error,
    };

    if (res.ok) {
      storage.setTelegramSuccess(Date.now());
      storage.recordSentTimestamp(Date.now());
    }

    storage.addAlertLog({
      id: `outcome-${record.symbol}-${milestone}-${Date.now()}`,
      timestamp: Date.now(),
      symbol: record.symbol,
      strategy: record.strategy,
      alertType: badge.en,
      score: record.score,
      price: hitPrice,
      timeframe: record.timeframe,
      statusAtAlert: badge.ar,
      currentStatus: badge.ar,
      telegramSent: res.ok,
      telegramMessageId: res.messageId,
      telegramMessageIdsByChat: res.messageIdsByChat,
      deduplicated: false,
      rateLimited: false,
      errorMessage: res.error,
      reasonSummary: `${badge.ar} @ ${hitPrice} (${pnlSign}${pnlPct.toFixed(2)}%)`,
    });

    return res;
  }

  async sendHourlyDailyPerformanceDigestToTelegram(
    digestType: 'hourly' | 'daily' = 'hourly'
  ): Promise<TelegramSendResult> {
    const settings = storage.getSettings();
    const tg = settings.telegram;
    const { token } = this.getResolvedToken();
    const targets = resolveActiveChatTargets(tg);
    const format: TelegramMessageFormatSettings = {
      ...DEFAULT_TELEGRAM_FORMAT,
      ...(tg.format || {}),
    };

    if (!tg.enabled || !token || targets.length === 0) {
      return { ok: false, error: 'Telegram disabled or unconfigured' };
    }

    const tracked = storage.getTrackedSignals();
    const stats = computeTrackedOutcomeStats(tracked);
    const titleAr =
      digestType === 'daily'
        ? '📊 ملخص الأداء اليومي الشامل — SCALPINGDZ PRO'
        : '⏱ ملخص الإشارات الساعي — SCALPINGDZ PRO';

    const lines: string[] = [
      `🔥 <b>[${escapeTelegramHtml(titleAr)}]</b>`,
      `━━━━━━━━━━━━━━━━━━━━━━`,
      `📈 <b>إجمالي الإشارات المتتبعة:</b> <code>${tracked.length}</code>`,
      `🎯 <b>معدل النجاح الإجمالي:</b> <code>${stats.overallWinRatePct}%</code> (${stats.tp1ReachedCount}/${stats.resolvedCount})`,
      `💰 <b>نسبة نجاح تيليجرام:</b> <code>${stats.telegramWinRatePct}%</code>`,
      `⭐ <b>متوسط أقصى ربح محقق:</b> <code>${stats.avgMaxGainPct >= 0 ? '+' : ''}${stats.avgMaxGainPct}%</code>`,
      `━━━━━━━━━━━━━━━━━━━━━━`,
      `💡 <i>الملخص يصدر تلقائياً لضمان مواكبة الفرص ذات الموثوقية العالية.</i>`,
    ];

    const msgText = lines.join('\n');
    let delivered = 0;
    let firstRes: TelegramSendResult | null = null;
    const messageIdsByChat: Record<string, number> = {};

    for (const target of targets) {
      const r = await sendTelegramMessageWithFetch(
        token,
        target.chatId,
        msgText,
        fetch,
        {
          parseMode: 'HTML',
          buttonUrl: 'https://scalpingdz.enzonic.dev',
          buttonText: '🚀 فتح منصة العمليات',
        }
      );
      if (!firstRes) firstRes = r;
      if (r.ok) {
        delivered++;
        if (r.messageId) messageIdsByChat[target.chatId] = r.messageId;
      }
    }

    return {
      ok: delivered > 0,
      deliveredCount: delivered,
      failedCount: targets.length - delivered,
      messageIdsByChat,
      error: delivered > 0 ? undefined : firstRes?.error,
    };
  }
}

export const telegramService = new TelegramService();
