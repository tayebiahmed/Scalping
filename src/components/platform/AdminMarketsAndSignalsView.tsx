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
}

export const AdminMarketsAndSignalsView: React.FC<AdminMarketsAndSignalsViewProps> = ({
  lang,
  initialTab = 'signals',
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
    const res = await platformApi.updateMarket(m.id, { [field]: !m[field] });
    if (!res.ok) {
      setError(res.error || 'Failed to update market');
      return;
    }
    await loadData();
  };

  const handlePublish = async (s: PlatformSignal) => {
    const res = await platformApi.publishSignal(s.id);
    if (!res.ok) {
      setError(res.error || 'Publish failed');
      return;
    }
    setFeedback(isAr ? `تم نشر إشارة ${s.symbol} للأعضاء` : `Published ${s.symbol} to members`);
    await loadData();
  };

  const handleHide = async (s: PlatformSignal) => {
    const res = await platformApi.hideSignal(s.id);
    if (!res.ok) {
      setError(res.error || 'Hide failed');
      return;
    }
    setFeedback(isAr ? `تم نقل ${s.symbol} إلى المراجعة` : `Moved ${s.symbol} to review`);
    await loadData();
  };

  const handleArchive = async (s: PlatformSignal) => {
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
      <div className="bg-[#0B1220] border border-[#1E2D47] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-white">
            {tab === 'markets'
              ? isAr
                ? 'إدارة الأسواق والأزواج المعتمدة'
                : 'Markets & Pair Visibility Management'
              : isAr
                ? 'إدارة دورة حياة الإشارات الحقيقية'
                : 'Real Signal Lifecycle & Publishing Control'}
          </h2>
          <p className="text-xs text-slate-400 mt-1">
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
          <div className="flex bg-[#060A13] border border-[#1E2D47] rounded-lg p-1 text-xs">
            <button
              type="button"
              onClick={() => setTab('signals')}
              className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap ${
                tab === 'signals' ? 'bg-[#1E2D47] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {isAr ? 'الإشارات' : 'Signals'} ({signals.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('markets')}
              className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap ${
                tab === 'markets' ? 'bg-[#1E2D47] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {isAr ? 'الأسواق والأزواج' : 'Markets'} ({markets.length})
            </button>
          </div>
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs rounded-lg border border-[#1E2D47] text-slate-200 hover:border-slate-500"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{isAr ? 'تحديث' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200">
          {error}
        </div>
      )}
      {feedback && (
        <div className="p-3.5 rounded-lg bg-emerald-950/50 border border-emerald-500/40 text-xs text-emerald-200">
          {feedback}
        </div>
      )}

      {tab === 'markets' ? (
        <div className="space-y-4">
          <div className="bg-[#0B1220] border border-[#1E2D47] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <input
              type="text"
              value={marketSearch}
              onChange={(e) => setMarketSearch(e.target.value)}
              placeholder={isAr ? 'تصفية العملات...' : 'Filter pairs...'}
              className="flex-1 min-w-[200px] px-3 py-2 text-xs rounded-lg bg-[#060A13] border border-[#1E2D47] text-white"
            />
            <form onSubmit={handleAddMarket} className="flex items-center gap-2">
              <input
                type="text"
                value={newSymbol}
                onChange={(e) => setNewSymbol(e.target.value)}
                placeholder="e.g. ARBUSDT"
                className="px-3 py-2 text-xs rounded-lg bg-[#060A13] border border-[#1E2D47] text-white font-mono uppercase"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#F0B90B] text-[#060A13] whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isAr ? 'إضافة زوج' : 'Add Pair'}</span>
              </button>
            </form>
          </div>

          <div className="bg-[#0B1220] border border-[#1E2D47] rounded-xl overflow-x-auto">
            {loading ? (
              <div className="p-6 text-xs text-slate-400">{isAr ? 'جاري التحميل...' : 'Loading...'}</div>
            ) : filteredMarkets.length === 0 ? (
              <div className="p-6 text-xs text-slate-400">
                {isAr
                  ? 'لا توجد أسواق مضافة بعد — شغّل الفحص أو أضف زوجاً يدوياً.'
                  : 'No markets synced yet — run a scan or add a USDT pair.'}
              </div>
            ) : (
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#1E2D47] text-slate-400">
                    <th className="py-3 px-4 text-start font-medium">{isAr ? 'الزوج' : 'Symbol'}</th>
                    <th className="py-3 px-4 text-end font-medium">{isAr ? 'آخر سعر' : 'Last Price'}</th>
                    <th className="py-3 px-4 text-end font-medium">{isAr ? 'السيولة 24س' : '24h Vol'}</th>
                    <th className="py-3 px-4 text-center font-medium">{isAr ? 'الفحص مفعّل' : 'Scan Enabled'}</th>
                    <th className="py-3 px-4 text-center font-medium">{isAr ? 'ظاهر للأعضاء' : 'Visible to Members'}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredMarkets.slice(0, 100).map((m) => (
                    <tr key={m.id} className="border-b border-[#1E2D47]/60 last:border-0 hover:bg-[#101A2E]">
                      <td className="py-2.5 px-4 font-semibold text-white">
                        {m.symbol}
                        <span className="ms-2 text-[11px] font-normal text-slate-500">
                          {m.sourceStatus}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-end font-mono tabular-nums text-slate-200">
                        {m.lastPrice !== null ? `$${formatPrice(m.lastPrice)}` : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-end font-mono tabular-nums text-slate-400">
                        {m.quoteVolume !== null ? formatCompactUsd(m.quoteVolume) : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-center">
                        <button
                          type="button"
                          onClick={() => toggleMarketProp(m, 'isEnabled')}
                          className={`px-2.5 py-1 rounded text-[11px] font-medium ${
                            m.isEnabled
                              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                              : 'bg-slate-800 text-slate-400 border border-[#1E2D47]'
                          }`}
                        >
                          {m.isEnabled ? (isAr ? 'مفعّل' : 'Enabled') : (isAr ? 'معطّل' : 'Disabled')}
                        </button>
                      </td>
                      <td className="py-2.5 px-4 text-center">
                        <button
                          type="button"
                          onClick={() => toggleMarketProp(m, 'isVisibleToMembers')}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium ${
                            m.isVisibleToMembers
                              ? 'bg-[#F0B90B]/15 text-[#F0B90B] border border-[#F0B90B]/30'
                              : 'bg-slate-800 text-slate-400 border border-[#1E2D47]'
                          }`}
                        >
                          {m.isVisibleToMembers ? (
                            <Eye className="w-3 h-3" />
                          ) : (
                            <EyeOff className="w-3 h-3" />
                          )}
                          <span>
                            {m.isVisibleToMembers ? (isAr ? 'مرئي' : 'Visible') : (isAr ? 'مخفي' : 'Hidden')}
                          </span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <div className={`${selectedDetail ? 'xl:col-span-7' : 'xl:col-span-12'} space-y-3`}>
            <div className="bg-[#0B1220] border border-[#1E2D47] rounded-xl p-3 flex flex-wrap items-center gap-3">
              <input
                type="text"
                value={sigSearch}
                onChange={(e) => setSigSearch(e.target.value)}
                placeholder={isAr ? 'بحث بالعملة أو الاستراتيجية...' : 'Filter symbol or strategy...'}
                className="flex-1 min-w-[180px] px-3 py-2 text-xs rounded-lg bg-[#060A13] border border-[#1E2D47] text-white"
              />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-2 text-xs rounded-lg bg-[#060A13] border border-[#1E2D47] text-slate-200"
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

            <div className="bg-[#0B1220] border border-[#1E2D47] rounded-xl overflow-x-auto">
              {filteredSignals.length === 0 ? (
                <div className="p-6 text-xs text-slate-400">
                  {isAr
                    ? 'لا توجد إشارات حقيقية مطابقة بعد — الإشارات تظهر تلقائياً عند تشغيل الفحص.'
                    : 'No real signals match filter — signals populate automatically when scans detect qualifying setups.'}
                </div>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#1E2D47] text-slate-400">
                      <th className="py-3 px-4 text-start font-medium">{isAr ? 'العملة' : 'Pair'}</th>
                      <th className="py-3 px-4 text-start font-medium">{isAr ? 'الاستراتيجية' : 'Strategy'}</th>
                      <th className="py-3 px-4 text-end font-medium">{isAr ? 'التقييم' : 'Score'}</th>
                      <th className="py-3 px-4 text-start font-medium">{isAr ? 'الحالة' : 'Lifecycle'}</th>
                      <th className="py-3 px-4 text-end font-medium">{isAr ? 'تحكم سريع' : 'Controls'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSignals.slice(0, 80).map((s) => (
                      <tr
                        key={s.id}
                        onClick={() => openSignalDetail(s.id)}
                        className="border-b border-[#1E2D47]/60 last:border-0 hover:bg-[#101A2E] cursor-pointer"
                      >
                        <td className="py-2.5 px-4">
                          <div className="font-semibold text-white">{s.symbol}</div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {s.timeframe} · {formatDateTime(s.detectedAt, lang)}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-slate-300">{s.strategyId}</td>
                        <td className="py-2.5 px-4 text-end font-mono tabular-nums text-[#F0B90B] font-semibold">
                          {s.score}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-slate-200">{s.status}</td>
                        <td
                          className="py-2.5 px-4 text-end"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1.5">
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
                                className="px-2 py-1 rounded border border-[#1E2D47] text-slate-300 hover:text-amber-300"
                              >
                                <EyeOff className="w-3 h-3" />
                              </button>
                            )}
                            {s.status !== 'archived' && (
                              <button
                                type="button"
                                onClick={() => handleArchive(s)}
                                title={isAr ? 'أرشفة' : 'Archive'}
                                className="px-2 py-1 rounded border border-[#1E2D47] text-slate-400 hover:text-white"
                              >
                                <Archive className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {selectedDetail && (
            <div className="xl:col-span-5 bg-[#0B1220] border border-[#1E2D47] rounded-xl p-5 space-y-4 self-start">
              <div className="flex items-center justify-between border-b border-[#1E2D47] pb-3">
                <div>
                  <h3 className="text-sm font-bold text-white">
                    {selectedDetail.signal.symbol} · {selectedDetail.signal.strategyId}
                  </h3>
                  <p className="text-[11px] text-slate-400 font-mono">{selectedDetail.signal.id}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedDetail(null)}
                  className="text-xs text-slate-400 hover:text-white"
                >
                  {isAr ? 'إغلاق' : 'Close'}
                </button>
              </div>

              <form onSubmit={handleSaveSignalMeta} className="space-y-3 text-xs">
                <div>
                  <label className="block text-slate-300 mb-1">{isAr ? 'الحالة' : 'Lifecycle Status'}</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as SignalLifecycleStatus)}
                    className="w-full px-3 py-2 rounded-lg bg-[#060A13] border border-[#1E2D47] text-white"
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
                  <label className="block text-slate-300 mb-1">{isAr ? 'عنوان مخصص للأعضاء' : 'Custom Member Title'}</label>
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    placeholder={selectedDetail.signal.symbol}
                    className="w-full px-3 py-2 rounded-lg bg-[#060A13] border border-[#1E2D47] text-white"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 mb-1">{isAr ? 'ملاحظة داخلية (للإدارة فقط)' : 'Internal Admin Note'}</label>
                  <input
                    type="text"
                    value={editNote}
                    onChange={(e) => setEditNote(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#060A13] border border-[#1E2D47] text-white"
                  />
                </div>

                <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editFullDetails}
                    onChange={(e) => setEditFullDetails(e.target.checked)}
                    className="accent-[#F0B90B]"
                  />
                  <span>{isAr ? 'إظهار الأهداف ووقف الخسارة للأعضاء' : 'Show full TP/SL details to members'}</span>
                </label>

                <div>
                  <div className="text-slate-300 mb-1">{isAr ? 'المجموعات المسموح لها' : 'Visible Groups'}</div>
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
                              ? 'bg-[#F0B90B]/15 border-[#F0B90B]/50 text-[#F0B90B]'
                              : 'bg-[#060A13] border-[#1E2D47] text-slate-400'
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
                  className="w-full py-2 px-4 rounded-lg bg-[#F0B90B] text-[#060A13] font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{isAr ? 'حفظ التغييرات' : 'Save Signal Changes'}</span>
                </button>
              </form>

              {/* Events Timeline */}
              <div className="border-t border-[#1E2D47] pt-3 space-y-2">
                <div className="text-xs font-semibold text-white">
                  {isAr ? 'سجل أحداث الإشارة' : 'Signal Events Timeline'}
                </div>
                <div className="max-h-48 overflow-y-auto space-y-1.5 text-[11px]">
                  {selectedDetail.events.map((ev) => (
                    <div key={ev.id} className="p-2 rounded bg-[#060A13] border border-[#1E2D47] flex justify-between gap-2">
                      <span className="text-slate-200">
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
