import type { ProOpportunityGrade } from '../../engine/proInsights.ts';
import type { ProOperationsAlertCategory } from '../../engine/types.ts';

export const ELITE_OPERATIONS_PALETTE = {
  midnightCanvas: '#050912',
  graphiteSurface: '#0A111F',
  slateSurface: '#0F182A',
  elevatedSurface: '#131E34',
  hairlineBorder: '#1A2740',
  emeraldNeon: '#10B981',
  cyanTelemetry: '#06B6D4',
  electricBlue: '#3B82F6',
  goldEarly: '#F59E0B',
  purpleSystem: '#A855F7',
  burgundyReject: '#E11D48',
} as const;

export interface OperationsGradeToken {
  grade: ProOpportunityGrade;
  labelAr: string;
  labelEn: string;
  surface: string;
  border: string;
  text: string;
  badge: string;
  bar: string;
  hex: string;
}

export const GRADE_OPERATIONS_TOKENS: Record<ProOpportunityGrade, OperationsGradeToken> = {
  A: {
    grade: 'A',
    labelAr: 'فرصة مؤسسية عالية التوافق (A)',
    labelEn: 'Grade A · High-Confluence Setup',
    surface: 'bg-[#081617]/95',
    border: 'border-emerald-500/40',
    text: 'text-emerald-300',
    badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40',
    bar: 'from-emerald-500 to-cyan-400',
    hex: '#10B981',
  },
  B: {
    grade: 'B',
    labelAr: 'فرصة متزنة قيد التشكّل (B)',
    labelEn: 'Grade B · Developing Setup',
    surface: 'bg-[#091325]/95',
    border: 'border-blue-500/40',
    text: 'text-blue-300',
    badge: 'bg-blue-500/15 text-blue-300 border-blue-400/40',
    bar: 'from-blue-500 to-cyan-400',
    hex: '#3B82F6',
  },
  C: {
    grade: 'C',
    labelAr: 'نشاط مبكر تحت الرصد (C)',
    labelEn: 'Grade C · Early Watch',
    surface: 'bg-[#171309]/95',
    border: 'border-amber-500/40',
    text: 'text-amber-300',
    badge: 'bg-amber-500/15 text-amber-300 border-amber-400/40',
    bar: 'from-amber-500 to-yellow-300',
    hex: '#F59E0B',
  },
  REJECT: {
    grade: 'REJECT',
    labelAr: 'مرفوضة / غير مؤهلة للدخول',
    labelEn: 'REJECT · Gate Filtered',
    surface: 'bg-[#190A12]/95',
    border: 'border-rose-500/40',
    text: 'text-rose-300',
    badge: 'bg-rose-500/15 text-rose-300 border-rose-400/40',
    bar: 'from-rose-600 to-rose-400',
    hex: '#E11D48',
  },
};

export interface AlertCategoryVisualToken {
  category: ProOperationsAlertCategory;
  priority: 'low' | 'medium' | 'high' | 'critical';
  accentHex: string;
  surfaceClass: string;
  borderClass: string;
  textClass: string;
  titleAr: string;
  titleEn: string;
  tagAr: string;
  tagEn: string;
}

export const ALERT_CATEGORY_TOKENS: Record<ProOperationsAlertCategory, AlertCategoryVisualToken> = {
  high_priority_opportunity: {
    category: 'high_priority_opportunity',
    priority: 'critical',
    accentHex: '#10B981',
    surfaceClass: 'bg-[#071817]/95',
    borderClass: 'border-emerald-400/50',
    textClass: 'text-emerald-300',
    titleAr: 'فرصة ذات أولوية عالية',
    titleEn: 'HIGH PRIORITY OPPORTUNITY',
    tagAr: 'SCALPINGDZ INTELLIGENCE · أولوية قصوى',
    tagEn: 'SCALPINGDZ INTELLIGENCE · HIGH PRIORITY',
  },
  early_activity: {
    category: 'early_activity',
    priority: 'medium',
    accentHex: '#F59E0B',
    surfaceClass: 'bg-[#181308]/95',
    borderClass: 'border-amber-400/45',
    textClass: 'text-amber-300',
    titleAr: 'رصد نشاط مبكر',
    titleEn: 'EARLY ACTIVITY DETECTED',
    tagAr: 'SCALPINGDZ RADAR · نشاط مبكر',
    tagEn: 'SCALPINGDZ RADAR · EARLY ACTIVITY',
  },
  momentum_building: {
    category: 'momentum_building',
    priority: 'high',
    accentHex: '#3B82F6',
    surfaceClass: 'bg-[#081326]/95',
    borderClass: 'border-blue-400/45',
    textClass: 'text-blue-300',
    titleAr: 'تسارع وبناء زخم',
    titleEn: 'MOMENTUM BUILDING',
    tagAr: 'SCALPINGDZ FLOW · بناء زخم',
    tagEn: 'SCALPINGDZ FLOW · MOMENTUM BUILDING',
  },
  breakout_pending: {
    category: 'breakout_pending',
    priority: 'high',
    accentHex: '#06B6D4',
    surfaceClass: 'bg-[#071722]/95',
    borderClass: 'border-cyan-400/45',
    textClass: 'text-cyan-200',
    titleAr: 'اختراق بانتظار تأكيد الإغلاق',
    titleEn: 'BREAKOUT CONFIRMATION PENDING',
    tagAr: 'SCALPINGDZ STRUCTURE · انتظار تأكيد',
    tagEn: 'SCALPINGDZ STRUCTURE · BREAKOUT PENDING',
  },
  strategy_conflict: {
    category: 'strategy_conflict',
    priority: 'medium',
    accentHex: '#A855F7',
    surfaceClass: 'bg-[#140D24]/95',
    borderClass: 'border-purple-400/45',
    textClass: 'text-purple-300',
    titleAr: 'تعارض بين محركات الاستراتيجيات',
    titleEn: 'STRATEGY CONFLICT',
    tagAr: 'SCALPINGDZ RISK · تعارض استراتيجيات',
    tagEn: 'SCALPINGDZ RISK · STRATEGY CONFLICT',
  },
  signal_invalidated: {
    category: 'signal_invalidated',
    priority: 'critical',
    accentHex: '#E11D48',
    surfaceClass: 'bg-[#1B0A13]/95',
    borderClass: 'border-rose-500/50',
    textClass: 'text-rose-300',
    titleAr: 'إبطال الإشارة أو فشل الاختراق',
    titleEn: 'SIGNAL INVALIDATED',
    tagAr: 'SCALPINGDZ GUARD · إبطال إشارة',
    tagEn: 'SCALPINGDZ GUARD · SIGNAL INVALIDATED',
  },
  telegram_success: {
    category: 'telegram_success',
    priority: 'low',
    accentHex: '#10B981',
    surfaceClass: 'bg-[#071514]/95',
    borderClass: 'border-emerald-500/35',
    textClass: 'text-emerald-300',
    titleAr: 'تم تسليم تنبيه Telegram بنجاح',
    titleEn: 'TELEGRAM DELIVERY SUCCESS',
    tagAr: 'TELEGRAM DISPATCH · تم التسليم',
    tagEn: 'TELEGRAM DISPATCH · DELIVERED',
  },
  telegram_failure: {
    category: 'telegram_failure',
    priority: 'critical',
    accentHex: '#E11D48',
    surfaceClass: 'bg-[#1C0A12]/95',
    borderClass: 'border-rose-500/55',
    textClass: 'text-rose-300',
    titleAr: 'تعذر تسليم إشعار Telegram',
    titleEn: 'TELEGRAM DELIVERY FAILURE',
    tagAr: 'TELEGRAM DISPATCH · فشل التسليم',
    tagEn: 'TELEGRAM DISPATCH · DELIVERY FAILED',
  },
  system_warning: {
    category: 'system_warning',
    priority: 'high',
    accentHex: '#F97316',
    surfaceClass: 'bg-[#1A1008]/95',
    borderClass: 'border-orange-400/50',
    textClass: 'text-orange-300',
    titleAr: 'تنبيه اتصال أو صحة النظام',
    titleEn: 'SYSTEM CONNECTION WARNING',
    tagAr: 'SYSTEM TELEMETRY · تحذير تشغيلي',
    tagEn: 'SYSTEM TELEMETRY · SYSTEM WARNING',
  },
};
