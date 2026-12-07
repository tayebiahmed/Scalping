import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Database, Download, RefreshCw } from 'lucide-react';
import type { Language } from '../../i18n.ts';
import { getCenterThemeClasses, type CenterTheme } from './themeTokens.ts';

interface HistoricalDatasetRow {
  dataset_id: string;
  symbol: string;
  interval: string;
  retrieved_at: string;
  archive_sha256: string;
  normalized_data_hash: string;
  quality: { rowCount?: number; gapCount?: number; warnings?: string[] };
}
interface ImportResult {
  persisted: { datasetId: string; created: boolean; candleCount: number };
  quality: { rowCount: number; gapCount: number; warnings: string[] };
  provenance: { archiveSha256: string; normalizedDataHash: string; zipMemberName: string };
}

function getPreviousUtcMonth(): { year: number; month: number } {
  const now = new Date();
  const previous = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  return { year: previous.getUTCFullYear(), month: previous.getUTCMonth() + 1 };
}

export const HistoricalDatasetManager: React.FC<{ lang: Language; theme: CenterTheme }> = ({ lang, theme }) => {
  const isAr = lang === 'ar';
  const tc = getCenterThemeClasses(theme);
  const previousMonth = getPreviousUtcMonth();
  const [symbol, setSymbol] = useState('BTCUSDT');
  const [interval, setInterval] = useState<'3m' | '5m' | '15m'>('5m');
  const [year, setYear] = useState(previousMonth.year);
  const [month, setMonth] = useState(previousMonth.month);
  const [datasets, setDatasets] = useState<HistoricalDatasetRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);

  const loadDatasets = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/admin/historical-datasets', { credentials: 'same-origin', cache: 'no-store' });
      const payload = await response.json() as { ok?: boolean; datasets?: HistoricalDatasetRow[]; error?: string };
      if (!response.ok || !payload.ok || !payload.datasets) throw new Error(payload.error || 'Dataset list is unavailable');
      setDatasets(payload.datasets);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load datasets');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadDatasets(); }, [loadDatasets]);

  const importMonth = async () => {
    setImporting(true);
    setError(null);
    setResult(null);
    try {
      const response = await fetch('/api/admin/historical-datasets/import-month', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbol: symbol.trim().toUpperCase(), interval, year, month }),
      });
      const payload = await response.json() as ImportResult & { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok || !payload.persisted) throw new Error(payload.error || 'Historical archive import failed');
      setResult(payload);
      await loadDatasets();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Historical archive import failed');
    } finally {
      setImporting(false);
    }
  };

  return (
    <section className={`rounded-xl border p-4 sm:p-5 space-y-4 ${tc.surface} ${tc.border}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <Database className="w-4 h-4 text-sky-400" />
          <div>
            <h3 className={`text-sm font-bold ${tc.textPrimary}`}>{isAr ? 'مستودع البيانات التاريخية' : 'Historical Dataset Vault'}</h3>
            <p className={`text-xs mt-0.5 ${tc.textMuted}`}>{isAr ? 'استيراد شهري موثّق لبيانات Binance Spot بغرض البحث والاختبار التاريخي.' : 'Import verified monthly Binance Spot archives for offline research and backtesting.'}</p>
          </div>
        </div>
        <button type="button" onClick={() => void loadDatasets()} disabled={loading} className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs ${tc.chipNeutral}`}>
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          {isAr ? 'تحديث القائمة' : 'Refresh list'}
        </button>
      </div>

      <div className={`rounded-lg border p-3 text-xs ${tc.border} ${tc.surfaceElevated}`}>
        <div className="flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
          <p className={tc.textSecondary}>{isAr ? 'بحث تاريخي فقط. لا يتم إرسال أوامر تداول أو نشر إشارات تيليغرام من هذه الأداة. يلزم اتصال PostgreSQL لحفظ الأرشيف.' : 'Research only: this tool does not place orders or publish Telegram signals. PostgreSQL is required for durable storage.'}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5">
        <label className="space-y-1">
          <span className={`block text-[11px] ${tc.textMuted}`}>{isAr ? 'العملة' : 'Symbol'}</span>
          <input value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase())} maxLength={30} className={`w-full rounded-lg border px-2.5 py-2 text-xs font-mono ${tc.input}`} />
        </label>
        <label className="space-y-1">
          <span className={`block text-[11px] ${tc.textMuted}`}>{isAr ? 'الإطار' : 'Interval'}</span>
          <select value={interval} onChange={(e) => setInterval(e.target.value as '3m' | '5m' | '15m')} className={`w-full rounded-lg border px-2.5 py-2 text-xs ${tc.input}`}>
            <option value="3m">3m</option><option value="5m">5m</option><option value="15m">15m</option>
          </select>
        </label>
        <label className="space-y-1">
          <span className={`block text-[11px] ${tc.textMuted}`}>{isAr ? 'السنة' : 'Year'}</span>
          <input type="number" min={2017} max={new Date().getUTCFullYear()} value={year} onChange={(e) => setYear(Number(e.target.value))} className={`w-full rounded-lg border px-2.5 py-2 text-xs font-mono ${tc.input}`} />
        </label>
        <label className="space-y-1">
          <span className={`block text-[11px] ${tc.textMuted}`}>{isAr ? 'الشهر' : 'Month'}</span>
          <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className={`w-full rounded-lg border px-2.5 py-2 text-xs ${tc.input}`}>
            {Array.from({ length: 12 }, (_, index) => index + 1).map((value) => <option key={value} value={value}>{String(value).padStart(2, '0')}</option>)}
          </select>
        </label>
        <div className="flex items-end">
          <button type="button" onClick={() => void importMonth()} disabled={importing || !symbol.trim() || !Number.isInteger(year) || year < 2017 || !Number.isInteger(month) || month < 1 || month > 12} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-sky-500 px-3 py-2 text-xs font-bold text-white hover:bg-sky-400 disabled:opacity-50">
            {importing ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            {importing ? (isAr ? 'جارٍ الاستيراد...' : 'Importing...') : (isAr ? 'استيراد الشهر' : 'Import month')}
          </button>
        </div>
      </div>

      {error && <div role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">{error}</div>}
      {result && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 space-y-1 text-xs text-emerald-300">
          <div className="flex items-center gap-2 font-bold"><CheckCircle2 className="h-4 w-4" />{isAr ? 'اكتمل حفظ مجموعة البيانات' : 'Dataset stored successfully'}</div>
          <div className="font-mono break-all">{result.persisted.datasetId}</div>
          <div>{isAr ? 'الشموع:' : 'Candles:'} {result.quality.rowCount} · {isAr ? 'الفجوات:' : 'Gaps:'} {result.quality.gapCount}</div>
          <div className="font-mono break-all text-[10px] opacity-80">SHA-256: {result.provenance.archiveSha256}</div>
        </div>
      )}

      <div className={`border-t pt-3 ${tc.border}`}>
        <div className={`mb-2 text-xs font-bold ${tc.textPrimary}`}>{isAr ? 'المجموعات المحفوظة' : 'Stored datasets'} ({datasets.length})</div>
        {datasets.length === 0 ? <p className={`text-xs ${tc.textMuted}`}>{loading ? (isAr ? 'جارٍ التحميل...' : 'Loading...') : (isAr ? 'لا توجد بيانات محفوظة بعد.' : 'No datasets stored yet.')}</p> : (
          <div className="space-y-2">
            {datasets.slice(0, 8).map((dataset) => (
              <div key={dataset.dataset_id} className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 ${tc.border}`}>
                <div className="text-xs">
                  <span className={`font-bold ${tc.textPrimary}`}>{dataset.symbol}</span>
                  <span className={`ms-2 font-mono ${tc.textSecondary}`}>{dataset.interval}</span>
                  <span className={`ms-2 ${tc.textMuted}`}>{dataset.quality?.rowCount ?? '—'} {isAr ? 'شمعة' : 'candles'}</span>
                </div>
                <span className={`font-mono text-[10px] ${tc.textMuted}`}>{new Date(dataset.retrieved_at).toLocaleString(isAr ? 'ar-DZ' : 'en-GB')}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
