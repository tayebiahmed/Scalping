import { useMemo } from 'react';
import { strategyRegistry } from '../data/strategyRegistry.ts';
import { countByKind, documentationCompletion, filterRegistry, type RegistryFilters } from '../utils/registryUtils.ts';

export function useStrategyRegistry(filters: RegistryFilters) {
  const counts = useMemo(() => countByKind(strategyRegistry), []);
  const completionPct = useMemo(() => documentationCompletion(strategyRegistry), []);
  const filteredRecords = useMemo(() => filterRegistry(strategyRegistry, filters), [filters]);
  return { records: strategyRegistry, filteredRecords, counts, completionPct };
}
