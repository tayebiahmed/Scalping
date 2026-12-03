import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { KeyRound, Plus, RefreshCw, ShieldBan, ShieldCheck, Trash2, UserPlus, Users } from 'lucide-react';
import { platformApi } from '../../engine/platformClient.ts';
import type { AccountStatus, MemberGroup, PlatformUser } from '../../engine/platformTypes.ts';
import type { Language } from '../../i18n.ts';
import { formatDateTime } from '../../utils/format.ts';

interface AdminUsersViewProps {
  lang: Language;
  currentUserId: string;
}

export const AdminUsersView: React.FC<AdminUsersViewProps> = ({ lang, currentUserId }) => {
  const isAr = lang === 'ar';
  const [users, setUsers] = useState<PlatformUser[]>([]);
  const [groups, setGroups] = useState<MemberGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [tab, setTab] = useState<'users' | 'groups'>('users');

  // Create user modal form state
  const [showCreate, setShowCreate] = useState(false);
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<'member' | 'admin'>('member');
  const [newStatus, setNewStatus] = useState<'active' | 'pending'>('active');
  const [newGroupId, setNewGroupId] = useState<string>('grp-standard');
  const [newExpiresDays, setNewExpiresDays] = useState<string>('30');
  const [newNotes, setNewNotes] = useState('');

  // Reset password modal state
  const [resetTarget, setResetTarget] = useState<PlatformUser | null>(null);
  const [resetPwd, setResetPwd] = useState('');

  // Group edit state
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [groupMaxSignals, setGroupMaxSignals] = useState(25);
  const [editingGroupId, setEditingGroupId] = useState<string | undefined>(undefined);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await platformApi.listUsers();
    if (!res.ok || !res.data) {
      setError(res.error || 'Failed to load users');
      setLoading(false);
      return;
    }
    setUsers(res.data.users || []);
    setGroups(res.data.groups || []);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      if (statusFilter && u.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          u.username.toLowerCase().includes(q) ||
          u.displayName.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [search, statusFilter, users]);

  const groupMap = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    const days = Number(newExpiresDays);
    const expiresAt =
      newRole === 'member' && Number.isFinite(days) && days > 0
        ? Date.now() + days * 24 * 3_600_000
        : null;

    const res = await platformApi.createUser({
      displayName: newDisplayName.trim() || newUsername.trim(),
      username: newUsername.trim(),
      email: newEmail.trim(),
      password: newPassword,
      role: newRole,
      status: newStatus,
      groupId: newRole === 'admin' ? null : newGroupId,
      expiresAt,
      adminNotes: newNotes,
    });
    if (!res.ok) {
      setError(res.error || 'Failed to create account');
      return;
    }
    setShowCreate(false);
    setNewDisplayName('');
    setNewUsername('');
    setNewEmail('');
    setNewPassword('');
    setNewNotes('');
    setFeedback(isAr ? 'تم إنشاء الحساب بنجاح' : 'Account created');
    await loadAll();
  };

  const handleToggleStatus = async (u: PlatformUser) => {
    setError(null);
    const res =
      u.status === 'active'
        ? await platformApi.suspendUser(u.id)
        : await platformApi.activateUser(u.id);
    if (!res.ok) {
      setError(res.error || 'Status update failed');
      return;
    }
    setFeedback(
      isAr ? `تم تحديث حالة ${u.username}` : `Updated account status for ${u.username}`
    );
    await loadAll();
  };

  const handleGroupChange = async (u: PlatformUser, groupId: string) => {
    setError(null);
    const res = await platformApi.updateUser(u.id, { groupId: groupId || null });
    if (!res.ok) {
      setError(res.error || 'Group update failed');
      return;
    }
    await loadAll();
  };

  const handleExtendDays = async (u: PlatformUser, days: number | null) => {
    setError(null);
    const base = u.expiresAt && u.expiresAt > Date.now() ? u.expiresAt : Date.now();
    const res = await platformApi.updateUser(u.id, {
      expiresAt: days === null ? null : base + days * 24 * 3_600_000,
      status: 'active',
    });
    if (!res.ok) {
      setError(res.error || 'Failed to update expiry');
      return;
    }
    setFeedback(isAr ? `تم تحديث صلاحية ${u.username}` : `Updated expiry for ${u.username}`);
    await loadAll();
  };

  const handleRevokeSessions = async (u: PlatformUser) => {
    setError(null);
    const res = await platformApi.revokeUserSessions(u.id);
    if (!res.ok) {
      setError(res.error || 'Failed to revoke sessions');
      return;
    }
    setFeedback(
      isAr
        ? `تم إنهاء ${res.data?.revokedCount ?? 0} جلسة نشطة للمستخدم ${u.username}`
        : `Revoked ${res.data?.revokedCount ?? 0} active session(s) for ${u.username}`
    );
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setError(null);
    const res = await platformApi.resetUserPassword(resetTarget.id, resetPwd);
    if (!res.ok) {
      setError(res.error || 'Password reset failed');
      return;
    }
    setFeedback(
      isAr
        ? `تم تعيين كلمة المرور الجديدة وإنهاء جلسات ${resetTarget.username}`
        : `Password reset and sessions revoked for ${resetTarget.username}`
    );
    setResetTarget(null);
    setResetPwd('');
  };

  const handleDeleteUser = async (u: PlatformUser) => {
    setError(null);
    const res = await platformApi.deleteUser(u.id);
    if (!res.ok) {
      setError(res.error || 'Delete failed');
      return;
    }
    setFeedback(isAr ? `تم حذف حساب ${u.username}` : `Deleted user ${u.username}`);
    await loadAll();
  };

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim()) return;
    const res = await platformApi.upsertGroup({
      id: editingGroupId,
      name: groupName.trim(),
      description: groupDesc.trim(),
      settings: { maxSignalsVisible: groupMaxSignals },
    });
    if (!res.ok) {
      setError(res.error || 'Failed to save group');
      return;
    }
    setEditingGroupId(undefined);
    setGroupName('');
    setGroupDesc('');
    setGroupMaxSignals(25);
    setFeedback(isAr ? 'تم حفظ المجموعة' : 'Group saved');
    await loadAll();
  };

  const statusTone = (st: AccountStatus) => {
    if (st === 'active') return 'text-emerald-400';
    if (st === 'pending') return 'text-amber-300';
    if (st === 'expired') return 'text-slate-500';
    return 'text-rose-400';
  };

  return (
    <div className="space-y-5">
      {/* Header & Tabs */}
      <div className="bg-[#FFFFFF] border border-[#DCE4EF] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            {isAr ? 'إدارة الأعضاء والمجموعات والصلاحيات' : 'Members, Groups & Access Control'}
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            {isAr
              ? 'إنشاء الحسابات الخاصة، إدارة الانتهاء، الإيقاف الفوري، وإنهاء الجلسات من الخادم.'
              : 'Provision private member accounts, manage expiry, suspend access, and revoke active sessions.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex bg-[#F3F6FB] border border-[#DCE4EF] rounded-lg p-1 text-xs">
            <button
              type="button"
              onClick={() => setTab('users')}
              className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap ${
                tab === 'users' ? 'bg-[#DCE4EF] text-slate-900' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              {isAr ? 'الأعضاء والحسابات' : 'Accounts'} ({users.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('groups')}
              className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap ${
                tab === 'groups' ? 'bg-[#DCE4EF] text-slate-900' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              {isAr ? 'المجموعات' : 'Groups'} ({groups.length})
            </button>
          </div>
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#C58B16] text-[#F3F6FB] hover:bg-[#d9a608] whitespace-nowrap"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>{isAr ? 'إضافة عضو' : 'Add User'}</span>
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

      {/* Create Member Drawer */}
      {showCreate && (
        <form
          onSubmit={handleCreateUser}
          className="bg-[#FFFFFF] border border-[#C58B16]/40 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-[#DCE4EF] pb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              {isAr ? 'إنشاء حساب عضو / مدير جديد' : 'Create Provisioned Account'}
            </h3>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="text-xs text-slate-500 hover:text-slate-900"
            >
              {isAr ? 'إغلاق' : 'Close'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block text-slate-600 mb-1">{isAr ? 'الاسم المعروض' : 'Display Name'}</label>
              <input
                type="text"
                required
                value={newDisplayName}
                onChange={(e) => setNewDisplayName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900"
              />
            </div>
            <div>
              <label className="block text-slate-600 mb-1">{isAr ? 'اسم المستخدم' : 'Username'}</label>
              <input
                type="text"
                required
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                placeholder="member_01"
                className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900 font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-600 mb-1">{isAr ? 'البريد الإلكتروني' : 'Email'}</label>
              <input
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="member@domain.com"
                className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900"
              />
            </div>
            <div>
              <label className="block text-slate-600 mb-1">
                {isAr ? 'كلمة المرور (8+ أحرف)' : 'Password (8+ chars)'}
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900"
              />
            </div>
            <div>
              <label className="block text-slate-600 mb-1">{isAr ? 'الدور' : 'Role'}</label>
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as 'member' | 'admin')}
                className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900"
              >
                <option value="member">{isAr ? 'عضو (Member)' : 'Member'}</option>
                <option value="admin">{isAr ? 'مدير (Admin)' : 'Administrator'}</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-600 mb-1">{isAr ? 'الحالة الأولية' : 'Initial Status'}</label>
              <select
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value as 'active' | 'pending')}
                className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900"
              >
                <option value="active">{isAr ? 'مفعّل' : 'Active'}</option>
                <option value="pending">{isAr ? 'معلّق' : 'Pending'}</option>
              </select>
            </div>
            {newRole === 'member' && (
              <>
                <div>
                  <label className="block text-slate-600 mb-1">{isAr ? 'المجموعة' : 'Group'}</label>
                  <select
                    value={newGroupId}
                    onChange={(e) => setNewGroupId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900"
                  >
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">
                    {isAr ? 'مدة الصلاحية بالأيام (0 = مفتوح)' : 'Expiry Days (0 = Unlimited)'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={newExpiresDays}
                    onChange={(e) => setNewExpiresDays(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900 font-mono"
                  />
                </div>
              </>
            )}
            <div>
              <label className="block text-slate-600 mb-1">{isAr ? 'ملاحظات إدارية' : 'Admin Notes'}</label>
              <input
                type="text"
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-4 py-2 text-xs rounded-lg border border-[#DCE4EF] text-slate-600"
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#C58B16] text-[#F3F6FB]"
            >
              {isAr ? 'حفظ وإنشاء الحساب' : 'Create Account'}
            </button>
          </div>
        </form>
      )}

      {/* Password Reset Inline Modal */}
      {resetTarget && (
        <form
          onSubmit={handleResetPasswordSubmit}
          className="bg-[#FFFFFF] border border-[#C58B16]/50 rounded-xl p-4 flex flex-wrap items-end gap-3"
        >
          <div className="flex-1 min-w-[220px]">
            <label className="block text-xs text-slate-600 mb-1">
              {isAr
                ? `كلمة مرور جديدة للمستخدم ${resetTarget.username} (سيتم طرد جلساته الحالية)`
                : `New password for ${resetTarget.username} (revokes existing sessions)`}
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={resetPwd}
              onChange={(e) => setResetPwd(e.target.value)}
              placeholder="8+ characters"
              className="w-full px-3 py-2 text-xs rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#C58B16] text-[#F3F6FB]"
          >
            {isAr ? 'تعيين' : 'Apply'}
          </button>
          <button
            type="button"
            onClick={() => {
              setResetTarget(null);
              setResetPwd('');
            }}
            className="px-3 py-2 text-xs rounded-lg border border-[#DCE4EF] text-slate-600"
          >
            {isAr ? 'إلغاء' : 'Cancel'}
          </button>
        </form>
      )}

      {tab === 'users' ? (
        <div className="space-y-3">
          {/* Filters */}
          <div className="bg-[#FFFFFF] border border-[#DCE4EF] rounded-xl p-3 flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isAr ? 'بحث بالاسم أو البريد...' : 'Search username or email...'}
              className="flex-1 min-w-[200px] px-3 py-2 text-xs rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-700"
            >
              <option value="">{isAr ? 'كل الحالات' : 'All Statuses'}</option>
              <option value="active">{isAr ? 'مفعّل' : 'Active'}</option>
              <option value="pending">{isAr ? 'معلّق' : 'Pending'}</option>
              <option value="suspended">{isAr ? 'موقوف' : 'Suspended'}</option>
              <option value="expired">{isAr ? 'منتهي' : 'Expired'}</option>
            </select>
            <button
              type="button"
              onClick={loadAll}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs rounded-lg border border-[#DCE4EF] text-slate-600 hover:text-slate-900"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isAr ? 'تحديث' : 'Refresh'}</span>
            </button>
          </div>

          {/* Users Table */}
          <div className="bg-[#FFFFFF] border border-[#DCE4EF] rounded-xl overflow-x-auto">
            {loading ? (
              <div className="p-6 text-xs text-slate-500">{isAr ? 'جاري التحميل...' : 'Loading...'}</div>
            ) : filteredUsers.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">
                {isAr ? 'لا يوجد مستخدمون مطابقون' : 'No matching users'}
              </div>
            ) : (
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#DCE4EF] text-slate-500">
                    <th className="py-3 px-4 text-start font-medium">{isAr ? 'المستخدم' : 'Account'}</th>
                    <th className="py-3 px-4 text-start font-medium">{isAr ? 'الدور والحالة' : 'Role & Status'}</th>
                    <th className="py-3 px-4 text-start font-medium">{isAr ? 'المجموعة' : 'Group'}</th>
                    <th className="py-3 px-4 text-start font-medium">{isAr ? 'الانتهاء / آخر دخول' : 'Expiry / Last Login'}</th>
                    <th className="py-3 px-4 text-end font-medium">{isAr ? 'إجراءات' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((u) => (
                    <tr key={u.id} className="border-b border-[#DCE4EF]/60 last:border-0 hover:bg-[#101A2E]">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{u.displayName}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          @{u.username} · {u.email}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-700 uppercase">{u.role}</div>
                        <div className={`text-[11px] font-medium ${statusTone(u.status)}`}>
                          {u.status}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        {u.role === 'admin' ? (
                          <span className="text-slate-500">{isAr ? 'صلاحية كاملة' : 'Full Access'}</span>
                        ) : (
                          <select
                            value={u.groupId || ''}
                            onChange={(e) => handleGroupChange(u, e.target.value)}
                            className="px-2 py-1 rounded bg-[#F3F6FB] border border-[#DCE4EF] text-slate-700 text-xs"
                          >
                            {groups.map((g) => (
                              <option key={g.id} value={g.id}>
                                {g.name}
                              </option>
                            ))}
                          </select>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[11px] text-slate-600">
                        <div>
                          {u.expiresAt
                            ? `${isAr ? 'ينتهي:' : 'Exp:'} ${formatDateTime(u.expiresAt, lang)}`
                            : isAr
                              ? 'دائم'
                              : 'Unlimited'}
                        </div>
                        <div className="text-slate-500">
                          {u.lastLoginAt
                            ? `${isAr ? 'دخول:' : 'Seen:'} ${formatDateTime(u.lastLoginAt, lang)}`
                            : isAr
                              ? 'لم يدخل بعد'
                              : 'Never'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-end">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {u.id !== currentUserId && (
                            <button
                              type="button"
                              onClick={() => handleToggleStatus(u)}
                              title={u.status === 'active' ? 'Suspend' : 'Activate'}
                              className="px-2 py-1 rounded border border-[#DCE4EF] text-slate-700 hover:border-slate-500"
                            >
                              {u.status === 'active' ? (
                                <ShieldBan className="w-3.5 h-3.5 text-amber-400" />
                              ) : (
                                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                              )}
                            </button>
                          )}
                          {u.role !== 'admin' && (
                            <button
                              type="button"
                              onClick={() => handleExtendDays(u, 30)}
                              className="px-2 py-1 rounded border border-[#DCE4EF] text-[11px] text-slate-700 hover:border-slate-500"
                            >
                              +30d
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setResetTarget(u);
                              setResetPwd('');
                            }}
                            title={isAr ? 'تغيير كلمة المرور' : 'Reset password'}
                            className="px-2 py-1 rounded border border-[#DCE4EF] text-slate-700 hover:border-slate-500"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRevokeSessions(u)}
                            className="px-2 py-1 rounded border border-[#DCE4EF] text-[11px] text-slate-600 hover:border-rose-500/40"
                          >
                            {isAr ? 'طرد الجلسات' : 'Revoke'}
                          </button>
                          {u.id !== currentUserId && (
                            <button
                              type="button"
                              onClick={() => handleDeleteUser(u)}
                              title={isAr ? 'حذف' : 'Delete'}
                              className="px-2 py-1 rounded border border-[#DCE4EF] text-rose-400 hover:border-rose-500/50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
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
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Group List */}
          <div className="lg:col-span-7 space-y-3">
            {groups.map((g) => (
              <div
                key={g.id}
                className="bg-[#FFFFFF] border border-[#DCE4EF] rounded-xl p-4 flex items-center justify-between gap-4"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#C58B16]" />
                    <span className="font-semibold text-slate-900 text-sm">{g.name}</span>
                    <span className="text-xs font-mono text-slate-500">{g.id}</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">{g.description || '—'}</p>
                  <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
                    {isAr ? 'حد الإشارات المرئية:' : 'Max visible signals:'}{' '}
                    {g.settings.maxSignalsVisible} · TF: {g.settings.allowedTimeframes.join(', ')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingGroupId(g.id);
                    setGroupName(g.name);
                    setGroupDesc(g.description);
                    setGroupMaxSignals(g.settings.maxSignalsVisible);
                  }}
                  className="px-3 py-1.5 text-xs rounded-lg border border-[#DCE4EF] text-slate-700 hover:border-[#C58B16]/50"
                >
                  {isAr ? 'تعديل' : 'Edit'}
                </button>
              </div>
            ))}
          </div>

          {/* Group Editor */}
          <form
            onSubmit={handleSaveGroup}
            className="lg:col-span-5 bg-[#FFFFFF] border border-[#DCE4EF] rounded-xl p-5 space-y-4 self-start"
          >
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#C58B16]" />
              <span>
                {editingGroupId
                  ? isAr
                    ? 'تعديل المجموعة'
                    : 'Edit Group'
                  : isAr
                    ? 'إنشاء مجموعة جديدة'
                    : 'Create Member Group'}
              </span>
            </h3>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-600 mb-1">{isAr ? 'اسم المجموعة' : 'Name'}</label>
                <input
                  type="text"
                  required
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">{isAr ? 'الوصف' : 'Description'}</label>
                <input
                  type="text"
                  value={groupDesc}
                  onChange={(e) => setGroupDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">
                  {isAr ? 'الحد الأقصى للإشارات المرئية' : 'Max Signals Visible'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={groupMaxSignals}
                  onChange={(e) => setGroupMaxSignals(Number(e.target.value) || 25)}
                  className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900 font-mono"
                />
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                className="flex-1 py-2 px-4 text-xs font-semibold rounded-lg bg-[#C58B16] text-[#F3F6FB]"
              >
                {isAr ? 'حفظ المجموعة' : 'Save Group'}
              </button>
              {editingGroupId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingGroupId(undefined);
                    setGroupName('');
                    setGroupDesc('');
                  }}
                  className="py-2 px-3 text-xs rounded-lg border border-[#DCE4EF] text-slate-600"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
              )}
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
