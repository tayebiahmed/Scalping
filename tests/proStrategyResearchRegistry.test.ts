import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DEFAULT_ENABLED_STRATEGIES } from '../src/engine/defaultSettings.ts';
import { researchCandidates, strategyRegistry } from '../src/pro/data/strategyResearchRegistry.ts';

const rootFile = (repoPath: string) => fileURLToPath(new URL('../' + repoPath, import.meta.url));

describe('Pro detailed strategy research registry', () => {
  it('covers every runtime StrategyId', () => {
    const ids = new Set(strategyRegistry.flatMap(record => record.strategyIds));
    for (const id of Object.keys(DEFAULT_ENABLED_STRATEGIES)) expect(ids.has(id as keyof typeof DEFAULT_ENABLED_STRATEGIES), id).toBe(true);
  });
  it('has unique registry IDs', () => {
    const ids = strategyRegistry.map(record => record.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('keeps research candidates empty until separately reviewed', () => {
    expect(researchCandidates).toHaveLength(0);
  });
  it('verifies all source file, symbol and line references', () => {
    for (const record of strategyRegistry) {
      const references = [...record.evidence, ...record.fields.flatMap(field => field.evidence)];
      expect(references.length, record.id).toBeGreaterThan(0);
      for (const reference of references) {
        const path = rootFile(reference.file);
        expect(existsSync(path), reference.file).toBe(true);
        const lines = readFileSync(path, 'utf8').split(/\r?\n/);
        expect(reference.line, reference.file).toBeGreaterThan(0);
        expect(reference.line, reference.file).toBeLessThanOrEqual(lines.length);
        expect(lines.join('\n'), record.id + ' -> ' + reference.symbol).toContain(reference.symbol);
      }
    }
  });
});
