import type { Language } from '../../i18n.ts';

export function displayFieldValue(value: unknown, lang: Language): string {
  if (typeof value === 'string' && value.trim().length > 0) return value;
  return lang === 'ar' ? 'غير موثق' : 'Undocumented';
}
