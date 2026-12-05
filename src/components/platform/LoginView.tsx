import React, { useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Globe, KeyRound, Lock, Mail, Play, ShieldCheck, UserCheck } from 'lucide-react';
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
  const [authMode, setAuthMode] = useState<'login' | 'forgot' | 'reset'>(() => new URLSearchParams(window.location.search).has('token') ? 'reset' : 'login');
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [resetToken, setResetToken] = useState(() => new URLSearchParams(window.location.search).get('token') || '');
  const [newPassword, setNewPassword] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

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

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault(); setError(null); setNotice(null); setBusy(true);
    try {
      const res = await platformApi.requestPasswordReset(recoveryEmail.trim());
      if (!res.ok) { setError(res.error || (isAr ? 'تعذر إرسال الطلب حالياً.' : 'Unable to submit request.')); return; }
      setNotice(isAr ? 'إذا كان البريد مرتبطاً بحساب المدير فسيصلك رابط الاستعادة.' : 'If the email belongs to the administrator, a recovery link will be sent.');
    } finally { setBusy(false); }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault(); setError(null);
    if (newPassword.length < 10) { setError(isAr ? 'كلمة المرور الجديدة يجب ألا تقل عن 10 أحرف.' : 'Use at least 10 characters.'); return; }
    setBusy(true);
    try {
      const res = await platformApi.resetPassword(resetToken, newPassword);
      if (!res.ok) { setError(res.error || (isAr ? 'الرابط غير صالح أو منتهي.' : 'The link is invalid or expired.')); return; }
      window.history.replaceState({}, '', window.location.pathname);
      setAuthMode('login'); setResetToken(''); setNewPassword(''); setPassword('');
      setNotice(isAr ? 'تم تغيير كلمة المرور. يمكنك تسجيل الدخول الآن.' : 'Password updated. You can sign in now.');
    } finally { setBusy(false); }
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
      className="relative flex min-h-screen flex-col justify-center overflow-hidden bg-[radial-gradient(ellipse_at_15%_10%,rgba(16,185,129,0.16),transparent_34%),radial-gradient(ellipse_at_85%_85%,rgba(240,185,11,0.10),transparent_30%),#050914] px-4 py-6 text-slate-100 sm:px-8"
    >
      <header className="relative z-10 mx-auto flex w-full max-w-md items-center justify-center pb-3">
        <div className="absolute end-0"><button type="button" onClick={onToggleLang} className="inline-flex items-center gap-2 rounded-lg border border-[#1E2D47] bg-[#0B1220] px-3 py-2 text-xs text-slate-200 transition hover:border-[#F0B90B]/50"><Globe className="h-3.5 w-3.5 text-[#F0B90B]" /><span>{isAr ? 'English' : 'العربية'}</span></button></div>
        <div className="text-center"><div className="mx-auto mb-2 flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-300 via-emerald-500 to-teal-700 text-xs font-black text-[#04110E] shadow-[0_0_30px_rgba(16,185,129,.28)]">S</div><h1 className="text-xl font-bold tracking-wide text-white">{isAr ? 'المنصة' : 'Platform'}</h1></div>
      </header>
      <main className="relative z-10 mx-auto my-auto flex w-full max-w-md flex-col justify-center py-5">
        {/* Right Form Card */}
        <section className="relative w-full overflow-hidden bg-[#0B1321]/90 border border-white/10 rounded-[1.75rem] p-6 sm:p-8 lg:p-9 flex flex-col justify-center shadow-[0_24px_80px_rgba(0,0,0,0.42)] backdrop-blur-2xl before:absolute before:inset-x-8 before:top-0 before:h-px before:bg-gradient-to-r before:from-transparent before:via-emerald-400/70 before:to-transparent">
          {notice && <div role="status" className="mb-4 rounded-xl border border-emerald-400/25 bg-emerald-400/10 px-4 py-3 text-xs leading-6 text-emerald-200">{notice}</div>}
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
          ) : authMode === 'forgot' ? (
            <form onSubmit={handleForgotPassword} className="space-y-5">
              <div className="text-center"><Mail className="mx-auto mb-3 h-8 w-8 text-emerald-300" /><h2 className="text-lg font-semibold text-white">{isAr ? 'استعادة كلمة المرور' : 'Password recovery'}</h2><p className="mt-2 text-xs leading-6 text-slate-400">{isAr ? 'أدخل بريد المدير المسجل لإرسال رابط استعادة آمن.' : 'Enter the administrator email to receive a secure recovery link.'}</p></div>
              <input type="email" required autoComplete="email" value={recoveryEmail} onChange={(e) => setRecoveryEmail(e.target.value)} placeholder={isAr ? 'البريد الإلكتروني للمدير' : 'Administrator email'} className="w-full rounded-xl border border-white/10 bg-[#050B15] px-4 py-3 text-sm text-white outline-none transition focus:border-emerald-400/70" />
              <button type="submit" disabled={busy} className="w-full rounded-xl bg-gradient-to-r from-emerald-400 to-teal-400 px-4 py-3 text-sm font-bold text-[#04110E] shadow-lg shadow-emerald-500/15 disabled:opacity-50">{busy ? (isAr ? 'جارٍ الإرسال...' : 'Sending...') : (isAr ? 'إرسال رابط الاستعادة' : 'Send recovery link')}</button>
              <button type="button" onClick={() => { setAuthMode('login'); setError(null); setNotice(null); }} className="mx-auto flex items-center gap-2 text-xs text-slate-400 transition hover:text-white"><ArrowLeft className="h-3.5 w-3.5" />{isAr ? 'العودة لتسجيل الدخول' : 'Back to sign in'}</button>
            </form>
          ) : authMode === 'reset' ? (
            <form onSubmit={handleResetPassword} className="space-y-5">
              <div className="text-center"><KeyRound className="mx-auto mb-3 h-8 w-8 text-emerald-300" /><h2 className="text-lg font-semibold text-white">{isAr ? 'تعيين كلمة مرور جديدة' : 'Set a new password'}</h2><p className="mt-2 text-xs text-slate-400">{isAr ? 'يجب أن تتكون من 10 أحرف على الأقل.' : 'Use at least 10 characters.'}</p></div>
              <input type="password" required minLength={10} autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder={isAr ? 'كلمة المرور الجديدة' : 'New password'} className="w-full rounded-xl border border-white/10 bg-[#050B15] px-4 py-3 text-sm text-white outline-none transition focus:border-emerald-400/70" />
              <button type="submit" disabled={busy || !resetToken} className="w-full rounded-xl bg-gradient-to-r from-emerald-400 to-teal-400 px-4 py-3 text-sm font-bold text-[#04110E] shadow-lg shadow-emerald-500/15 disabled:opacity-50">{busy ? (isAr ? 'جارٍ التحديث...' : 'Updating...') : (isAr ? 'حفظ كلمة المرور الجديدة' : 'Save new password')}</button>
              {!resetToken && <p className="text-center text-xs text-rose-300">{isAr ? 'رمز الاستعادة غير موجود في الرابط.' : 'The recovery token is missing.'}</p>}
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
              <button type="button" onClick={() => { setAuthMode('forgot'); setError(null); setNotice(null); }} className="w-full pt-1 text-center text-xs font-medium text-emerald-300 transition hover:text-emerald-200 hover:underline">{isAr ? 'نسيت كلمة المرور؟' : 'Forgot password?'}</button>
            </form>
          )}

          {demoEnabled && authMode === 'login' && (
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
