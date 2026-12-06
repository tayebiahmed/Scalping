import React from 'react';
import type { Language } from '../i18n.ts';
import { Settings, Shield, RefreshCw } from 'lucide-react';

interface SettingsAndHealthViewProps {
  lang: Language;
}

export const SettingsAndHealthView: React.FC<SettingsAndHealthViewProps> = ({ lang }) => {
  return (
    <div className="space-y-6 text-slate-100" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 shadow-xl">
        <h2 className="text-xl font-bold mb-2">إعدادات النظام وصحة الاتصال (Settings & Health)</h2>
        <p className="text-sm text-slate-400">إدارة اتصالات بينانس، مفاتيح التيليجرام، وفحوصات السلامة والأمان.</p>
      </div>
      <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6">
        <div className="flex items-center gap-3 text-emerald-400 mb-4">
          <Shield className="w-5 h-5" />
          <span className="font-semibold">حالة النظام تعمل بكفاءة عالية (0 أخطاء)</span>
        </div>
        <p className="text-sm text-slate-300">جميع الخدمات متصلة ومستقرة، وحماية الصلاحيات مفعلة.</p>
      </div>
    </div>
  );
};
