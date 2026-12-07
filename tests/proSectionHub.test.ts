import { describe, expect, it } from 'vitest';
import { PRO_SECTION_GROUPS } from '../src/pro/components/ProSectionHub.tsx';

describe('Pro section hub', () => {
  it('organizes the major Pro routes under distinct top-level groups', () => {
    expect(PRO_SECTION_GROUPS.map(group => group.id)).toEqual([
      'market', 'analysis', 'performance', 'system',
    ]);
  });
  it('keeps route identities unique and within the Pro namespace', () => {
    const paths = PRO_SECTION_GROUPS.flatMap(group => group.items.map(item => item.path));
    expect(new Set(paths).size).toBe(paths.length);
    expect(paths.every(path => path.startsWith('/pro'))).toBe(true);
  });
  it('includes the key migrated areas', () => {
    const paths = PRO_SECTION_GROUPS.flatMap(group => group.items.map(item => item.path));
    expect(paths).toContain('/pro/strategies');
    expect(paths).toContain('/pro/intelligence');
    expect(paths).toContain('/pro/performance');
    expect(paths).toContain('/pro/system');
  });
});
