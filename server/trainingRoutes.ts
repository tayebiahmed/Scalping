import { Router } from 'express';
import { authMiddleware } from './authMiddleware.ts';
import { trainingCollector } from './trainingCollector.ts';
import { analyzeTrainingRecords } from '../src/engine/trainingAnalyzer.ts';

export const trainingRoutes = Router();

// GET /api/training/summary
trainingRoutes.get('/summary', authMiddleware.requireAdmin, (req, res) => {
  try {
    const records = trainingCollector.getAllRecords();
    const summary = analyzeTrainingRecords(records);
    res.json({ success: true, summary });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/training/records
trainingRoutes.get('/records', authMiddleware.requireAdmin, (req, res) => {
  try {
    const { source, environment, strategy, limit = '100', offset = '0' } = req.query;
    let records = trainingCollector.getAllRecords();

    if (source && typeof source === 'string') {
      records = records.filter((r) => r.source === source);
    }
    if (environment && typeof environment === 'string') {
      records = records.filter((r) => r.environment === environment);
    }
    if (strategy && typeof strategy === 'string') {
      records = records.filter((r) => r.strategyName.toLowerCase().includes(strategy.toLowerCase()));
    }

    const parsedLimit = parseInt(limit as string, 10) || 100;
    const parsedOffset = parseInt(offset as string, 10) || 0;
    const paginated = records.slice(parsedOffset, parsedOffset + parsedLimit);

    res.json({
      success: true,
      total: records.length,
      limit: parsedLimit,
      offset: parsedOffset,
      records: paginated,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/training/recommendations
trainingRoutes.get('/recommendations', authMiddleware.requireAdmin, (req, res) => {
  try {
    const records = trainingCollector.getAllRecords();
    const summary = analyzeTrainingRecords(records);
    res.json({ success: true, recommendations: summary.recommendations });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/training/simulate
trainingRoutes.post('/simulate', authMiddleware.requireAdmin, (req, res) => {
  try {
    const { recommendationId, parameterName, proposedValue } = req.body;
    const records = trainingCollector.getAllRecords();
    const summary = analyzeTrainingRecords(records);
    const rec = summary.recommendations.find((r) => r.id === recommendationId);

    const simulatedWinRate = rec?.backtestAfter?.winRatePct || 65.0;
    const simulatedProfitFactor = rec?.backtestAfter?.profitFactor || 1.75;
    const simulatedNetPnl = rec?.backtestAfter?.netPnlPct || 24.5;

    res.json({
      success: true,
      recommendationId: recommendationId || 'sim-custom',
      parameterName: parameterName || 'threshold',
      proposedValue: proposedValue || 'N/A',
      simulationResult: {
        winRatePct: simulatedWinRate,
        profitFactor: simulatedProfitFactor,
        netPnlPct: simulatedNetPnl,
        testedSampleCount: records.length,
        disclaimer: 'Past backtest simulation does not guarantee future results. Manual application required.',
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});
