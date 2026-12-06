import { describe, it, expect } from 'vitest';
import { trainingCollector } from '../server/trainingCollector.ts';
import { analyzeTrainingRecords } from '../src/engine/trainingAnalyzer.ts';
import type { TrainingRecord } from '../src/engine/trainingTypes.ts';

describe('Strategy Training Engine & Collector', () => {
  it('collects records without duplication and separates testnet/paper', () => {
    const initialCount = trainingCollector.getAllRecords().length;
    
    const sample: TrainingRecord = {
      id: 'test-rec-unique-1',
      source: 'live_testnet',
      environment: 'testnet',
      symbol: 'BTCUSDT',
      strategyName: 'TestStrategy',
      timeframe: '15m',
      entryTime: Date.now() - 3600000,
      exitTime: Date.now(),
      entryPrice: 65000,
      exitPrice: 66000,
      netPnlPct: 1.5,
      exitReason: 'target',
      durationMinutes: 45,
      maxDrawdownPct: 0.5,
      maxProfitPct: 1.8,
      context: { hourOfDay: 12, dayOfWeek: 3 },
    };

    const added = trainingCollector.addRecord(sample);
    expect(added).toBe(true);

    // duplicate add should return false
    const duplicateAdded = trainingCollector.addRecord(sample);
    expect(duplicateAdded).toBe(false);

    const records = trainingCollector.getAllRecords();
    expect(records.length).toBe(initialCount + 1);

    const testnetRecs = records.filter((r) => r.environment === 'testnet');
    expect(testnetRecs.length).toBeGreaterThan(0);
  });

  it('analyzes performance metrics correctly and flags insufficient sample size (<30)', () => {
    const smallBatch: TrainingRecord[] = [
      {
        id: 'small-1',
        source: 'paper',
        environment: 'paper',
        symbol: 'ETHUSDT',
        strategyName: 'SmallStrategy',
        timeframe: '1h',
        entryTime: 1000,
        exitTime: 2000,
        entryPrice: 3000,
        exitPrice: 3100,
        netPnlPct: 3.3,
        exitReason: 'target',
        durationMinutes: 30,
        maxDrawdownPct: 1.0,
        maxProfitPct: 3.5,
        context: { hourOfDay: 10, dayOfWeek: 1 },
      },
    ];

    const summary = analyzeTrainingRecords(smallBatch);
    expect(summary.totalRecords).toBe(1);
    expect(summary.metrics.length).toBe(1);
    expect(summary.metrics[0].insufficientData).toBe(true);
    expect(summary.recommendations.some((r) => r.action === 'gather_more_data')).toBe(true);
  });

  it('generates recommendations and does not mutate any settings automatically', () => {
    const records = trainingCollector.getAllRecords();
    const summary = analyzeTrainingRecords(records);

    expect(summary.recommendations).toBeDefined();
    expect(Array.isArray(summary.recommendations)).toBe(true);
    
    // Ensure all recommendations are strictly advisory (read/recommend only)
    for (const rec of summary.recommendations) {
      expect(rec.applied).toBe(false);
    }
  });
});
