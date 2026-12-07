import { describe, expect, it } from 'vitest';
import { getQuantVerdictPresentation } from '../src/engine/quantResearchPresentation.ts';

describe('quant research-only verdict presentation', () => {
  it('never exposes an enter-now instruction in research-only mode', () => {
    const en = getQuantVerdictPresentation('enter_now', false, true);
    const ar = getQuantVerdictPresentation('enter_now', true, true);
    expect(en.text).toContain('not a recommendation');
    expect(ar.text).toContain('ليست توصية');
    expect(en.text.toLowerCase()).not.toContain('enter now');
  });
  it('describes pullback and avoid states as evidence review, not trade actions', () => {
    expect(getQuantVerdictPresentation('wait_pullback', false, true).text).toBe('Additional evidence required');
    expect(getQuantVerdictPresentation('avoid', false, true).text).toBe('Risk flag — review the evidence');
  });
  it('preserves classic labels when research-only mode is off', () => {
    expect(getQuantVerdictPresentation('enter_now', false, false).text).toBe('Enter Now (Ready)');
  });
});
