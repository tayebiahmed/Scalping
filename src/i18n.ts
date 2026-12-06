export type Language = 'ar' | 'en';

const arDict: Record<string, string> = {
  openBinance: 'فتح في بينانس',
  negativeFactors: 'العوامل السلبية',
  searchPlaceholder: 'بحث عن عملة أو استراتيجية...',
  rank: 'الترتيب',
  pair: 'الزوج',
  price: 'السعر',
  change24h: 'التغير 24س',
  volumeUsdt: 'حجم التداول (USDT)',
  totalScore: 'الدرجة الإجمالية',
  riskLevel: 'مستوى المخاطر',
  runFirstScan: 'تشغيل الفحص الأول',
  noResults: 'لا توجد نتائج مطابقة',
  navAdminUsers: 'إدارة المستخدمين',
  navAdminMarkets: 'الأسواق والإشارات',
  navAdminSignals: 'سجل الإشارات',
  navAdminMemberPage: 'صفحة الأعضاء',
  navAdminDemo: 'إدارة وضع الديمو',
  navAdminAudit: 'سجل التدقيق',
  navAdminData: 'البيانات والتصدير',
  navAdminPlatSettings: 'إعدادات المنصة',
  navMemberPortalPreview: 'معاينة بوابة الأعضاء',
  whyAppeared: 'سبب الظهور',
};

const enDict: Record<string, string> = {
  openBinance: 'Open in Binance',
  negativeFactors: 'Negative Factors',
  searchPlaceholder: 'Search coin or strategy...',
  rank: 'Rank',
  pair: 'Pair',
  price: 'Price',
  change24h: '24h Change',
  volumeUsdt: 'Volume (USDT)',
  totalScore: 'Total Score',
  riskLevel: 'Risk Level',
  runFirstScan: 'Run First Scan',
  noResults: 'No matching results',
  navAdminUsers: 'User Management',
  navAdminMarkets: 'Markets & Signals',
  navAdminSignals: 'Signal History',
  navAdminMemberPage: 'Member Page',
  navAdminDemo: 'Demo Mode Mgmt',
  navAdminAudit: 'Audit Log',
  navAdminData: 'Data & Export',
  navAdminPlatSettings: 'Platform Settings',
  navMemberPortalPreview: 'Member Portal Preview',
  whyAppeared: 'Why Appeared',
};

const dictionaries = {
  ar: arDict,
  en: enDict,
};

export function t(lang: Language = 'ar'): Record<string, string> {
  const dict = dictionaries[lang] || dictionaries.ar;
  return new Proxy(dict, {
    get(target, prop: string) {
      if (prop in target) {
        return target[prop];
      }
      return prop;
    }
  });
}
