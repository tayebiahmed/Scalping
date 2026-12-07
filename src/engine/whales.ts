import type {
  BookTickerSnapshot,
  Candle,
  CvdBarPoint,
  CvdMetricsSnapshot,
  MultiLevelDepthBand,
  OrderBookWallLevel,
  OrderBookWallsAnalysis,
  OrderFlowIntelligence,
  WallPersistenceTracking,
} from './types.ts';

interface StoredWallSnapshot {
  ts: number;
  topBidPrices: number[];
  topAskPrices: number[];
  topBidUsd: number;
  topAskUsd: number;
}

const MAX_SNAPSHOTS_PER_SYMBOL = 12;
const wallSnapshotHistory = new Map<string, StoredWallSnapshot[]>();

export function clearOrderBookSnapshotHistory(symbol?: string): void {
  if (symbol) {
    wallSnapshotHistory.delete(symbol.toUpperCase());
  } else {
    wallSnapshotHistory.clear();
  }
}

export function getOrderBookSnapshotCount(symbol: string): number {
  return wallSnapshotHistory.get(symbol.toUpperCase())?.length ?? 0;
}

function estimateCandleBuySellVolumes(c: Candle): {
  buyVol: number;
  sellVol: number;
} {
  const vol = Math.max(0, c.v);
  if (vol === 0) return { buyVol: 0, sellVol: 0 };

  if (
    c.takerBuyVol !== undefined &&
    Number.isFinite(c.takerBuyVol) &&
    c.takerBuyVol >= 0
  ) {
    const buyVol = Math.min(vol, Math.max(0, c.takerBuyVol));
    return { buyVol, sellVol: Math.max(0, vol - buyVol) };
  }

  // Fallback approximation from candle body dominance when takerBuyVol is unavailable
  const range = Math.max(1e-12, c.h - c.l);
  const bodyRatio = (c.c - c.o) / range;
  const buyShare = Math.min(0.85, Math.max(0.15, 0.5 + 0.35 * bodyRatio));
  const buyVol = vol * buyShare;
  return { buyVol, sellVol: Math.max(0, vol - buyVol) };
}

/**
 * Computes Cumulative Volume Delta (CVD) over 20-bar and 50-bar windows,
 * taker buy dominance percentage, and a 0..100 institutional flow score.
 */
export function computeCvdMetrics(candles: Candle[]): CvdMetricsSnapshot {
  if (!candles.length) {
    return {
      cvd20Usd: 0,
      cvd50Usd: 0,
      recentDeltaUsd: 0,
      takerBuyPct: 50,
      pressureScore: 50,
      bias: 'neutral',
      biasLabelAr: 'تدفق متوازن (محايد)',
      biasLabelEn: 'Balanced Order Flow',
      bars: [],
      provenance: {
        classification: 'ohlcv_estimated',
        measuredBarsCount: 0,
        estimatedBarsCount: 0,
        measuredVolumeCoveragePct: 0,
      },
    };
  }

  const window50 = candles.slice(-50);
  const measuredBarsCount = window50.filter(
    (c) => c.takerBuyVol !== undefined && Number.isFinite(c.takerBuyVol) && c.takerBuyVol >= 0
  ).length;
  const estimatedBarsCount = window50.length - measuredBarsCount;
  const measuredVolume = window50.reduce((sum, c) => {
    const isMeasured =
      c.takerBuyVol !== undefined && Number.isFinite(c.takerBuyVol) && c.takerBuyVol >= 0;
    return sum + (isMeasured ? Math.max(0, c.v) : 0);
  }, 0);
  const totalWindowVolume = window50.reduce((sum, c) => sum + Math.max(0, c.v), 0);
  const provenance: NonNullable<CvdMetricsSnapshot['provenance']> = {
    classification:
      measuredBarsCount === 0
        ? 'ohlcv_estimated'
        : estimatedBarsCount === 0
          ? 'exchange_measured'
          : 'mixed',
    measuredBarsCount,
    estimatedBarsCount,
    measuredVolumeCoveragePct:
      totalWindowVolume > 0
        ? Number(((measuredVolume / totalWindowVolume) * 100).toFixed(1))
        : 0,
  };
  const perBar50 = window50.map((c) => {
    const { buyVol, sellVol } = estimateCandleBuySellVolumes(c);
    const totalVol = buyVol + sellVol;
    const deltaUsd = (buyVol - sellVol) * c.c;
    const quoteTurnUsd = totalVol * c.c;
    const takerBuyPct = totalVol > 0 ? (buyVol / totalVol) * 100 : 50;
    return {
      openTime: c.openTime,
      deltaUsd,
      quoteTurnUsd,
      buyVol,
      totalVol,
      takerBuyPct,
    };
  });

  const window20 = perBar50.slice(-20);
  const window3 = perBar50.slice(-3);

  const cvd50Usd = perBar50.reduce((sum, b) => sum + b.deltaUsd, 0);
  const cvd20Usd = window20.reduce((sum, b) => sum + b.deltaUsd, 0);
  const recentDeltaUsd = window3.reduce((sum, b) => sum + b.deltaUsd, 0);

  const sumBuy20 = window20.reduce((sum, b) => sum + b.buyVol, 0);
  const sumVol20 = window20.reduce((sum, b) => sum + b.totalVol, 0);
  const sumQuote20 = window20.reduce((sum, b) => sum + b.quoteTurnUsd, 0);

  const takerBuyPct =
    sumVol20 > 0 ? Number(((sumBuy20 / sumVol20) * 100).toFixed(1)) : 50;

  let running = 0;
  const all20Bars: CvdBarPoint[] = window20.map((b) => {
    running += b.deltaUsd;
    return {
      openTime: b.openTime,
      deltaUsd: Number(b.deltaUsd.toFixed(2)),
      cumulativeUsd: Number(running.toFixed(2)),
      takerBuyPct: Number(b.takerBuyPct.toFixed(1)),
    };
  });
  const bars = all20Bars.slice(-12);

  const normalizedCvd20 =
    sumQuote20 > 0 ? Math.max(-1, Math.min(1, cvd20Usd / (sumQuote20 * 0.25))) : 0;
  const buyOffset = (takerBuyPct - 50) * 1.4;
  const recentBoost =
    sumQuote20 > 0
      ? Math.max(-10, Math.min(10, (recentDeltaUsd / (sumQuote20 / 20)) * 8))
      : 0;
  const rawScore = 50 + buyOffset + normalizedCvd20 * 22 + recentBoost;
  const pressureScore = Math.round(Math.max(0, Math.min(100, rawScore)));

  let bias: CvdMetricsSnapshot['bias'] = 'neutral';
  let biasLabelAr = 'توازن سيولة محايد';
  let biasLabelEn = 'Neutral Order Flow';

  if (takerBuyPct >= 54 && cvd20Usd > 0) {
    bias = 'accumulation';
    biasLabelAr =
      takerBuyPct >= 60 ? 'تجميع سيولة شرائية قوي' : 'تفوّق شراء مؤسسي (تجميع)';
    biasLabelEn =
      takerBuyPct >= 60 ? 'Strong Buy Accumulation' : 'Bullish Taker Accumulation';
  } else if (takerBuyPct <= 46 && cvd20Usd < 0) {
    bias = 'distribution';
    biasLabelAr =
      takerBuyPct <= 40 ? 'تصريف سيولة بيعي حاد' : 'ضغط بيعي مسيطر (تصريف)';
    biasLabelEn =
      takerBuyPct <= 40 ? 'Heavy Sell Distribution' : 'Bearish Taker Distribution';
  }

  return {
    cvd20Usd: Number(cvd20Usd.toFixed(2)),
    cvd50Usd: Number(cvd50Usd.toFixed(2)),
    recentDeltaUsd: Number(recentDeltaUsd.toFixed(2)),
    takerBuyPct,
    pressureScore,
    bias,
    biasLabelAr,
    biasLabelEn,
    bars,
    provenance,
  };
}

function aggregateWalls(
  levels: Array<[number, number]>,
  spotPrice: number,
  side: 'bid' | 'ask'
): {
  walls: OrderBookWallLevel[];
  totalNear05PctUsd: number;
  totalNear1PctUsd: number;
  totalNear2PctUsd: number;
  totalNear5PctUsd: number;
  totalNear10PctUsd: number;
} {
  const bucketStep = Math.max(1e-8, spotPrice * 0.0015);
  const buckets = new Map<
    number,
    { weightedPriceSum: number; qty: number; usdValue: number }
  >();

  let totalNear05PctUsd = 0;
  let totalNear1PctUsd = 0;
  let totalNear2PctUsd = 0;
  let totalNear5PctUsd = 0;
  let totalNear10PctUsd = 0;

  for (const [price, qty] of levels) {
    if (!Number.isFinite(price) || !Number.isFinite(qty) || price <= 0 || qty <= 0) {
      continue;
    }
    const relDist = Math.abs(price - spotPrice) / spotPrice;
    if (relDist > 0.1) continue;
    if (side === 'bid' && price > spotPrice * 1.005) continue;
    if (side === 'ask' && price < spotPrice * 0.995) continue;

    const usd = price * qty;
    totalNear10PctUsd += usd;
    if (relDist <= 0.05) totalNear5PctUsd += usd;
    if (relDist <= 0.02) totalNear2PctUsd += usd;
    if (relDist <= 0.01) totalNear1PctUsd += usd;
    if (relDist <= 0.005) totalNear05PctUsd += usd;

    const bucketIdx = Math.round(price / bucketStep);
    const cur = buckets.get(bucketIdx);
    if (cur) {
      cur.weightedPriceSum += price * qty;
      cur.qty += qty;
      cur.usdValue += usd;
    } else {
      buckets.set(bucketIdx, {
        weightedPriceSum: price * qty,
        qty,
        usdValue: usd,
      });
    }
  }

  const walls: OrderBookWallLevel[] = Array.from(buckets.values())
    .map((b) => {
      const avgPrice = b.qty > 0 ? b.weightedPriceSum / b.qty : 0;
      return {
        price: avgPrice,
        qty: Number(b.qty.toFixed(4)),
        usdValue: Number(b.usdValue.toFixed(2)),
        distancePct: Number((((avgPrice - spotPrice) / spotPrice) * 100).toFixed(2)),
        sharePct:
          totalNear10PctUsd > 0
            ? Number(((b.usdValue / totalNear10PctUsd) * 100).toFixed(1))
            : 0,
      };
    })
    .sort((a, b) => b.usdValue - a.usdValue)
    .slice(0, 5);

  return {
    walls,
    totalNear05PctUsd: Number(totalNear05PctUsd.toFixed(2)),
    totalNear1PctUsd: Number(totalNear1PctUsd.toFixed(2)),
    totalNear2PctUsd: Number(totalNear2PctUsd.toFixed(2)),
    totalNear5PctUsd: Number(totalNear5PctUsd.toFixed(2)),
    totalNear10PctUsd,
  };
}

function buildDepthBand(bidUsd: number, askUsd: number): MultiLevelDepthBand {
  const denom = bidUsd + askUsd;
  const imbalancePct =
    denom > 0 ? Number((((bidUsd - askUsd) / denom) * 100).toFixed(1)) : 0;
  return {
    bidUsd: Number(bidUsd.toFixed(2)),
    askUsd: Number(askUsd.toFixed(2)),
    imbalancePct,
  };
}

/**
 * Records sequential L2 order-book snapshots so appearing/disappearing walls
 * can be measured rather than trusting a single unverified depth snapshot.
 */
export function recordOrderBookSnapshot(
  symbol: string,
  spotPrice: number,
  bidWalls: OrderBookWallLevel[],
  askWalls: OrderBookWallLevel[],
  ts = Date.now()
): WallPersistenceTracking {
  const upper = symbol.toUpperCase();
  const list = wallSnapshotHistory.get(upper) || [];

  const curBidPrices = bidWalls.slice(0, 3).map((w) => w.price);
  const curAskPrices = askWalls.slice(0, 3).map((w) => w.price);
  const topBidUsd = bidWalls[0]?.usdValue ?? 0;
  const topAskUsd = askWalls[0]?.usdValue ?? 0;

  // Deduplicate rapid repeated calls within 2s unless price walls actually shifted
  const prev = list[list.length - 1];
  if (!prev || ts - prev.ts >= 2000) {
    list.push({
      ts,
      topBidPrices: curBidPrices,
      topAskPrices: curAskPrices,
      topBidUsd,
      topAskUsd,
    });
    if (list.length > MAX_SNAPSHOTS_PER_SYMBOL) {
      list.shift();
    }
    wallSnapshotHistory.set(upper, list);
  }

  return computeWallTrackingFromHistory(list, spotPrice);
}

export function getWallPersistenceTracking(
  symbol: string,
  spotPrice: number
): WallPersistenceTracking {
  const list = wallSnapshotHistory.get(symbol.toUpperCase()) || [];
  return computeWallTrackingFromHistory(list, spotPrice);
}

function computeWallTrackingFromHistory(
  list: StoredWallSnapshot[],
  spotPrice: number
): WallPersistenceTracking {
  const snapshotsObserved = list.length;
  if (snapshotsObserved <= 1 || spotPrice <= 0) {
    return {
      snapshotsObserved,
      bidWallPersistencePct: snapshotsObserved === 1 ? 50 : 0,
      askWallPersistencePct: snapshotsObserved === 1 ? 50 : 0,
      spoofRiskDetected: false,
      singleSnapshotWarning: snapshotsObserved <= 1,
    };
  }

  const latest = list[list.length - 1];
  const priors = list.slice(0, -1);
  const tol = spotPrice * 0.004; // ±0.4% band tolerance

  const matchRate = (
    targetPrices: number[],
    historicalSets: number[][]
  ): number => {
    if (!targetPrices.length || !historicalSets.length) return 0;
    const anchor = targetPrices[0];
    let hits = 0;
    for (const hist of historicalSets) {
      if (hist.some((p) => Math.abs(p - anchor) <= tol)) {
        hits++;
      }
    }
    return Math.round((hits / historicalSets.length) * 100);
  };

  const bidWallPersistencePct = matchRate(
    latest.topBidPrices,
    priors.map((s) => s.topBidPrices)
  );
  const askWallPersistencePct = matchRate(
    latest.topAskPrices,
    priors.map((s) => s.topAskPrices)
  );

  // Detect vanishing large walls across snapshots (classic spoofing / pulled liquidity signature)
  let vanishedHugeWall = false;
  if (priors.length >= 1) {
    const prev = priors[priors.length - 1];
    if (
      prev.topBidUsd > 0 &&
      (latest.topBidUsd < prev.topBidUsd * 0.3 ||
        (latest.topBidUsd < prev.topBidUsd * 0.45 && bidWallPersistencePct < 45))
    ) {
      vanishedHugeWall = true;
    }
    if (
      prev.topAskUsd > 0 &&
      (latest.topAskUsd < prev.topAskUsd * 0.3 ||
        (latest.topAskUsd < prev.topAskUsd * 0.45 && askWallPersistencePct < 45))
    ) {
      vanishedHugeWall = true;
    }
  }

  return {
    snapshotsObserved,
    bidWallPersistencePct,
    askWallPersistencePct,
    spoofRiskDetected: vanishedHugeWall,
    singleSnapshotWarning: false,
  };
}

/**
 * Analyzes Binance Spot L2 depth bids & asks around current spot price
 * to extract multi-level nominal USDT depth (±0.5%, ±1%, ±2%, ±5%), imbalance %,
 * Top 5 Bid/Ask Whale Walls, and multi-snapshot persistence tracking.
 */
export function analyzeOrderBookDepth(
  symbol: string,
  spotPrice: number,
  bids: Array<[number, number]>,
  asks: Array<[number, number]>,
  options?: { trackSnapshot?: boolean; timestamp?: number }
): OrderBookWallsAnalysis {
  if (!Number.isFinite(spotPrice) || spotPrice <= 0) {
    return {
      symbol,
      spotPrice: 0,
      totalBidDepth2PctUsd: 0,
      totalAskDepth2PctUsd: 0,
      imbalancePct: 0,
      strongestBidWall: null,
      strongestAskWall: null,
      topBidWalls: [],
      topAskWalls: [],
      wallBias: 'balanced',
      wallBiasLabelAr: 'بيانات عمق غير متوفرة',
      wallBiasLabelEn: 'Depth unavailable',
    };
  }

  const bidAgg = aggregateWalls(bids, spotPrice, 'bid');
  const askAgg = aggregateWalls(asks, spotPrice, 'ask');

  const multiLevelDepth = {
    band05Pct: buildDepthBand(bidAgg.totalNear05PctUsd, askAgg.totalNear05PctUsd),
    band1Pct: buildDepthBand(bidAgg.totalNear1PctUsd, askAgg.totalNear1PctUsd),
    band2Pct: buildDepthBand(bidAgg.totalNear2PctUsd, askAgg.totalNear2PctUsd),
    band5Pct: buildDepthBand(bidAgg.totalNear5PctUsd, askAgg.totalNear5PctUsd),
  };

  const imbalancePct = multiLevelDepth.band2Pct.imbalancePct;

  const wallTracking =
    options?.trackSnapshot !== false
      ? recordOrderBookSnapshot(
          symbol,
          spotPrice,
          bidAgg.walls,
          askAgg.walls,
          options?.timestamp
        )
      : getWallPersistenceTracking(symbol, spotPrice);

  let wallBias: OrderBookWallsAnalysis['wallBias'] = 'balanced';
  let wallBiasLabelAr = 'توازن جدران السيولة (±2%)';
  let wallBiasLabelEn = 'Balanced Order-Book Liquidity';

  if (imbalancePct >= 10) {
    wallBias = 'bid_dominant';
    wallBiasLabelAr = 'سيطرة جدران الشراء (دعم قوي)';
    wallBiasLabelEn = 'Bid Wall Dominance (Support Heavy)';
  } else if (imbalancePct <= -10) {
    wallBias = 'ask_dominant';
    wallBiasLabelAr = 'سيطرة جدران البيع (مقاومة ثقيلة)';
    wallBiasLabelEn = 'Ask Wall Dominance (Resistance Heavy)';
  }

  return {
    symbol,
    spotPrice,
    totalBidDepth2PctUsd: bidAgg.totalNear2PctUsd,
    totalAskDepth2PctUsd: askAgg.totalNear2PctUsd,
    imbalancePct,
    strongestBidWall: bidAgg.walls[0] ?? null,
    strongestAskWall: askAgg.walls[0] ?? null,
    topBidWalls: bidAgg.walls,
    topAskWalls: askAgg.walls,
    wallBias,
    wallBiasLabelAr,
    wallBiasLabelEn,
    multiLevelDepth,
    wallTracking,
  };
}

/**
 * Full Order Flow Intelligence engine combining:
 * - Cumulative Volume Delta (20 & 50 bars)
 * - Taker Buy/Sell Ratio & Average Trade Size shifts
 * - Price vs CVD divergence (absorption vs exhaustion)
 * - Nominal USDT multi-level Order Book Imbalance + Multi-snapshot wall persistence
 */
export function computeOrderFlowIntelligence(
  candles: Candle[],
  orderBook?: OrderBookWallsAnalysis | null,
  bookTicker?: BookTickerSnapshot | null
): OrderFlowIntelligence {
  const cvd = computeCvdMetrics(candles);
  const takerBuyPct = cvd.takerBuyPct;
  const sellPct = Math.max(0.5, 100 - takerBuyPct);
  const takerBuySellRatio = Number((takerBuyPct / sellPct).toFixed(3));

  // Trade count & average trade size surge
  const recent5 = candles.slice(-5);
  const prior20 = candles.slice(-25, -5);
  const sumTradesRecent = recent5.reduce((s, c) => s + (c.tradesCount || 0), 0);
  const avgTradesRecent = recent5.length ? sumTradesRecent / recent5.length : 0;
  const sumTradesPrior = prior20.reduce((s, c) => s + (c.tradesCount || 0), 0);
  const avgTradesPrior = prior20.length ? sumTradesPrior / prior20.length : 0;

  const tradesSurgeRatio =
    avgTradesPrior > 0 ? Number((avgTradesRecent / avgTradesPrior).toFixed(2)) : 1;

  const avgSizeRecent =
    sumTradesRecent > 0
      ? recent5.reduce((s, c) => s + (c.quoteVol ?? c.v * c.c), 0) / sumTradesRecent
      : 0;
  const avgSizePrior =
    sumTradesPrior > 0
      ? prior20.reduce((s, c) => s + (c.quoteVol ?? c.v * c.c), 0) / sumTradesPrior
      : 0;

  const avgTradeSizeChangeRatio =
    avgSizePrior > 0 ? Number((avgSizeRecent / avgSizePrior).toFixed(2)) : 1;

  // Price vs CVD divergence over recent 10 bars vs preceding 10 bars
  let priceCvdDivergence: OrderFlowIntelligence['priceCvdDivergence'] = 'none';
  if (candles.length >= 20) {
    const firstClose = candles[candles.length - 10].c;
    const lastClose = candles[candles.length - 1].c;
    const priceChangePct =
      firstClose > 0 ? ((lastClose - firstClose) / firstClose) * 100 : 0;

    // Bullish absorption: price flat or slightly negative (-2.5%..+1.5%) while CVD20 and recent delta positive
    if (
      priceChangePct >= -2.8 &&
      priceChangePct <= 1.8 &&
      cvd.cvd20Usd > 0 &&
      cvd.recentDeltaUsd > 0 &&
      takerBuyPct >= 52.5
    ) {
      priceCvdDivergence = 'bullish_absorption';
    } else if (
      priceChangePct >= 4.0 &&
      (cvd.recentDeltaUsd < 0 || takerBuyPct <= 46.5)
    ) {
      priceCvdDivergence = 'bearish_exhaustion';
    }
  }

  let orderBookImbalancePct: number | null = null;
  if (orderBook) {
    orderBookImbalancePct = orderBook.imbalancePct;
  } else if (bookTicker) {
    // Convert 0..100 bid percentage into -100..+100 nominal imbalance
    orderBookImbalancePct = Number(((bookTicker.orderbookBuyPct - 50) * 2).toFixed(1));
  }

  let score = cvd.pressureScore * 0.55;
  if (takerBuySellRatio >= 1.2) score += 14;
  else if (takerBuySellRatio >= 1.06) score += 9;
  else if (takerBuySellRatio < 0.92) score -= 8;

  if (tradesSurgeRatio >= 1.4 || avgTradeSizeChangeRatio >= 1.25) score += 10;
  if (priceCvdDivergence === 'bullish_absorption') score += 14;
  else if (priceCvdDivergence === 'bearish_exhaustion') score -= 14;

  // Weight orderbook imbalance carefully: discount if only 1 snapshot or spoof risk detected
  if (orderBookImbalancePct !== null) {
    const wt = orderBook?.wallTracking;
    const reliabilityFactor = !wt || wt.singleSnapshotWarning ? 0.45 : wt.spoofRiskDetected ? 0.25 : 1.0;
    if (orderBookImbalancePct >= 12) {
      score += 10 * reliabilityFactor;
    } else if (orderBookImbalancePct <= -15) {
      score -= 8 * reliabilityFactor;
    }
    if (wt?.spoofRiskDetected) score -= 6;
  }

  const orderFlowScore = Math.max(0, Math.min(100, Math.round(score)));
  const reasonsAr: string[] = [];
  const reasonsEn: string[] = [];

  if (takerBuyPct >= 54) {
    reasonsAr.push(`سيطرة شرائية التزامنية Taker Buy ${takerBuyPct.toFixed(1)}% (نسبة ${takerBuySellRatio}x)`);
    reasonsEn.push(`Taker Buy dominance ${takerBuyPct.toFixed(1)}% (ratio ${takerBuySellRatio}x)`);
  }
  if (priceCvdDivergence === 'bullish_absorption') {
    reasonsAr.push('امتصاص شرائي: تدفق CVD صاعد رغم استقرار السعر');
    reasonsEn.push('Bullish absorption: positive CVD divergence into flat price');
  } else if (priceCvdDivergence === 'bearish_exhaustion') {
    reasonsAr.push('تحذير: صعود سعري مع ضعف التدفق الشرائي');
    reasonsEn.push('Warning: price rally outpacing negative order flow');
  }
  if (avgTradeSizeChangeRatio >= 1.25) {
    reasonsAr.push(`ارتفاع متوسط حجم الصفقة ${avgTradeSizeChangeRatio}x`);
    reasonsEn.push(`Average trade size expansion ${avgTradeSizeChangeRatio}x`);
  }
  if (orderBook?.wallTracking?.singleSnapshotWarning) {
    reasonsAr.push('ملاحظة: عمق الدفتر يعتمد على لقطة واحدة ولم يُؤكد تاريخياً بعد');
    reasonsEn.push('Note: single order-book snapshot only — wall persistence unconfirmed');
  } else if (orderBook?.wallTracking?.spoofRiskDetected) {
    reasonsAr.push('تحذير: تذبذب/اختفاء جدران سيولة كبيرة (احتمال وهمي)');
    reasonsEn.push('Warning: vanishing large walls across snapshots (spoof risk)');
  }

  return {
    cvd20Usd: cvd.cvd20Usd,
    cvd50Usd: cvd.cvd50Usd,
    recentDeltaUsd: cvd.recentDeltaUsd,
    takerBuyPct,
    takerBuySellRatio,
    tradesSurgeRatio,
    avgTradeSizeChangeRatio,
    priceCvdDivergence,
    orderBookImbalancePct,
    multiLevelDepth: orderBook?.multiLevelDepth,
    wallTracking: orderBook?.wallTracking,
    orderFlowScore,
    reasonsAr,
    reasonsEn,
  };
}
