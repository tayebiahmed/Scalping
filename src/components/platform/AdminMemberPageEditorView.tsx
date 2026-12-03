import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  History,
  Monitor,
  Rocket,
  RotateCcw,
  Save,
  Smartphone,
} from 'lucide-react';
import { platformApi } from '../../engine/platformClient.ts';
import type {
  MemberPageConfig,
  MemberPageConfigRecord,
  PlatformUser,
} from '../../engine/platformTypes.ts';
import type { Language } from '../../i18n.ts';
import { formatDateTime } from '../../utils/format.ts';
import { MemberPortalView } from './MemberPortalView.tsx';

interface AdminMemberPageEditorViewProps {
  lang: Language;
  onToggleLang: () => void;
  user: PlatformUser;
}

export const AdminMemberPageEditorView: React.FC<AdminMemberPageEditorViewProps> = ({
  lang,
  onToggleLang,
  user,
}) => {
  const isAr = lang === 'ar';
  const [record, setRecord] = useState<MemberPageConfigRecord | null>(null);
  const [draft, setDraft] = useState<MemberPageConfig | null>(null);
  const [publishNote, setPublishNote] = useState('');
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [activePanel, setActivePanel] = useState<
    'general' | 'sections' | 'elements' | 'cards' | 'filters' | 'versions'
  >('general');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadConfig = useCallback(async () => {
    const res = await platformApi.getMemberPageRecord();
    if (!res.ok || !res.data?.record) {
      setError(res.error || 'Failed to load Member Page config');
      return;
    }
    setRecord(res.data.record);
    setDraft(structuredClone(res.data.record.draftConfig));
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  const handleSaveDraft = async () => {
    if (!draft) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    const res = await platformApi.saveMemberPageDraft(draft);
    setBusy(false);
    if (!res.ok || !res.data?.record) {
      setError(res.error || 'Save draft failed');
      return;
    }
    setRecord(res.data.record);
    setDraft(structuredClone(res.data.record.draftConfig));
    setFeedback(
      isAr
        ? 'تم حفظ المسودة — لم تتغير صفحة الأعضاء الحية حتى تضغط نشر.'
        : 'Draft saved — live Member portal remains unchanged until Publish.'
    );
  };

  const handlePublish = async () => {
    if (!draft) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    // Publish only after the latest draft is durably saved.
    const saved = await platformApi.saveMemberPageDraft(draft);
    if (!saved.ok || !saved.data?.record) {
      setBusy(false);
      setError(saved.error || (isAr ? 'تعذر حفظ المسودة قبل النشر' : 'Could not save the latest draft before publishing'));
      return;
    }
    setRecord(saved.data.record);
    const res = await platformApi.publishMemberPage(
      publishNote.trim() || (isAr ? 'نشر تحديث صفحة الأعضاء' : 'Published portal update')
    );
    setBusy(false);
    if (!res.ok || !res.data?.record) {
      setError(res.error || 'Publish failed');
      return;
    }
    setRecord(res.data.record);
    setDraft(structuredClone(res.data.record.draftConfig));
    setPublishNote('');
    setFeedback(isAr ? 'تم نشر التصميم الجديد على صفحة الأعضاء الحية' : 'Published to Live Member Portal');
  };

  const handleRestore = async (versionId?: string) => {
    setBusy(true);
    setError(null);
    setFeedback(null);
    const res = await platformApi.restoreMemberPage(versionId);
    setBusy(false);
    if (!res.ok || !res.data?.record) {
      setError(res.error || 'Restore failed');
      return;
    }
    setRecord(res.data.record);
    setDraft(structuredClone(res.data.record.draftConfig));
    setFeedback(isAr ? 'تمت استعادة النسخة بنجاح' : 'Restored layout version');
  };

  if (!draft || !record) {
    return (
      <div className="p-6 text-xs text-slate-500">
        {error || (isAr ? 'جاري تحميل محرر صفحة الأعضاء...' : 'Loading Member Page Editor...')}
      </div>
    );
  }

  const moveSection = (idx: number, dir: -1 | 1) => {
    const sorted = [...draft.sections].sort((a, b) => a.order - b.order);
    const swapIdx = idx + dir;
    if (swapIdx < 0 || swapIdx >= sorted.length) return;
    const temp = sorted[idx];
    sorted[idx] = sorted[swapIdx];
    sorted[swapIdx] = temp;
    const reordered = sorted.map((s, i) => ({ ...s, order: i + 1 }));
    setDraft({ ...draft, sections: reordered });
  };

  const moveField = (idx: number, dir: -1 | 1) => {
    const sorted = [...draft.cards.fields].sort((a, b) => a.order - b.order);
    const swapIdx = idx + dir;
    if (swapIdx < 0 || swapIdx >= sorted.length) return;
    const temp = sorted[idx];
    sorted[idx] = sorted[swapIdx];
    sorted[swapIdx] = temp;
    const reordered = sorted.map((f, i) => ({ ...f, order: i + 1 }));
    setDraft({ ...draft, cards: { ...draft.cards, fields: reordered } });
  };

  const orderedSections = [...draft.sections].sort((a, b) => a.order - b.order);
  const orderedFields = [...draft.cards.fields].sort((a, b) => a.order - b.order);

  const elementLabels: Array<{ key: keyof MemberPageConfig['elements']; ar: string; en: string }> = [
    { key: 'showHeaderLogo', ar: 'شعار المنصة في الرأس', en: 'Header Logo' },
    { key: 'showStatsBar', ar: 'شريط الإحصائيات', en: 'Stats Bar' },
    { key: 'showActiveSignalsCount', ar: 'عداد الإشارات النشطة', en: 'Active Signals Count' },
    { key: 'showEarlyDetection', ar: 'قسم الاكتشاف المبكر', en: 'Early Detection Section' },
    { key: 'showBreakoutSignals', ar: 'قسم إشارات الاختراق', en: 'Breakout Signals Section' },
    { key: 'showStrategyFilters', ar: 'فلتر الاستراتيجيات', en: 'Strategy Filters' },
    { key: 'showTimeframeFilters', ar: 'فلتر الأطر الزمنية', en: 'Timeframe Filters' },
    { key: 'showCoinsList', ar: 'جدول العملات المعتمدة', en: 'Approved Coins Table' },
    { key: 'showSignalCards', ar: 'بطاقات الإشارات', en: 'Signal Cards Grid' },
    { key: 'showMiniCharts', ar: 'الرسوم المصغرة Sparkline', en: 'Mini Sparkline Charts' },
    { key: 'showIndicatorDetails', ar: 'مؤشرات التحليل الفني', en: 'Indicator Details' },
    { key: 'showRsi', ar: 'قيمة RSI', en: 'RSI Value' },
    { key: 'showMacd', ar: 'قيمة MACD', en: 'MACD Histogram' },
    { key: 'showVolume', ar: 'نسبة الحجم Vol Ratio', en: 'Volume Ratio' },
    { key: 'showSignalPrice', ar: 'السعر الحالي والتغير', en: 'Live Price & 24h %' },
    { key: 'showEntryZone', ar: 'سعر الدخول المرجعي', en: 'Reference Entry Price' },
    { key: 'showTargetsAndSl', ar: 'الأهداف ووقف الخسارة TP/SL', en: 'Targets & Stop Loss' },
    { key: 'showSignalStatus', ar: 'حالة الإشارة', en: 'Signal Status' },
    { key: 'showLastUpdate', ar: 'وقت التحديث', en: 'Last Update Timestamp' },
    { key: 'showBinanceLink', ar: 'رابط Binance Spot', en: 'Binance Spot Link' },
    { key: 'showPastSignals', ar: 'الإشارات السابقة والنتائج', en: 'Past Signals & Outcomes' },
  ];

  return (
    <div className="space-y-5">
      {/* Top Toolbar */}
      <div className="bg-[#FFFFFF] border border-[#DCE4EF] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            {isAr ? 'محرر صفحة الأعضاء المرن (مسودة + معاينة + نشر)' : 'Flexible Member Page Editor'}
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            {isAr
              ? `آخر تحديث: ${formatDateTime(record.updatedAt, lang)} بواسطة ${record.updatedBy} · النسخ المحفوظة: ${record.versions.length}`
              : `Last updated ${formatDateTime(record.updatedAt, lang)} by ${record.updatedBy} · Saved versions: ${record.versions.length}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex bg-[#F3F6FB] border border-[#DCE4EF] rounded-lg p-1 text-xs">
            <button
              type="button"
              onClick={() => setViewport('desktop')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded ${
                viewport === 'desktop' ? 'bg-[#DCE4EF] text-slate-900' : 'text-slate-500'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>Desktop</span>
            </button>
            <button
              type="button"
              onClick={() => setViewport('mobile')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded ${
                viewport === 'mobile' ? 'bg-[#DCE4EF] text-slate-900' : 'text-slate-500'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Mobile</span>
            </button>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={handleSaveDraft}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#DCE4EF] bg-[#F3F6FB] text-slate-900 hover:border-slate-500 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{isAr ? 'حفظ المسودة' : 'Save Draft'}</span>
          </button>

          <input
            type="text"
            value={publishNote}
            onChange={(e) => setPublishNote(e.target.value)}
            placeholder={isAr ? 'ملاحظة النشر...' : 'Publish note...'}
            className="px-3 py-2 text-xs rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900 w-40"
          />

          <button
            type="button"
            disabled={busy}
            onClick={handlePublish}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#C58B16] text-[#F3F6FB] hover:bg-[#d9a608] disabled:opacity-50"
          >
            <Rocket className="w-3.5 h-3.5" />
            <span>{isAr ? 'نشر للأعضاء' : 'Publish Live'}</span>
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

      {/* Split Editor + Live Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Controls Column */}
        <div className="xl:col-span-5 bg-[#FFFFFF] border border-[#DCE4EF] rounded-xl p-4 space-y-4">
          {/* Sub-Tabs */}
          <div className="flex flex-wrap gap-1 border-b border-[#DCE4EF] pb-3 text-xs">
            {(
              [
                ['general', isAr ? 'الهوية العامة' : 'General'],
                ['sections', isAr ? 'الأقسام والترتيب' : 'Sections'],
                ['elements', isAr ? 'العناصر' : 'Elements'],
                ['cards', isAr ? 'البطاقات' : 'Cards'],
                ['filters', isAr ? 'الفلاتر' : 'Filters'],
                ['versions', isAr ? 'الإصدارات' : 'Versions'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setActivePanel(k)}
                className={`px-2.5 py-1.5 rounded-lg font-medium whitespace-nowrap ${
                  activePanel === k
                    ? 'bg-[#C58B16] text-[#F3F6FB]'
                    : 'bg-[#F3F6FB] text-slate-600 border border-[#DCE4EF]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {activePanel === 'general' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-600 mb-1">{isAr ? 'اسم البوابة (عربي)' : 'Portal Name (AR)'}</label>
                <input
                  type="text"
                  value={draft.general.platformNameAr}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      general: { ...draft.general, platformNameAr: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">{isAr ? 'اسم البوابة (إنجليزي)' : 'Portal Name (EN)'}</label>
                <input
                  type="text"
                  value={draft.general.platformNameEn}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      general: { ...draft.general, platformNameEn: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">{isAr ? 'الوصف المختصر (عربي)' : 'Description (AR)'}</label>
                <textarea
                  rows={2}
                  value={draft.general.shortDescriptionAr}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      general: { ...draft.general, shortDescriptionAr: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">{isAr ? 'الوصف المختصر (إنجليزي)' : 'Description (EN)'}</label>
                <textarea
                  rows={2}
                  value={draft.general.shortDescriptionEn}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      general: { ...draft.general, shortDescriptionEn: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-slate-600 mb-1">{isAr ? 'نص الشعار' : 'Logo Text'}</label>
                  <input
                    type="text"
                    maxLength={8}
                    value={draft.general.logoText}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        general: { ...draft.general, logoText: e.target.value },
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{isAr ? 'اللون الأساسي' : 'Accent'}</label>
                  <select
                    value={draft.general.accentColor}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        general: {
                          ...draft.general,
                          accentColor: e.target.value as MemberPageConfig['general']['accentColor'],
                        },
                      })
                    }
                    className="w-full px-2 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900"
                  >
                    <option value="#C58B16">Gold (#C58B16)</option>
                    <option value="#0F9D78">Emerald (#0F9D78)</option>
                    <option value="#3B82F6">Blue (#3B82F6)</option>
                    <option value="#06B6D4">Cyan (#06B6D4)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{isAr ? 'الكثافة' : 'Density'}</label>
                  <select
                    value={draft.general.density}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        general: {
                          ...draft.general,
                          density: e.target.value as 'comfortable' | 'compact',
                        },
                      })
                    }
                    className="w-full px-2 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900"
                  >
                    <option value="comfortable">{isAr ? 'مريح' : 'Comfortable'}</option>
                    <option value="compact">{isAr ? 'مكثف' : 'Compact'}</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {activePanel === 'sections' && (
            <div className="space-y-2 text-xs">
              {orderedSections.map((sec, idx) => (
                <div
                  key={sec.id}
                  className="p-2.5 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-medium text-slate-900">
                      {idx + 1}. {isAr ? sec.labelAr : sec.labelEn}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono">{sec.id}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <label className="inline-flex items-center gap-1 text-[11px] text-slate-600">
                      <input
                        type="checkbox"
                        checked={sec.visible}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            sections: draft.sections.map((s) =>
                              s.id === sec.id ? { ...s, visible: e.target.checked } : s
                            ),
                          })
                        }
                      />
                      <span>{isAr ? 'ظاهر' : 'Show'}</span>
                    </label>
                    <label className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                      <input
                        type="checkbox"
                        checked={sec.mobileVisible}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            sections: draft.sections.map((s) =>
                              s.id === sec.id ? { ...s, mobileVisible: e.target.checked } : s
                            ),
                          })
                        }
                      />
                      <span>{isAr ? 'جوال' : 'Mob'}</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => moveSection(idx, -1)}
                      disabled={idx === 0}
                      className="p-1 rounded border border-[#DCE4EF] text-slate-600 disabled:opacity-30"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveSection(idx, 1)}
                      disabled={idx === orderedSections.length - 1}
                      className="p-1 rounded border border-[#DCE4EF] text-slate-600 disabled:opacity-30"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {activePanel === 'elements' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs max-h-[460px] overflow-y-auto">
              {elementLabels.map((item) => (
                <label
                  key={item.key}
                  className="p-2.5 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="text-slate-700">{isAr ? item.ar : item.en}</span>
                  <input
                    type="checkbox"
                    checked={draft.elements[item.key]}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        elements: { ...draft.elements, [item.key]: e.target.checked },
                      })
                    }
                    className="accent-[#C58B16]"
                  />
                </label>
              ))}
            </div>
          )}

          {activePanel === 'cards' && (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label className="block text-slate-600 mb-1">{isAr ? 'نمط صفحة الإشارات' : 'Signals Page Style'}</label>
                  <select
                    value={draft.cards.template}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        cards: {
                          ...draft.cards,
                          template: e.target.value as 'institutional' | 'compact' | 'detailed',
                        },
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900"
                  >
                    <option value="detailed">{isAr ? 'Premium Detailed — تفصيلي عصري' : 'Premium Detailed'}</option>
                    <option value="institutional">{isAr ? 'Institutional — مؤسسي' : 'Institutional'}</option>
                    <option value="compact">{isAr ? 'Compact — مختصر' : 'Compact'}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{isAr ? 'مستوى التفاصيل' : 'Detail Level'}</label>
                  <select
                    value={draft.cards.detailMode}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        cards: { ...draft.cards, detailMode: e.target.value as 'compact' | 'expanded' },
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900"
                  >
                    <option value="expanded">{isAr ? 'تفاصيل موسعة' : 'Expanded details'}</option>
                    <option value="compact">{isAr ? 'تفاصيل مختصرة' : 'Compact details'}</option>
                  </select>
                </div>
              <div>
                  <label className="block text-slate-600 mb-1">{isAr ? 'عدد البطاقات' : 'Cards Per Page'}</label>
                  <input
                    type="number"
                    min={4}
                    max={100}
                    value={draft.cards.perPage}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        cards: { ...draft.cards, perPage: Number(e.target.value) || 24 },
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900 font-mono"
                  />
                </div>
              </div>

              <div className="space-y-1.5 max-h-[340px] overflow-y-auto">
                {orderedFields.map((f, idx) => (
                  <div
                    key={f.id}
                    className="p-2 rounded bg-[#F3F6FB] border border-[#DCE4EF] flex items-center justify-between gap-2"
                  >
                    <span className="font-mono text-slate-700">{f.id}</span>
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={f.visible}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            cards: {
                              ...draft.cards,
                              fields: draft.cards.fields.map((x) =>
                                x.id === f.id ? { ...x, visible: e.target.checked } : x
                              ),
                            },
                          })
                        }
                      />
                      <button
                        type="button"
                        onClick={() => moveField(idx, -1)}
                        disabled={idx === 0}
                        className="p-1 rounded border border-[#DCE4EF] text-slate-600 disabled:opacity-30"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveField(idx, 1)}
                        disabled={idx === orderedFields.length - 1}
                        className="p-1 rounded border border-[#DCE4EF] text-slate-600 disabled:opacity-30"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activePanel === 'filters' && (
            <div className="space-y-2.5 text-xs">
              {(
                [
                  ['enableSearch', isAr ? 'إظهار شريط البحث' : 'Enable Search Input'],
                  ['enableStrategyFilter', isAr ? 'فلتر الاستراتيجيات' : 'Enable Strategy Filter'],
                  ['enableTimeframeFilter', isAr ? 'فلتر الفريمات' : 'Enable Timeframe Filter'],
                  ['enableStatusFilter', isAr ? 'فلتر الحالة' : 'Enable Status Filter'],
                  ['hideEmptyOptions', isAr ? 'إخفاء الخيارات الفارغة تلقائياً' : 'Hide Empty Filter Options'],
                ] as const
              ).map(([k, label]) => (
                <label
                  key={k}
                  className="p-2.5 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] flex items-center justify-between cursor-pointer"
                >
                  <span className="text-slate-700">{label}</span>
                  <input
                    type="checkbox"
                    checked={draft.filters[k]}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        filters: { ...draft.filters, [k]: e.target.checked },
                      })
                    }
                    className="accent-[#C58B16]"
                  />
                </label>
              ))}
              <div>
                <label className="block text-slate-600 mb-1">{isAr ? 'الترتيب الافتراضي' : 'Default Sort'}</label>
                <select
                  value={draft.filters.defaultSort}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      filters: {
                        ...draft.filters,
                        defaultSort: e.target.value as MemberPageConfig['filters']['defaultSort'],
                      },
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900"
                >
                  <option value="score_desc">{isAr ? 'الأعلى تقييماً' : 'Highest Score'}</option>
                  <option value="newest">{isAr ? 'الأحدث نشراً' : 'Newest Published'}</option>
                  <option value="symbol_asc">{isAr ? 'العملة (أ-ي)' : 'Symbol (A-Z)'}</option>
                </select>
              </div>
            </div>
          )}

          {activePanel === 'versions' && (
            <div className="space-y-2 text-xs max-h-[420px] overflow-y-auto">
              {record.versions.map((v) => (
                <div
                  key={v.versionId}
                  className="p-3 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5 text-[#C58B16]" />
                      <span>{v.note || v.versionId}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {v.savedBy} · {formatDateTime(v.savedAt, lang)}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleRestore(v.versionId)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#DCE4EF] text-slate-700 hover:border-[#C58B16]/50"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{isAr ? 'استعادة' : 'Restore'}</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Live Interactive Preview Column */}
        <div className="xl:col-span-7 bg-[#FFFFFF] border border-[#DCE4EF] rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 bg-[#F3F6FB] border-b border-[#DCE4EF] flex items-center justify-between text-xs">
            <span className="font-medium text-slate-600">
              {isAr ? 'معاينة حية للمسودة (لا تؤثر على المنشور)' : 'Live Draft Preview (Isolated from Published)'}
            </span>
            <span className="font-mono text-slate-500">{viewport.toUpperCase()}</span>
          </div>
          <div className="max-h-[760px] overflow-y-auto">
            <MemberPortalView
              lang={lang}
              onToggleLang={onToggleLang}
              user={user}
              onLogout={() => {}}
              previewConfig={draft}
              previewViewport={viewport}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
