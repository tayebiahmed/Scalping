import { describe, expect, it } from 'vitest';
import {
  assertNativeStrategyEvaluation,
  assertPortfolioCombinationEvaluation,
  buildNativeStrategyEvaluationFromBacktest,
} from '../src/engine/strategyEvaluationContracts.ts';

const native = {
  kind: 'native-strategy-evaluation' as const,
  runId: 'run-1',
  strategyId: 'ema-atr',
  strategyVersion: '1.0.0',
  sourceCommit: 'commit-a',
  ruleFingerprint: 'sha256-rules',
  venue: 'BINANCE_SPOT',
  timeframe: '5m',
  datasetId: 'dataset-1',
  dataHash: 'sha256-data',
  universeSnapshotId: 'universe-1',
  costModelId: 'fees-slippage-v1',
  trades: [{
    entryAt: 100,
    exitAt: 200,
    grossReturnPct: 1.2,
    feesPct: 0.2,
    slippagePct: 0.1,
    netReturnPct: 0.9,
  }],
};

const portfolio = {
  kind: 'portfolio-combination-evaluation' as const,
  portfolioRunId: 'portfolio-1',
  componentStrategyRunIds: ['run-1', 'run-2'],
  allocationPolicyId: 'equal-weight-v1',
  rebalancePolicyId: 'daily-v1',
  costModelId: 'fees-slippage-v1',
  initialEquity: 1000,
  equityCurve: [{ at: 100, equity: 1000 }, { at: 200, equity: 1010 }],
  netReturnPct: 1,
  maxDrawdownPct: 0,
};

describe('separate strategy evaluation contracts', () => {
  it('accepts reproducible native entry/exit results with explicit costs', () => {
    expect(() => assertNativeStrategyEvaluation(native)).not.toThrow();
  });

  it('rejects compatibility or portfolio outputs as native strategy P&L', () => {
    expect(() => assertNativeStrategyEvaluation({ kind: 'pairwise-compatibility-report' })).toThrow('Expected a native strategy evaluation');
    expect(() => assertNativeStrategyEvaluation(portfolio)).toThrow('Expected a native strategy evaluation');
  });

  it('rejects invalid timestamps and missing cost fields in native trades', () => {
    expect(() => assertNativeStrategyEvaluation({
      ...native,
      trades: [{ ...native.trades[0], exitAt: 100, feesPct: -1 }],
    })).toThrow('chronological timestamps');
  });

  it('accepts a distinct portfolio result with component runs and chronological equity', () => {
    expect(() => assertPortfolioCombinationEvaluation(portfolio)).not.toThrow();
  });

  it('rejects compatibility and native strategy outputs as portfolio results', () => {
    expect(() => assertPortfolioCombinationEvaluation(native)).toThrow('Expected a portfolio combination evaluation');
    expect(() => assertPortfolioCombinationEvaluation({ kind: 'pairwise-compatibility-report' })).toThrow('Expected a portfolio combination evaluation');
  });

  it('rejects duplicate components and non-chronological portfolio equity', () => {
    expect(() => assertPortfolioCombinationEvaluation({
      ...portfolio,
      componentStrategyRunIds: ['run-1', 'run-1'],
    })).toThrow('Portfolio evaluation requires');
    expect(() => assertPortfolioCombinationEvaluation({
      ...portfolio,
      equityCurve: [{ at: 200, equity: 1000 }, { at: 100, equity: 1010 }],
    })).toThrow('strictly chronological');
  });

  it('reconciles net trade return to gross return less fees and slippage', () => {
    expect(() => assertNativeStrategyEvaluation({
      ...native,
      trades: [{ ...native.trades[0], netReturnPct: 1.1 }],
    })).toThrow('cost-adjusted returns');
  });

  it('reconciles portfolio net return and drawdown to its equity curve', () => {
    expect(() => assertPortfolioCombinationEvaluation({
      ...portfolio,
      netReturnPct: 2,
    })).toThrow('reconcile to the supplied equity curve');
  });


  it('projects the existing causal backtest ledger with round-trip costs into native results', () => {
    const projected = buildNativeStrategyEvaluationFromBacktest(
      [{ index: 0, exitIndex: 2, netReturnPct: 0.9 }],
      [
        { openTime: 100, closeTime: 150 },
        { openTime: 200, closeTime: 250 },
        { openTime: 300, closeTime: 350 },
      ],
      {
        runId: 'backtest-run-1',
        strategyId: 'ema-atr',
        strategyVersion: '1.0.0',
        sourceCommit: 'commit-a',
        ruleFingerprint: 'sha256-rules',
        venue: 'BINANCE_SPOT',
        timeframe: '5m',
        datasetId: 'dataset-1',
        dataHash: 'sha256-data',
        universeSnapshotId: 'universe-1',
        costModelId: 'fees-slippage-v1',
        feePctPerSide: 0.1,
        slippagePctPerSide: 0.05,
      }
    );
    expect(projected.trades[0]).toEqual({
      entryAt: 200,
      exitAt: 350,
      grossReturnPct: 1.2,
      feesPct: 0.2,
      slippagePct: 0.1,
      netReturnPct: 0.9,
    });
  });

  it('rejects invalid source indices when projecting backtest trades', () => {
    expect(() => buildNativeStrategyEvaluationFromBacktest(
      [{ index: 10, exitIndex: 20, netReturnPct: 1 }],
      [{ openTime: 1, closeTime: 2 }],
      {
        runId: 'r', strategyId: 's', strategyVersion: 'v', sourceCommit: 'c',
        ruleFingerprint: 'f', venue: 'spot', timeframe: '5m', datasetId: 'd',
        dataHash: 'h', universeSnapshotId: 'u', costModelId: 'cost',
        feePctPerSide: 0.1, slippagePctPerSide: 0.1,
      }
    )).toThrow('invalid entry/exit index');
  });

});
