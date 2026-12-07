import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(fileURLToPath(new URL('../' + path, import.meta.url)), 'utf8');

describe('ScalpingDZ Pro isolation', () => {
  it('does not import scanner APIs, hooks, writable views, or trading helpers', () => {
    const source = read('src/pro/components/ScalpingDZProPage.tsx');
    expect(source).not.toMatch(/safeFetchJson|platformApi|useBinanceLiveStream|runClientScan|runClientBacktest|paperTrading/);
    expect(source.includes('fetch(')).toBe(false);
    expect(source.includes('WebSocket')).toBe(false);
    expect(source.includes('/api/')).toBe(false);
    expect(source).not.toMatch(/components\/(CoinCard|PaperPortfolioView|SettingsAndHealthView|AlertsAndTelegramView|BacktestView)/);
  });

  it('uses only read-model props and does not import App or scanner state', () => {
    const source = read('src/pro/components/ScalpingDZProPage.tsx');
    expect(source).toContain('results: UnifiedScanResult[]');
    expect(source).toContain('btcRegime: BtcRegimeSnapshot | null');
    expect(source).not.toMatch(/from ['"].*App\.tsx/);
    expect(source).not.toMatch(/localStorage|sessionStorage/);
  });

  it('registers a lazy Pro route and a navigation link without replacing classic routes', () => {
    const app = read('src/App.tsx');
    expect(app).toContain("lazy(() =>");
    expect(app).toContain("pathname === '/pro'");
    expect(app).toContain("navigatePath('/pro')");
    // Classic scanner navigation is handled by selectScannerPage, not by a
    // top-level pathname === '/scanner' render branch.
    expect(app).toContain("window.location.pathname !== '/scanner'");
    expect(app).toContain("window.history.pushState(null, '', '/scanner')");
    expect(app).toContain("setPathname('/scanner')");
  });
});
