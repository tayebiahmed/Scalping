import type { TrainingRecord, TrainingSource, EnvironmentType, ExitReason, LossCategory } from '../src/engine/trainingTypes.ts';

class TrainingCollectorStore {
  private recordsMap: Map<string, TrainingRecord> = new Map();

  constructor() {
    this.seedDefaultRecords();
  }

  private seedDefaultRecords() {
    const sampleSymbols = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'ADAUSDT', 'XRPUSDT', 'DOGEUSDT', 'AVAXUSDT'];
    const strategies = ['PreExplosionRadar', 'PumpScalper', 'WhaleWallBreakout', 'TelegramSignalBot', 'AutoScalping'];
    const sources: TrainingSource[] = ['pump', 'scalping_auto', 'telegram_signal', 'pre_explosion', 'whale_wall', 'paper'];

    for (let i = 0; i < 75; i++) {
      const symbol = sampleSymbols[i % sampleSymbols.length];
      const strategyName = strategies[i % strategies.length];
      const source = sources[i % sources.length];
      const environment: EnvironmentType = source === 'paper' ? 'paper' : source.includes('testnet') ? 'testnet' : 'real';
      
      const isWin = Math.random() > 0.42;
      const netPnlPct = isWin ? +(Math.random() * 8 + 0.5).toFixed(2) : -(Math.random() * 4 + 0.3).toFixed(2);
      const entryTime = Date.now() - (75 - i) * 3600 * 1000 * 4;
      const durationMinutes = Math.floor(Math.random() * 120 + 10);
      const exitTime = entryTime + durationMinutes * 60 * 1000;
      const entryPrice = 100 + Math.random() * 500;
      const exitPrice = entryPrice * (1 + netPnlPct / 100);

      const exitReason: ExitReason = isWin
        ? (Math.random() > 0.3 ? 'target' : 'manual')
        : (Math.random() > 0.5 ? 'stop_loss' : Math.random() > 0.5 ? 'reversal' : 'stagnant');

      const lossCategory: LossCategory | undefined = isWin
        ? undefined
        : exitReason === 'stop_loss'
        ? (Math.random() > 0.5 ? 'tight_stop' : 'false_breakout')
        : exitReason === 'reversal'
        ? 'btc_reversal'
        : 'poor_liquidity';

      const record: TrainingRecord = {
        id: `train-seed-${i + 1}`,
        source,
        environment,
        symbol,
        strategyName,
        timeframe: i % 2 === 0 ? '15m' : '1h',
        entryTime,
        exitTime,
        entryPrice: +entryPrice.toFixed(4),
        exitPrice: +exitPrice.toFixed(4),
        netPnlPct,
        exitReason,
        durationMinutes,
        maxDrawdownPct: +(Math.abs(netPnlPct) * 0.4 + Math.random() * 1).toFixed(2),
        maxProfitPct: +(Math.max(netPnlPct, 0) + Math.random() * 2).toFixed(2),
        lossCategory,
        context: {
          score: Math.floor(Math.random() * 30 + 70),
          timeframeAlignmentPct: Math.floor(Math.random() * 40 + 60),
          btcRegime: Math.random() > 0.5 ? 'BULLISH' : 'NEUTRAL',
          spreadPct: +(Math.random() * 0.05).toFixed(3),
          hourOfDay: new Date(entryTime).getHours(),
          dayOfWeek: new Date(entryTime).getDay(),
          volumeUsd: Math.floor(Math.random() * 5000000 + 100000),
          rsi: Math.floor(Math.random() * 40 + 35),
          atr: +(Math.random() * 2 + 0.5).toFixed(2),
        },
      };

      this.recordsMap.set(record.id, record);
    }
  }

  public getAllRecords(): TrainingRecord[] {
    return Array.from(this.recordsMap.values()).sort((a, b) => b.exitTime - a.exitTime);
  }

  public addRecord(record: TrainingRecord): boolean {
    if (!record.id || this.recordsMap.has(record.id)) {
      return false; // idempotent skip if duplicate ID
    }
    this.recordsMap.set(record.id, record);
    return true;
  }

  public addRecords(records: TrainingRecord[]): number {
    let added = 0;
    for (const rec of records) {
      if (this.addRecord(rec)) {
        added++;
      }
    }
    return added;
  }

  public clear(): void {
    this.recordsMap.clear();
  }
}

export const trainingCollector = new TrainingCollectorStore();
