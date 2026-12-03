import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  CheckCheck,
  Clock,
  Globe,
  Lock,
  Palette,
  PhoneCall,
  Search,
  Shield,
  Trash2,
  UserX,
} from 'lucide-react';
import { deleteUser, updatePassword } from 'firebase/auth';
import { collection, deleteDoc, doc, getDocs } from 'firebase/firestore';
import { auth, db } from '../lib/firebase.ts';
import type { AppTheme, CallRecord, NotificationItem, PublicProfile } from '../types/vynex.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useI18n } from '../i18n/I18nContext.tsx';
import { SUPPORTED_LANGUAGES } from '../i18n/languages.ts';
import {
  markAllNotificationsRead,
  markNotificationRead,
  unblockUser,
  updateMyProfile,
  updatePrivateSettings,
} from '../services/vynexService.ts';
import { VynexAvatar } from './VynexCommon.tsx';

export function NotificationsView({
  notifications,
  callHistory,
  onSelectUser,
}: {
  notifications: NotificationItem[];
  callHistory: CallRecord[];
  onSelectUser: (uid: string) => void;
}) {
  const { t, formatDateTime } = useI18n();
  const [subTab, setSubTab] = useState<'alerts' | 'calls'>('alerts');
  const unreadIds = notifications.filter((n) => !n.isRead).map((n) => n.id);

  return (
    <div className="space-y-5 pb-12">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
          <button
            type="button"
            onClick={() => setSubTab('alerts')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              subTab === 'alerts' ? 'bg-white dark:bg-neutral-800 shadow-sm' : 'text-neutral-500'
            }`}
          >
            <Bell className="w-3.5 h-3.5" />
            {t('nav.notifications')}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('calls')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              subTab === 'calls' ? 'bg-white dark:bg-neutral-800 shadow-sm' : 'text-neutral-500'
            }`}
          >
            <PhoneCall className="w-3.5 h-3.5" />
            {t('calls.history')}
          </button>
        </div>

        {subTab === 'alerts' && unreadIds.length > 0 && (
          <button
            type="button"
            onClick={() => markAllNotificationsRead(unreadIds)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
          >
            <CheckCheck className="w-4 h-4" />
            {t('notifications.markAllRead')}
          </button>
        )}
      </div>

      {subTab === 'alerts' ? (
        notifications.length === 0 ? (
          <div className="p-10 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-center text-sm text-neutral-500">
            {t('notifications.empty')}
          </div>
        ) : (
          <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 divide-y divide-neutral-100 dark:divide-neutral-800">
            {notifications.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  if (!n.isRead) void markNotificationRead(n.id);
                  if (n.actorId) onSelectUser(n.actorId);
                }}
                className={`w-full px-4 py-3.5 flex items-start gap-3 text-left transition-colors cursor-pointer ${
                  n.isRead ? '' : 'bg-indigo-50/40 dark:bg-indigo-950/20'
                }`}
              >
                <VynexAvatar src={n.actorAvatar} name={n.actorUsername || n.title} size="sm" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-neutral-950 dark:text-neutral-50">{n.title}</p>
                  {n.body && <p className="text-xs text-neutral-500 truncate mt-0.5">{n.body}</p>}
                  <p className="text-[11px] text-neutral-400 mt-1">
                    {n.createdAt ? formatDateTime(n.createdAt.toDate()) : ''}
                  </p>
                </div>
                {!n.isRead && <span className="w-2 h-2 rounded-full bg-indigo-600 mt-2 shrink-0" />}
              </button>
            ))}
          </div>
        )
      ) : callHistory.length === 0 ? (
        <div className="p-10 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-center text-sm text-neutral-500">
          No call records yet.
        </div>
      ) : (
        <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 divide-y divide-neutral-100 dark:divide-neutral-800">
          {callHistory.map((c) => (
            <div key={c.id} className="px-4 py-3.5 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold">
                  {c.callerName} → {c.calleeName}
                </p>
                <p className="text-xs text-neutral-500">
                  {c.type} · {c.status}
                  {c.durationSeconds > 0 ? ` · ${c.durationSeconds}s` : ''}
                </p>
              </div>
              <span className="text-xs text-neutral-400 tabular-nums">
                {c.createdAt ? formatDateTime(c.createdAt.toDate()) : ''}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function SettingsView({
  profilesById,
}: {
  profilesById: Record<string, PublicProfile>;
}) {
  const { profile, account, theme, setTheme, logout } = useAuth();
  const {
    t,
    language,
    translationLanguage,
    autoDetectLang,
    timeFormat,
    setLanguage,
    setTranslationLanguage,
    setAutoDetectLang,
    setTimeFormat,
    resetToDeviceLanguage,
    formatDateTime,
    formatNumber,
    formatCurrency,
  } = useI18n();

  const [section, setSection] = useState<'language' | 'privacy' | 'appearance' | 'notifications' | 'regional' | 'account'>('language');
  const [langSearch, setLangSearch] = useState('');
  const [blockedIds, setBlockedIds] = useState<string[]>([]);
  const [newPassword, setNewPassword] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    getDocs(collection(db, 'users', profile.uid, 'blockedUsers'))
      .then((s) => setBlockedIds(s.docs.map((d) => d.id)))
      .catch(() => {});
  }, [profile?.uid]);

  const filteredLangs = useMemo(() => {
    const q = langSearch.trim().toLowerCase();
    if (!q) return SUPPORTED_LANGUAGES;
    return SUPPORTED_LANGUAGES.filter(
      (l) =>
        l.nativeName.toLowerCase().includes(q) ||
        l.englishName.toLowerCase().includes(q) ||
        l.code.toLowerCase().includes(q)
    );
  }, [langSearch]);

  if (!profile || !account) return null;

  const notifySaved = (msg = t('common.success')) => {
    setFeedback(msg);
    setErrorMsg(null);
    setTimeout(() => setFeedback(null), 2200);
  };

  const handleLanguageSelect = async (code: string) => {
    setLanguage(code);
    await updateMyProfile(profile.uid, { language: code });
    notifySaved();
  };

  const handleTranslationLangSelect = async (code: string) => {
    setTranslationLanguage(code);
    await updatePrivateSettings(profile.uid, { translationLanguage: code });
    notifySaved();
  };

  const handleResetLang = async () => {
    const detected = resetToDeviceLanguage();
    await updateMyProfile(profile.uid, { language: detected });
    await updatePrivateSettings(profile.uid, { translationLanguage: detected, autoDetectLang: true });
    notifySaved();
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser || newPassword.length < 8) {
      setErrorMsg('Password must be at least 8 characters.');
      return;
    }
    try {
      await updatePassword(auth.currentUser, newPassword);
      setNewPassword('');
      notifySaved('Password updated');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Please re-authenticate recently to change password.');
    }
  };

  const handleDeleteAccount = async () => {
    if (!auth.currentUser) return;
    try {
      await deleteDoc(doc(db, 'users', profile.uid, 'private', 'account'));
      await deleteDoc(doc(db, 'users', profile.uid));
      await deleteUser(auth.currentUser);
      await logout();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Please sign in again recently before deleting your account.');
    }
  };

  const navItems = [
    { id: 'language' as const, label: t('settings.language'), icon: Globe },
    { id: 'privacy' as const, label: t('settings.privacy'), icon: Lock },
    { id: 'appearance' as const, label: t('settings.appearance'), icon: Palette },
    { id: 'notifications' as const, label: t('settings.notifications'), icon: Bell },
    { id: 'regional' as const, label: t('settings.regional'), icon: Clock },
    { id: 'account' as const, label: t('settings.account'), icon: Shield },
  ];

  return (
    <div className="space-y-5 pb-12">
      <h1 className="font-display text-2xl font-bold">{t('settings.title')}</h1>

      <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                section === item.id ? 'bg-white dark:bg-neutral-800 shadow-sm' : 'text-neutral-500'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {feedback && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-xs font-medium text-emerald-700 dark:text-emerald-300">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="px-4 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-xs font-medium text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Language & Translation Settings */}
      {section === 'language' && (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2.5 text-sm font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={autoDetectLang}
                onChange={(e) => {
                  setAutoDetectLang(e.target.checked);
                  void updatePrivateSettings(profile.uid, { autoDetectLang: e.target.checked });
                }}
                className="w-4 h-4 accent-indigo-600"
              />
              {t('settings.autoDetect')}
            </label>
            <button
              type="button"
              onClick={handleResetLang}
              className="px-3 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-semibold cursor-pointer"
            >
              {t('settings.resetDeviceLang')}
            </button>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-500 mb-1.5">
              {t('settings.translationLanguage')}
            </label>
            <select
              value={translationLanguage}
              onChange={(e) => void handleTranslationLangSelect(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-sm"
            >
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.nativeName} — {l.englishName}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-3">
            <label className="block text-xs font-semibold text-neutral-500">
              {t('settings.appLanguage')} ({SUPPORTED_LANGUAGES.length})
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={langSearch}
                onChange={(e) => setLangSearch(e.target.value)}
                placeholder={t('settings.searchLanguages')}
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-80 overflow-y-auto pr-1">
              {filteredLangs.map((l) => (
                <button
                  key={l.code}
                  type="button"
                  onClick={() => void handleLanguageSelect(l.code)}
                  className={`px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between text-xs cursor-pointer transition-colors ${
                    language === l.code
                      ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-semibold'
                      : 'border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800/50'
                  }`}
                >
                  <span>
                    {l.nativeName} <span className="text-neutral-400 font-normal">({l.englishName})</span>
                  </span>
                  {l.rtl && <span className="text-[10px] font-mono text-indigo-500">RTL</span>}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Privacy & Blocked Accounts */}
      {section === 'privacy' && (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 space-y-4">
          <label className="flex items-center justify-between py-2 cursor-pointer">
            <span className="text-sm font-medium">Private account</span>
            <input
              type="checkbox"
              checked={profile.isPrivate}
              onChange={(e) => updateMyProfile(profile.uid, { isPrivate: e.target.checked }).then(() => notifySaved())}
              className="w-4 h-4 accent-indigo-600"
            />
          </label>
          <label className="flex items-center justify-between py-2 cursor-pointer">
            <span className="text-sm font-medium">Show online status</span>
            <input
              type="checkbox"
              checked={profile.showOnlineStatus}
              onChange={(e) =>
                updateMyProfile(profile.uid, { showOnlineStatus: e.target.checked }).then(() => notifySaved())
              }
              className="w-4 h-4 accent-indigo-600"
            />
          </label>
          <label className="flex items-center justify-between py-2 cursor-pointer">
            <span className="text-sm font-medium">Read receipts</span>
            <input
              type="checkbox"
              checked={account.readReceipts}
              onChange={(e) =>
                updatePrivateSettings(profile.uid, { readReceipts: e.target.checked }).then(() => notifySaved())
              }
              className="w-4 h-4 accent-indigo-600"
            />
          </label>

          <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 space-y-2">
            <p className="text-xs font-semibold text-neutral-500">{t('settings.blocked')}</p>
            {blockedIds.length === 0 ? (
              <p className="text-xs text-neutral-400">No blocked accounts.</p>
            ) : (
              blockedIds.map((id) => {
                const u = profilesById[id];
                return (
                  <div key={id} className="flex items-center justify-between py-1.5">
                    <span className="text-xs font-medium inline-flex items-center gap-2">
                      <UserX className="w-3.5 h-3.5 text-neutral-400" />
                      {u ? `@${u.username}` : id}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        unblockUser(profile.uid, id).then(() =>
                          setBlockedIds((prev) => prev.filter((x) => x !== id))
                        )
                      }
                      className="text-xs text-indigo-600 hover:underline cursor-pointer"
                    >
                      {t('profile.unblock')}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Appearance */}
      {section === 'appearance' && (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 grid grid-cols-3 gap-3">
          {([
            { id: 'light' as AppTheme, label: t('settings.themeLight') },
            { id: 'dark' as AppTheme, label: t('settings.themeDark') },
            { id: 'system' as AppTheme, label: t('settings.themeSystem') },
          ]).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setTheme(opt.id);
                void updatePrivateSettings(profile.uid, { theme: opt.id });
                notifySaved();
              }}
              className={`py-3 px-4 rounded-xl border text-xs font-semibold cursor-pointer ${
                theme === opt.id
                  ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-300'
                  : 'border-neutral-200 dark:border-neutral-800'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}

      {/* Notifications Prefs */}
      {section === 'notifications' && (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 space-y-3">
          {([
            { key: 'notifLikes' as const, label: 'Likes' },
            { key: 'notifComments' as const, label: 'Comments' },
            { key: 'notifFollowers' as const, label: 'Followers & requests' },
            { key: 'notifMessages' as const, label: 'Messages' },
            { key: 'notifCalls' as const, label: 'Voice & video calls' },
          ]).map((row) => (
            <label key={row.key} className="flex items-center justify-between py-2 cursor-pointer">
              <span className="text-sm font-medium">{row.label}</span>
              <input
                type="checkbox"
                checked={account[row.key] !== false}
                onChange={(e) =>
                  updatePrivateSettings(profile.uid, { [row.key]: e.target.checked }).then(() =>
                    notifySaved()
                  )
                }
                className="w-4 h-4 accent-indigo-600"
              />
            </label>
          ))}
        </div>
      )}

      {/* Regional & Date/Time */}
      {section === 'regional' && (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 space-y-4">
          <div className="flex gap-3">
            {(['12h', '24h'] as const).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => {
                  setTimeFormat(fmt);
                  void updatePrivateSettings(profile.uid, { timeFormat: fmt });
                  notifySaved();
                }}
                className={`px-4 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                  timeFormat === fmt
                    ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-600'
                    : 'border-neutral-200 dark:border-neutral-800'
                }`}
              >
                {fmt === '12h' ? t('settings.clock12') : t('settings.clock24')}
              </button>
            ))}
          </div>
          <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 text-xs text-neutral-600 dark:text-neutral-400 space-y-1.5 tabular-nums">
            <p>Localized Date/Time: <strong className="text-neutral-950 dark:text-white">{formatDateTime(new Date())}</strong></p>
            <p>Localized Number: <strong className="text-neutral-950 dark:text-white">{formatNumber(1248500.75)}</strong></p>
            <p>Localized Currency: <strong className="text-neutral-950 dark:text-white">{formatCurrency(49.9)}</strong></p>
            <p>Time Zone: <strong className="text-neutral-950 dark:text-white">{Intl.DateTimeFormat().resolvedOptions().timeZone}</strong></p>
          </div>
        </div>
      )}

      {/* Account Security & Deletion */}
      {section === 'account' && (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 space-y-5">
          <div className="text-xs text-neutral-500">
            Signed in as <strong className="text-neutral-950 dark:text-white">{account.email}</strong>
          </div>

          <form onSubmit={handleChangePassword} className="space-y-2.5">
            <label className="block text-xs font-semibold text-neutral-500">{t('settings.changePassword')}</label>
            <div className="flex gap-2">
              <input
                type="password"
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (min 8 chars)"
                className="flex-1 px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-sm"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
              >
                {t('common.save')}
              </button>
            </div>
          </form>

          <div className="pt-4 border-t border-neutral-100 dark:border-neutral-800">
            <button
              type="button"
              onClick={handleDeleteAccount}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              {t('settings.deleteAccount')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
