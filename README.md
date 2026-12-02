# BINANCE SMART SCANNER AI

Multi-strategy **Binance Spot (USDT)** technical market scanner, **Advanced Early Detection Engine**, **Zero-Lookahead Backtesting**, and **Secure Backend Telegram Alerts** platform.

> **Disclaimer:** This application is strictly for technical analysis, market monitoring, and historical simulation. It never executes automated buy/sell orders and never presents technical scores as guaranteed profits or price predictions.

---

## Core Architecture

- **Frontend (`src/`)**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons, and **TradingView Lightweight Charts v5** (`CandlestickSeries`, `Volume`, `EMA 9/21/50/200`, `Bollinger Bands`, `VWAP`, `Support/Resistance`, `RSI`, `MACD`, and closed-candle signal markers). Full **Arabic RTL (`dir="rtl"`)** and **English LTR** support.
- **Technical Engine (`src/engine/`)**:
  - `indicators.ts`: Wilder RSI, EMA series & slopes, Bollinger Bands + historical width percentiles, MACD, Stochastic RSI, ATR/ATR%, rolling VWAP, 20/50-bar volume accumulation, and candle patterns.
  - `strategies.ts`: 6 independent strategies (**Explosion/Rebound**, **Pre-Breakout**, **Momentum**, **Scalping**, **Breakout**, **Multi-Timeframe Confirmation**) + the independent **Advanced Early Detection Engine** (`Early Watch`, `Building Momentum`, `Near Breakout`, `Breakout Confirmed`, `Failed Breakout`, `High Volatility Risk`).
  - `scoring.ts`: Unified 0–100 score preventing duplicate indicator counting and applying explicit risk penalties for MTF conflict, overextension, false breakouts, and low liquidity.
  - `backtest.ts`: Zero-lookahead historical backtesting engine with configurable trading fees and slippage.
- **Backend (`server.ts` & `server/`)**:
  - `binanceService.ts`: Connects to Binance Spot Public REST API (with automatic mirror failover including `data-api.binance.vision`) and Binance WebSocket `!miniTicker@arr` with automatic REST fallback, rate-limit tracking, TTL caching, and strict closed-candle enforcement.
  - `scheduler.ts`: Continuous background scanning loop independent of open browser tabs.
  - `telegramService.ts`: Secure server-side Telegram Bot API dispatcher with alert deduplication, state-change alerts, cooldowns, hourly caps, and error redaction.

---

## Local Development & Running

1. Install dependencies:
   ```bash
   npm install
   ```

2. Configure environment variables (copy `.env.example` to `.env` locally; in cloud hosting use Secret Manager / Environment Variables):
   ```env
   TELEGRAM_BOT_TOKEN=your_botfather_token_here
   TELEGRAM_DEFAULT_CHAT_ID=your_numeric_chat_id
   TELEGRAM_ALLOWED_CHAT_IDS=your_numeric_chat_id
   ```

3. Run in development (Express + Vite middleware on port 3000):
   ```bash
   npm run dev
   ```

4. Run automated unit & integration tests:
   ```bash
   npm test
   ```

5. Build & run in production:
   ```bash
   npm run build
   NODE_ENV=production npm start
   ```

---

## Telegram Setup Guide (Secure Production Flow)

1. **Create a Bot**: Open Telegram, search for `@BotFather`, send `/newbot`, choose a name/username, and copy the **Bot Token**.
2. **Store Token Securely**: Add `TELEGRAM_BOT_TOKEN` in your hosting platform's **Secrets / Environment Variables** panel. Never place the token in frontend code or `VITE_*` variables.
3. **Find Your Chat ID**: Start a conversation with your new bot, then message `@userinfobot` (or `@RawDataBot`) to get your numeric Chat ID (or group/channel ID starting with `-100...`).
4. **Restrict Recipients (Recommended)**: Set `TELEGRAM_ALLOWED_CHAT_IDS` on the server to a comma-separated list of authorized Chat IDs so messages can never be sent to unauthorized recipients.
5. **Verify Live Delivery**: Open **Alerts & Telegram** in the app, enter your Chat ID, click **Save Telegram Settings**, and click **Test Telegram** to send a real verification message.
