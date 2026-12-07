import type { QuantFiveQuestionsAnswer } from './types.ts';

export interface QuantVerdictPresentation {
  text: string;
  cls: string;
}

export function getQuantVerdictPresentation(
  action: QuantFiveQuestionsAnswer['verdictAction'],
  isAr: boolean,
  researchOnly: boolean,
): QuantVerdictPresentation {
  if (researchOnly) {
    if (action === 'enter_now') return { text: isAr ? 'بيانات بحثية — ليست توصية' : 'Research evidence — not a recommendation', cls: 'text-cyan-200' };
    if (action === 'wait_pullback') return { text: isAr ? 'تحتاج إلى أدلة إضافية' : 'Additional evidence required', cls: 'text-amber-200' };
    if (action === 'avoid') return { text: isAr ? 'إشارة مخاطر — راجع الأسباب' : 'Risk flag — review the evidence', cls: 'text-rose-300' };
    return { text: isAr ? 'مراقبة بحثية' : 'Research monitoring', cls: 'text-sky-300' };
  }
  if (action === 'enter_now') return { text: isAr ? 'جاهز للدخول الفوري' : 'Enter Now (Ready)', cls: 'text-[#10B981]' };
  if (action === 'wait_pullback') return { text: isAr ? 'انتظر تراجعاً طفيفاً' : 'Wait Pullback', cls: 'text-[#F0B90B]' };
  if (action === 'avoid') return { text: isAr ? 'تجنب الدخول حالياً' : 'Hold Off (Risk Alert)', cls: 'text-rose-400' };
  return { text: isAr ? 'مراقبة مبكرة قيد التجهيز' : 'Early Coil Developing', cls: 'text-sky-300' };
}
