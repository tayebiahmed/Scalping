import { calcIndicators } from '../src/engine/indicators.ts';
import {
  compareSignalsDescending,
  computeSignalReliability,
  computeUnifiedScore,
} from '../src/engine/scoring.ts';
import {
  buildTimeframeBiasRow,
  computeEntryProximity,
  computeSignalLadderState,
  evaluateBreakout,
  evaluateEarlyDetection,
  evaluateExplosion,
  evaluateIgnitionConfluence,
  evaluateInvestmentOutlook,
  evaluateMomentum,
  evaluateMultiTimeframe,
  evaluatePreBreakout,
  evaluatePumpCandidate,
  evaluateScalping,
  evaluateScalpingExplosion,
} from '../src/engine/strategies.ts';
import type {
  BinanceTicker24h,
  Candle,
  IndicatorSnapshot,
  ScannerSettings,
  Timeframe,
  TimeframeBiasRow,
  UnifiedScanResult,
} from '../src/engine/types.ts';
import { binanceService } from './binanceService.ts';
import { storage } from './storage.ts';
import { telegramService, type TelegramAlertPayload } from './telegramService.ts';

export interface ScanProgressState {
  running: boolean;
  scanned: number;
  total: number;
  startedAt: number | null;
  lastCompletedAt: number | null;
  lastDurationMs: number | null;
  lastError: string | null;
}

async function runPool<T>(
  items: T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<void>
): Promise<void> {
  let idx = 0;
  const workers = Array.from({ length: Math.max(1, concurrency) }, async () => {
    while (idx < items.length) {
      const current = idx++;
      await fn(items[current], current);
    }
  });
  await Promise.all(workers);
}

export class ScannerRunner {
  private results: UnifiedScanResult[] = [];
  private previousEarlyClass = new Map<string, string>();
  private progress: ScanProgressState = {
    running: false,
    scanned: 0,
    total: 0,
    startedAt: null,
    lastCompletedAt: null,
    lastDurationMs: null,
    lastError: null,
  };
  private abortScanFlag = false;
  private scanListeners = new Set<() => void>();
  private cachedSymbolCandles = new Map<
    string,
    { scalp: Candle[]; primary: Candle[] }
  >();
  private alertPipelineDiagnostics = {
    lastEvaluatedAt: null as number | null,
    scannedResults: 0,
    passedReliabilityGate: 0,
    rejectedReliabilityGate: 0,
    failureWarningsEligible: 0,
  };

  getAlertPipelineDiagnostics() {
    return { ...this.alertPipelineDiagnostics };
  }

  onScanComplete(listener: () => void): () => void {
    this.scanListeners.add(listener);
    return () => {
      this.scanListeners.delete(listener);
    };
  }

  private emitScanComplete(): void {
    for (const fn of this.scanListeners) {
      try {
        fn();
      } catch {
        // Ignore listener error
      }
    }
  }

  getResults(): UnifiedScanResult[] {
    // Overlay live WS / REST ticker prices & cached book depth if newer than scan time
    const liveMap = new Map(
      binanceService.getLiveTickersSnapshot().map((t) => [t.symbol, t])
    );
    const books = binanceService.getCachedBookTickers();

    return this.results.map((r) => {
      const live = liveMap.get(r.symbol);
      const book = books?.get(r.symbol);
      const livePrice =
        live && live.updatedAt > r.updatedAt ? live.lastPrice : r.price;
      const prox = computeEntryProximity(livePrice, r.referenceLevels.entryPrice);
      const ladder = computeSignalLadderState(livePrice, r.referenceLevels);

      if ((live && live.updatedAt > r.updatedAt) || book) {
        return {
          ...r,
          price: livePrice,
          priceChangePercent:
            live && live.updatedAt > r.updatedAt
              ? live.priceChangePercent
              : r.priceChangePercent,
          quoteVolume:
            live && live.updatedAt > r.updatedAt
              ? live.quoteVolume
              : r.quoteVolume,
          updatedAt:
            live && live.updatedAt > r.updatedAt ? live.updatedAt : r.updatedAt,
          ignition: {
            ...r.ignition,
            ...prox,
            ...ladder,
            spreadPct: book
              ? Number(book.spreadPct.toFixed(3))
              : r.ignition.spreadPct,
            orderbookBuyPct: book
              ? Number(book.orderbookBuyPct.toFixed(1))
              : r.ignition.orderbookBuyPct,
            bestBid: book?.bestBid ?? r.ignition.bestBid,
            bestAsk: book?.bestAsk ?? r.ignition.bestAsk,
          },
        };
      }
      return r;
    });
  }

  getLiveTickDeltas() {
    const liveMap = new Map(
      binanceService.getLiveTickersSnapshot().map((t) => [t.symbol, t])
    );
    const books = binanceService.getCachedBookTickers();
    return this.results.map((r) => {
      const live = liveMap.get(r.symbol);
      const book = books?.get(r.symbol);
      const livePrice =
        live && live.updatedAt > r.updatedAt ? live.lastPrice : r.price;
      const prox = computeEntryProximity(livePrice, r.referenceLevels.entryPrice);
      const ladder = computeSignalLadderState(livePrice, r.referenceLevels);
      return {
        symbol: r.symbol,
        price: livePrice,
        priceChangePercent:
          live && live.updatedAt > r.updatedAt
            ? live.priceChangePercent
            : r.priceChangePercent,
        quoteVolume:
          live && live.updatedAt > r.updatedAt ? live.quoteVolume : r.quoteVolume,
        updatedAt:
          live && live.updatedAt > r.updatedAt ? live.updatedAt : r.updatedAt,
        ...prox,
        ...ladder,
        spreadPct: book ? Number(book.spreadPct.toFixed(3)) : r.ignition.spreadPct,
        orderbookBuyPct: book
          ? Number(book.orderbookBuyPct.toFixed(1))
          : r.ignition.orderbookBuyPct,
        bestBid: book?.bestBid ?? r.ignition.bestBid,
        bestAsk: book?.bestAsk ?? r.ignition.bestAsk,
      };
    });
  }

  getProgress(): ScanProgressState {
    return { ...this.progress };
  }

  stopCurrentScan(): void {
    if (this.progress.running) {
      this.abortScanFlag = true;
    }
  }

  getSymbolCandles(
    symbol: string,
    kind: 'scalp' | 'primary' = 'scalp'
  ): Candle[] | undefined {
    const entry = this.cachedSymbolCandles.get(symbol.toUpperCase());
    if (!entry) return undefined;
    return kind === 'scalp' ? entry.scalp : entry.primary;
  }

  buildPreviewPayload(symbol?: string): TelegramAlertPayload | undefined {
    const results = this.getResults();
    if (!results.length) return undefined;
    const match = symbol
      ? results.find((r) => r.symbol === symbol.toUpperCase())
      : undefined;
    const target =
      match ||
      results.find((r) => r.ignition?.stage === 'ignition_entry') ||
      results[0];
    if (!target) return undefined;

    const refs = target.referenceLevels;
    const candles =
      this.getSymbolCandles(target.symbol, 'scalp') ||
      this.getSymbolCandles(target.symbol, 'primary');

    return {
      symbol: target.symbol,
      strategy: 'scalpingExplosion',
      alertType:
        target.ignition?.stage === 'ignition_entry'
          ? 'IGNITION ENTRY (ALL STRATEGIES)'
          : target.ignition?.stageEn?.toUpperCase() || 'SIGNAL CARD PREVIEW',
      score: Math.max(target.totalScore, target.ignition?.score ?? 0),
      price: target.price,
      priceChangePercent: target.priceChangePercent,
      closedCandlePrice: refs.closedCandlePrice,
      entryPrice: refs.entryPrice,
      stopLoss: refs.stopLoss,
      tp1: refs.tp1,
      tp2: refs.tp2,
      tp3: refs.tp3,
      riskRewardRatio: refs.riskRewardRatio,
      rsi: target.primaryIndicators.rsi,
      bbWidthPercentile: target.primaryIndicators.bollinger.widthPercentile,
      volumeRatio: target.primaryIndicators.volumeRatio20,
      takerBuyPct: target.ignition?.takerBuyPct,
      tradesSurgeRatio: target.ignition?.tradesSurgeRatio,
      spreadPct: target.ignition?.spreadPct,
      alignedStrategiesCount: target.ignition?.alignedStrategiesCount,
      totalStrategies: target.ignition?.totalStrategies,
      reliabilityScore: target.reliabilityScore,
      reliabilityLabel: target.reliabilityLabelEn,
      entryProximity: target.ignition?.entryProximityAr,
      strategyVotes: target.ignition?.strategyVotes,
      candles,
      timeframe: target.scalpingExplosion?.timeframe || target.earlyDetection.timeframe,
      status: target.ignition?.stageEn || target.gradeEn,
      indicatorsSummary: `RSI ${target.primaryIndicators.rsi.toFixed(1)} | BB P${Math.round(target.primaryIndicators.bollinger.widthPercentile)} | Vol ${target.primaryIndicators.volumeRatio20.toFixed(2)}x`,
      reason:
        target.ignition?.reasonsEn.slice(0, 3).join(' + ') ||
        target.appearanceReasonsEn.slice(0, 2).join(' + '),
      riskFactors:
        target.negativeFactorsEn.slice(0, 2).join('; ') || target.riskLevelEn,
      binanceUrl: target.binanceUrl,
    };
  }

  async runScan(
    customSettings?: ScannerSettings
  ): Promise<UnifiedScanResult[]> {
    if (this.progress.running) {
      return this.results;
    }

    const settings = customSettings || storage.getSettings();
    const startMs = Date.now();
    this.abortScanFlag = false;
    this.progress = {
      running: true,
      scanned: 0,
      total: 0,
      startedAt: startMs,
      lastCompletedAt: this.progress.lastCompletedAt,
      lastDurationMs: this.progress.lastDurationMs,
      lastError: null,
    };

    try {
      const [universe, bookTickers] = await Promise.all([
        binanceService.loadUniverseTickers(
          settings.excludedAssets,
          settings.minQuoteVolume
        ),
        binanceService.loadBookTickers().catch(() => new Map()),
      ]);
      const selected: BinanceTicker24h[] =
        settings.pairLimit > 0
          ? universe.slice(0, settings.pairLimit)
          : universe;

      this.progress.total = selected.length;

      // Determine unique timeframes needed across enabled strategies + 1d/4h for Pre-Pump & 1M/2M/1Y Investment Horizons
      const neededTfs = new Set<Timeframe>([
        settings.timeframes.earlyDetection,
        settings.timeframes.earlyConfirm,
        settings.timeframes.mtfPrimary,
        settings.timeframes.mtfConfirm,
        '4h',
        '1d',
      ]);
      if (settings.enabledStrategies.explosion) {
        neededTfs.add(settings.explosionConfig.timeframe);
      }
      if (settings.enabledStrategies.preBreakout) {
        neededTfs.add(settings.timeframes.preBreakout);
      }
      if (settings.enabledStrategies.momentum) {
        neededTfs.add(settings.timeframes.momentum);
      }
      if (
        settings.enabledStrategies.scalping ||
        settings.enabledStrategies.scalpingExplosion
      ) {
        neededTfs.add(settings.timeframes.scalping);
      }
      if (settings.enabledStrategies.breakout) {
        neededTfs.add(settings.timeframes.breakout);
      }

      const uniqueTfs = Array.from(neededTfs);
      const collected: UnifiedScanResult[] = [];
      const nextCandlesCache = new Map<
        string,
        { scalp: Candle[]; primary: Candle[] }
      >();

      await runPool(selected, 5, async (ticker) => {
        if (this.abortScanFlag) return;
        try {
          const candleMap = new Map<Timeframe, Candle[]>();
          const indMap = new Map<Timeframe, IndicatorSnapshot>();

          await Promise.all(
            uniqueTfs.map(async (tf) => {
              const limit = tf === '1d' ? 365 : 230;
              const candles = await binanceService.getClosedKlines(
                ticker.symbol,
                tf,
                limit
              );
              if (candles.length >= (tf === '1d' ? 30 : 60)) {
                candleMap.set(tf, candles);
                indMap.set(tf, calcIndicators(candles));
              }
            })
          );

          const primaryTf = settings.timeframes.earlyDetection;
          const primaryCandles = candleMap.get(primaryTf);
          const primaryInd = indMap.get(primaryTf);
          if (!primaryCandles || !primaryInd) return;

          const confirmTf = settings.timeframes.earlyConfirm;
          const confirmInd = indMap.get(confirmTf) || primaryInd;

          const earlyDetection = evaluateEarlyDetection(
            primaryCandles,
            primaryTf,
            primaryInd,
            confirmTf,
            confirmInd
          );

          const expTf = settings.explosionConfig.timeframe;
          const expCandles = candleMap.get(expTf) || primaryCandles;
          const expInd = calcIndicators(expCandles, {
            bbPeriod: settings.explosionConfig.bbPeriod,
            bbStdDev: settings.explosionConfig.bbStdDev,
            stochPeriod: settings.explosionConfig.stochPeriod,
          });
          const explosion = evaluateExplosion(expInd, settings.explosionConfig);

          const preTf = settings.timeframes.preBreakout;
          const preBreakout = evaluatePreBreakout(
            candleMap.get(preTf) || primaryCandles,
            indMap.get(preTf) || primaryInd,
            preTf
          );

          const momTf = settings.timeframes.momentum;
          const momentum = evaluateMomentum(
            candleMap.get(momTf) || primaryCandles,
            indMap.get(momTf) || primaryInd,
            momTf
          );

          const scalpTf = settings.timeframes.scalping;
          const scalpCandles = candleMap.get(scalpTf) || primaryCandles;
          const scalpInd = indMap.get(scalpTf) || primaryInd;
          const scalping = evaluateScalping(scalpInd, scalpTf);
          const scalpingExplosion = evaluateScalpingExplosion(
            scalpCandles,
            scalpInd,
            scalpTf
          );

          const brkTf = settings.timeframes.breakout;
          const breakout = evaluateBreakout(
            candleMap.get(brkTf) || primaryCandles,
            indMap.get(brkTf) || primaryInd,
            brkTf
          );

          const mtfPrimary = settings.timeframes.mtfPrimary;
          const mtfConfirm = settings.timeframes.mtfConfirm;
          const extraRows: TimeframeBiasRow[] = uniqueTfs.map((tf) =>
            buildTimeframeBiasRow(tf, indMap.get(tf) || primaryInd)
          );
          const mtf = evaluateMultiTimeframe(
            mtfPrimary,
            mtfConfirm,
            indMap.get(mtfPrimary) || primaryInd,
            indMap.get(mtfConfirm) || confirmInd,
            extraRows
          );

          const unified = computeUnifiedScore({
            quoteVolume24h: ticker.quoteVolume,
            primaryIndicators: primaryInd,
            scalpingExplosion,
            earlyDetection,
            explosion,
            preBreakout,
            momentum,
            scalping,
            breakout,
            mtf,
          });

          const ignition = evaluateIgnitionConfluence({
            scalpCandles,
            scalpInd,
            primaryInd,
            scalpingExplosion,
            scalping,
            preBreakout,
            earlyDetection,
            explosion,
            momentum,
            breakout,
            mtf,
            livePrice: ticker.lastPrice,
            entryPrice: unified.referenceLevels.entryPrice,
            referenceLevels: unified.referenceLevels,
            book: bookTickers.get(ticker.symbol),
          });

          const pumpCandidate = evaluatePumpCandidate({
            candles: primaryCandles,
            ind: primaryInd,
            confirmInd: indMap.get('4h') || confirmInd,
            timeframe: primaryTf,
            preBreakout,
            earlyDetection,
            priceChange24hPct: ticker.priceChangePercent,
            takerBuyPct: ignition.takerBuyPct,
            tradesSurgeRatio: ignition.tradesSurgeRatio,
          });

          const dailyCandles = candleMap.get('1d') || primaryCandles;
          const dailyInd = indMap.get('1d') || primaryInd;
          const investmentOutlook = evaluateInvestmentOutlook(
            dailyCandles,
            dailyInd,
            ticker.quoteVolume
          );

          const reliability = computeSignalReliability({
            totalScore: unified.totalScore,
            quoteVolume24h: ticker.quoteVolume,
            riskLevel: unified.riskLevel,
            riskRewardRatio: unified.referenceLevels.riskRewardRatio,
            rsi: primaryInd.rsi,
            mtfAligned: mtf.aligned,
            mtfScore: mtf.score,
            failedBreakout:
              earlyDetection.classification === 'Failed Breakout' ||
              breakout.phase === 'false_breakout_risk',
            alignedStrategiesCount: ignition.alignedStrategiesCount,
            takerBuyPct: ignition.takerBuyPct,
            spreadPct: ignition.spreadPct,
            lateChasing: ignition.stage === 'late_chasing',
          });

          const sparkline = primaryCandles.slice(-24).map((c) => c.c);
          const unusualVolume =
            primaryInd.volumeRatio20 >= 1.85 ||
            (primaryInd.volumeAccumulating && primaryInd.volumeRatio50 >= 1.5);

          const binanceUrl = `https://www.binance.com/en/trade/${ticker.baseAsset}_${ticker.quoteAsset}?type=spot`;

          collected.push({
            symbol: ticker.symbol,
            baseAsset: ticker.baseAsset,
            rank: 0,
            price: ticker.lastPrice,
            priceChangePercent: ticker.priceChangePercent,
            quoteVolume: ticker.quoteVolume,
            volume24h: ticker.volume,
            binanceUrl,
            updatedAt: Date.now(),
            sparkline,
            primaryIndicators: primaryInd,
            scalpingExplosion,
            ignition,
            pumpCandidate,
            investmentOutlook,
            earlyDetection,
            explosion,
            preBreakout,
            momentum,
            scalping,
            breakout,
            mtf,
            ...unified,
            ...reliability,
            unusualVolume,
          });
          nextCandlesCache.set(ticker.symbol, {
            scalp: scalpCandles.slice(-45),
            primary: primaryCandles.slice(-45),
          });
        } catch {
          // Skip individual symbol errors without failing entire scan
        } finally {
          this.progress.scanned++;
        }
      });

      if (!this.abortScanFlag) {
        collected.sort(compareSignalsDescending);
        collected.forEach((item, idx) => {
          item.rank = idx + 1;
        });
        this.cachedSymbolCandles = nextCandlesCache;
        this.results = collected;
        await this.processSignalsAndAlerts(collected, settings);
        this.emitScanComplete();
      }

      const endMs = Date.now();
      this.progress.lastCompletedAt = endMs;
      this.progress.lastDurationMs = endMs - startMs;
      return this.results;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to scan Binance market';
      this.progress.lastError = message;
      throw err;
    } finally {
      this.progress.running = false;
    }
  }

  private async processSignalsAndAlerts(
    results: UnifiedScanResult[],
    settings: ScannerSettings
  ): Promise<void> {
    const tg = settings.telegram;
    this.alertPipelineDiagnostics = {
      lastEvaluatedAt: Date.now(),
      scannedResults: results.length,
      passedReliabilityGate: 0,
      rejectedReliabilityGate: 0,
      failureWarningsEligible: 0,
    };

    for (const r of results) {
      const prevClass = this.previousEarlyClass.get(r.symbol);
      const curClass = r.earlyDetection.classification;
      this.previousEarlyClass.set(r.symbol, curClass);

      // Record state transitions in persistent Signal History
      if (prevClass && prevClass !== curClass) {
        storage.addSignalHistory({
          id: `sig-${r.symbol}-${Date.now()}`,
          timestamp: Date.now(),
          symbol: r.symbol,
          strategy: 'earlyDetection',
          status: curClass,
          previousStatus: prevClass,
          score: r.earlyDetection.score,
          price: r.price,
          timeframe: r.earlyDetection.timeframe,
        });
      }

      // Check Telegram Alert Triggers
      const minScore = tg.minScore;
      const indicatorsSummary = `RSI ${r.primaryIndicators.rsi.toFixed(1)} | BB P${Math.round(r.earlyDetection.bbWidthPercentile)} | Vol ${r.primaryIndicators.volumeRatio20.toFixed(2)}x | MACD ${r.primaryIndicators.macd.histogram.toFixed(6)}`;
      const riskSummary =
        r.negativeFactorsEn.slice(0, 2).join('; ') || r.riskLevelEn;

      const refs = r.referenceLevels;
      const symbolCandles = this.cachedSymbolCandles.get(r.symbol);
      const strategySummary = `ScalpExp ${r.scalpingExplosion.score} · Scalp ${r.scalping.score} · PreBrk ${r.preBreakout.score} · Early ${r.earlyDetection.score} · Rebound ${r.explosion.score} · Mom ${r.momentum.score} · Brk ${r.breakout.score} · MTF ${r.mtf.score}`;
      // Strict High-Reliability Gate: send only dependable, verified multi-factor setups when enabled
      const strictReliabilityGate = tg.highReliabilityOnly !== false;
      const minReliabilityRequired = Math.max(66, Math.min(76, minScore));
      // A failed-breakout notification is a risk warning, not an actionable
      // bullish entry. Do not suppress it with the entry-quality gate.
      const isFailureWarning =
        curClass === 'Failed Breakout' && tg.alertOnFailure && Boolean(prevClass);
      const passesDependableGate =
        isFailureWarning ||
        !strictReliabilityGate ||
        ((r.reliabilityScore ?? 0) >= minReliabilityRequired &&
          r.riskLevel !== 'high' &&
          r.ignition.stage !== 'late_chasing' &&
          curClass !== 'Failed Breakout' &&
          (r.mtf.aligned || r.ignition.alignedStrategiesCount >= 4) &&
          refs.riskRewardRatio >= 1.5);

      if (isFailureWarning) {
        this.alertPipelineDiagnostics.failureWarningsEligible++;
      }
      if (!passesDependableGate) {
        this.alertPipelineDiagnostics.rejectedReliabilityGate++;
        continue;
      }
      this.alertPipelineDiagnostics.passedReliabilityGate++;

      const baseRichFields = {
        priceChangePercent: r.priceChangePercent,
        closedCandlePrice: refs.closedCandlePrice,
        entryPrice: refs.entryPrice,
        stopLoss: refs.stopLoss,
        tp1: refs.tp1,
        tp2: refs.tp2,
        tp3: refs.tp3,
        riskRewardRatio: refs.riskRewardRatio,
        rsi: r.primaryIndicators.rsi,
        bbWidthPercentile: r.primaryIndicators.bollinger.widthPercentile,
        volumeRatio: r.primaryIndicators.volumeRatio20,
        takerBuyPct: r.ignition.takerBuyPct,
        tradesSurgeRatio: r.ignition.tradesSurgeRatio,
        spreadPct: r.ignition.spreadPct,
        alignedStrategiesCount: r.ignition.alignedStrategiesCount,
        totalStrategies: r.ignition.totalStrategies,
        reliabilityScore: r.reliabilityScore,
        reliabilityLabel: r.reliabilityLabelEn,
        entryProximity: r.ignition.entryProximityAr,
        strategySummary,
        strategyVotes: r.ignition.strategyVotes,
        candles: symbolCandles?.scalp || symbolCandles?.primary,
      };

      // 0a. Multi-Strategy Ignition Entry Alert (beginning of explosion)
      if (
        (tg.enabledStrategies.scalpingExplosion || tg.enabledStrategies.scalping) &&
        tg.alertOnNewStrong &&
        r.ignition.stage === 'ignition_entry' &&
        r.ignition.score >= minScore
      ) {
        await telegramService.dispatchAlert({
          symbol: r.symbol,
          strategy: 'scalpingExplosion',
          alertType: 'IGNITION ENTRY (ALL STRATEGIES)',
          score: r.ignition.score,
          price: r.price,
          timeframe: r.scalpingExplosion.timeframe,
          status: `${r.ignition.stageEn} (${r.ignition.alignedStrategiesCount}/${r.ignition.totalStrategies})`,
          indicatorsSummary: `TakerBuy ${r.ignition.takerBuyPct}% | Trades ${r.ignition.tradesSurgeRatio}x | Entry ${refs.entryPrice} | SL ${refs.stopLoss} | TP1 ${refs.tp1} | TP2 ${refs.tp2}`,
          reason: r.ignition.reasonsEn.slice(0, 3).join(' + '),
          riskFactors:
            r.ignition.warningsEn.slice(0, 2).join('; ') || riskSummary,
          binanceUrl: r.binanceUrl,
          ...baseRichFields,
        });
      }

      // 0b. Scalping In-Explosion Alert
      if (
        tg.enabledStrategies.scalpingExplosion &&
        tg.alertOnNewStrong &&
        r.scalpingExplosion &&
        r.scalpingExplosion.score >= minScore &&
        (r.scalpingExplosion.phase === 'exploding_now' ||
          r.scalpingExplosion.phase === 'ignition_starting')
      ) {
        await telegramService.dispatchAlert({
          symbol: r.symbol,
          strategy: 'scalpingExplosion',
          alertType:
            r.scalpingExplosion.phase === 'exploding_now'
              ? 'SCALPING EXPLODING NOW'
              : 'SCALPING IGNITION',
          score: r.scalpingExplosion.score,
          price: r.price,
          timeframe: r.scalpingExplosion.timeframe,
          status: r.scalpingExplosion.phaseEn,
          indicatorsSummary: `Vol ${r.scalpingExplosion.volumeSurgeRatio.toFixed(2)}x | Impulse ${r.scalpingExplosion.impulseAtrMultiple.toFixed(2)}x ATR | Bar +${r.scalpingExplosion.priceExpansionPct.toFixed(2)}% | RSI ${r.scalpingExplosion.rsi.toFixed(1)}`,
          reason:
            r.scalpingExplosion.reasonsEn.slice(0, 2).join(' + ') ||
            r.scalpingExplosion.phaseEn,
          riskFactors:
            r.scalpingExplosion.negativeFactorsEn.slice(0, 2).join('; ') ||
            riskSummary,
          binanceUrl: r.binanceUrl,
          ...baseRichFields,
          rsi: r.scalpingExplosion.rsi,
          volumeRatio: r.scalpingExplosion.volumeSurgeRatio,
        });
      }

      // 1. Early Detection State Change / Breakout Confirmed / Failed Breakout
      if (tg.enabledStrategies.earlyDetection) {
        const isConfirmedBreakout = curClass === 'Breakout Confirmed';
        const isFailedBreakout = curClass === 'Failed Breakout';
        const isNewStrong =
          r.earlyDetection.score >= minScore &&
          (curClass === 'Near Breakout' || curClass === 'Building Momentum');
        const stateChanged = Boolean(prevClass && prevClass !== curClass);

        if (
          (isConfirmedBreakout && r.earlyDetection.score >= minScore - 10) ||
          (isFailedBreakout && tg.alertOnFailure && prevClass) ||
          (isNewStrong && tg.alertOnNewStrong) ||
          (stateChanged && tg.alertOnStateChange && r.earlyDetection.score >= minScore)
        ) {
          const alertType = isConfirmedBreakout
            ? 'BREAKOUT CONFIRMED'
            : isFailedBreakout
              ? 'FAILED BREAKOUT'
              : curClass === 'Near Breakout'
                ? 'PRE-BREAKOUT'
                : 'EARLY DETECTION';

          await telegramService.dispatchAlert(
            {
              symbol: r.symbol,
              strategy: 'earlyDetection',
              alertType,
              score: r.earlyDetection.score,
              price: r.price,
              timeframe: r.earlyDetection.timeframe,
              status: curClass,
              indicatorsSummary,
              reason:
                r.earlyDetection.reasonsEn.slice(0, 2).join(' + ') || curClass,
              riskFactors: riskSummary,
              binanceUrl: r.binanceUrl,
              ...baseRichFields,
            },
            { forceOnStateChange: stateChanged }
          );
        }
      }

      // 2. Pre-Breakout Strong Candidate
      if (
        tg.enabledStrategies.preBreakout &&
        tg.alertOnNewStrong &&
        r.preBreakout.score >= minScore
      ) {
        await telegramService.dispatchAlert({
          symbol: r.symbol,
          strategy: 'preBreakout',
          alertType:
            r.pumpCandidate?.stage === 'imminent_pump_setup'
              ? 'PRE-PUMP CANDIDATE'
              : 'PRE-BREAKOUT',
          score: Math.max(r.preBreakout.score, r.pumpCandidate?.score ?? 0),
          price: r.price,
          timeframe: r.preBreakout.timeframe,
          status:
            r.pumpCandidate?.stage === 'imminent_pump_setup'
              ? r.pumpCandidate.stageEn
              : r.preBreakout.phaseEn,
          indicatorsSummary,
          reason:
            (r.pumpCandidate?.stage === 'imminent_pump_setup'
              ? r.pumpCandidate.reasonsEn.slice(0, 2).join(' + ')
              : r.preBreakout.reasonsEn.slice(0, 2).join(' + ')) ||
            r.preBreakout.phaseEn,
          riskFactors: riskSummary,
          binanceUrl: r.binanceUrl,
          ...baseRichFields,
        });
      }

      // 3. Strong Momentum + MTF Alignment
      if (
        tg.enabledStrategies.momentum &&
        tg.alertOnNewStrong &&
        r.momentum.score >= minScore &&
        r.mtf.aligned
      ) {
        await telegramService.dispatchAlert({
          symbol: r.symbol,
          strategy: 'momentum',
          alertType: 'STRONG MOMENTUM',
          score: r.momentum.score,
          price: r.price,
          timeframe: r.momentum.timeframe,
          status: `${r.momentum.phaseEn} (${r.mtf.primaryTimeframe}+${r.mtf.confirmTimeframe})`,
          indicatorsSummary,
          reason: r.momentum.reasonsEn.slice(0, 2).join(' + '),
          riskFactors: riskSummary,
          binanceUrl: r.binanceUrl,
          ...baseRichFields,
        });
      }

      // 4. Explosion / Rebound Alert
      if (
        tg.enabledStrategies.explosion &&
        tg.alertOnNewStrong &&
        r.explosion.score >= minScore
      ) {
        await telegramService.dispatchAlert({
          symbol: r.symbol,
          strategy: 'explosion',
          alertType: 'REBOUND / OVERSOLD',
          score: r.explosion.score,
          price: r.price,
          timeframe: r.explosion.timeframe,
          status: r.explosion.phaseEn,
          indicatorsSummary,
          reason: r.explosion.reasonsEn.slice(0, 2).join(' + '),
          riskFactors: riskSummary,
          binanceUrl: r.binanceUrl,
          ...baseRichFields,
          candles: symbolCandles?.primary || symbolCandles?.scalp,
        });
      }
    }
  }
}

export const scannerRunner = new ScannerRunner();
