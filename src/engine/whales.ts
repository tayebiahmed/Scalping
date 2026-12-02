import type {
  Candle,
  CvdBarPoint,
  CvdMetricsSnapshot,
  OrderBookWallLevel,
  OrderBookWallsAnalysis,
} from './types.ts';

function estimateCandleBuySellVolumes(c: Candle): {
  buyVol: number;
  sellVol: number;
} {
  const vol = Math.max(0, c.v);
  if (vol === 0) return { buyVol: 0, sellVol: 0 };

  if (
    c.takerBuyVol !== undefined &&
    Number.isFinite(c.takerBuyVol) &&
    c.takerBuyVol > 0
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
    };
  }

  const window50 = candles.slice(-50);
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
  };
}

function aggregateWalls(
  levels: Array<[number, number]>,
  spotPrice: number,
  side: 'bid' | 'ask'
): { walls: OrderBookWallLevel[]; totalNear10PctUsd: number; totalNear2PctUsd: number } {
  const bucketStep = Math.max(1e-8, spotPrice * 0.0015);
  const buckets = new Map<
    number,
    { weightedPriceSum: number; qty: number; usdValue: number }
  >();

  let totalNear10PctUsd = 0;
  let totalNear2PctUsd = 0;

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
    if (relDist <= 0.02) {
      totalNear2PctUsd += usd;
    }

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
    totalNear10PctUsd,
    totalNear2PctUsd: Number(totalNear2PctUsd.toFixed(2)),
  };
}

/**
 * Analyzes Binance Spot L2 depth bids & asks around current spot price
 * to extract standalone ±2% depth totals, imbalance %, and Top 5 Bid/Ask Whale Walls.
 */
export function analyzeOrderBookDepth(
  symbol: string,
  spotPrice: number,
  bids: Array<[number, number]>,
  asks: Array<[number, number]>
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

  const denom = bidAgg.totalNear2PctUsd + askAgg.totalNear2PctUsd;
  const imbalancePct =
    denom > 0
      ? Number(
          (
            ((bidAgg.totalNear2PctUsd - askAgg.totalNear2PctUsd) / denom) *
            100
          ).toFixed(1)
        )
      : 0;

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
  };
}
