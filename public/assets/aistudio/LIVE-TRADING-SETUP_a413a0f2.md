# Real-money auto trading — setup (no stop-loss, staged exit)

## 1. Server environment (Testnet stays the default)
BINANCE_API_KEY=...            # real-money key, spot trading ONLY, withdrawals disabled, IP-restricted
BINANCE_API_SECRET=...
BINANCE_ENV=live
BINANCE_LIVE_CONFIRM=ENABLE_REAL_MONEY_TRADING
Without BOTH BINANCE_ENV=live and the exact phrase, the server uses testnet.binance.vision.

## 2. Settings for the behaviour you described (existing engine settings, no engine change)
executionMode: "live_binance"
autoTradingEnabled: true
stopLossEnabled: false                 # already the default
trendPullbackScalperEnabled: false     # this strategy forces its own stop; keep OFF for "no stop-loss"
trailingTakeProfitEnabled: true        # arms at TP1, follows the peak, closes on pullback, never below ~TP1
trailingTakeProfitPullbackPct: 0.45    # tighten/loosen the "give-back" allowed after TP1
useMakerLimitExit: true
intelligentRotationEnabled: true       # after a win, rotate into the next best signal
pinnedScalpAutoRotate: true
maxOpenPositions: 1..3
positionSizeUsd / maxSingleOrderUsd: your entry balance and per-trade cap
dailyLossLimitUsd, maxConsecutiveLosses, lossCooldownMinutes: keep ON (they stop NEW entries, not open ones)

## 3. What is NOT covered by the existing engine
A trade that never reaches TP1 is held (only the stagnant-rotation band -0.75%..+0.45% can release it).
Capital in such trades is locked and the bot cannot chain to the next trade while maxOpenPositions is full.
