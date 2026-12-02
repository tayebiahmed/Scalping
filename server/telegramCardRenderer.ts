import { Resvg } from '@resvg/resvg-js';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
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

function getStageColors(alertType: string, score: number): {
  accent: string;
  badgeBg: string;
  badgeBorder: string;
  label: string;
} {
  const upper = alertType.toUpperCase();
  if (upper.includes('FAILED') || upper.includes('OVEREXTENDED')) {
    return {
      accent: '#EF4444',
      badgeBg: '#251018',
      badgeBorder: '#EF4444',
      label: alertType,
    };
  }
  if (upper.includes('IGNITION') || upper.includes('EXPLODING') || upper.includes('BREAKOUT CONFIRMED')) {
    return {
      accent: '#10B981',
      badgeBg: '#0D2621',
      badgeBorder: '#10B981',
      label: alertType,
    };
  }
  if (upper.includes('PRE-BREAKOUT') || upper.includes('EARLY')) {
    return {
      accent: '#3B82F6',
      badgeBg: '#0E1F3A',
      badgeBorder: '#3B82F6',
      label: alertType,
    };
  }
  if (score >= 80) {
    return {
      accent: '#10B981',
      badgeBg: '#0D2621',
      badgeBorder: '#10B981',
      label: alertType,
    };
  }
  return {
    accent: '#F0B90B',
    badgeBg: '#27200D',
    badgeBorder: '#F0B90B',
    label: alertType,
  };
}

function normalizeStrategyVotes(payload: TelegramAlertPayload): IgnitionStrategyVote[] {
  if (payload.strategyVotes && payload.strategyVotes.length > 0) {
    return payload.strategyVotes.slice(0, 8);
  }
  const s = payload.score;
  return [
    { id: 'scalpingExplosion', labelAr: '', labelEn: 'Scalp Explosion', score: s, aligned: s >= 60 },
    { id: 'scalping', labelAr: '', labelEn: 'Scalping', score: Math.max(30, s - 6), aligned: s >= 62 },
    { id: 'preBreakout', labelAr: '', labelEn: 'Pre-Breakout', score: Math.max(35, s - 4), aligned: s >= 60 },
    { id: 'earlyDetection', labelAr: '', labelEn: 'Early Detect', score: Math.max(40, s - 2), aligned: s >= 58 },
    { id: 'explosion', labelAr: '', labelEn: 'Rebound', score: Math.max(25, s - 24), aligned: s >= 80 },
    { id: 'momentum', labelAr: '', labelEn: 'Momentum', score: Math.max(35, s - 8), aligned: s >= 62 },
    { id: 'breakout', labelAr: '', labelEn: 'Breakout', score: Math.max(35, s - 5), aligned: s >= 60 },
    { id: 'mtf', labelAr: '', labelEn: 'MTF Align', score: Math.max(40, s - 10), aligned: s >= 65 },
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
  const showLevels = format?.includeEntryExitMatrix !== false;
  const showIndicators = format?.includeIndicators !== false;
  const showConfluence = format?.includeStrategyConfluence !== false;
  const headerBrand = format?.customHeaderTag?.trim()
    ? `BINANCE SMART SCANNER AI · ${format.customHeaderTag.trim().slice(0, 32)}`
    : 'BINANCE SMART SCANNER AI';
  const footerNote = format?.customFooterNote?.trim()
    ? format.customFooterNote.trim().slice(0, 44)
    : 'Technical Analysis Only';
  const stage = getStageColors(payload.alertType, payload.score);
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
  const CY = 98;
  const CW = 700;
  const CH = 524;
  const plotLeft = CX + 14;
  const plotRight = CX + CW - 92;
  const plotTop = CY + 42;
  const plotBottom = CY + CH - 92;
  const volTop = plotBottom + 14;
  const volBottom = CY + CH - 16;

  // Determine vertical price domain spanning candles + key nearby levels
  let minP = Math.min(...candles.map((c) => c.l));
  let maxP = Math.max(...candles.map((c) => c.h));
  const includePrices: number[] = [];
  if (payload.price) includePrices.push(payload.price);
  if (payload.entryPrice) includePrices.push(payload.entryPrice);
  if (payload.stopLoss) includePrices.push(payload.stopLoss);
  if (payload.tp1) includePrices.push(payload.tp1);
  if (payload.tp2) includePrices.push(payload.tp2);
  if (payload.tp3 && payload.tp3 <= maxP * 1.12) includePrices.push(payload.tp3);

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
      `<text x="${plotRight + 8}" y="${(gy + 4).toFixed(1)}" fill="#64748B" font-size="11" font-family="Roboto, monospace">${escXml(fmtCompactPrice(gp))}</text>`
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
  if (payload.tp3 && payload.tp3 <= maxP) {
    levels.push({ label: 'TP3', price: payload.tp3, color: '#10B981', textCol: '#060A13', dashed: true });
  }
  if (payload.tp2 && payload.tp2 <= maxP) {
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
        `<text x="${plotRight + 44}" y="${(tagY + 3).toFixed(1)}" text-anchor="middle" fill="${lv.textCol}" font-size="10" font-weight="700" font-family="Roboto, monospace">${lv.label} ${escXml(fmtCompactPrice(lv.price))}</text>`,
      ].join('');
    })
    .join('');

  // Right Panel: Trade Ticket & Metrics & 8-Strategy Heatmap
  const RX = 740;
  const RW = 436;
  const entryP = payload.entryPrice;

  const ticketRows: Array<{ label: string; value: string; diff: string; color: string }> =
    showLevels
      ? [
          {
            label: 'ENTRY ZONE',
            value: fmtUsd(payload.entryPrice),
            diff: payload.closedCandlePrice ? `CLOSE ${fmtUsd(payload.closedCandlePrice)}` : '',
            color: '#F0B90B',
          },
          {
            label: 'STOP LOSS',
            value: fmtUsd(payload.stopLoss),
            diff: fmtPctDiff(payload.stopLoss, entryP),
            color: '#EF4444',
          },
          {
            label: 'TARGET TP1',
            value: fmtUsd(payload.tp1),
            diff: fmtPctDiff(payload.tp1, entryP),
            color: '#34D399',
          },
          {
            label: 'TARGET TP2',
            value: fmtUsd(payload.tp2),
            diff: fmtPctDiff(payload.tp2, entryP),
            color: '#10B981',
          },
          {
            label: 'TARGET TP3',
            value: fmtUsd(payload.tp3),
            diff: fmtPctDiff(payload.tp3, entryP),
            color: '#10B981',
          },
        ]
      : [
          {
            label: 'LIVE PRICE',
            value: fmtUsd(payload.price),
            diff: chgStr,
            color: '#FFFFFF',
          },
          {
            label: 'CLOSED BAR',
            value: fmtUsd(payload.closedCandlePrice),
            diff: tfUpper,
            color: '#94A3B8',
          },
        ];

  const ticketSvgs = ticketRows
    .map((row, idx) => {
      const y = 148 + idx * 30;
      return [
        idx > 0
          ? `<line x1="${RX + 16}" y1="${y - 20}" x2="${RX + RW - 16}" y2="${y - 20}" stroke="#142035" stroke-width="1"/>`
          : '',
        `<text x="${RX + 16}" y="${y}" fill="#94A3B8" font-size="11" font-weight="600" font-family="Roboto, sans-serif">${row.label}</text>`,
        `<text x="${RX + RW - 104}" y="${y}" text-anchor="end" fill="${row.color}" font-size="13" font-weight="700" font-family="Roboto, monospace">${escXml(row.value)}</text>`,
        `<text x="${RX + RW - 16}" y="${y}" text-anchor="end" fill="${row.color}" font-size="11" font-family="Roboto, monospace">${escXml(row.diff)}</text>`,
      ].join('');
    })
    .join('');

  // Order-Flow & Indicator Metrics Grid (3 cols x 2 rows)
  const metricCells = [
    {
      label: 'RSI (14)',
      val: payload.rsi !== undefined ? payload.rsi.toFixed(1) : '—',
      col:
        payload.rsi !== undefined && payload.rsi >= 50 && payload.rsi <= 74
          ? '#10B981'
          : '#E2E8F0',
    },
    {
      label: 'BB SQUEEZE',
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
      label: 'VOL SURGE',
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
      label: 'TAKER BUY',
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
      label: 'TRADES SURGE',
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
      label: 'SPREAD',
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
      const cellW = 130;
      const cellH = 44;
      const mx = RX + 16 + colIdx * (cellW + 7);
      const my = 310 + rowIdx * (cellH + 7);
      return [
        `<rect x="${mx}" y="${my}" width="${cellW}" height="${cellH}" rx="6" fill="${pal.innerBg}" stroke="${pal.border}" stroke-width="1"/>`,
        `<text x="${mx + 9}" y="${my + 16}" fill="#64748B" font-size="9.5" font-weight="600" font-family="Roboto, sans-serif">${m.label}</text>`,
        `<text x="${mx + 9}" y="${my + 35}" fill="${m.col}" font-size="13.5" font-weight="700" font-family="Roboto, monospace">${escXml(m.val)}</text>`,
      ].join('');
    })
    .join('');

  // 8-Strategy Confluence Bars
  const votes = normalizeStrategyVotes(payload);
  const votesSvgs = votes
    .map((v, idx) => {
      const colIdx = idx % 2;
      const rowIdx = Math.floor(idx / 2);
      const boxW = 196;
      const vx = RX + 16 + colIdx * (boxW + 12);
      const vy = 456 + rowIdx * 36;
      const barW = 112;
      const fillW = Math.max(2, Math.min(barW, (v.score / 100) * barW));
      const barCol =
        v.score >= 65 ? '#10B981' : v.score >= 45 ? '#F0B90B' : '#475569';
      return [
        `<text x="${vx}" y="${vy}" fill="#CBD5E1" font-size="10.5" font-weight="600" font-family="Roboto, sans-serif">${escXml(v.labelEn.slice(0, 15))}</text>`,
        `<text x="${vx + boxW}" y="${vy}" text-anchor="end" fill="${barCol}" font-size="10.5" font-weight="700" font-family="Roboto, monospace">${Math.round(v.score)}</text>`,
        `<rect x="${vx}" y="${vy + 6}" width="${boxW}" height="6" rx="3" fill="#0F182A"/>`,
        `<rect x="${vx}" y="${vy + 6}" width="${((fillW / barW) * boxW).toFixed(1)}" height="6" rx="3" fill="${barCol}"/>`,
      ].join('');
    })
    .join('');

  const reasonLine = (payload.reason || payload.status || 'Multi-indicator signal detected')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 82);

  const alignedLabel =
    payload.alignedStrategiesCount !== undefined && payload.totalStrategies
      ? `${payload.alignedStrategiesCount}/${payload.totalStrategies} ALIGNED`
      : 'MULTI-ENGINE';

  const rrLabel =
    payload.riskRewardRatio !== undefined ? `R:R ${payload.riskRewardRatio}:1` : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <!-- Background Canvas -->
  <rect width="${W}" height="${H}" fill="${pal.bg}"/>

  <!-- Top Institutional Header Bar -->
  <rect x="24" y="16" width="${W - 48}" height="68" rx="10" fill="${pal.cardBg}" stroke="${pal.border}" stroke-width="1"/>
  <text x="42" y="39" fill="${pal.brandAccent}" font-size="11" font-weight="700" letter-spacing="1.2" font-family="Roboto, sans-serif">${escXml(headerBrand)}</text>
  <text x="42" y="67" fill="#FFFFFF" font-size="24" font-weight="800" font-family="Roboto, sans-serif">${escXml(baseAsset)}<tspan fill="#64748B" font-size="17" font-weight="600">${quoteAsset ? ` / ${quoteAsset}` : ''}</tspan></text>

  <!-- Timeframe & Alert Stage Tags -->
  <rect x="246" y="42" width="50" height="26" rx="5" fill="${pal.innerBg}" stroke="${pal.border}" stroke-width="1"/>
  <text x="271" y="59" text-anchor="middle" fill="#E2E8F0" font-size="12" font-weight="700" font-family="Roboto, monospace">${escXml(tfUpper)}</text>

  <rect x="306" y="42" width="278" height="26" rx="5" fill="${stage.badgeBg}" stroke="${stage.badgeBorder}" stroke-width="1"/>
  <text x="445" y="59" text-anchor="middle" fill="${stage.accent}" font-size="11.5" font-weight="700" font-family="Roboto, sans-serif">${escXml(stage.label.slice(0, 32))}</text>

  <!-- Header Right Price + Score -->
  <text x="975" y="38" text-anchor="end" fill="#64748B" font-size="10.5" font-weight="600" font-family="Roboto, sans-serif">LIVE SPOT PRICE (24H)</text>
  <text x="975" y="67" text-anchor="end" fill="#FFFFFF" font-size="23" font-weight="800" font-family="Roboto, monospace">${escXml(fmtUsd(payload.price))} <tspan fill="${chgColor}" font-size="14" font-weight="700">${escXml(chgStr)}</tspan></text>

  <rect x="1002" y="22" width="154" height="54" rx="8" fill="${pal.innerBg}" stroke="${stage.accent}" stroke-width="1.2"/>
  <text x="1079" y="38" text-anchor="middle" fill="#94A3B8" font-size="9.5" font-weight="600" font-family="Roboto, sans-serif">SCORE · RELIABILITY</text>
  <text x="1079" y="61" text-anchor="middle" fill="${stage.accent}" font-size="18.5" font-weight="800" font-family="Roboto, monospace">${payload.score}<tspan fill="#64748B" font-size="11">/100</tspan>${payload.reliabilityScore !== undefined ? `<tspan fill="#10B981" font-size="12"> · ${payload.reliabilityScore}%</tspan>` : ''}</text>

  <!-- Left Candlestick Chart Panel -->
  <rect x="${CX}" y="${CY}" width="${CW}" height="${CH}" rx="10" fill="${pal.cardBg}" stroke="${pal.border}" stroke-width="1"/>
  <text x="${CX + 16}" y="${CY + 24}" fill="#E2E8F0" font-size="12.5" font-weight="700" font-family="Roboto, sans-serif">${escXml(payload.symbol)} · ${escXml(tfUpper)} CLOSED CANDLES + LEVELS</text>

  <!-- Legend inside chart header -->
  <circle cx="${CX + 408}" cy="${CY + 20}" r="3.5" fill="#F0B90B"/>
  <text x="${CX + 416}" y="${CY + 24}" fill="#94A3B8" font-size="10.5" font-family="Roboto, sans-serif">EMA 9</text>
  <circle cx="${CX + 468}" cy="${CY + 20}" r="3.5" fill="#3B82F6"/>
  <text x="${CX + 476}" y="${CY + 24}" fill="#94A3B8" font-size="10.5" font-family="Roboto, sans-serif">EMA 21</text>
  <rect x="${CX + 530}" y="${CY + 16}" width="10" height="8" rx="2" fill="#3B82F6" fill-opacity="0.3" stroke="#3B82F6" stroke-width="0.8"/>
  <text x="${CX + 545}" y="${CY + 24}" fill="#94A3B8" font-size="10.5" font-family="Roboto, sans-serif">BB(20,2)</text>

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

  <!-- Right Panel: Trade Levels & Telemetry & Strategy Confluence -->
  <rect x="${RX}" y="${CY}" width="${RW}" height="${CH}" rx="10" fill="${pal.cardBg}" stroke="${pal.border}" stroke-width="1"/>
  <text x="${RX + 16}" y="${CY + 24}" fill="${pal.brandAccent}" font-size="12" font-weight="700" font-family="Roboto, sans-serif">${showLevels ? 'ATR REFERENCE LEVELS' : 'PRICE SNAPSHOT'}</text>
  <text x="${RX + RW - 16}" y="${CY + 24}" text-anchor="end" fill="#10B981" font-size="11.5" font-weight="700" font-family="Roboto, monospace">${escXml(showLevels ? rrLabel : '')}</text>

  ${ticketSvgs}

  <line x1="${RX + 16}" y1="293" x2="${RX + RW - 16}" y2="293" stroke="${pal.border}" stroke-width="1"/>
  ${showIndicators ? metricsSvgs : `<text x="${RX + 16}" y="355" fill="#64748B" font-size="11.5" font-family="Roboto, sans-serif">Indicator telemetry hidden by user format preset</text>`}

  <line x1="${RX + 16}" y1="418" x2="${RX + RW - 16}" y2="418" stroke="${pal.border}" stroke-width="1"/>
  <text x="${RX + 16}" y="437" fill="#E2E8F0" font-size="11.5" font-weight="700" font-family="Roboto, sans-serif">8-ENGINE CONFLUENCE MATRIX</text>
  <text x="${RX + RW - 16}" y="437" text-anchor="end" fill="#10B981" font-size="11" font-weight="700" font-family="Roboto, monospace">${escXml(alignedLabel)}</text>

  ${showConfluence ? votesSvgs : `<text x="${RX + 16}" y="476" fill="#64748B" font-size="11.5" font-family="Roboto, sans-serif">Strategy confluence matrix hidden by format preset</text>`}

  <!-- Bottom Analytical Footer Strip -->
  <rect x="24" y="632" width="${W - 48}" height="30" rx="6" fill="${pal.footerBg}" stroke="${pal.grid}" stroke-width="1"/>
  <text x="38" y="651" fill="#CBD5E1" font-size="11" font-family="Roboto, sans-serif"><tspan fill="${pal.brandAccent}" font-weight="700">SIGNAL:</tspan> ${escXml(reasonLine || payload.status)}</text>
  <text x="${W - 38}" y="651" text-anchor="end" fill="#64748B" font-size="10.5" font-family="Roboto, monospace">${escXml(timeUtc)} · ${escXml(footerNote)}</text>
</svg>`;
}

const TELEGRAM_CARD_FONT_DIR = fileURLToPath(new URL('../assets/fonts/', import.meta.url));
const TELEGRAM_CARD_FONT_FILES = [
  join(TELEGRAM_CARD_FONT_DIR, 'Roboto-Regular.ttf'),
  join(TELEGRAM_CARD_FONT_DIR, 'Roboto-Bold.ttf'),
];

export function renderTelegramSignalCardPng(
  payload: TelegramAlertPayload,
  format?: Partial<TelegramMessageFormatSettings>
): Buffer {
  for (const fontFile of TELEGRAM_CARD_FONT_FILES) {
    if (!existsSync(fontFile)) {
      throw new Error(`Required Telegram card font is missing: ${fontFile}`);
    }
  }

  const svg = renderTelegramSignalCardSvg(payload, format);
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: 1200 },
    font: {
      fontFiles: TELEGRAM_CARD_FONT_FILES,
      loadSystemFonts: false,
      defaultFontFamily: 'Roboto',
      sansSerifFamily: 'Roboto',
      monospaceFamily: 'Roboto',
    },
    textRendering: 1,
  });
  return Buffer.from(resvg.render().asPng());
}
