# Trend Pullback Scalper — 3-Month 70/30 Walk-Forward Backtest Report

> **Historical artifact / methodology superseded:** this report was generated before the 2026-12-07 validation-integrity correction. Its split counted the 600-bar warmup in the 70/30 ratio, and its multi-symbol net-return/drawdown aggregation treated cross-symbol trades as sequential full-capital trades. Preserve these values for historical audit only; do not use the reported aggregate net return or drawdown as corrected portfolio metrics. A new run is required after the corrected code is merged, using an immutable dataset and complete run manifest. No replacement result is claimed here.


- **Generated At**: 2026-12-06T16:34:18.148Z
- **Window**: 90 days (~25726 closed 5m candles/symbol)
- **Universe (Top Liquid USDT Pairs, Spread < 0.05%, Excl. Stables/Leveraged)**: BTCUSDT, ETHUSDT, SOLUSDT, ZECUSDT, XRPUSDT, STRKUSDT, BNBUSDT, NEARUSDT, HYPEUSDT, DOGEUSDT, NVDABUSDT, TRXUSDT, SUIUSDT, UNIUSDT, HBARUSDT, LTCUSDT, LINKUSDT, XPLUSDT, INJUSDT, AVAXUSDT, CRCLBUSDT, AAVEUSDT, MSTRBUSDT, WLDUSDT, PUMPUSDT (25 pairs)
- **Execution Assumptions**: Next closed 5m bar open entry, 0.1% fee/side (0.20% round-trip), 0.05% slippage/side, conservative SL-first bar check, 45m (9-bar) time-stop if < half target, Profit Ladder enabled.

## Target = 1% Net After Fees (Primary)
- **In-Sample (70%)**: Trades=198, WinRate=21.21%, AvgWin=+0.24%, AvgLoss=-0.472%, Expectancy=-0.321%, ProfitFactor=0.14, MaxDD=47.14%, NetReturn=-47.14%
- **Out-of-Sample (30% Walk-Forward)**: Trades=75, WinRate=20%, AvgWin=+0.46%, AvgLoss=-0.546%, Expectancy=-0.345%, ProfitFactor=0.21, MaxDD=22.91%, NetReturn=-22.91%
- **Activation Gate**: BLOCKED — Strategy remains disabled
- **Failure Reasons (AR)**: عدد الصفقات على بيانات الاختبار الخارجي (75) أقل من الحد المطلوب (100) | Profit Factor على الاختبار الخارجي (0.21) أقل من 1.3 | التوقع الرياضي الصافي بعد الرسوم والانزلاق (-0.345%) غير موجب | أقصى تراجع على الاختبار الخارجي (22.91%) >= 10%
- **Failure Reasons (EN)**: Out-of-sample trades (75) < required 100 | Out-of-sample Profit Factor (0.21) < 1.3 | Out-of-sample expectancy after fees & slippage (-0.345%) <= 0 | Out-of-sample max drawdown (22.91%) >= 10%

## Symbol Distribution (Target 1%, Out-of-Sample)
| Symbol | Total Trades | OOS Trades | OOS Win Rate | OOS Profit Factor | OOS Net Return % |
|---|---:|---:|---:|---:|---:|
| DOGEUSDT | 24 | 9 | 44.44% | 0.43 | -1.65% |
| LINKUSDT | 10 | 7 | 14.29% | 0.18 | -2.95% |
| BNBUSDT | 14 | 6 | 16.67% | 0.28 | -1.69% |
| BTCUSDT | 26 | 5 | 0% | 0 | -1.8% |
| TRXUSDT | 12 | 5 | 0% | 0 | -1.14% |
| SOLUSDT | 13 | 4 | 50% | 0.04 | -0.85% |
| HBARUSDT | 11 | 4 | 25% | 0 | -1.97% |
| CRCLBUSDT | 13 | 4 | 25% | 0.38 | -1.07% |
| WLDUSDT | 4 | 4 | 50% | 1.29 | 0.27% |
| LTCUSDT | 19 | 3 | 0% | 0 | -1.82% |
| XPLUSDT | 5 | 3 | 33.33% | 0.76 | -0.4% |
| AAVEUSDT | 14 | 3 | 0% | 0 | -2.02% |
| ETHUSDT | 11 | 2 | 0% | 0 | -1.16% |
| NEARUSDT | 2 | 2 | 0% | 0 | -1.29% |
| NVDABUSDT | 17 | 2 | 50% | 0 | -0.55% |
| SUIUSDT | 9 | 2 | 0% | 0 | -1.28% |
| AVAXUSDT | 8 | 2 | 0% | 0 | -1.49% |
| MSTRBUSDT | 20 | 2 | 0% | 0 | -1.59% |
| XRPUSDT | 15 | 1 | 0% | 0 | -0.01% |
| STRKUSDT | 4 | 1 | 100% | 1.23 | 1.23% |
| HYPEUSDT | 8 | 1 | 0% | 0 | -0.86% |
| UNIUSDT | 3 | 1 | 0% | 0 | -0.24% |
| INJUSDT | 5 | 1 | 0% | 0 | -0.61% |
| PUMPUSDT | 3 | 1 | 0% | 0 | -0.84% |
| ZECUSDT | 3 | 0 | 0% | 0 | 0% |

## Target = 2% Net After Fees (Comparison)
- **In-Sample (70%)**: Trades=479, WinRate=26.1%, AvgWin=+0.623%, AvgLoss=-0.64%, Expectancy=-0.31%, ProfitFactor=0.34, MaxDD=77.75%, NetReturn=-77.75%
- **Out-of-Sample (30% Walk-Forward)**: Trades=177, WinRate=23.73%, AvgWin=+0.642%, AvgLoss=-0.642%, Expectancy=-0.337%, ProfitFactor=0.31, MaxDD=45.25%, NetReturn=-45.25%
- **Activation Gate**: BLOCKED
- **Failure Reasons (AR)**: Profit Factor على الاختبار الخارجي (0.31) أقل من 1.3 | التوقع الرياضي الصافي بعد الرسوم والانزلاق (-0.337%) غير موجب | أقصى تراجع على الاختبار الخارجي (45.25%) >= 10%
