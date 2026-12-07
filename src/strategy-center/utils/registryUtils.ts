import type {
  DocumentationStatus,
  StrategyCenterKind,
  StrategyRegistryRecord,
} from '../data/strategyRegistry.ts';

export interface RegistryFilters {
  query: string;
  kind: StrategyCenterKind | 'all';
  documentationStatus: DocumentationStatus | 'all';
  timeframe: string;
  sort: 'name' | 'kind' | 'documentation';
}

export function countByKind(records: readonly StrategyRegistryRecord[]) {
  return {
    entry_strategy: records.filter((item) => item.kind === 'entry_strategy').length,
    composite_engine: records.filter((item) => item.kind === 'composite_engine').length,
    helper_tool: records.filter((item) => item.kind === 'helper_tool').length,
    detection_stage: records.filter((item) => item.kind === 'detection_stage').length,
    research_candidate: records.filter((item) => item.kind === 'research_candidate').length,
  };
}

export function documentationCompletion(records: readonly StrategyRegistryRecord[]) {
  if (!records.length) return 0;
  const verified = records.filter((item) => item.documentationStatus === 'verified_from_code').length;
  return Math.round((verified / records.length) * 100);
}

export function filterRegistry(
  records: readonly StrategyRegistryRecord[],
  filters: RegistryFilters
): StrategyRegistryRecord[] {
  const query = filters.query.trim().toLocaleLowerCase();
  const result = records.filter((item) => {
    const text = [
      item.id, item.nameAr, item.nameEn,
      ...item.fields.flatMap((field) => [field.labelAr, field.labelEn, field.valueAr, field.valueEn]),
      ...item.evidence.flatMap((source) => [source.file, source.symbol]),
    ].join(' ').toLocaleLowerCase();
    if (query && !text.includes(query)) return false;
    if (filters.kind !== 'all' && item.kind !== filters.kind) return false;
    if (filters.documentationStatus !== 'all' && item.documentationStatus !== filters.documentationStatus) return false;
    if (filters.timeframe && !item.timeframesEn.toLowerCase().includes(filters.timeframe.toLowerCase()) &&
      !item.timeframesAr.toLowerCase().includes(filters.timeframe.toLowerCase())) return false;
    return true;
  });

  return result.sort((a, b) => {
    if (filters.sort === 'kind') return a.kind.localeCompare(b.kind) || a.nameEn.localeCompare(b.nameEn);
    if (filters.sort === 'documentation') return a.documentationStatus.localeCompare(b.documentationStatus) || a.nameEn.localeCompare(b.nameEn);
    return a.nameEn.localeCompare(b.nameEn);
  });
}
