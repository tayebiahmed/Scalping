import React, { useCallback, useEffect, useState } from 'react';
import { getMemorySessionToken } from '../../engine/binanceClient.ts';
import type { Language } from '../../i18n.ts';

type GeminiStatus = {
  ok: boolean;
  configured?: boolean;
  connected?: boolean;
  model?: string;
  reply?: string;
  error?: string;
};

export const GeminiConnectionPanel: React.FC<{ lang: Language }> = ({ lang }) => {
  const isAr = lang === 'ar';
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [model, setModel] = useState('gemini-3.5-flash-lite');
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState('');
  const [connected, setConnected] = useState<boolean | null>(null);

  const request = useCallback(async (url: string, method: 'GET' | 'POST') => {
    const headers: Record<string, string> = { 'X-Requested-With': 'XMLHttpRequest' };
    const token = getMemorySessionToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    if (method === 'POST') headers['Content-Type'] = 'application/json';
    const response = await fetch(url, {
      method,
      credentials: 'include',
      headers,
      ...(method === 'POST' ? { body: '{}' } : {}),
    });
    const data = (await response.json().catch(() => ({}))) as GeminiStatus;
    if (!response.ok || !data.ok) throw new Error(data.error || `HTTP ${response.status}`);
    return data;
  }, []);

  useEffect(() => {
    let active = true;
    void request('/api/admin/gemini/status', 'GET')
      .then((data) => {
        if (!active) return;
        setConfigured(Boolean(data.configured));
        if (data.model) setModel(data.model);
      })
      .catch((error: unknown) => {
        if (!active) return;
        // Keep the key state unknown when the status request itself fails.
        // The test endpoint can still report whether the server has a key.
        setConfigured(null);
        setMessage(error instanceof Error ? error.message : 'Status unavailable');
      });
    return () => { active = false; };
  }, [request]);

  const testConnection = async () => {
    setTesting(true);
    setMessage('');
    setConnected(null);
    try {
      const data = await request('/api/admin/gemini/test', 'POST');
      setConnected(true);
      setConfigured(true);
      setModel(data.model || model);
      setMessage(isAr ? 'تم الاتصال بنجاح واستلام رد من Gemini.' : 'Connected successfully; Gemini returned a response.');
    } catch (error) {
      setConnected(false);
      setMessage(error instanceof Error ? error.message : 'Gemini connection failed');
    } finally {
      setTesting(false);
    }
  };

  return (
    <section dir={isAr ? 'rtl' : 'ltr'} className="rounded-xl border border-violet-500/30 bg-[#0B1222] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-white">{isAr ? 'اتصال Gemini AI' : 'Gemini AI Connection'}</h3>
          <p className="mt-1 text-xs text-slate-400">
            {isAr ? 'اختبار اتصال الخادم فقط — لا تُرسل بيانات الصفقات أو تُعدّل إعدادات المنصة.' : 'Server connectivity test only — no trade data is sent and no platform settings are changed.'}
          </p>
        </div>
        <span className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
          connected === true ? 'border-emerald-500/40 text-emerald-300' :
          connected === false ? 'border-rose-500/40 text-rose-300' :
          configured ? 'border-sky-500/40 text-sky-300' : 'border-amber-500/40 text-amber-300'
        }`}>
          {connected === true ? (isAr ? 'متصل' : 'Connected') :
           connected === false ? (isAr ? 'فشل الاختبار' : 'Test failed') :
           configured ? (isAr ? 'المفتاح موجود' : 'Key configured') :
           (isAr ? 'المفتاح غير ظاهر للخادم' : 'Key not detected')}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-xs font-mono text-slate-400">{model}</span>
        <button type="button" onClick={() => void testConnection()} disabled={testing || configured === false}
          className="rounded-lg border border-violet-400/40 bg-violet-500/15 px-3 py-2 text-xs font-bold text-violet-200 hover:bg-violet-500/25 disabled:opacity-50">
          {testing ? (isAr ? 'جارٍ الاختبار...' : 'Testing...') : (isAr ? 'اختبار اتصال Gemini' : 'Test Gemini connection')}
        </button>
      </div>
      {message && <p role="status" className={`text-xs ${connected === false ? 'text-rose-300' : 'text-emerald-300'}`}>{message}</p>}
    </section>
  );
};
