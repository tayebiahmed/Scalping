import { CheckCircle2, Circle, ShieldCheck } from 'lucide-react';
import React from 'react';
import { getSetupGlowTier, type SetupGlowTier } from '../engine/scoring.ts';
import type { Language, RiskLevel } from '../engine/types.ts';

export interface ImportanceSubject {
  reliabilityTier?: string;
  reliabilityScore?: number;
  totalScore: number;
  riskLevel?: RiskLevel;
  ignition?: { stage?: string };
  earlyDetection?: { classification?: string };
}

export interface ImportanceMeta {
  tier: SetupGlowTier;
  labelAr: string;
  labelEn: string;
  textColorClass: string;
}

export function getImportanceMeta(item: ImportanceSubject): ImportanceMeta {
  const tier = getSetupGlowTier(item);
  if (tier === 'elite') {
    return {
      tier,
      labelAr: 'أهمية عالية',
      labelEn: 'High Priority',
      textColorClass: 'text-[#10B981]',
    };
  }
  if (tier === 'verified') {
    return {
      tier,
      labelAr: 'أهمية متوسطة',
      labelEn: 'Medium Priority',
      textColorClass: 'text-[#3B82F6]',
    };
  }
  return {
    tier,
    labelAr: 'أهمية عادية',
    labelEn: 'Standard',
    textColorClass: 'text-slate-400',
  };
}

interface SetupImportanceIconProps {
  item: ImportanceSubject;
  lang: Language;
  size?: 'xs' | 'sm' | 'md';
  showLabel?: boolean;
}

export const SetupImportanceIcon: React.FC<SetupImportanceIconProps> = ({
  item,
  lang,
  size = 'sm',
  showLabel = false,
}) => {
  const meta = getImportanceMeta(item);
  const label = lang === 'ar' ? meta.labelAr : meta.labelEn;
  const iconSize =
    size === 'xs' ? 'w-3.5 h-3.5' : size === 'md' ? 'w-5 h-5' : 'w-4 h-4';

  const Icon =
    meta.tier === 'elite'
      ? ShieldCheck
      : meta.tier === 'verified'
        ? CheckCircle2
        : Circle;

  return (
    <span
      className={`inline-flex items-center gap-1 shrink-0 ${meta.textColorClass}`}
      title={label}
      aria-label={label}
    >
      <Icon className={`${iconSize} shrink-0`} strokeWidth={meta.tier === 'none' ? 1.75 : 2.25} />
      {showLabel && (
        <span className="text-[11px] font-semibold whitespace-nowrap">{label}</span>
      )}
    </span>
  );
};

export const ImportanceLegend: React.FC<{ lang: Language }> = ({ lang }) => {
  const isAr = lang === 'ar';
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
      <span className="inline-flex items-center gap-1.5 text-[#10B981] font-medium">
        <ShieldCheck className="w-3.5 h-3.5 shrink-0" strokeWidth={2.25} />
        <span>{isAr ? 'أهمية عالية (مضمونة النخبة)' : 'High Importance (Elite)'}</span>
      </span>
      <span className="inline-flex items-center gap-1.5 text-[#3B82F6] font-medium">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" strokeWidth={2.25} />
        <span>{isAr ? 'أهمية متوسطة (موثوقة)' : 'Medium Importance (Verified)'}</span>
      </span>
      <span className="inline-flex items-center gap-1.5 text-slate-400">
        <Circle className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
        <span>{isAr ? 'أهمية عادية (متابعة)' : 'Standard Watch'}</span>
      </span>
    </div>
  );
};
