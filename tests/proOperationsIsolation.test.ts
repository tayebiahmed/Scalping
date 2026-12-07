import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(fileURLToPath(new URL('../' + path, import.meta.url)), 'utf8');

describe('Pro operations workspace isolation', () => {
  it('renders a read-only projection without starting a second scanner or stream', () => {
    const page = read('src/pro/components/ProOperationsPage.tsx');
    expect(page).not.toContain('runClientScan');
    expect(page).not.toContain('useBinanceLiveStream');
    expect(page).not.toContain('safeFetchJson');
    expect(page).not.toContain('platformApi');
    expect(page).not.toContain('fetch(');
  });

  it('keeps the real-money execution path out of the Pro operations view', () => {
    const page = read('src/pro/components/ProOperationsPage.tsx');
    expect(page).not.toContain('createOrder');
    expect(page).not.toContain('placeOrder');
    expect(page).not.toContain('executeLiveTrade');
  });

  it('exposes only the admin Pro route for the operations projection', () => {
    const app = read('src/App.tsx');
    expect(app).toContain("currentUser.role === 'admin' && pathname === '/pro/operations'");
  });
});
