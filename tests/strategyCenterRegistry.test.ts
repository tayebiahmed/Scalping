import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DEFAULT_ENABLED_STRATEGIES } from '../src/engine/defaultSettings.ts';
import { researchCandidates, strategyRegistry } from '../src/strategy-center/data/strategyRegistry.ts';

const rootFile = (repoPath: string) => fileURLToPath(new URL('../' + repoPath, import.meta.url));

describe('Strategy Research Center registry integrity', () => {
  it('contains every StrategyId from the runtime defaults map', () => {
    const registeredIds = new Set(strategyRegistry.flatMap((record) => record.strategyIds));
    for (const strategyId of Object.keys(DEFAULT_ENABLED_STRATEGIES)) {
      expect(registeredIds.has(strategyId as keyof typeof DEFAULT_ENABLED_STRATEGIES), strategyId).toBe(true);
    }
  });

  it('has no duplicate registry IDs', () => {
    const ids = strategyRegistry.map((record) => record.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('points every evidence reference to a real file and nearby source symbol', () => {
    for (const record of strategyRegistry) {
      const references = [
        ...record.evidence,
        ...record.fields.flatMap((field) => field.evidence),
      ];
      expect(references.length, record.id).toBeGreaterThan(0);
      for (const reference of references) {
        const path = rootFile(reference.file);
        expect(existsSync(path), reference.file).toBe(true);
        const lines = readFileSync(path, 'utf8').split(/\r?\n/);
        expect(reference.line, reference.file).toBeGreaterThan(0);
        expect(reference.line, reference.file).toBeLessThanOrEqual(lines.length);
        const nearby = lines
          .slice(Math.max(0, reference.line - 3), Math.min(lines.length, reference.line + 5))
          .join('\n');
        expect(nearby, record.id + ' -> ' + reference.symbol).toContain(reference.symbol);
      }
    }
  });

  it('keeps research candidates empty until a candidate is actually reviewed', () => {
    expect(researchCandidates).toHaveLength(0);
  });

  it('marks unknown implementation details as partial or undocumented rather than inventing them', () => {
    for (const record of strategyRegistry) {
      expect(['verified_from_code', 'partial', 'undocumented']).toContain(record.documentationStatus);
      expect(record.fields.length).toBeGreaterThan(0);
    }
  });
});
