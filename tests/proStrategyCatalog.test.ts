import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DEFAULT_ENABLED_STRATEGIES } from '../src/engine/defaultSettings.ts';
import { ALL_RESEARCH_CANDIDATES, ALL_STRATEGY_CATALOG_RECORDS, EXECUTION_METHODS, RESEARCH_MODELS } from '../src/engine/strategyCatalog.ts';

const rootFile = (path: string) => fileURLToPath(new URL('../' + path, import.meta.url));

describe('Canonical Pro strategy library', () => {
  it('has unique IDs across every catalog family', () => {
    const ids = [
      ...ALL_STRATEGY_CATALOG_RECORDS.map((x) => x.id),
      ...ALL_RESEARCH_CANDIDATES.map(([id]) => id),
      ...EXECUTION_METHODS.map((x) => x.id),
      ...RESEARCH_MODELS.map((x) => x.id),
    ];
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('covers every runtime StrategyId without renaming legacy IDs', () => {
    const runtimeIds = new Set<string>(ALL_STRATEGY_CATALOG_RECORDS.flatMap((x) => 'runtimeStrategyId' in x && x.runtimeStrategyId ? [x.runtimeStrategyId] : []));
    for (const id of Object.keys(DEFAULT_ENABLED_STRATEGIES)) expect(runtimeIds.has(id), id).toBe(true);
  });

  it('keeps research candidates distinct from implemented evaluators', () => {
    const implemented = new Set<string>(ALL_STRATEGY_CATALOG_RECORDS.map((x) => x.id));
    for (const [id] of ALL_RESEARCH_CANDIDATES) expect(implemented.has(id)).toBe(false);
    expect(ALL_RESEARCH_CANDIDATES.length).toBeGreaterThan(0);
  });

  it('has source evidence for every implemented/supporting catalog record', () => {
    for (const item of ALL_STRATEGY_CATALOG_RECORDS) {
      expect(item.sourceFiles.length, item.id).toBeGreaterThan(0);
      const source = item.sourceFiles.map((path) => {
        expect(existsSync(rootFile(path)), path).toBe(true);
        return readFileSync(rootFile(path), 'utf8');
      }).join('\n');
      for (const symbol of item.sourceSymbols) expect(source, item.id + ': ' + symbol).toContain(symbol);
    }
  });
});
