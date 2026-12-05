import React, { useState } from 'react';
import { Activity, ArrowLeft, ArrowUpRight, Eye, EyeOff, Globe, KeyRound, Lock, Mail, Play, ShieldCheck, Sparkles, TrendingUp } from 'lucide-react';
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
  const [adminDisplayName, setAdminDisplayName] = useState('مدير المنصة');
  const [adminUsername, setAdminUsername] = useState('admin');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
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
    if (adminPassword.length < 10) {
      setError(isAr ? 'يجب أن تكون كلمة مرور المدير 10 أحرف على الأقل' : 'Administrator password must be at least 8 characters');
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
    if (!isAr) return raw || 'Invalid username/email or password.';
    if (status === 429) return 'محاولات دخول متكررة؛ انتظر بضع دقائق ثم أعد المحاولة.';
    if (raw?.toLowerCase().includes('expired')) return 'انتهت صلاحية العضوية؛ تواصل مع مدير المنصة.';
    if (raw?.toLowerCase().includes('inactive')) return 'الحساب غير نشط حالياً؛ تواصل مع مدير المنصة.';
    if (status === 401 || raw?.toLowerCase().includes('invalid')) return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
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
      setError(isAr ? 'أدخل اسم المستخدم أو البريد وكلمة المرور' : 'Enter your username/email and password');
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
        setError(res.error || (isAr ? 'الوضع التجريبي معطّل حالياً' : 'Demo mode is currently disabled'));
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
      className="login-trading-scene relative min-h-screen overflow-hidden px-4 py-8 sm:px-6"
    >
      <div className="login-ambient login-ambient-one" />
      <div className="login-ambient login-ambient-two" />
      <div className="login-grid-overlay" />

      <button
        type="button"
        onClick={onToggleLang}
        className="absolute top-5 end-5 z-30 inline-flex items-center gap-2 rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2 text-xs font-semibold text-slate-200 backdrop-blur-xl transition hover:border-emerald-400/50 hover:text-white"
      >
        <Globe className="h-4 w-4 text-amber-300" />
        <span>{isAr ? 'English' : 'العربية'}</span>
      </button>

      <main className="relative z-10 mx-auto flex min-h-[calc(100vh-4rem)] w-full max-w-xl flex-col items-center justify-center">
        <header className="mb-5 flex flex-col items-center text-center">
          <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-300/30 bg-gradient-to-br from-emerald-300 via-emerald-500 to-teal-700 text-xs font-black tracking-tight text-[#04110E] shadow-[0_0_28px_rgba(16,185,129,.28)]">
            CS
          </div>
          <h1 className="text-base font-bold tracking-[.025em] text-white sm:text-lg">{isAr ? 'المنصة' : 'Platform'}</h1>
          <div className="mt-2 h-px w-16 bg-gradient-to-r from-transparent via-emerald-400/70 to-transparent" />
        </header>

        <section className="login-auth-card relative w-full overflow-hidden rounded-[1.7rem] border border-white/10 bg-[#091321]/90 p-5 shadow-[0_28px_100px_rgba(0,0,0,.55)] backdrop-blur-2xl sm:p-7">
          <div className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-emerald-300/80 to-transparent" />

          <div className="login-market-art relative mb-5 flex h-36 items-center justify-center overflow-hidden rounded-2xl border border-white/[0.07] bg-[#07101d]/80 sm:h-40">
            <div className="login-art-orbit login-art-orbit-a" />
            <div className="login-art-orbit login-art-orbit-b" />
            <svg className="relative z-10 h-full w-full" viewBox="0 0 520 180" fill="none" role="img" aria-label={isAr ? 'رسم بياني تجريدي لحركة السوق' : 'Abstract market chart illustration'}>
              <defs>
                <linearGradient id="loginLine" x1="50" y1="140" x2="470" y2="25" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#10B981" stopOpacity="0.05" />
                  <stop offset=".55" stopColor="#34D399" />
                  <stop offset="1" stopColor="#FBBF24" />
                </linearGradient>
                <linearGradient id="loginArea" x1="260" y1="24" x2="260" y2="165" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#10B981" stopOpacity=".2" />
                  <stop offset="1" stopColor="#10B981" stopOpacity="0" />
                </linearGradient>
              </defs>
              {[35, 75, 115, 155].map((y) => <path key={y} d={`M18 ${y} H502`} stroke="#64748B" strokeOpacity=".12" strokeDasharray="3 7" />)}
              {[
                [58, 112, 24, 14], [103, 92, 34, 18], [148, 103, 27, 13], [194, 68, 37, 20],
                [244, 80, 28, 15], [290, 48, 35, 19], [340, 61, 27, 15], [384, 31, 34, 19], [435, 43, 28, 14],
              ].map(([x, y, h, w], i) => (
                <g key={i} opacity={i === 8 ? .95 : .72}>
                  <path d={`M${x + w / 2} ${y - 13} V${y + h + 13}`} stroke={i % 3 === 0 ? '#FBBF24' : '#34D399'} strokeWidth="1.5" />
                  <rect x={x} y={y} width={w} height={h} rx="3" fill={i % 3 === 0 ? '#FBBF24' : '#10B981'} fillOpacity=".78" />
                </g>
              ))}
              <path d="M28 145 C78 137 82 118 119 124 S177 107 207 91 S258 105 287 76 S336 87 366 59 S418 62 490 22 V170 H28 Z" fill="url(#loginArea)" />
              <path d="M28 145 C78 137 82 118 119 124 S177 107 207 91 S258 105 287 76 S336 87 366 59 S418 62 490 22" stroke="url(#loginLine)" strokeWidth="3" strokeLinecap="round" />
              <circle cx="490" cy="22" r="5" fill="#FBBF24" />
              <circle cx="490" cy="22" r="12" stroke="#FBBF24" strokeOpacity=".35" />
            </svg>
            <div className="absolute bottom-3 start-3 z-20 flex items-center gap-2 rounded-lg border border-emerald-400/20 bg-[#07151a]/85 px-2.5 py-1.5 text-[10px] font-semibold text-emerald-300 shadow-lg backdrop-blur-md">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_10px_#34D399]" />
              <Activity className="h-3 w-3" />
              {isAr ? 'تحليل السوق والإشارات' : 'MARKET INTELLIGENCE'}
            </div>
            <div className="absolute bottom-3 end-3 z-20 flex items-center gap-1.5 rounded-lg border border-amber-300/20 bg-[#17150d]/85 px-2.5 py-1.5 text-[10px] font-bold text-amber-200 shadow-lg backdrop-blur-md">
              <TrendingUp className="h-3 w-3" />
              {isAr ? 'رصد الفرص' : 'OPPORTUNITY RADAR'}
            </div>
            <Sparkles className="absolute end-[16%] top-5 h-4 w-4 animate-pulse text-amber-200/80" />
          </div>

          {!needsAdminSetup && (
            <p className="mb-5 text-center text-xs leading-6 text-slate-300 sm:text-sm">
              {isAr
                ? 'تسجيل الدخول مخصص للمدير والأعضاء المعتمدين من لوحة الإدارة فقط.'
                : 'Sign-in is reserved for the administrator and members approved through the admin panel only.'}
            </p>
          )}

          {notice && <div role="status" className="mb-4 rounded-xl border border-emerald-400/25 bg-emerald-400/10 p-3 text-xs leading-6 text-emerald-200">{notice}</div>}

          {error && (
            <div role="alert" className="mb-4 rounded-xl border border-rose-500/30 bg-rose-950/50 p-3 text-xs leading-relaxed text-rose-200">
              {error}
            </div>
          )}

          {needsAdminSetup ? (
            <form onSubmit={handleBootstrap} className="space-y-3.5">
              <div className="mb-4 flex items-center gap-2 border-b border-white/10 pb-3">
                <ShieldCheck className="h-5 w-5 text-emerald-300" />
                <div>
                  <h2 className="text-sm font-bold text-white">{isAr ? 'إعداد حساب المدير الأول' : 'Initialize Primary Admin'}</h2>
                  <p className="mt-1 text-[11px] text-slate-400">{isAr ? 'هذه الخطوة تظهر عند التهيئة الأولى فقط.' : 'This step is available only during first-time setup.'}</p>
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">{isAr ? 'الاسم المعروض' : 'Display Name'}</label>
                <input type="text" required value={adminDisplayName} onChange={(e) => setAdminDisplayName(e.target.value)} className="login-field" />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">{isAr ? 'اسم المستخدم' : 'Username'}</label>
                  <input type="text" required value={adminUsername} onChange={(e) => setAdminUsername(e.target.value)} placeholder="admin" className="login-field" />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">{isAr ? 'البريد الإلكتروني' : 'Email'}</label>
                  <input type="email" required value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} placeholder="admin@domain.com" className="login-field" />
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">{isAr ? 'كلمة المرور' : 'Password'}</label>
                <div className="relative">
                  <input type={showPassword ? 'text' : 'password'} required minLength={10} value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} placeholder="••••••••••••" className="login-field pe-11" />
                  <button type="button" onClick={() => setShowPassword((v) => !v)} className="absolute inset-y-0 end-3 flex items-center text-slate-400 hover:text-white" aria-label={isAr ? 'إظهار كلمة المرور' : 'Toggle password visibility'}>
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <button type="submit" disabled={busy} className="login-submit">
                {busy ? (isAr ? 'جاري الإنشاء...' : 'Initializing...') : (isAr ? 'إنشاء حساب المدير والدخول' : 'Create Administrator & Enter')}
                <ArrowUpRight className="h-4 w-4" />
              </button>
            </form>

          ) : authMode === 'forgot' ? (
            <form onSubmit={handleForgotPassword} className="space-y-4">
              <div className="mb-4 text-center"><Mail className="mx-auto mb-3 h-7 w-7 text-emerald-300" /><h2 className="text-base font-bold text-white">{isAr ? 'استعادة كلمة المرور' : 'Password recovery'}</h2><p className="mt-2 text-[11px] leading-6 text-slate-400">{isAr ? 'أدخل بريد المدير المسجل لإرسال رابط استعادة آمن.' : 'Enter the administrator email to receive a secure recovery link.'}</p></div>
              <input type="email" required autoComplete="email" value={recoveryEmail} onChange={(e) => setRecoveryEmail(e.target.value)} placeholder={isAr ? 'البريد الإلكتروني للمدير' : 'Administrator email'} className="login-field" />
              <button type="submit" disabled={busy} className="login-submit">{busy ? (isAr ? 'جارٍ الإرسال...' : 'Sending...') : (isAr ? 'إرسال رابط الاستعادة' : 'Send recovery link')}<ArrowUpRight className="h-4 w-4" /></button>
              <button type="button" onClick={() => { setAuthMode('login'); setError(null); setNotice(null); }} className="mx-auto flex items-center gap-2 pt-1 text-xs text-slate-400 transition hover:text-white"><ArrowLeft className="h-3.5 w-3.5" />{isAr ? 'العودة لتسجيل الدخول' : 'Back to sign in'}</button>
            </form>
          ) : authMode === 'reset' ? (
            <form onSubmit={handleResetPassword} className="space-y-4">
              <div className="mb-4 text-center"><KeyRound className="mx-auto mb-3 h-7 w-7 text-emerald-300" /><h2 className="text-base font-bold text-white">{isAr ? 'تعيين كلمة مرور جديدة' : 'Set a new password'}</h2><p className="mt-2 text-[11px] text-slate-400">{isAr ? 'اختر كلمة مرور من 10 أحرف على الأقل.' : 'Choose a password with at least 10 characters.'}</p></div>
              <input type="password" required minLength={10} autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder={isAr ? 'كلمة المرور الجديدة' : 'New password'} className="login-field" />
              <button type="submit" disabled={busy || !resetToken} className="login-submit">{busy ? (isAr ? 'جارٍ التحديث...' : 'Updating...') : (isAr ? 'حفظ كلمة المرور الجديدة' : 'Save new password')}<ArrowUpRight className="h-4 w-4" /></button>
              {!resetToken && <p className="text-center text-xs text-rose-300">{isAr ? 'رمز الاستعادة غير موجود في الرابط.' : 'The recovery token is missing.'}</p>}
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
                <div>
                  <h2 className="text-base font-bold text-white">{isAr ? 'تسجيل الدخول' : 'Sign In'}</h2>
                  <p className="mt-1 text-[11px] text-slate-400">{isAr ? 'أدخل بيانات حسابك المعتمد.' : 'Enter your approved account credentials.'}</p>
                </div>
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-300/20 bg-amber-300/10 text-amber-200">
                  <Lock className="h-4 w-4" />
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">{isAr ? 'اسم المستخدم أو البريد الإلكتروني' : 'Username or Email'}</label>
                <input type="text" required autoComplete="username" value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder={isAr ? 'اسم المستخدم أو البريد' : 'username / email'} className="login-field" />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">{isAr ? 'كلمة المرور' : 'Password'}</label>
                <div className="relative">
                  <input type={showPassword ? 'text' : 'password'} required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" className="login-field pe-11" />
                  <button type="button" onClick={() => setShowPassword((v) => !v)} className="absolute inset-y-0 end-3 flex items-center text-slate-400 transition hover:text-white" aria-label={isAr ? 'إظهار كلمة المرور' : 'Toggle password visibility'}>
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <button type="submit" disabled={busy} className="login-submit">
                {busy ? (isAr ? 'جاري التحقق...' : 'Signing in...') : (isAr ? 'دخول إلى المنصة' : 'Sign In')}
                <ArrowUpRight className="h-4 w-4" />
              </button>
              <button type="button" onClick={() => { setAuthMode('forgot'); setError(null); setNotice(null); }} className="w-full pt-1 text-center text-xs font-semibold text-emerald-300 transition hover:text-emerald-200 hover:underline">{isAr ? 'نسيت كلمة المرور؟' : 'Forgot password?'}</button>
            </form>
          )}

          {demoEnabled && authMode === 'login' && (
            <div className="mt-5 flex flex-col items-center justify-between gap-3 border-t border-white/10 pt-4 sm:flex-row">
              <span className="text-center text-[11px] text-slate-400">{isAr ? 'معاينة ببيانات تجريبية معزولة' : 'Preview with isolated demo data'}</span>
              <button type="button" disabled={busy} onClick={handleDemo} className="inline-flex items-center gap-2 rounded-xl border border-amber-400/25 bg-amber-400/10 px-4 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-400/20 disabled:opacity-50">
                <Play className="h-3.5 w-3.5" />
                {isAr ? 'الدخول التجريبي' : 'Demo Mode'}
              </button>
            </div>
          )}
        </section>

        <p className="mt-5 max-w-md text-center text-[10px] leading-5 text-slate-500">
          {isAr ? 'بيانات السوق والإشارات لأغراض التحليل والمتابعة والمحاكاة فقط.' : 'Market data and signals are provided for analysis, monitoring and simulation only.'}
        </p>
      </main>
    </div>
  );
};
