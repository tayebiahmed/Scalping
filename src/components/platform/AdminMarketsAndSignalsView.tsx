import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, CheckCircle2, Eye, EyeOff, Plus, RefreshCw, Send } from 'lucide-react';
import { platformApi } from '../../engine/platformClient.ts';
import type {
  MemberGroup,
  PlatformMarket,
  PlatformSignal,
  SignalEventRecord,
  SignalLifecycleStatus,
  SignalOutcomeRecord,
} from '../../engine/platformTypes.ts';
import type { Language } from '../../i18n.ts';
import { formatCompactUsd, formatDateTime, formatPrice } from '../../utils/format.ts';

interface AdminMarketsAndSignalsViewProps {
  lang: Language;
  initialTab?: 'markets' | 'signals';
  readOnly?: boolean;
}

export const AdminMarketsAndSignalsView: React.FC<AdminMarketsAndSignalsViewProps> = ({
  lang,
  initialTab = 'signals',
  readOnly = false,
}) => {
  const isAr = lang === 'ar';
  const [tab, setTab] = useState<'markets' | 'signals'>(initialTab);
  const [markets, setMarkets] = useState<PlatformMarket[]>([]);
  const [signals, setSignals] = useState<PlatformSignal[]>([]);
  const [groups, setGroups] = useState<MemberGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  // Markets controls
  const [marketSearch, setMarketSearch] = useState('');
  const [newSymbol, setNewSymbol] = useState('');

  // Signals controls
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [sigSearch, setSigSearch] = useState('');
  const [selectedDetail, setSelectedDetail] = useState<{
    signal: PlatformSignal;
    events: SignalEventRecord[];
    outcome: SignalOutcomeRecord | null;
  } | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editFullDetails, setEditFullDetails] = useState(true);
  const [editStatus, setEditStatus] = useState<SignalLifecycleStatus>('published');
  const [editGroupIds, setEditGroupIds] = useState<string[]>([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [mktRes, sigRes, usrRes] = await Promise.all([
      platformApi.listMarkets(),
      platformApi.listAdminSignals({ isDemo: false }),
      platformApi.listUsers(),
    ]);
    if (!mktRes.ok || !sigRes.ok) {
      setError(mktRes.error || sigRes.error || 'Failed to load data');
      setLoading(false);
      return;
    }
    setMarkets(mktRes.data?.markets || []);
    setSignals(sigRes.data?.signals || []);
    setGroups(usrRes.data?.groups || []);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAddMarket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    setError(null);
    const sym = newSymbol.trim().toUpperCase();
    if (!sym) return;
    const res = await platformApi.upsertMarket({ symbol: sym });
    if (!res.ok) {
      setError(res.error || 'Invalid USDT symbol');
      return;
    }
    setNewSymbol('');
    setFeedback(isAr ? `تمت إضافة الزوج ${sym}` : `Added market ${sym}`);
    await loadData();
  };

  const toggleMarketProp = async (
    m: PlatformMarket,
    field: 'isEnabled' | 'isVisibleToMembers'
  ) => {
    if (readOnly) return;
    const res = await platformApi.updateMarket(m.id, { [field]: !m[field] });
    if (!res.ok) {
      setError(res.error || 'Failed to update market');
      return;
    }
    await loadData();
  };

  const handlePublish = async (s: PlatformSignal) => {
    if (readOnly) return;
    const res = await platformApi.publishSignal(s.id);
    if (!res.ok) {
      setError(res.error || 'Publish failed');
      return;
    }
    setFeedback(isAr ? `تم نشر إشارة ${s.symbol} للأعضاء` : `Published ${s.symbol} to members`);
    await loadData();
  };

  const handleHide = async (s: PlatformSignal) => {
    if (readOnly) return;
    const res = await platformApi.hideSignal(s.id);
    if (!res.ok) {
      setError(res.error || 'Hide failed');
      return;
    }
    setFeedback(isAr ? `تم نقل ${s.symbol} إلى المراجعة` : `Moved ${s.symbol} to review`);
    await loadData();
  };

  const handleArchive = async (s: PlatformSignal) => {
    if (readOnly) return;
    const res = await platformApi.archiveSignal(s.id);
    if (!res.ok) {
      setError(res.error || 'Archive failed');
      return;
    }
    setFeedback(isAr ? `تمت أرشفة إشارة ${s.symbol}` : `Archived ${s.symbol}`);
    await loadData();
  };

  const openSignalDetail = async (id: string) => {
    const res = await platformApi.getAdminSignalDetail(id);
    if (!res.ok || !res.data) return;
    setSelectedDetail({
      signal: res.data.signal,
      events: res.data.events,
      outcome: res.data.outcome,
    });
    setEditTitle(res.data.signal.visibility.customTitle || '');
    setEditNote(res.data.signal.visibility.adminNote || '');
    setEditFullDetails(res.data.signal.visibility.showFullDetails);
    setEditStatus(res.data.signal.status);
    setEditGroupIds(res.data.signal.visibility.visibleGroupIds || []);
  };

  const handleSaveSignalMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    if (!selectedDetail) return;
    const res = await platformApi.updateSignal(selectedDetail.signal.id, {
      status: editStatus,
      customTitle: editTitle,
      adminNote: editNote,
      showFullDetails: editFullDetails,
      visibleGroupIds: editGroupIds,
    });
    if (!res.ok) {
      setError(res.error || 'Update failed');
      return;
    }
    setFeedback(isAr ? 'تم تحديث خصائص الإشارة' : 'Signal lifecycle updated');
    await loadData();
    await openSignalDetail(selectedDetail.signal.id);
  };

  const filteredMarkets = useMemo(() => {
    if (!marketSearch.trim()) return markets;
    const q = marketSearch.trim().toUpperCase();
    return markets.filter((m) => m.symbol.includes(q));
  }, [marketSearch, markets]);

  const filteredSignals = useMemo(() => {
    return signals.filter((s) => {
      if (statusFilter && s.status !== statusFilter) return false;
      if (sigSearch.trim()) {
        const q = sigSearch.trim().toUpperCase();
        return s.symbol.includes(q) || s.strategyId.toUpperCase().includes(q);
      }
      return true;
    });
  }, [sigSearch, signals, statusFilter]);

  return (
    <div className="space-y-5">
      {/* Header & Tabs */}
      <div className="bg-[#FFFFFF] border border-[#DCE4EF] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            {tab === 'markets'
              ? isAr
                ? 'إدارة الأسواق والأزواج المعتمدة'
                : 'Markets & Pair Visibility Management'
              : isAr
                ? 'إدارة دورة حياة الإشارات الحقيقية'
                : 'Real Signal Lifecycle & Publishing Control'}
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            {tab === 'markets'
              ? isAr
                ? 'تحكم في العملات المفحوصة والظاهرة للأعضاء دون مسح التاريخ.'
                : 'Control which Binance Spot pairs are scanned and visible to members.'
              : isAr
                ? 'مراجعة ونشر وإخفاء وأرشفة الإشارات مع تتبع الأحداث والنتائج الفعلية.'
                : 'Review, publish, hide, or archive signals with complete event timeline tracking.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex bg-[#F3F6FB] border border-[#DCE4EF] rounded-lg p-1 text-xs">
            <button
              type="button"
              onClick={() => setTab('signals')}
              className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap ${
                tab === 'signals' ? 'bg-[#DCE4EF] text-slate-900' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              {isAr ? 'الإشارات' : 'Signals'} ({signals.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('markets')}
              className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap ${
                tab === 'markets' ? 'bg-[#DCE4EF] text-slate-900' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              {isAr ? 'الأسواق والأزواج' : 'Markets'} ({markets.length})
            </button>
          </div>
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs rounded-lg border border-[#DCE4EF] text-slate-700 hover:border-slate-500"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{isAr ? 'تحديث' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-500/40 text-xs text-rose-700">
          {error}
        </div>
      )}
      {feedback && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-500/40 text-xs text-emerald-700">
          {feedback}
        </div>
      )}

      {tab === 'markets' ? (
        <div className="space-y-4">
          <div className="bg-[#FFFFFF] border border-[#DCE4EF] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <input
              type="text"
              value={marketSearch}
              onChange={(e) => setMarketSearch(e.target.value)}
              placeholder={isAr ? 'تصفية العملات...' : 'Filter pairs...'}
              className="flex-1 min-w-[200px] px-3 py-2 text-xs rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900"
            />
            {!readOnly && (            <form onSubmit={handleAddMarket} className="flex items-center gap-2">
              <input
                type="text"
                value={newSymbol}
                onChange={(e) => setNewSymbol(e.target.value)}
                placeholder="e.g. ARBUSDT"
                className="px-3 py-2 text-xs rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900 font-mono uppercase"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#C58B16] text-[#F3F6FB] whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isAr ? 'إضافة زوج' : 'Add Pair'}</span>
              </button>
            </form>)}
          </div>

          <div>
            {loading ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-sm">{isAr ? 'جاري تحميل بيانات الأسواق...' : 'Loading market data...'}</div>
            ) : filteredMarkets.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
                {isAr ? 'لا توجد أسواق مضافة بعد — شغّل الفحص أو أضف زوجاً يدوياً.' : 'No markets synced yet — run a scan or add a USDT pair.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4">
                {filteredMarkets.slice(0, 100).map((m) => {
                  const positive = (m.priceChangePercent ?? 0) >= 0;
                  return (
                    <article key={m.id} className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_8px_28px_rgba(30,55,90,0.07)] transition-all duration-200 hover:-translate-y-0.5 hover:border-sky-300 hover:shadow-[0_16px_38px_rgba(30,75,130,0.13)]">
                      <div className={`absolute inset-x-0 top-0 h-1 ${positive ? 'bg-gradient-to-r from-emerald-400 via-teal-500 to-sky-400' : 'bg-gradient-to-r from-rose-400 via-orange-400 to-amber-300'}`} />
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-slate-900 to-slate-700 text-sm font-black tracking-wide text-slate-900 shadow-md">
                            {m.baseAsset.slice(0, 3)}
                          </div>
                          <div className="min-w-0">
                            <h3 className="truncate text-base font-extrabold tracking-tight text-slate-900">{m.baseAsset}<span className="ms-1.5 text-xs font-semibold text-slate-500">/{m.quoteAsset}</span></h3>
                            <p className="mt-0.5 truncate font-mono text-[10px] text-slate-500">{m.symbol} · {m.sourceStatus}</p>
                          </div>
                        </div>
                        <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold ${m.binanceStatus === 'TRADING' ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200' : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'}`}>
                          {m.binanceStatus === 'TRADING' ? (isAr ? 'تداول متاح' : 'Trading') : m.binanceStatus}
                        </span>
                      </div>

                      <div className="mt-5 grid grid-cols-2 gap-3">
                        <div className="rounded-xl bg-slate-50 p-3">
                          <p className="text-[10px] font-medium text-slate-500">{isAr ? 'آخر سعر مسجل' : 'Last recorded price'}</p>
                          <p className="mt-1 truncate font-mono text-lg font-extrabold tabular-nums text-slate-900">{m.lastPrice !== null ? `$${formatPrice(m.lastPrice)}` : '—'}</p>
                        </div>
                        <div className={`rounded-xl p-3 ${positive ? 'bg-emerald-50' : 'bg-rose-50'}`}>
                          <p className="text-[10px] font-medium text-slate-500">{isAr ? 'التغير خلال 24 ساعة' : '24h change'}</p>
                          <p className={`mt-1 font-mono text-lg font-extrabold tabular-nums ${positive ? 'text-emerald-700' : 'text-rose-700'}`}>
                            {m.priceChangePercent !== null ? `${positive ? '+' : ''}${m.priceChangePercent.toFixed(2)}%` : '—'}
                          </p>
                        </div>
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
                        <span className="text-xs text-slate-500">{isAr ? 'حجم التداول 24س' : '24h quote volume'}</span>
                        <strong className="font-mono text-xs tabular-nums text-slate-800">{m.quoteVolume !== null ? formatCompactUsd(m.quoteVolume) : '—'}</strong>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {m.allowedTimeframes.slice(0, 5).map((tf) => <span key={tf} className="rounded-md bg-sky-50 px-2 py-1 font-mono text-[10px] font-semibold text-sky-700">{tf}</span>)}
                        {m.categoryTags.slice(0, 2).map((tag) => <span key={tag} className="rounded-md bg-violet-50 px-2 py-1 text-[10px] font-medium text-violet-700">{tag}</span>)}
                        {m.allowedTimeframes.length === 0 && <span className="text-[10px] text-slate-500">{isAr ? 'لا توجد أطر زمنية محددة' : 'No timeframes configured'}</span>}
                      </div>
                      {readOnly ? (
                        <div className="mt-4 grid grid-cols-2 gap-2 text-[10px]">
                          <span className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-600">{m.isEnabled ? (isAr ? 'الفحص مفعّل' : 'Scanning enabled') : (isAr ? 'الفحص متوقف' : 'Scanning disabled')}</span>
                          <span className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-600">{m.isVisibleToMembers ? (isAr ? 'ظاهر للأعضاء' : 'Visible to members') : (isAr ? 'مخفي عن الأعضاء' : 'Hidden from members')}</span>
                        </div>
                      ) : (<div className="mt-4 grid grid-cols-2 gap-2">
                        <button type="button" onClick={() => toggleMarketProp(m, 'isEnabled')} className={`rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors ${m.isEnabled ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100' : 'border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100'}`}>
                          {m.isEnabled ? (isAr ? '✓ الفحص مفعّل' : '✓ Scanning on') : (isAr ? 'الفحص متوقف' : 'Scanning off')}
                        </button>
                        <button type="button" onClick={() => toggleMarketProp(m, 'isVisibleToMembers')} className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors ${m.isVisibleToMembers ? 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100' : 'border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100'}`}>
                          {m.isVisibleToMembers ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                          {m.isVisibleToMembers ? (isAr ? 'ظاهر للأعضاء' : 'Member visible') : (isAr ? 'مخفي عن الأعضاء' : 'Hidden from members')}
                        </button>
                      </div>)}
                      <p className="mt-3 text-end text-[10px] text-slate-500">{m.lastUpdatedAt ? formatDateTime(m.lastUpdatedAt, lang) : (isAr ? 'لم يحدّث بعد' : 'Not updated yet')}</p>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <div className={`${selectedDetail ? 'xl:col-span-7' : 'xl:col-span-12'} space-y-3`}>
            <div className="bg-[#FFFFFF] border border-[#DCE4EF] rounded-xl p-3 flex flex-wrap items-center gap-3">
              <input
                type="text"
                value={sigSearch}
                onChange={(e) => setSigSearch(e.target.value)}
                placeholder={isAr ? 'بحث بالعملة أو الاستراتيجية...' : 'Filter symbol or strategy...'}
                className="flex-1 min-w-[180px] px-3 py-2 text-xs rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900"
              />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-2 text-xs rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-700"
              >
                <option value="">{isAr ? 'كل مراحل الحياة' : 'All Lifecycle Stages'}</option>
                <option value="review">{isAr ? 'بانتظار المراجعة' : 'Review'}</option>
                <option value="published">{isAr ? 'منشورة' : 'Published'}</option>
                <option value="active">{isAr ? 'نشطة' : 'Active'}</option>
                <option value="weakened">{isAr ? 'ضعف الزخم' : 'Weakened'}</option>
                <option value="expired">{isAr ? 'منتهية' : 'Expired'}</option>
                <option value="invalidated">{isAr ? 'ملغاة فنياً' : 'Invalidated'}</option>
                <option value="archived">{isAr ? 'مؤرشفة' : 'Archived'}</option>
              </select>
            </div>

            <div className="bg-[#FFFFFF] border border-[#DCE4EF] rounded-xl overflow-x-auto">
              {filteredSignals.length === 0 ? (
                <div className="p-6 text-xs text-slate-500">
                  {isAr
                    ? 'لا توجد إشارات حقيقية مطابقة بعد — الإشارات تظهر تلقائياً عند تشغيل الفحص.'
                    : 'No real signals match filter — signals populate automatically when scans detect qualifying setups.'}
                </div>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#DCE4EF] text-slate-500">
                      <th className="py-3 px-4 text-start font-medium">{isAr ? 'العملة' : 'Pair'}</th>
                      <th className="py-3 px-4 text-start font-medium">{isAr ? 'الاستراتيجية' : 'Strategy'}</th>
                      <th className="py-3 px-4 text-end font-medium">{isAr ? 'التقييم' : 'Score'}</th>
                      <th className="py-3 px-4 text-start font-medium">{isAr ? 'الحالة' : 'Lifecycle'}</th>
                      <th className="py-3 px-4 text-end font-medium">{readOnly ? (isAr ? 'التفاصيل' : 'Details') : (isAr ? 'تحكم سريع' : 'Controls')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSignals.slice(0, 80).map((s) => (
                      <tr
                        key={s.id}
                        onClick={() => openSignalDetail(s.id)}
                        className="border-b border-[#DCE4EF]/60 last:border-0 hover:bg-[#101A2E] cursor-pointer"
                      >
                        <td className="py-2.5 px-4">
                          <div className="font-semibold text-slate-900">{s.symbol}</div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {s.timeframe} · {formatDateTime(s.detectedAt, lang)}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-slate-600">{s.strategyId}</td>
                        <td className="py-2.5 px-4 text-end font-mono tabular-nums text-[#C58B16] font-semibold">
                          {s.score}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-slate-700">{s.status}</td>
                        <td
                          className="py-2.5 px-4 text-end"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {readOnly ? <span className="text-[10px] text-slate-500">{isAr ? 'عرض فقط' : 'View only'}</span> : (                          <div className="inline-flex items-center gap-1.5">
                            {s.status !== 'published' && s.status !== 'active' && (
                              <button
                                type="button"
                                onClick={() => handlePublish(s)}
                                title={isAr ? 'نشر للأعضاء' : 'Publish'}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25"
                              >
                                <Send className="w-3 h-3" />
                                <span>{isAr ? 'نشر' : 'Publish'}</span>
                              </button>
                            )}
                            {(s.status === 'published' || s.status === 'active') && (
                              <button
                                type="button"
                                onClick={() => handleHide(s)}
                                title={isAr ? 'إخفاء للمراجعة' : 'Hide to review'}
                                className="px-2 py-1 rounded border border-[#DCE4EF] text-slate-600 hover:text-amber-300"
                              >
                                <EyeOff className="w-3 h-3" />
                              </button>
                            )}
                            {s.status !== 'archived' && (
                              <button
                                type="button"
                                onClick={() => handleArchive(s)}
                                title={isAr ? 'أرشفة' : 'Archive'}
                                className="px-2 py-1 rounded border border-[#DCE4EF] text-slate-500 hover:text-slate-900"
                              >
                                <Archive className="w-3 h-3" />
                              </button>
                            )}
                          </div>)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {selectedDetail && (
            <div className="xl:col-span-5 bg-[#FFFFFF] border border-[#DCE4EF] rounded-xl p-5 space-y-4 self-start">
              <div className="flex items-center justify-between border-b border-[#DCE4EF] pb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {selectedDetail.signal.symbol} · {selectedDetail.signal.strategyId}
                  </h3>
                  <p className="text-[11px] text-slate-500 font-mono">{selectedDetail.signal.id}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedDetail(null)}
                  className="text-xs text-slate-500 hover:text-slate-900"
                >
                  {isAr ? 'إغلاق' : 'Close'}
                </button>
              </div>

              {!readOnly ? (              <form onSubmit={handleSaveSignalMeta} className="space-y-3 text-xs">
                <div>
                  <label className="block text-slate-600 mb-1">{isAr ? 'الحالة' : 'Lifecycle Status'}</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as SignalLifecycleStatus)}
                    className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900"
                  >
                    <option value="detected">detected</option>
                    <option value="review">review</option>
                    <option value="published">published</option>
                    <option value="active">active</option>
                    <option value="weakened">weakened</option>
                    <option value="expired">expired</option>
                    <option value="invalidated">invalidated</option>
                    <option value="archived">archived</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-600 mb-1">{isAr ? 'عنوان مخصص للأعضاء' : 'Custom Member Title'}</label>
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    placeholder={selectedDetail.signal.symbol}
                    className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-slate-600 mb-1">{isAr ? 'ملاحظة داخلية (للإدارة فقط)' : 'Internal Admin Note'}</label>
                  <input
                    type="text"
                    value={editNote}
                    onChange={(e) => setEditNote(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900"
                  />
                </div>

                <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editFullDetails}
                    onChange={(e) => setEditFullDetails(e.target.checked)}
                    className="accent-[#C58B16]"
                  />
                  <span>{isAr ? 'إظهار الأهداف ووقف الخسارة للأعضاء' : 'Show full TP/SL details to members'}</span>
                </label>

                <div>
                  <div className="text-slate-600 mb-1">{isAr ? 'المجموعات المسموح لها' : 'Visible Groups'}</div>
                  <div className="flex flex-wrap gap-2">
                    {groups.map((g) => {
                      const active = editGroupIds.includes(g.id);
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() =>
                            setEditGroupIds((prev) =>
                              active ? prev.filter((x) => x !== g.id) : [...prev, g.id]
                            )
                          }
                          className={`px-2.5 py-1 rounded border text-[11px] ${
                            active
                              ? 'bg-[#C58B16]/15 border-[#C58B16]/50 text-[#C58B16]'
                              : 'bg-[#F3F6FB] border-[#DCE4EF] text-slate-500'
                          }`}
                        >
                          {g.name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-2 px-4 rounded-lg bg-[#C58B16] text-[#F3F6FB] font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{isAr ? 'حفظ التغييرات' : 'Save Signal Changes'}</span>
                </button>
              </form>) : (
                <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                  <div><span className="text-slate-500">{isAr ? 'الحالة:' : 'Status:'}</span> <b>{selectedDetail.signal.status}</b></div>
                  <div><span className="text-slate-500">{isAr ? 'عنوان الأعضاء:' : 'Member title:'}</span> {selectedDetail.signal.visibility.customTitle || selectedDetail.signal.symbol}</div>
                  <div><span className="text-slate-500">{isAr ? 'تفاصيل الأهداف والوقف:' : 'TP/SL details:'}</span> {selectedDetail.signal.visibility.showFullDetails ? (isAr ? 'ظاهرة' : 'Visible') : (isAr ? 'مخفية' : 'Hidden')}</div>
                  <div><span className="text-slate-500">{isAr ? 'عدد المجموعات المصرح لها:' : 'Allowed groups:'}</span> {(selectedDetail.signal.visibility.visibleGroupIds || []).length}</div>
                </div>
              )}

              {/* Events Timeline */}
              <div className="border-t border-[#DCE4EF] pt-3 space-y-2">
                <div className="text-xs font-semibold text-slate-900">
                  {isAr ? 'سجل أحداث الإشارة' : 'Signal Events Timeline'}
                </div>
                <div className="max-h-48 overflow-y-auto space-y-1.5 text-[11px]">
                  {selectedDetail.events.map((ev) => (
                    <div key={ev.id} className="p-2 rounded bg-[#F3F6FB] border border-[#DCE4EF] flex justify-between gap-2">
                      <span className="text-slate-700">
                        {ev.eventType} ({ev.previousStatus || '—'} → {ev.newStatus})
                      </span>
                      <span className="font-mono text-slate-500">
                        {formatDateTime(ev.createdAt, lang)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
