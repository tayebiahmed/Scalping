import React from 'react';
import type { Language, SignalLadderPhase } from '../engine/types.ts';

interface SignalLadderBarProps {
  progressPct: number;
  phase?: SignalLadderPhase;
  labelAr?: string;
  labelEn?: string;
  lang: Language;
  compact?: boolean;
}

export const SignalLadderBar: React.FC<SignalLadderBarProps> = ({
  progressPct,
  phase = 'waiting_pullback',
  labelAr,
  labelEn,
  lang,
  compact = false,
}) => {
  const isAr = lang === 'ar';
  const clamped = Math.max(0, Math.min(100, progressPct));

  const statusColor =
    phase === 'invalidated_sl'
      ? 'text-[#EF4444]'
      : phase === 'tp1_hit' || phase === 'tp2_hit' || phase === 'tp3_hit'
        ? 'text-[#10B981]'
        : phase === 'in_entry_zone'
          ? 'text-[#F0B90B]'
          : phase === 'running_above_entry'
            ? 'text-[#3B82F6]'
            : 'text-slate-300';

  const markerBg =
    phase === 'invalidated_sl'
      ? 'bg-[#EF4444]'
      : phase === 'tp1_hit' || phase === 'tp2_hit' || phase === 'tp3_hit'
        ? 'bg-[#10B981]'
        : phase === 'in_entry_zone'
          ? 'bg-[#F0B90B]'
          : 'bg-[#3B82F6]';

  const statusText = isAr
    ? labelAr || 'بانتظار نقطة الدخول'
    : labelEn || 'Waiting Entry Zone';

  return (
    <div className="space-y-1.5" dir="ltr">
      <div className="flex items-center justify-between text-[10px]">
        <span className={`font-semibold ${statusColor}`} dir={isAr ? 'rtl' : 'ltr'}>
          {statusText}
        </span>
        {!compact && (
          <span className="font-mono tabular-nums text-slate-500">
            SL 0% · Entry 25% · TP3 100%
          </span>
        )}
      </div>

      {/* Horizontal SL -> Entry -> TP1 -> TP2 -> TP3 precision track */}
      <div className="relative h-2 bg-[#060A13] rounded-sm overflow-visible border border-[#172236]">
        {/* SL to Entry warning zone */}
        <div
          className="absolute inset-y-0 left-0 bg-[#EF4444]/20"
          style={{ width: '25%' }}
        />
        {/* Entry to current live progress */}
        {clamped > 25 && (
          <div
            className="absolute inset-y-0 bg-gradient-to-r from-[#F0B90B]/60 to-[#10B981]/80 transition-all duration-300"
            style={{ left: '25%', width: `${Math.max(0, clamped - 25)}%` }}
          />
        )}

        {/* Milestone ticks */}
        <span className="absolute top-0 bottom-0 left-[25%] w-px bg-[#F0B90B]/80" />
        <span className="absolute top-0 bottom-0 left-[50%] w-px bg-[#10B981]/60" />
        <span className="absolute top-0 bottom-0 left-[75%] w-px bg-[#10B981]/60" />

        {/* Live Price Cursor */}
        <span
          className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rotate-45 border border-[#060A13] transition-all duration-300 ${markerBg}`}
          style={{ left: `${clamped}%` }}
        />
      </div>

      <div className="flex items-center justify-between text-[9px] font-mono tabular-nums text-slate-500">
        <span className="text-[#EF4444]">SL</span>
        <span className="text-[#F0B90B]">ENTRY</span>
        <span className="text-[#10B981]">TP1</span>
        <span className="text-[#10B981]">TP2</span>
        <span className="text-[#06B6D4]">TP3</span>
      </div>
    </div>
  );
};
