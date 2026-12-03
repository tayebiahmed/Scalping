import React, { useState } from 'react';
import { Eye, EyeOff, Globe, Lock, Play, ShieldCheck, UserCheck } from 'lucide-react';
import { platformApi } from '../../engine/platformClient.ts';
import type { PlatformUser } from '../../engine/platformTypes.ts';
import type { Language } from '../../i18n.ts';

interface LoginViewProps {
  lang: Language;
  onToggleLang: () => void;
  needsAdminSetup: boolean;
  demoEnabled: boolean;
  onAuthenticated: (user: PlatformUser, isDemo?: boolean) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  lang,
  onToggleLang,
  needsAdminSetup,
  demoEnabled,
  onAuthenticated,
}) => {
  const isAr = lang === 'ar';

  // First-run initial Admin bootstrap state
  const [adminDisplayName, setAdminDisplayName] = useState('مدير المنصة');
  const [adminUsername, setAdminUsername] = useState('admin');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');

  // Standard private login state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (adminPassword.length < 8) {
      setError(
        isAr
          ? 'يجب أن تكون كلمة مرور المدير 8 أحرف على الأقل'
          : 'Administrator password must be at least 8 characters'
      );
      return;
    }
    setBusy(true);
    try {
      const res = await platformApi.bootstrapAdmin({
        displayName: adminDisplayName,
        username: adminUsername,
        email: adminEmail,
        password: adminPassword,
      });
      if (!res.ok || !res.data?.user) {
        setError(res.error || (isAr ? 'تعذر إنشاء حساب المدير' : 'Failed to initialize admin'));
        return;
      }
      onAuthenticated(res.data.user, false);
    } finally {
      setBusy(false);
    }
  };

  const localizeAuthError = (raw: string | undefined, status: number): string => {
    if (!isAr) {
      return raw || 'Invalid username/email or password.';
    }
    if (status === 429) {
      return 'محاولات دخول متكررة؛ انتظر بضع دقائق ثم أعد المحاولة.';
    }
    if (raw?.toLowerCase().includes('expired')) {
      return 'انتهت صلاحية العضوية؛ تواصل مع مدير المنصة.';
    }
    if (raw?.toLowerCase().includes('inactive')) {
      return 'الحساب غير نشط حالياً؛ تواصل مع مدير المنصة.';
    }
    if (status === 401 || raw?.toLowerCase().includes('invalid')) {
      return 'البريد الإلكتروني أو كلمة المرور غير صحيحة. إذا غيّرتهما في أسرار الاستضافة (ADMIN_EMAIL و ADMIN_PASSWORD)، أعد تشغيل الخادم ليتم التحديث تلقائياً.';
    }
    return raw || 'تعذر تسجيل الدخول؛ تحقق من البيانات.';
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!identifier.trim() || !password) {
      setError(
        isAr ? 'أدخل اسم المستخدم أو البريد وكلمة المرور' : 'Enter your username/email and password'
      );
      return;
    }
    setBusy(true);
    try {
      const res = await platformApi.login(identifier.trim(), password);
      if (!res.ok || !res.data?.user) {
        setError(localizeAuthError(res.error, res.status));
        return;
      }
      onAuthenticated(res.data.user, res.data.user.role === 'demo');
    } finally {
      setBusy(false);
    }
  };

  const handleDemo = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await platformApi.demoLogin();
      if (!res.ok || !res.data?.user) {
        setError(
          res.error || (isAr ? 'الوضع التجريبي معطّل حالياً' : 'Demo mode is currently disabled')
        );
        return;
      }
      onAuthenticated(res.data.user, true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="relative min-h-screen overflow-hidden bg-[radial-gradient(ellipse_at_15%_10%,rgba(16,185,129,0.13),transparent_34%),radial-gradient(ellipse_at_85%_85%,rgba(240,185,11,0.09),transparent_30%),#050914] text-slate-100 flex flex-col justify-between px-4 py-5 sm:px-8"
    >
      {/* Clean Top Bar */}
      <header className="relative z-10 max-w-6xl w-full mx-auto flex items-center justify-between gap-6 border-b border-white/10 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-300 via-emerald-500 to-teal-700 text-[#04110E] font-black flex items-center justify-center text-sm tracking-tight shrink-0 shadow-[0_8px_30px_rgba(16,185,129,0.22)] ring-1 ring-white/20">
            CS
          </div>
          <span className="text-base sm:text-lg font-semibold text-white whitespace-nowrap shrink-0">
            CryptoScanner Platform
          </span>
        </div>

        <button
          type="button"
          onClick={onToggleLang}
          className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-[#1E2D47] bg-[#0B1220] text-slate-200 hover:border-[#F0B90B]/50 transition-colors whitespace-nowrap shrink-0"
        >
          <Globe className="w-3.5 h-3.5 text-[#F0B90B]" />
          <span>{isAr ? 'English' : 'العربية'}</span>
        </button>
      </header>

      {/* Main Auth Container */}
      <main className="relative z-10 max-w-6xl w-full mx-auto my-auto py-9 sm:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* Left Informational Panel */}
        <section className="lg:col-span-6 flex flex-col justify-center space-y-6 px-1 sm:px-3">
          <div className="space-y-3">
            <p className="text-xs font-medium text-[#F0B90B] tracking-wide">
              {needsAdminSetup
                ? isAr
                  ? 'التهيئة الأولى للنظام · حساب المدير الرئيسي'
                  : 'First-Run Initialization · Primary Administrator'
                : isAr
                  ? 'دخول خاص ومُدار عبر الإدارة'
                  : 'Private Managed Platform Access'}
            </p>
            <h1 className="text-3xl sm:text-4xl xl:text-[2.8rem] font-black text-white leading-[1.15] tracking-tight [text-wrap:balance]">
              {needsAdminSetup
                ? isAr
                  ? 'أنشئ حساب المدير الرئيسي لتفعيل منصة CryptoScanner'
                  : 'Create the Primary Administrator Account'
                : isAr
                  ? 'بوابة الإشارات الحية وإدارة الاستراتيجيات الكمية'
                  : 'Institutional Spot Scanner & Live Member Signals'}
            </h1>
            <p className="text-sm sm:text-base text-slate-300/80 leading-8 max-w-xl">
              {needsAdminSetup
                ? isAr
                  ? 'لم يتم تسجيل حساب مدير رئيسي بعد. بمجرد إنشاء هذا الحساب يتم إغلاق شاشة التأسيس نهائياً وإتاحة إدارة الأعضاء والأسواق وبوابة الإشارات.'
                  : 'No administrator account exists yet. Creating this account permanently locks setup mode and enables Member, Market, and Strategy controls.'
                : isAr
                  ? 'تسجيل الدخول مخصص للمدير والأعضاء المعتمدين من لوحة الإدارة فقط. جميع الإشارات الحية والبيانات تمر عبر الخادم المحمي بدون أي تسريب لمفاتيح API.'
                  : 'Access is restricted to administrator-provisioned accounts. All scanner feeds, member signals, and strategy evaluations stay server-protected.'}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            <div className="p-4 sm:p-5 rounded-2xl bg-white/[0.035] border border-white/10 backdrop-blur-xl shadow-[0_12px_35px_rgba(0,0,0,0.18)]">
              <div className="flex items-center gap-2 text-xs font-semibold text-white mb-1">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{isAr ? 'وصول محمي بالصلاحيات' : 'Server-Enforced RBAC'}</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                {isAr
                  ? 'فصل كامل بين أدوات الفحص والتليجرام الخاصة بالمدير وبوابة الأعضاء.'
                  : 'Strict separation between Admin Scanner controls and Member live signals.'}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[#0B1220] border border-[#1E2D47]">
              <div className="flex items-center gap-2 text-xs font-semibold text-white mb-1">
                <UserCheck className="w-4 h-4 text-[#F0B90B] shrink-0" />
                <span>{isAr ? 'لا يوجد تسجيل عام عشوائي' : 'No Open Public Signup'}</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                {isAr
                  ? 'يتم إنشاء حسابات الأعضاء وتحديد صلاحيتها ومجموعاتها عبر المدير.'
                  : 'Every member account, group tier, and expiry is controlled by Admin.'}
              </p>
            </div>
          </div>
        </section>

        {/* Right Form Card */}
        <section className="lg:col-span-6 relative overflow-hidden bg-[#0B1321]/90 border border-white/10 rounded-[1.75rem] p-6 sm:p-8 lg:p-9 flex flex-col justify-center shadow-[0_24px_80px_rgba(0,0,0,0.42)] backdrop-blur-2xl before:absolute before:inset-x-8 before:top-0 before:h-px before:bg-gradient-to-r before:from-transparent before:via-emerald-400/70 before:to-transparent">
          {error && (
            <div
              role="alert"
              className="mb-5 p-3.5 rounded-lg bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 leading-relaxed"
            >
              {error}
            </div>
          )}

          {needsAdminSetup ? (
            <form onSubmit={handleBootstrap} className="space-y-4">
              <div className="border-b border-[#1E2D47] pb-3">
                <h2 className="text-lg font-semibold text-white">
                  {isAr ? 'إعداد حساب المدير الأول' : 'Initialize Primary Admin'}
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  {isAr
                    ? 'اختر اسم مستخدم وكلمة مرور قوية (8 أحرف فأكثر).'
                    : 'Choose an administrator username and strong password (min 8 characters).'}
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {isAr ? 'الاسم المعروض' : 'Display Name'}
                </label>
                <input
                  type="text"
                  required
                  value={adminDisplayName}
                  onChange={(e) => setAdminDisplayName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#050B15] border border-white/10 text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-400/70 focus:ring-2 focus:ring-emerald-400/10 transition"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    {isAr ? 'اسم المستخدم' : 'Username'}
                  </label>
                  <input
                    type="text"
                    required
                    value={adminUsername}
                    onChange={(e) => setAdminUsername(e.target.value)}
                    placeholder="admin"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#060A13] border border-[#1E2D47] text-white font-mono focus:outline-none focus:border-[#F0B90B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    {isAr ? 'البريد الإلكتروني' : 'Email'}
                  </label>
                  <input
                    type="email"
                    required
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    placeholder="admin@domain.com"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#050B15] border border-white/10 text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-400/70 focus:ring-2 focus:ring-emerald-400/10 transition"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {isAr ? 'كلمة المرور' : 'Password'}
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#050B15] border border-white/10 text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-400/70 focus:ring-2 focus:ring-emerald-400/10 transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((p) => !p)}
                    className="absolute inset-y-0 end-3 flex items-center text-slate-400 hover:text-white"
                    aria-label={isAr ? 'إظهار كلمة المرور' : 'Toggle password visibility'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 px-4 rounded-lg bg-gradient-to-r from-emerald-400 to-emerald-500 hover:from-emerald-300 hover:to-emerald-400 text-[#04110E] shadow-lg shadow-emerald-500/15 font-semibold text-sm transition-colors disabled:opacity-50"
              >
                {busy
                  ? isAr
                    ? 'جاري الإنشاء...'
                    : 'Initializing...'
                  : isAr
                    ? 'إنشاء حساب المدير والدخول'
                    : 'Create Administrator & Enter'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="border-b border-[#1E2D47] pb-3 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-white">
                    {isAr ? 'تسجيل الدخول' : 'Sign In'}
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    {isAr ? 'أدخل بيانات حسابك المعتمد.' : 'Enter your provisioned credentials.'}
                  </p>
                </div>
                <Lock className="w-5 h-5 text-[#F0B90B] shrink-0" />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {isAr ? 'اسم المستخدم أو البريد الإلكتروني' : 'Username or Email'}
                </label>
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="username / email"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#050B15] border border-white/10 text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-400/70 focus:ring-2 focus:ring-emerald-400/10 transition"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {isAr ? 'كلمة المرور' : 'Password'}
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#050B15] border border-white/10 text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-400/70 focus:ring-2 focus:ring-emerald-400/10 transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((p) => !p)}
                    className="absolute inset-y-0 end-3 flex items-center text-slate-400 hover:text-white"
                    aria-label={isAr ? 'إظهار كلمة المرور' : 'Toggle password visibility'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 px-4 rounded-lg bg-gradient-to-r from-emerald-400 to-emerald-500 hover:from-emerald-300 hover:to-emerald-400 text-[#04110E] shadow-lg shadow-emerald-500/15 font-semibold text-sm transition-colors disabled:opacity-50"
              >
                {busy
                  ? isAr
                    ? 'جاري التحقق...'
                    : 'Signing in...'
                  : isAr
                    ? 'دخول إلى المنصة'
                    : 'Sign In'}
              </button>
            </form>
          )}

          {demoEnabled && (
            <div className="mt-5 pt-4 border-t border-[#1E2D47] flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="text-xs text-slate-400">
                {isAr
                  ? 'هل تريد معاينة المنصة ببيانات تجريبية معزولة؟'
                  : 'Want to preview the member portal with isolated demo data?'}
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleDemo}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{isAr ? 'الدخول التجريبي (Demo)' : 'Enter Demo Mode'}</span>
              </button>
            </div>
          )}
        </section>
      </main>

      <footer className="relative z-10 max-w-6xl w-full mx-auto text-center text-xs text-slate-500 border-t border-white/10 pt-4">
        {isAr
          ? 'تنبيه: الإشارات لأغراض التحليل والمتابعة الفنية وليست نصيحة مالية.'
          : 'Notice: Signals are for technical market analysis only and are not financial advice.'}
      </footer>
    </div>
  );
};
