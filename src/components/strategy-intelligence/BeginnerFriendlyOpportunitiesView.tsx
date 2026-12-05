import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Award,
  CheckCircle2,
  Clock,
  Compass,
  Copy,
  ExternalLink,
  Flame,
  HelpCircle,
  Info,
  Layers,
  Lock,
  Percent,
  Play,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  Zap,
} from 'lucide-react';
import type {
  CenterSnapshotDto,
  ValidatedCandidateDto,
} from '../../engine/strategyIntelligenceTypes.ts';
import type { Language } from '../../i18n.ts';
import { formatDateTime, formatPct, formatPrice } from '../../utils/format.ts';

function fmtNum(n: number | null | undefined, _decimals?: number): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  return formatPrice(n);
}

function fmtPct(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  return `${Math.abs(n).toFixed(2)}%`;
}

interface BeginnerFriendlyOpportunitiesViewProps {
  snapshot: CenterSnapshotDto;
  lang: Language;
  onRefresh: () => void;
  refreshing: boolean;
  onOpenAdvancedMode?: () => void;
}

type QuickFilter = 'READY_NOW' | 'WAITING' | 'TIER_A' | 'ALL';

export const BeginnerFriendlyOpportunitiesView: React.FC<
  BeginnerFriendlyOpportunitiesViewProps
> = ({ snapshot, lang, onRefresh, refreshing, onOpenAdvancedMode }) => {
  const isAr = lang === 'ar';
  const [filter, setFilter] = useState<QuickFilter>('READY_NOW');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedSymbol, setCopiedSymbol] = useState<string | null>(null);
  const [expandedDetailsId, setExpandedDetailsId] = useState<string | null>(null);

  // Filter candidates suitable for beginners (exclude REJECT by default unless ALL is selected)
  const validCandidates = useMemo(() => {
    return snapshot.candidates.filter((c) => {
      if (filter === 'ALL') return true;
      return c.tier !== 'REJECT' && c.spotEligibility === 'eligible';
    });
  }, [snapshot.candidates, filter]);

  // Sort: Best candidates first (Tier A first, then confirmed, then highest reliability/score)
  const sortedCandidates = useMemo(() => {
    const list = [...validCandidates];
    return list.sort((a, b) => {
      // Tier A first
      const tierRank = { A: 4, B: 3, C: 2, REJECT: 1 };
      const trDiff = tierRank[b.tier] - tierRank[a.tier];
      if (trDiff !== 0) return trDiff;

      // Ready at market entries first
      const aReady = a.levelsAudit.entryRelationToPrice === 'at_market' || a.originalConfirmed;
      const bReady = b.levelsAudit.entryRelationToPrice === 'at_market' || b.originalConfirmed;
      if (aReady && !bReady) return -1;
      if (!aReady && bReady) return 1;

      // Score
      return (b.originalScore || 0) - (a.originalScore || 0);
    });
  }, [validCandidates]);

  // Filter by active quick filter & search
  const filteredList = useMemo(() => {
    return sortedCandidates.filter((c) => {
      // Search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matches =
          c.symbol.toLowerCase().includes(q) || c.baseAsset.toLowerCase().includes(q);
        if (!matches) return false;
      }

      if (filter === 'READY_NOW') {
        return (
          (c.levelsAudit.entryRelationToPrice === 'at_market' || c.originalConfirmed) &&
          c.lifecycleStage !== 'expired_signal' &&
          c.lifecycleStage !== 'failed_breakout'
        );
      }

      if (filter === 'WAITING') {
        return (
          c.levelsAudit.entryRelationToPrice === 'conditional_breakout_above' ||
          c.levelsAudit.entryRelationToPrice === 'pullback_limit_below' ||
          c.lifecycleStage === 'near_breakout' ||
          c.lifecycleStage === 'accumulation_compression'
        );
      }

      if (filter === 'TIER_A') {
        return c.tier === 'A';
      }

      return true;
    });
  }, [sortedCandidates, filter, searchQuery]);

  // Best single opportunity (Hero Spotlight)
  const topHeroCandidate = useMemo(() => {
    if (sortedCandidates.length === 0) return null;
    // Find first Tier A ready now, or the highest ranked valid candidate
    return (
      sortedCandidates.find(
        (c) =>
          c.tier === 'A' &&
          (c.levelsAudit.entryRelationToPrice === 'at_market' || c.originalConfirmed)
      ) || sortedCandidates[0]
    );
  }, [sortedCandidates]);

  const handleCopyLevels = (c: ValidatedCandidateDto) => {
    const text = isAr
      ? `صفقة ${c.symbol}:\n- الدخول: $${c.sourceLevels.entryPrice || c.price}\n- الهدف 1: $${c.sourceLevels.tp1}\n- الهدف 2: $${c.sourceLevels.tp2 || '-'}\n- وقف الخسارة: $${c.sourceLevels.stopLoss}`
      : `Trade Setup ${c.symbol}:\n- Entry: $${c.sourceLevels.entryPrice || c.price}\n- TP1: $${c.sourceLevels.tp1}\n- TP2: $${c.sourceLevels.tp2 || '-'}\n- SL: $${c.sourceLevels.stopLoss}`;

    navigator.clipboard?.writeText(text);
    setCopiedSymbol(c.symbol);
    setTimeout(() => setCopiedSymbol(null), 2500);
  };

  return (
    <div className="space-y-6 text-[#E2E8F0]">
      {/* Beginner Welcome & Quick Advice Banner */}
      <div className="rounded-2xl border border-[#1B2A4A] bg-gradient-to-br from-[#0B1528] via-[#0D1B33] to-[#0A1326] p-4 sm:p-6 shadow-[0_12px_36px_rgba(0,0,0,0.5)]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded-full bg-[#0F9D78]/20 border border-[#0F9D78]/40 text-[#38D6C5] text-xs font-bold flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#38D6C5]" />
                <span>{isAr ? 'دليل الصفقات السهل للمبتدئين' : 'Beginner Friendly Trade Hub'}</span>
              </span>

              <span className="px-2.5 py-0.5 rounded-full bg-[#F0B90B]/15 border border-[#F0B90B]/30 text-[#F0B90B] text-xs font-semibold">
                {isAr
                  ? `متوفر ${sortedCandidates.length} فرصة مفحوصة`
                  : `${sortedCandidates.length} Audited Opportunities`}
              </span>
            </div>

            <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
              {isAr ? 'أين تدخل الآن؟ وما هي أفضل صفقة؟' : 'Where to enter now? What is the best trade?'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-3xl leading-relaxed">
              {isAr
                ? 'تم فحص جميع العملات حسابياً عبر محركات الذكاء الاصطناعي لاختيار أقوى الفرص الصاعدة مع تحديد سعر الدخول، الهدف، ووقف الخسارة بدقة دون تعقيدات فنية.'
                : 'All pairs have been algorithmically scanned and audited to highlight the strongest momentum setups with exact entry, target, and stop loss.'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#233558] bg-[#0E1A33] hover:bg-[#162547] text-xs font-bold text-white transition-all shadow-sm"
            >
              <RotateCcw className={`w-3.5 h-3.5 text-[#38D6C5] ${refreshing ? 'animate-spin' : ''}`} />
              <span>{isAr ? 'تحديث الفرص الآن' : 'Refresh Opportunities'}</span>
            </button>

            {onOpenAdvancedMode && (
              <button
                type="button"
                onClick={onOpenAdvancedMode}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#263756] bg-[#0A1222] hover:bg-[#121E36] text-xs font-medium text-slate-300 hover:text-white transition-all"
                title={isAr ? 'عرض التحليل الفني والكمي الكامل' : 'Open Full Advanced Quant Mode'}
              >
                <Layers className="w-3.5 h-3.5 text-[#F0B90B]" />
                <span className="hidden sm:inline">
                  {isAr ? 'الوضع الكمي المتقدم (9 أقسام)' : 'Advanced Quant Hub'}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* 3 Simple Golden Rules for Beginners */}
        <div className="mt-5 pt-4 border-t border-[#182744] grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[#08101E]/60 border border-[#16233B]">
            <span className="w-5 h-5 rounded-full bg-[#0F9D78]/20 text-[#38D6C5] font-black flex items-center justify-center shrink-0 text-[11px]">
              1
            </span>
            <div>
              <div className="font-bold text-white mb-0.5">
                {isAr ? 'اختر صفقة تحمل شارة "ادخل الآن"' : 'Choose a "Ready to Enter" Trade'}
              </div>
              <div className="text-[11px] text-slate-400">
                {isAr
                  ? 'هذه العملات أكدت إغلاقها فوق الدعم وبدأت موجة الصعود فعلياً.'
                  : 'Candles closed above resistance with active upward momentum.'}
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[#08101E]/60 border border-[#16233B]">
            <span className="w-5 h-5 rounded-full bg-[#F0B90B]/20 text-[#F0B90B] font-black flex items-center justify-center shrink-0 text-[11px]">
              2
            </span>
            <div>
              <div className="font-bold text-white mb-0.5">
                {isAr ? 'لا تخاطر بأكثر من 2% من رأس مالك' : 'Risk Only 1% - 2% of Capital'}
              </div>
              <div className="text-[11px] text-slate-400">
                {isAr
                  ? 'قسم محفظتك على 4 أو 5 صفقات ولا تضع كل أموالك في عملة واحدة.'
                  : 'Split portfolio across multiple trades, never all-in on one coin.'}
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[#08101E]/60 border border-[#16233B]">
            <span className="w-5 h-5 rounded-full bg-[#38BDF8]/20 text-[#38BDF8] font-black flex items-center justify-center shrink-0 text-[11px]">
              3
            </span>
            <div>
              <div className="font-bold text-white mb-0.5">
                {isAr ? 'ضع الهدف ووقف الخسارة فوراً' : 'Set TP & Stop Loss Immediately'}
              </div>
              <div className="text-[11px] text-slate-400">
                {isAr
                  ? 'اخرج بنصف الربح عند الهدف 1، والتزم بوقف الخسارة لحماية رأس مالك.'
                  : 'Take 50% profit at TP1 and move stop loss to break-even.'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* HERO SPOTLIGHT: Best Current Opportunity (#1 Ranked) */}
      {topHeroCandidate && (
        <div className="rounded-2xl border-2 border-[#0F9D78]/70 bg-gradient-to-r from-[#071321] via-[#0C1C33] to-[#081423] p-5 sm:p-6 shadow-[0_0_35px_rgba(15,157,120,0.22)] relative overflow-hidden">
          {/* Background Ambient Glow */}
          <div className="absolute top-0 right-0 w-80 h-80 bg-[#0F9D78]/10 rounded-full blur-3xl pointer-events-none" />

          <div className="relative z-10 space-y-4">
            {/* Spotlight Top Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="px-3 py-1 rounded-lg bg-[#0F9D78] text-[#04100D] text-xs font-black tracking-wide uppercase flex items-center gap-1.5 shadow-md">
                  <Award className="w-4 h-4" />
                  <span>{isAr ? '⭐ أفضل فرصة حالية موصى بها' : '⭐ Best Current Setup #1'}</span>
                </span>

                <span className="px-2.5 py-0.5 rounded-md border border-emerald-500/40 bg-emerald-500/10 text-emerald-400 text-xs font-bold font-mono">
                  {topHeroCandidate.tier === 'A'
                    ? isAr
                      ? 'جودة عالية (فئة A)'
                      : 'Tier A High Quality'
                    : topHeroCandidate.tier}
                </span>

                <span className="text-xs text-slate-400 font-mono">
                  {topHeroCandidate.timeframe} {isAr ? 'فريم' : 'TF'}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopyLevels(topHeroCandidate)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#233558] bg-[#0B1527] hover:bg-[#121F38] text-xs font-medium text-slate-300 hover:text-white transition-colors"
                >
                  <Copy className="w-3.5 h-3.5 text-[#38D6C5]" />
                  <span>
                    {copiedSymbol === topHeroCandidate.symbol
                      ? isAr
                        ? 'تم نسخ الأهداف!'
                        : 'Levels Copied!'
                      : isAr
                      ? 'نسخ مستويات الصفقة'
                      : 'Copy Setup Levels'}
                  </span>
                </button>

                <a
                  href={topHeroCandidate.binanceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#F0B90B] hover:bg-[#e2ad09] text-[#060A13] text-xs font-bold transition-colors shadow-sm"
                >
                  <span>{isAr ? 'تداول على Binance' : 'Trade on Binance'}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            {/* Spotlight Coin & Decision Info */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
              {/* Left Column: Coin Name & Large Live Price */}
              <div className="lg:col-span-4 space-y-1">
                <div className="flex items-baseline gap-2.5">
                  <span className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                    {topHeroCandidate.symbol}
                  </span>
                  <span
                    className={`text-sm font-bold font-mono ${
                      (topHeroCandidate.priceChange24hPct || 0) >= 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {(topHeroCandidate.priceChange24hPct || 0) >= 0 ? '+' : ''}
                    {fmtPct(topHeroCandidate.priceChange24hPct)} (24h)
                  </span>
                </div>

                <div className="text-xl sm:text-2xl font-mono font-bold text-[#F0B90B]">
                  ${fmtNum(topHeroCandidate.price, 4)}
                </div>

                {/* Entry Recommendation in Large Unambiguous Text */}
                <div className="pt-2">
                  {topHeroCandidate.levelsAudit.entryRelationToPrice === 'at_market' ||
                  topHeroCandidate.originalConfirmed ? (
                    <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 font-extrabold text-xs sm:text-sm">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
                      <span>
                        {isAr
                          ? `🟢 ادخل الآن بالسعر الحالي ($${fmtNum(
                              topHeroCandidate.sourceLevels.entryPrice || topHeroCandidate.price,
                              4
                            )})`
                          : `🟢 Enter Now at Market ($${fmtNum(
                              topHeroCandidate.sourceLevels.entryPrice || topHeroCandidate.price,
                              4
                            )})`}
                      </span>
                    </div>
                  ) : topHeroCandidate.levelsAudit.entryRelationToPrice ===
                    'conditional_breakout_above' ? (
                    <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-500/20 border border-amber-500/50 text-amber-300 font-extrabold text-xs sm:text-sm">
                      <Clock className="w-4 h-4 text-amber-400" />
                      <span>
                        {isAr
                          ? `⏳ انتظر وصول السعر إلى $${fmtNum(
                              topHeroCandidate.sourceLevels.entryPrice,
                              4
                            )} لتأكيد الشراء`
                          : `⏳ Wait for price to reach $${fmtNum(
                              topHeroCandidate.sourceLevels.entryPrice,
                              4
                            )} to confirm`}
                      </span>
                    </div>
                  ) : (
                    <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-sky-500/20 border border-sky-500/50 text-sky-300 font-extrabold text-xs sm:text-sm">
                      <Clock className="w-4 h-4 text-sky-400" />
                      <span>
                        {isAr
                          ? `⏳ أمر معلق عند التراجع إلى $${fmtNum(
                              topHeroCandidate.sourceLevels.entryPrice,
                              4
                            )}`
                          : `⏳ Limit order on pullback at $${fmtNum(
                              topHeroCandidate.sourceLevels.entryPrice,
                              4
                            )}`}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Right Column: 3 Clean Targets Ladder */}
              <div className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                {/* Entry Price Box */}
                <div className="p-3 rounded-xl bg-[#091222] border border-[#1E2E4E] space-y-0.5">
                  <div className="text-[11px] text-slate-400 font-medium">
                    {isAr ? 'سعر الدخول الموصى به' : 'Entry Price'}
                  </div>
                  <div className="text-base font-black font-mono text-white">
                    ${fmtNum(topHeroCandidate.sourceLevels.entryPrice || topHeroCandidate.price, 4)}
                  </div>
                  <div className="text-[10px] text-emerald-400 font-medium">
                    {isAr ? 'نقطة الانطلاق' : 'Trigger'}
                  </div>
                </div>

                {/* Target 1 Box (Most Important) */}
                <div className="p-3 rounded-xl bg-gradient-to-b from-[#0F9D78]/25 to-[#0A1926] border border-[#0F9D78]/60 space-y-0.5 shadow-sm">
                  <div className="text-[11px] text-emerald-300 font-bold flex items-center justify-center gap-1">
                    <Target className="w-3 h-3" />
                    <span>{isAr ? 'الهدف الأول (TP1)' : 'Target 1 (TP1)'}</span>
                  </div>
                  <div className="text-base font-black font-mono text-emerald-300">
                    ${fmtNum(topHeroCandidate.sourceLevels.tp1, 4)}
                  </div>
                  <div className="text-[10px] text-emerald-400 font-bold">
                    +{fmtPct(topHeroCandidate.levelsAudit.computedRewardTp1Pct)} {isAr ? 'ربح' : 'profit'}
                  </div>
                </div>

                {/* Target 2 Box */}
                <div className="p-3 rounded-xl bg-[#091222] border border-[#1E2E4E] space-y-0.5">
                  <div className="text-[11px] text-slate-400 font-medium">
                    {isAr ? 'الهدف الثاني (TP2)' : 'Target 2 (TP2)'}
                  </div>
                  <div className="text-base font-black font-mono text-slate-200">
                    {topHeroCandidate.sourceLevels.tp2
                      ? `$${fmtNum(topHeroCandidate.sourceLevels.tp2, 4)}`
                      : '—'}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {topHeroCandidate.sourceLevels.tp2 ? (isAr ? 'امتداد الموجة' : 'Extended') : '—'}
                  </div>
                </div>

                {/* Stop Loss Box (Safety) */}
                <div className="p-3 rounded-xl bg-gradient-to-b from-rose-950/30 to-[#0A1222] border border-rose-500/40 space-y-0.5">
                  <div className="text-[11px] text-rose-300 font-bold flex items-center justify-center gap-1">
                    <ShieldAlert className="w-3 h-3 text-rose-400" />
                    <span>{isAr ? 'وقف الخسارة (SL)' : 'Stop Loss (SL)'}</span>
                  </div>
                  <div className="text-base font-black font-mono text-rose-300">
                    ${fmtNum(topHeroCandidate.sourceLevels.stopLoss, 4)}
                  </div>
                  <div className="text-[10px] text-rose-400 font-bold">
                    -{fmtPct(topHeroCandidate.levelsAudit.computedRiskPct)} {isAr ? 'حماية' : 'max risk'}
                  </div>
                </div>
              </div>
            </div>

            {/* Beginner Explanation Accordion */}
            <div className="mt-3 p-3.5 rounded-xl bg-[#060D1A]/90 border border-[#16233B] flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-slate-300">
                <Info className="w-4 h-4 text-[#38D6C5] shrink-0" />
                <span>
                  {isAr ? (
                    <>
                      <strong className="text-white">لماذا هذه العملة؟</strong>{' '}
                      {topHeroCandidate.originalClassificationAr || 'زخم فني صاعد وتوافق مؤشرات'}{' '}
                      — نسبة العائد للمخاطرة ممتازة (
                      <span className="text-emerald-400 font-bold font-mono">
                        {topHeroCandidate.sourceLevels.riskRewardRatio?.toFixed(2) || '2.00'}:1
                      </span>
                      ) وننصح بإغلاق 50% من الصفقة عند الهدف الأول.
                    </>
                  ) : (
                    <>
                      <strong className="text-white">Why this coin?</strong> Strong bullish alignment
                      with favorable R:R ratio (
                      <span className="text-emerald-400 font-bold font-mono">
                        {topHeroCandidate.sourceLevels.riskRewardRatio?.toFixed(2) || '2.00'}:1
                      </span>
                      ). Recommended to take 50% profit at TP1.
                    </>
                  )}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[11px] text-slate-400 font-mono">
                  {isAr ? 'المحرك:' : 'Engine:'} {topHeroCandidate.primaryEngineNameAr}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Simplified Filters Bar & Search */}
      <div className="rounded-xl border border-[#18263E] bg-[#090F1E] p-3 flex flex-col sm:flex-row items-center justify-between gap-3">
        {/* Quick Filter Buttons (Large, Clear Pills) */}
        <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0">
          <button
            type="button"
            onClick={() => setFilter('READY_NOW')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 ${
              filter === 'READY_NOW'
                ? 'bg-[#0F9D78] text-[#04100D] shadow-sm'
                : 'bg-[#0E172A] border border-[#1E2E4A] text-slate-300 hover:text-white'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>{isAr ? '🟢 صفقات جاهزة للدخول فوراً' : '🟢 Ready to Enter Now'}</span>
          </button>

          <button
            type="button"
            onClick={() => setFilter('WAITING')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 ${
              filter === 'WAITING'
                ? 'bg-[#F0B90B] text-[#060A13] shadow-sm'
                : 'bg-[#0E172A] border border-[#1E2E4A] text-slate-300 hover:text-white'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>{isAr ? '⏳ صفقات قيد الانتظار (تأكيد وشيك)' : '⏳ Near Breakout / Pending'}</span>
          </button>

          <button
            type="button"
            onClick={() => setFilter('TIER_A')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 ${
              filter === 'TIER_A'
                ? 'bg-[#38BDF8] text-[#04101A] shadow-sm'
                : 'bg-[#0E172A] border border-[#1E2E4A] text-slate-300 hover:text-white'
            }`}
          >
            <Award className="w-3.5 h-3.5" />
            <span>{isAr ? '⭐ الأعلى جودة (فئة A فقط)' : '⭐ Tier A Top Quality'}</span>
          </button>

          <button
            type="button"
            onClick={() => setFilter('ALL')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
              filter === 'ALL'
                ? 'bg-[#1E293B] text-white border border-[#334155]'
                : 'bg-[#0E172A] border border-[#1E2E4A] text-slate-400 hover:text-white'
            }`}
          >
            <span>{isAr ? 'عرض الكل' : 'Show All'}</span>
          </button>
        </div>

        {/* Quick Search Input */}
        <div className="relative w-full sm:w-56 shrink-0">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={isAr ? 'ابحث عن عملة (مثال: SOL)' : 'Search pair (e.g. BTC)...'}
            className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[#1E2E4A] bg-[#060B16] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#0F9D78]"
          />
        </div>
      </div>

      {/* Visual Cards Grid for Candidates */}
      {filteredList.length === 0 ? (
        <div className="rounded-2xl border border-[#18263E] bg-[#090F1E] p-10 text-center space-y-3">
          <HelpCircle className="w-10 h-10 text-slate-500 mx-auto" />
          <h3 className="text-base font-bold text-white">
            {isAr ? 'لا توجد صفقات تطابق هذا التصنيف حالياً' : 'No trades matching this filter'}
          </h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            {isAr
              ? 'جرّب التبديل إلى "عرض الكل" أو "صفقات قيد الانتظار" لرؤية العملات التي تقترب من نقطة الدخول.'
              : 'Try selecting "Show All" or "Near Breakout / Pending" to view upcoming setups.'}
          </p>
          <button
            type="button"
            onClick={() => {
              setFilter('ALL');
              setSearchQuery('');
            }}
            className="px-4 py-2 rounded-xl bg-[#0F9D78] text-[#04100D] text-xs font-bold"
          >
            {isAr ? 'إظهار جميع الفرص المتاحة' : 'Show All Available Trades'}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredList.map((c, index) => {
            const isHero = topHeroCandidate?.symbol === c.symbol;
            const isReady =
              c.levelsAudit.entryRelationToPrice === 'at_market' || c.originalConfirmed;
            const isExpanded = expandedDetailsId === c.symbol;

            return (
              <div
                key={c.symbol}
                className={`rounded-2xl border transition-all duration-200 relative flex flex-col justify-between overflow-hidden ${
                  c.tier === 'A'
                    ? 'border-[#0F9D78]/50 bg-gradient-to-b from-[#0A1628] to-[#07101E] shadow-[0_4px_20px_rgba(15,157,120,0.1)] hover:border-[#0F9D78]'
                    : 'border-[#18263E] bg-[#090F1E] hover:border-[#223658]'
                }`}
              >
                {/* Card Header */}
                <div className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-lg font-black text-white">{c.symbol}</span>
                        {isHero && (
                          <span className="px-1.5 py-0.5 rounded bg-[#0F9D78] text-[#04100D] text-[10px] font-black uppercase">
                            #1 BEST
                          </span>
                        )}
                        <span
                          className={`text-[11px] font-bold font-mono ${
                            (c.priceChange24hPct || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {(c.priceChange24hPct || 0) >= 0 ? '+' : ''}
                          {fmtPct(c.priceChange24hPct)}
                        </span>
                      </div>
                      <div className="text-base font-mono font-bold text-[#F0B90B]">
                        ${fmtNum(c.price, 4)}
                      </div>
                    </div>

                    {/* Tier Badge */}
                    <div className="text-right space-y-1">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[11px] font-extrabold uppercase ${
                          c.tier === 'A'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            : c.tier === 'B'
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                            : 'bg-slate-800 text-slate-300 border border-slate-700'
                        }`}
                      >
                        {isAr ? `فئة ${c.tier}` : `Tier ${c.tier}`}
                      </span>
                      <div className="text-[10px] text-slate-400 font-mono">
                        {c.timeframe} {isAr ? 'فريم' : 'TF'}
                      </div>
                    </div>
                  </div>

                  {/* Timing & Entry Status Banner */}
                  <div>
                    {isReady ? (
                      <div className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center justify-between">
                        <span className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                          <span>{isAr ? 'جاهزة للدخول الآن' : 'Ready to Enter Now'}</span>
                        </span>
                        <span className="font-mono text-[11px]">
                          ${fmtNum(c.sourceLevels.entryPrice || c.price, 4)}
                        </span>
                      </div>
                    ) : c.levelsAudit.entryRelationToPrice === 'conditional_breakout_above' ? (
                      <div className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-semibold flex items-center justify-between">
                        <span className="flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5" />
                          <span>{isAr ? 'انتظر اختراق المستوى' : 'Wait for Breakout'}</span>
                        </span>
                        <span className="font-mono text-[11px]">
                          ${fmtNum(c.sourceLevels.entryPrice, 4)}
                        </span>
                      </div>
                    ) : (
                      <div className="px-2.5 py-1.5 rounded-lg bg-sky-500/15 border border-sky-500/40 text-sky-300 text-xs font-semibold flex items-center justify-between">
                        <span className="flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5" />
                          <span>{isAr ? 'انتظر التصحيح للدخول' : 'Pullback Buy'}</span>
                        </span>
                        <span className="font-mono text-[11px]">
                          ${fmtNum(c.sourceLevels.entryPrice, 4)}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Clean 3 Levels Mini-Grid */}
                  <div className="grid grid-cols-3 gap-2 pt-1 text-center text-xs">
                    <div className="p-2 rounded-lg bg-[#070D18] border border-[#16233B]">
                      <div className="text-[10px] text-slate-400 mb-0.5">
                        {isAr ? 'الدخول' : 'Entry'}
                      </div>
                      <div className="font-mono font-bold text-white text-[11px]">
                        ${fmtNum(c.sourceLevels.entryPrice || c.price, 4)}
                      </div>
                    </div>

                    <div className="p-2 rounded-lg bg-[#0F9D78]/15 border border-[#0F9D78]/35">
                      <div className="text-[10px] text-emerald-300 font-bold mb-0.5">
                        {isAr ? 'الهدف 1' : 'TP1'}
                      </div>
                      <div className="font-mono font-bold text-emerald-300 text-[11px]">
                        ${fmtNum(c.sourceLevels.tp1, 4)}
                      </div>
                      <div className="text-[9px] text-emerald-400 font-bold">
                        +{fmtPct(c.levelsAudit.computedRewardTp1Pct)}
                      </div>
                    </div>

                    <div className="p-2 rounded-lg bg-rose-950/20 border border-rose-500/30">
                      <div className="text-[10px] text-rose-300 font-bold mb-0.5">
                        {isAr ? 'الوقف' : 'Stop Loss'}
                      </div>
                      <div className="font-mono font-bold text-rose-300 text-[11px]">
                        ${fmtNum(c.sourceLevels.stopLoss, 4)}
                      </div>
                      <div className="text-[9px] text-rose-400 font-bold">
                        -{fmtPct(c.levelsAudit.computedRiskPct)}
                      </div>
                    </div>
                  </div>

                  {/* Expandable Beginner Explanation */}
                  {isExpanded && (
                    <div className="mt-2 p-3 rounded-xl bg-[#060B14] border border-[#1A2840] space-y-2 text-xs">
                      <div>
                        <div className="font-bold text-white mb-0.5">
                          {isAr ? '💡 لماذا اختار النظام هذه العملة؟' : '💡 Why this setup?'}
                        </div>
                        <div className="text-slate-300 text-[11px] leading-relaxed">
                          {c.originalClassificationAr || 'توافق فني إيجابي ومؤشرات زخم قوية.'}
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[11px] pt-1 border-t border-[#142033]">
                        <span className="text-slate-400">{isAr ? 'العائد للمخاطرة:' : 'R:R:'}</span>
                        <span className="font-bold text-emerald-400 font-mono">
                          {c.sourceLevels.riskRewardRatio?.toFixed(2) || '2.0'}:1
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-400">{isAr ? 'المحرك الأصلي:' : 'Engine:'}</span>
                        <span className="text-slate-300 font-medium">
                          {c.primaryEngineNameAr}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Card Footer Actions */}
                <div className="p-3 bg-[#060D1A] border-t border-[#142033] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedDetailsId(isExpanded ? null : c.symbol)
                    }
                    className="text-[11px] text-slate-300 hover:text-white font-medium underline underline-offset-4"
                  >
                    {isExpanded
                      ? isAr
                        ? 'إخفاء التفاصيل'
                        : 'Hide Details'
                      : isAr
                      ? 'شرح الصفقة للمبتدئ'
                      : 'Beginner Advice'}
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleCopyLevels(c)}
                      className="p-1.5 rounded-lg border border-[#1E2E4A] bg-[#0A1222] hover:bg-[#121F38] text-slate-300 hover:text-white text-xs transition-colors"
                      title={isAr ? 'نسخ المستويات' : 'Copy Levels'}
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>

                    <a
                      href={c.binanceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0F9D78] hover:bg-[#0da271] text-[#04100D] text-xs font-bold transition-colors"
                    >
                      <span>{isAr ? 'دخول Binance' : 'Open'}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
