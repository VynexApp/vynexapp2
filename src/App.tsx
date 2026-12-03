/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Compass,
  Film,
  Hash,
  Home,
  LogOut,
  MessageSquare,
  Plus,
  PlusSquare,
  Settings,
  ShieldAlert,
  User as UserIcon,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './lib/firebase.ts';
import type {
  ConversationItem,
  FollowRecord,
  NotificationItem,
  PostItem,
  PublicProfile,
  StoryItem,
} from './types/vynex.ts';
import { I18nProvider, useI18n } from './i18n/I18nContext.tsx';
import { AuthProvider, useAuth } from './contexts/AuthContext.tsx';
import { adminToggleUserSuspension, getOrCreateDirectConversation } from './services/vynexService.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { AuthFlow } from './components/AuthScreens.tsx';
import { VynexAvatar, VynexLogo } from './components/VynexCommon.tsx';
import { StoriesBar } from './components/StoriesBar.tsx';
import { PostCard } from './components/PostCard.tsx';
import { CreateModal, type CreateKind } from './components/CreateModal.tsx';
import { ShortVideosView } from './components/ShortVideosView.tsx';
import { MessagingView } from './components/MessagingView.tsx';
import { CallOverlay, useWebRtcCalls } from './components/CallOverlay.tsx';
import { ProfileView } from './components/ProfileView.tsx';
import { ExploreView } from './components/ExploreView.tsx';
import { SocialStreamView } from './components/SocialStreamView.tsx';
import { NotificationsView, SettingsView } from './components/NotificationsAndSettingsView.tsx';
import { AdminDashboardView } from './components/AdminDashboardView.tsx';

type ActiveTab =
  | 'home'
  | 'social'
  | 'explore'
  | 'videos'
  | 'messages'
  | 'notifications'
  | 'profile'
  | 'settings'
  | 'admin';

export default function App() {
  return (
    <ErrorBoundary>
      <I18nProvider>
        <AuthProvider>
          <VynexGate />
        </AuthProvider>
      </I18nProvider>
    </ErrorBoundary>
  );
}

function VynexGate() {
  const { firebaseUser, profile, account, isAdmin, authReady, logout } = useAuth();
  const { t } = useI18n();
  const [restoringAdmin, setRestoringAdmin] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  const isOwnerAdmin =
    isAdmin ||
    (firebaseUser?.email?.trim().toLowerCase() === 'zelalcitil21@gmail.com' &&
      Boolean(firebaseUser.emailVerified));

  useEffect(() => {
    if (!firebaseUser?.emailVerified || !isOwnerAdmin || !profile?.isSuspended) return;
    let active = true;
    setRestoringAdmin(true);
    setRestoreError(null);
    adminToggleUserSuspension(profile.uid, false)
      .catch((err) => {
        if (active) {
          setRestoreError(err instanceof Error ? err.message : 'Askı kaldırılamadı.');
        }
      })
      .finally(() => {
        if (active) setRestoringAdmin(false);
      });
    return () => {
      active = false;
    };
  }, [firebaseUser?.emailVerified, isOwnerAdmin, profile?.uid, profile?.isSuspended]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-white dark:bg-neutral-950 text-neutral-950 dark:text-neutral-50 flex flex-col items-center justify-center gap-4 p-6">
        <VynexLogo />
        <p className="text-sm text-neutral-500 dark:text-neutral-400">{t('common.loading')}</p>
      </div>
    );
  }

  if (!firebaseUser || !firebaseUser.emailVerified || !profile || !account) {
    return <AuthFlow />;
  }

  if (profile.isSuspended) {
    return (
      <div className="min-h-screen bg-neutral-50 dark:bg-neutral-950 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-8 text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-rose-500 mx-auto" />
          <h1 className="font-display text-xl font-bold">
            {isOwnerAdmin ? 'Yönetici Hesabı Askıya Alındı' : 'Account Suspended'}
          </h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-400">
            {isOwnerAdmin
              ? `Yönetici hesabınız (@${profile.username}) yanlışlıkla askıya alındı. Aşağıdaki buton ile hesabınızı hemen geri açabilirsiniz.`
              : `Your VYNEX account (@${profile.username}) has been suspended by a platform administrator.`}
          </p>
          {restoreError && (
            <p className="text-xs text-rose-600 dark:text-rose-400">{restoreError}</p>
          )}
          <div className="flex flex-wrap items-center justify-center gap-3">
            {isOwnerAdmin && (
              <button
                type="button"
                disabled={restoringAdmin}
                onClick={async () => {
                  setRestoringAdmin(true);
                  setRestoreError(null);
                  try {
                    await adminToggleUserSuspension(profile.uid, false);
                  } catch (err) {
                    setRestoreError(err instanceof Error ? err.message : 'Askı kaldırılamadı.');
                  } finally {
                    setRestoringAdmin(false);
                  }
                }}
                className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
              >
                {restoringAdmin ? t('common.loading') : 'Hesap Askısını Kaldır'}
              </button>
            )}
            <button
              type="button"
              onClick={logout}
              className="px-4 py-2.5 rounded-xl bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 text-sm font-semibold cursor-pointer"
            >
              {t('nav.logout')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return <VynexWorkspace currentUser={profile} />;
}

function VynexWorkspace({ currentUser }: { currentUser: PublicProfile }) {
  const { isAdmin, logout } = useAuth();
  const { t, formatNumber } = useI18n();

  const [tab, setTab] = useState<ActiveTab>('home');
  const [feedMode, setFeedMode] = useState<'all' | 'following'>('all');
  const [postsLimit, setPostsLimit] = useState(30);
  const [createKind, setCreateKind] = useState<CreateKind | null>(null);
  const [selectedProfileId, setSelectedProfileId] = useState<string>(currentUser.uid);
  const [exploreTag, setExploreTag] = useState<string>('');
  const [activeConvId, setActiveConvId] = useState<string | null>(null);

  const [users, setUsers] = useState<PublicProfile[]>([]);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [viewedStoryIds, setViewedStoryIds] = useState<Set<string>>(new Set());
  const [follows, setFollows] = useState<FollowRecord[]>([]);
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const {
    incomingCall,
    activeCall,
    callHistory,
    localStream,
    remoteStream,
    connectionState,
    callError,
    clearCallError,
    startCall,
    acceptIncomingCall,
    rejectIncomingCall,
    endActiveCall,
    switchCamera,
  } = useWebRtcCalls(currentUser);

  // 1. Public users directory
  useEffect(() => {
    const unsub = onSnapshot(
      query(collection(db, 'users'), where('isSuspended', '==', false), limit(100)),
      (snap) => {
        setUsers(snap.docs.map((d) => d.data() as PublicProfile));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'users')
    );
    return () => unsub();
  }, [currentUser.uid]);

  // 2. Posts (public posts + own posts, merged and sorted descending)
  useEffect(() => {
    let publicPosts: PostItem[] = [];
    let ownPosts: PostItem[] = [];

    const mergePosts = () => {
      const map = new Map<string, PostItem>();
      for (const p of [...publicPosts, ...ownPosts]) {
        map.set(p.id, p);
      }
      const sorted = Array.from(map.values()).sort(
        (a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)
      );
      setPosts(sorted);
    };

    const unsubPublic = onSnapshot(
      query(collection(db, 'posts'), where('authorIsPrivate', '==', false), limit(postsLimit)),
      (snap) => {
        publicPosts = snap.docs.map((d) => d.data() as PostItem);
        mergePosts();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'posts')
    );

    const unsubOwn = onSnapshot(
      query(collection(db, 'posts'), where('authorId', '==', currentUser.uid), limit(50)),
      (snap) => {
        ownPosts = snap.docs.map((d) => d.data() as PostItem);
        mergePosts();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'posts')
    );

    return () => {
      unsubPublic();
      unsubOwn();
    };
  }, [currentUser.uid, postsLimit]);

  // 3. Active 24h Stories (everyone + own)
  useEffect(() => {
    let publicStories: StoryItem[] = [];
    let ownStories: StoryItem[] = [];

    const mergeStories = () => {
      const now = Date.now();
      const map = new Map<string, StoryItem>();
      for (const s of [...publicStories, ...ownStories]) {
        if (!s.expiresAt || s.expiresAt.toMillis() > now) {
          map.set(s.id, s);
        }
      }
      const sorted = Array.from(map.values()).sort(
        (a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)
      );
      setStories(sorted);
    };

    const unsubPublic = onSnapshot(
      query(collection(db, 'stories'), where('privacy', '==', 'everyone'), limit(50)),
      (snap) => {
        publicStories = snap.docs.map((d) => d.data() as StoryItem);
        mergeStories();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'stories')
    );

    const unsubOwn = onSnapshot(
      query(collection(db, 'stories'), where('authorId', '==', currentUser.uid), limit(30)),
      (snap) => {
        ownStories = snap.docs.map((d) => d.data() as StoryItem);
        mergeStories();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'stories')
    );

    return () => {
      unsubPublic();
      unsubOwn();
    };
  }, [currentUser.uid]);

  // Check which active stories the current user already viewed
  useEffect(() => {
    let cancelled = false;
    if (stories.length === 0) {
      setViewedStoryIds(new Set());
      return;
    }
    Promise.all(
      stories.slice(0, 30).map(async (s) => {
        try {
          const snap = await getDoc(doc(db, 'stories', s.id, 'views', currentUser.uid));
          return snap.exists() ? s.id : null;
        } catch {
          return null;
        }
      })
    ).then((ids) => {
      if (cancelled) return;
      const seen = new Set<string>();
      for (const id of ids) {
        if (id) seen.add(id);
      }
      setViewedStoryIds(seen);
    });
    return () => {
      cancelled = true;
    };
  }, [stories, currentUser.uid]);

  // 4. Follows (accepted graph + my pending incoming/outgoing)
  useEffect(() => {
    let acceptedList: FollowRecord[] = [];
    let incomingList: FollowRecord[] = [];
    let outgoingList: FollowRecord[] = [];

    const mergeFollows = () => {
      const map = new Map<string, FollowRecord>();
      for (const f of [...acceptedList, ...incomingList, ...outgoingList]) {
        map.set(f.id, f);
      }
      setFollows(Array.from(map.values()));
    };

    const unsubAccepted = onSnapshot(
      query(collection(db, 'follows'), where('status', '==', 'accepted'), limit(200)),
      (snap) => {
        acceptedList = snap.docs.map((d) => d.data() as FollowRecord);
        mergeFollows();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'follows')
    );

    const unsubIncoming = onSnapshot(
      query(collection(db, 'follows'), where('followingId', '==', currentUser.uid)),
      (snap) => {
        incomingList = snap.docs.map((d) => d.data() as FollowRecord);
        mergeFollows();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'follows')
    );

    const unsubOutgoing = onSnapshot(
      query(collection(db, 'follows'), where('followerId', '==', currentUser.uid)),
      (snap) => {
        outgoingList = snap.docs.map((d) => d.data() as FollowRecord);
        mergeFollows();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'follows')
    );

    return () => {
      unsubAccepted();
      unsubIncoming();
      unsubOutgoing();
    };
  }, [currentUser.uid]);

  // 5. Conversations where current user is a participant
  useEffect(() => {
    const unsub = onSnapshot(
      query(collection(db, 'conversations'), where('participantIds', 'array-contains', currentUser.uid)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as ConversationItem)
          .sort((a, b) => {
            const ta = a.lastMessageAt?.toMillis?.() || a.updatedAt?.toMillis?.() || 0;
            const tb = b.lastMessageAt?.toMillis?.() || b.updatedAt?.toMillis?.() || 0;
            return tb - ta;
          });
        setConversations(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'conversations')
    );
    return () => unsub();
  }, [currentUser.uid]);

  // 6. Notifications for current user
  useEffect(() => {
    const unsub = onSnapshot(
      query(collection(db, 'notifications'), where('userId', '==', currentUser.uid)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as NotificationItem)
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
        setNotifications(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
    );
    return () => unsub();
  }, [currentUser.uid]);

  const profilesById = useMemo(() => {
    const map: Record<string, PublicProfile> = { [currentUser.uid]: currentUser };
    for (const u of users) {
      map[u.uid] = u;
    }
    return map;
  }, [users, currentUser]);

  const followingMap = useMemo(() => {
    const map = new Map<string, FollowRecord>();
    for (const f of follows) {
      if (f.followerId === currentUser.uid) {
        map.set(f.followingId, f);
      }
    }
    return map;
  }, [follows, currentUser.uid]);

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  const feedPosts = useMemo(() => {
    if (feedMode === 'all') return posts;
    return posts.filter(
      (p) =>
        p.authorId === currentUser.uid ||
        followingMap.get(p.authorId)?.status === 'accepted'
    );
  }, [posts, feedMode, currentUser.uid, followingMap]);

  const shortVideos = useMemo(
    () => posts.filter((p) => p.type === 'short_video' || p.type === 'video'),
    [posts]
  );

  const visibleStories = useMemo(() => {
    return stories.filter((s) => {
      if (s.authorId === currentUser.uid) return true;
      if (s.privacy === 'everyone') return true;
      if (s.privacy === 'followers') {
        return followingMap.get(s.authorId)?.status === 'accepted';
      }
      return s.allowedUserIds?.includes(currentUser.uid);
    });
  }, [stories, currentUser.uid, followingMap]);

  const openUserProfile = (uid: string) => {
    setSelectedProfileId(uid);
    setTab('profile');
  };

  const handleOpenChatWithUser = async (target: PublicProfile) => {
    const conv = await getOrCreateDirectConversation(currentUser, target);
    setActiveConvId(conv.id);
    setTab('messages');
  };

  const handleHashtagClick = (tag: string) => {
    setExploreTag(tag);
    setTab('explore');
  };

  const targetProfile = profilesById[selectedProfileId] || currentUser;

  return (
    <div className="min-h-screen bg-neutral-50 dark:bg-neutral-950 text-neutral-950 dark:text-neutral-50 flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:flex-col md:w-64 lg:w-72 shrink-0 border-r border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 sticky top-0 h-screen px-4 py-5 justify-between">
        <div className="space-y-6">
          <div className="px-2">
            <button type="button" onClick={() => setTab('home')} className="cursor-pointer text-left">
              <VynexLogo />
            </button>
          </div>

          <nav className="space-y-1">
            <SidebarNavButton
              active={tab === 'home'}
              icon={<Home className="w-5 h-5" />}
              label={t('nav.home')}
              onClick={() => setTab('home')}
            />
            <SidebarNavButton
              active={tab === 'social'}
              icon={<Hash className="w-5 h-5" />}
              label={t('nav.social', 'Sosyal Akış')}
              onClick={() => setTab('social')}
            />
            <SidebarNavButton
              active={tab === 'explore'}
              icon={<Compass className="w-5 h-5" />}
              label={t('nav.explore')}
              onClick={() => {
                setExploreTag('');
                setTab('explore');
              }}
            />
            <SidebarNavButton
              active={tab === 'videos'}
              icon={<Film className="w-5 h-5" />}
              label={t('nav.videos')}
              onClick={() => setTab('videos')}
            />
            <SidebarNavButton
              active={false}
              icon={<PlusSquare className="w-5 h-5" />}
              label={t('nav.create')}
              onClick={() => setCreateKind('photo')}
            />
            <SidebarNavButton
              active={tab === 'messages'}
              icon={<MessageSquare className="w-5 h-5" />}
              label={t('nav.messages')}
              onClick={() => setTab('messages')}
            />
            <SidebarNavButton
              active={tab === 'notifications'}
              icon={<Bell className="w-5 h-5" />}
              label={t('nav.notifications')}
              badge={unreadNotificationsCount > 0 ? unreadNotificationsCount : undefined}
              onClick={() => setTab('notifications')}
            />
            <SidebarNavButton
              active={tab === 'profile' && selectedProfileId === currentUser.uid}
              icon={<UserIcon className="w-5 h-5" />}
              label={t('nav.profile')}
              onClick={() => openUserProfile(currentUser.uid)}
            />
            <SidebarNavButton
              active={tab === 'settings'}
              icon={<Settings className="w-5 h-5" />}
              label={t('nav.settings')}
              onClick={() => setTab('settings')}
            />
            {isAdmin && (
              <SidebarNavButton
                active={tab === 'admin'}
                icon={<ShieldAlert className="w-5 h-5" />}
                label={t('nav.admin')}
                onClick={() => setTab('admin')}
              />
            )}
          </nav>
        </div>

        {/* Bottom Profile Summary + Logout */}
        <div className="pt-4 border-t border-neutral-100 dark:border-neutral-900 space-y-2">
          <button
            type="button"
            onClick={() => openUserProfile(currentUser.uid)}
            className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-900 text-left cursor-pointer"
          >
            <VynexAvatar src={currentUser.avatarUrl} name={currentUser.displayName} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold truncate">{currentUser.displayName}</p>
              <p className="text-xs text-neutral-500 truncate">@{currentUser.username}</p>
            </div>
          </button>
          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-neutral-500 hover:text-rose-600 hover:bg-neutral-100 dark:hover:bg-neutral-900 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            {t('nav.logout')}
          </button>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="md:hidden sticky top-0 z-30 h-14 px-4 bg-white/95 dark:bg-neutral-950/95 backdrop-blur border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-3">
        <button type="button" onClick={() => setTab('home')} className="cursor-pointer">
          <VynexLogo size={28} />
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setCreateKind('photo')}
            aria-label={t('nav.create')}
            className="p-2 rounded-xl text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer"
          >
            <PlusSquare className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => setTab('videos')}
            aria-label={t('nav.videos')}
            className={`p-2 rounded-xl cursor-pointer ${
              tab === 'videos' ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400' : 'text-neutral-600 dark:text-neutral-400'
            }`}
          >
            <Film className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => setTab('notifications')}
            aria-label={t('nav.notifications')}
            className={`relative p-2 rounded-xl cursor-pointer ${
              tab === 'notifications' ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400' : 'text-neutral-600 dark:text-neutral-400'
            }`}
          >
            <Bell className="w-5 h-5" />
            {unreadNotificationsCount > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-indigo-600" />
            )}
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setTab('admin')}
              aria-label={t('nav.admin')}
              className={`p-2 rounded-xl cursor-pointer ${
                tab === 'admin' ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400' : 'text-neutral-600 dark:text-neutral-400'
              }`}
            >
              <ShieldAlert className="w-5 h-5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab('settings')}
            aria-label={t('nav.settings')}
            className={`p-2 rounded-xl cursor-pointer ${
              tab === 'settings' ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400' : 'text-neutral-600 dark:text-neutral-400'
            }`}
          >
            <Settings className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 pb-20 md:pb-8">
        <div
          className={`mx-auto px-4 sm:px-6 pt-5 ${
            tab === 'social' || tab === 'messages' || tab === 'admin' ? 'max-w-6xl' : 'max-w-3xl'
          }`}
        >
          {callError && (
            <div className="mb-4 px-4 py-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3">
              <span>{callError}</span>
              <button type="button" onClick={clearCallError} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {tab === 'home' && (
            <div className="space-y-5">
              {/* Stories Bar */}
              <div className="px-4 py-2 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
                <StoriesBar
                  stories={visibleStories}
                  currentUser={currentUser}
                  viewedStoryIds={viewedStoryIds}
                  onOpenCreateStory={() => setCreateKind('story')}
                  onSelectUser={openUserProfile}
                />
              </div>

              {/* Feed Mode Toggle + Quick Create */}
              <div className="flex items-center justify-between gap-4">
                <div className="inline-flex p-1 rounded-xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
                  <button
                    type="button"
                    onClick={() => setFeedMode('all')}
                    className={`px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      feedMode === 'all' ? 'bg-white dark:bg-neutral-800 shadow-sm' : 'text-neutral-500'
                    }`}
                  >
                    {t('feed.all')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFeedMode('following')}
                    className={`px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      feedMode === 'following' ? 'bg-white dark:bg-neutral-800 shadow-sm' : 'text-neutral-500'
                    }`}
                  >
                    {t('feed.following')}
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTab('social')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 hover:bg-neutral-50 dark:hover:bg-neutral-800 text-xs font-semibold cursor-pointer"
                  >
                    <Hash className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                    <span className="hidden sm:inline">{t('nav.social', 'Sosyal Akış')}</span>
                    <span className="sm:hidden">Akış</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreateKind('photo')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    {t('nav.create')}
                  </button>
                </div>
              </div>

              {/* Post Stream */}
              {feedPosts.length === 0 ? (
                <div className="p-10 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-center space-y-4">
                  <h2 className="font-display text-lg font-bold">{t('feed.emptyTitle')}</h2>
                  <p className="text-sm text-neutral-500 dark:text-neutral-400 max-w-sm mx-auto">
                    {t('feed.emptyBody')}
                  </p>
                  <div className="flex items-center justify-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => setCreateKind('photo')}
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      {t('create.photoPost')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('explore')}
                      className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 text-xs font-semibold cursor-pointer"
                    >
                      {t('nav.explore')}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-5">
                  {feedPosts.map((post) => (
                    <PostCard
                      key={post.id}
                      post={post}
                      currentUser={currentUser}
                      onSelectUser={openUserProfile}
                      onHashtagClick={handleHashtagClick}
                    />
                  ))}

                  {posts.length >= postsLimit && (
                    <div className="pt-2 text-center">
                      <button
                        type="button"
                        onClick={() => setPostsLimit((n) => n + 30)}
                        className="px-5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-xs font-semibold hover:bg-neutral-50 dark:hover:bg-neutral-800 cursor-pointer tabular-nums"
                      >
                        Load more ({formatNumber(posts.length)})
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {tab === 'social' && (
            <SocialStreamView
              currentUser={currentUser}
              followingMap={followingMap}
              onSelectUser={openUserProfile}
            />
          )}

          {tab === 'explore' && (
            <ExploreView
              posts={posts}
              users={users}
              currentUser={currentUser}
              followingMap={followingMap}
              initialHashtag={exploreTag}
              onSelectUser={openUserProfile}
              onOpenVideos={() => setTab('videos')}
            />
          )}

          {tab === 'videos' && (
            <ShortVideosView
              videos={shortVideos}
              currentUser={currentUser}
              followingMap={followingMap}
              onSelectUser={openUserProfile}
              onOpenCreateVideo={() => setCreateKind('short_video')}
            />
          )}

          {tab === 'messages' && (
            <MessagingView
              conversations={conversations}
              profilesById={profilesById}
              initialConversationId={activeConvId}
              onStartCall={startCall}
            />
          )}

          {tab === 'notifications' && (
            <NotificationsView
              notifications={notifications}
              callHistory={callHistory}
              onSelectUser={openUserProfile}
            />
          )}

          {tab === 'profile' && (
            <ProfileView
              targetProfile={targetProfile}
              currentUser={currentUser}
              allPosts={posts}
              follows={follows}
              profilesById={profilesById}
              onSelectUser={openUserProfile}
              onOpenChat={handleOpenChatWithUser}
              onStartCall={startCall}
            />
          )}

          {tab === 'settings' && <SettingsView profilesById={profilesById} />}

          {tab === 'admin' && isAdmin && <AdminDashboardView />}
        </div>
      </main>

      {/* Mobile Fixed Bottom Navigation (5 primary tabs) */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 h-16 bg-white/95 dark:bg-neutral-950/95 backdrop-blur border-t border-neutral-200 dark:border-neutral-800 grid grid-cols-5">
        <MobileNavButton
          active={tab === 'home'}
          icon={<Home className="w-5 h-5" />}
          label={t('nav.home')}
          onClick={() => setTab('home')}
        />
        <MobileNavButton
          active={tab === 'social'}
          icon={<Hash className="w-5 h-5" />}
          label={t('nav.social', 'Sosyal Akış')}
          onClick={() => setTab('social')}
        />
        <MobileNavButton
          active={tab === 'explore'}
          icon={<Compass className="w-5 h-5" />}
          label={t('nav.explore')}
          onClick={() => {
            setExploreTag('');
            setTab('explore');
          }}
        />
        <MobileNavButton
          active={tab === 'messages'}
          icon={<MessageSquare className="w-5 h-5" />}
          label={t('nav.messages')}
          onClick={() => setTab('messages')}
        />
        <MobileNavButton
          active={tab === 'profile' && selectedProfileId === currentUser.uid}
          icon={<UserIcon className="w-5 h-5" />}
          label={t('nav.profile')}
          onClick={() => openUserProfile(currentUser.uid)}
        />
      </nav>

      {/* Create Content Modal */}
      {createKind && (
        <CreateModal
          currentUser={currentUser}
          initialKind={createKind}
          onClose={() => setCreateKind(null)}
          onCreated={(createdKind) => {
            setCreateKind(null);
            if (createdKind === 'short_video') {
              setTab('videos');
            } else {
              setTab('home');
            }
          }}
        />
      )}

      {/* WebRTC Incoming & Active Call Overlay */}
      <CallOverlay
        incomingCall={incomingCall}
        activeCall={activeCall}
        localStream={localStream}
        remoteStream={remoteStream}
        connectionState={connectionState}
        onAccept={acceptIncomingCall}
        onReject={rejectIncomingCall}
        onEnd={endActiveCall}
        onSwitchCamera={switchCamera}
      />
    </div>
  );
}

function SidebarNavButton({
  active,
  icon,
  label,
  badge,
  onClick,
}: {
  active: boolean;
  icon: React.ReactNode;
  label: string;
  badge?: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
        active
          ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 font-semibold'
          : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900'
      }`}
    >
      <span className="flex items-center gap-3 min-w-0">
        {icon}
        <span className="truncate">{label}</span>
      </span>
      {badge !== undefined && badge > 0 && (
        <span className="px-2 py-0.5 rounded-full bg-indigo-600 text-white text-[11px] font-semibold tabular-nums">
          {badge}
        </span>
      )}
    </button>
  );
}

function MobileNavButton({
  active,
  icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
        active ? 'text-indigo-600 dark:text-indigo-400 font-semibold' : 'text-neutral-500 dark:text-neutral-400'
      }`}
    >
      {icon}
      <span className="truncate max-w-[64px]">{label}</span>
    </button>
  );
}
