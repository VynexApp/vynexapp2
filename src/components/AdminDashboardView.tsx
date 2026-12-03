import React, { useEffect, useState } from 'react';
import { ShieldAlert, Trash2, UserCheck, UserX } from 'lucide-react';
import type { PostItem, PublicProfile, ReportItem, StoryItem } from '../types/vynex.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useI18n } from '../i18n/I18nContext.tsx';
import {
  adminDeletePost,
  adminListAll,
  adminToggleUserSuspension,
  adminUpdateReportStatus,
} from '../services/vynexService.ts';
import { VynexAvatar } from './VynexCommon.tsx';

export function AdminDashboardView() {
  const { profile } = useAuth();
  const { t, formatNumber, formatDateTime } = useI18n();
  const [users, setUsers] = useState<PublicProfile[]>([]);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');

  const loadAdminData = async () => {
    setLoading(true);
    try {
      const [u, p, s, r] = await Promise.all([
        adminListAll<PublicProfile>('users'),
        adminListAll<PostItem>('posts'),
        adminListAll<StoryItem>('stories'),
        adminListAll<ReportItem>('reports'),
      ]);
      setUsers(u);
      setPosts(p);
      setStories(s);
      setReports(r);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAdminData();
  }, []);

  const suspendedCount = users.filter((u) => u.isSuspended).length;
  const shortVideosCount = posts.filter((p) => p.type === 'short_video' || p.type === 'video').length;
  const openReports = reports.filter((r) => r.status === 'open');

  const filteredUsers = users.filter((u) => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return (
      u.username.toLowerCase().includes(q) ||
      u.displayName.toLowerCase().includes(q) ||
      u.vynexNumber.toLowerCase().includes(q)
    );
  });

  if (loading) {
    return (
      <div className="p-8 text-center text-sm text-neutral-500">{t('common.loading')}</div>
    );
  }

  return (
    <div className="space-y-8 pb-12">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold">{t('admin.title')}</h1>
          <p className="text-xs text-neutral-500 mt-0.5">
            Server-verified Firestore role enforcement
          </p>
        </div>
        <button
          type="button"
          onClick={loadAdminData}
          className="px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 text-xs font-semibold cursor-pointer"
        >
          Refresh
        </button>
      </div>

      {/* Metrics grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: t('admin.users'), val: users.length },
          { label: t('admin.posts'), val: posts.length },
          { label: t('admin.videos'), val: shortVideosCount },
          { label: t('admin.stories'), val: stories.length },
          { label: t('admin.reports'), val: openReports.length },
          { label: t('admin.suspended'), val: suspendedCount },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900"
          >
            <p className="text-xs text-neutral-500">{kpi.label}</p>
            <p className="font-display text-2xl font-bold mt-1 tabular-nums">{formatNumber(kpi.val)}</p>
          </div>
        ))}
      </div>

      {/* Reports Moderation Queue */}
      <section className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
          {t('admin.reports')} ({reports.length})
        </h2>
        {reports.length === 0 ? (
          <div className="p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-xs text-neutral-500">
            No reports submitted.
          </div>
        ) : (
          <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 divide-y divide-neutral-100 dark:divide-neutral-800">
            {reports.map((r) => (
              <div key={r.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-amber-500" />
                    {r.targetType.toUpperCase()} · {r.targetId}
                  </p>
                  <p className="text-xs text-neutral-500">
                    {r.reason} · Status: <strong>{r.status}</strong> ·{' '}
                    {r.createdAt ? formatDateTime(r.createdAt.toDate()) : ''}
                  </p>
                </div>
                {r.status === 'open' && (
                  <div className="flex items-center gap-2">
                    {r.targetType === 'post' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await adminDeletePost(r.targetId);
                          await adminUpdateReportStatus(r.id, 'resolved');
                          await loadAdminData();
                        }}
                        className="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete Post
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        await adminUpdateReportStatus(r.id, 'resolved');
                        await loadAdminData();
                      }}
                      className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
                    >
                      {t('admin.resolve')}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await adminUpdateReportStatus(r.id, 'dismissed');
                        await loadAdminData();
                      }}
                      className="px-3 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-semibold cursor-pointer"
                    >
                      {t('admin.dismiss')}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* User Management */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
            User Directory ({users.length})
          </h2>
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Filter users..."
            className="px-3 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-xs"
          />
        </div>

        <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-neutral-100 dark:border-neutral-800 text-neutral-500">
              <tr>
                <th className="py-3 px-4 font-semibold">User</th>
                <th className="py-3 px-4 font-semibold">VYNEX ID</th>
                <th className="py-3 px-4 font-semibold text-right">Posts</th>
                <th className="py-3 px-4 font-semibold text-right">Followers</th>
                <th className="py-3 px-4 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {filteredUsers.map((u) => (
                <tr key={u.uid} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40">
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2.5">
                      <VynexAvatar src={u.avatarUrl} name={u.displayName} size="xs" />
                      <div>
                        <p className="font-semibold">{u.displayName}</p>
                        <p className="text-neutral-500">@{u.username}</p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums">{u.vynexNumber}</td>
                  <td className="py-3 px-4 text-right tabular-nums">{u.postsCount}</td>
                  <td className="py-3 px-4 text-right tabular-nums">{u.followersCount}</td>
                  <td className="py-3 px-4 text-right">
                    {u.uid === profile?.uid && !u.isSuspended ? (
                      <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 font-medium">
                        {t('admin.you', 'Yönetici (Siz)')}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          await adminToggleUserSuspension(u.uid, !u.isSuspended);
                          await loadAdminData();
                        }}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                          u.isSuspended
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                            : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                        }`}
                      >
                        {u.isSuspended ? <UserCheck className="w-3.5 h-3.5" /> : <UserX className="w-3.5 h-3.5" />}
                        {u.isSuspended ? t('admin.unsuspend') : t('admin.suspend')}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
