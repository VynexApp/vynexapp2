import React, { useEffect, useState } from 'react';
import {
  Ban,
  Bookmark,
  Check,
  Edit3,
  Film,
  Flag,
  Grid,
  Lock,
  MessageSquare,
  Phone,
  Upload,
  UserCheck,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import { collection, doc, getDoc, getDocs } from 'firebase/firestore';
import { db } from '../lib/firebase.ts';
import type { CallType, FollowRecord, PostItem, PublicProfile } from '../types/vynex.ts';
import { useI18n } from '../i18n/I18nContext.tsx';
import { uploadMedia } from '../services/api.ts';
import {
  blockUser,
  followUser,
  respondToFollowRequest,
  submitReport,
  unblockUser,
  unfollowUser,
  updateMyProfile,
} from '../services/vynexService.ts';
import { PostCard } from './PostCard.tsx';
import { MediaImage, TranslateInline, VynexAvatar, VynexIdCard } from './VynexCommon.tsx';

export function ProfileView({
  targetProfile,
  currentUser,
  allPosts,
  follows,
  profilesById,
  onSelectUser,
  onOpenChat,
  onStartCall,
}: {
  targetProfile: PublicProfile;
  currentUser: PublicProfile;
  allPosts: PostItem[];
  follows: FollowRecord[];
  profilesById: Record<string, PublicProfile>;
  onSelectUser: (uid: string) => void;
  onOpenChat: (target: PublicProfile) => void;
  onStartCall: (target: PublicProfile, type: CallType) => void;
}) {
  const { t, formatDate, formatNumber } = useI18n();
  const isOwn = targetProfile.uid === currentUser.uid;
  const [tab, setTab] = useState<'posts' | 'videos' | 'saved' | 'requests'>('posts');
  const [editOpen, setEditOpen] = useState(false);
  const [followModal, setFollowModal] = useState<'followers' | 'following' | null>(null);
  const [isBlocked, setIsBlocked] = useState(false);
  const [savedPostIds, setSavedPostIds] = useState<string[]>([]);
  const [feedback, setFeedback] = useState('');

  const myFollowRecord = follows.find(
    (f) => f.followerId === currentUser.uid && f.followingId === targetProfile.uid
  );

  const followersList = follows.filter(
    (f) => f.followingId === targetProfile.uid && f.status === 'accepted'
  );
  const followingList = follows.filter(
    (f) => f.followerId === targetProfile.uid && f.status === 'accepted'
  );
  const pendingRequests = isOwn
    ? follows.filter((f) => f.followingId === currentUser.uid && f.status === 'pending')
    : [];

  const canViewPrivateContent =
    isOwn || !targetProfile.isPrivate || myFollowRecord?.status === 'accepted';

  useEffect(() => {
    if (!isOwn) {
      getDoc(doc(db, 'users', currentUser.uid, 'blockedUsers', targetProfile.uid))
        .then((s) => setIsBlocked(s.exists()))
        .catch(() => {});
    } else {
      getDocs(collection(db, 'users', currentUser.uid, 'savedPosts'))
        .then((snap) => setSavedPostIds(snap.docs.map((d) => d.id)))
        .catch(() => {});
    }
  }, [isOwn, currentUser.uid, targetProfile.uid]);

  const userPosts = allPosts.filter(
    (p) => p.authorId === targetProfile.uid && (p.type === 'photo' || p.type === 'text')
  );
  const userVideos = allPosts.filter(
    (p) => p.authorId === targetProfile.uid && (p.type === 'video' || p.type === 'short_video')
  );
  const savedPosts = isOwn ? allPosts.filter((p) => savedPostIds.includes(p.id)) : [];

  const handleFollowToggle = async () => {
    if (myFollowRecord) {
      await unfollowUser(currentUser, targetProfile, myFollowRecord.status === 'accepted');
    } else {
      await followUser(currentUser, targetProfile);
    }
  };

  const handleBlockToggle = async () => {
    if (isBlocked) {
      await unblockUser(currentUser.uid, targetProfile.uid);
      setIsBlocked(false);
    } else {
      await blockUser(currentUser.uid, targetProfile.uid);
      setIsBlocked(true);
    }
  };

  const handleReportUser = async () => {
    await submitReport({
      reporterId: currentUser.uid,
      targetType: 'user',
      targetId: targetProfile.uid,
      reason: 'User profile abuse or impersonation report',
    });
    setFeedback('Report submitted');
    setTimeout(() => setFeedback(''), 2000);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Cover & Identity */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden">
        <div className="h-40 sm:h-52 bg-neutral-200 dark:bg-neutral-800 relative">
          {targetProfile.coverUrl && (
            <MediaImage
              src={targetProfile.coverUrl}
              alt={`${targetProfile.displayName} cover`}
              className="w-full h-full object-cover"
              fallbackClassName="w-full h-full"
            />
          )}
        </div>

        <div className="px-5 pb-6">
          <div className="flex flex-wrap items-end justify-between gap-4 -mt-12 relative z-10">
            <div className="ring-4 ring-white dark:ring-neutral-900 rounded-full">
              <VynexAvatar src={targetProfile.avatarUrl} name={targetProfile.displayName} size="xl" />
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              {isOwn ? (
                <button
                  type="button"
                  onClick={() => setEditOpen(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-700 text-xs font-semibold cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  {t('profile.editProfile')}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleFollowToggle}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                      myFollowRecord
                        ? 'border border-neutral-200 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200'
                        : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                    }`}
                  >
                    {myFollowRecord ? <UserCheck className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                    {myFollowRecord?.status === 'pending'
                      ? t('profile.requested')
                      : myFollowRecord
                      ? t('profile.unfollow')
                      : t('profile.follow')}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenChat(targetProfile)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-semibold cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    {t('profile.message')}
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartCall(targetProfile, 'voice')}
                    title={t('messages.voiceCall')}
                    className="p-2 rounded-xl border border-neutral-200 dark:border-neutral-700 cursor-pointer"
                  >
                    <Phone className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartCall(targetProfile, 'video')}
                    title={t('messages.videoCall')}
                    className="p-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-indigo-600 dark:text-indigo-400 cursor-pointer"
                  >
                    <Video className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleBlockToggle}
                    title={isBlocked ? t('profile.unblock') : t('profile.block')}
                    className={`p-2 rounded-xl border border-neutral-200 dark:border-neutral-700 cursor-pointer ${
                      isBlocked ? 'text-rose-600' : ''
                    }`}
                  >
                    <Ban className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleReportUser}
                    title={t('feed.report')}
                    className="p-2 rounded-xl border border-neutral-200 dark:border-neutral-700 cursor-pointer"
                  >
                    <Flag className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>

          {feedback && <p className="mt-2 text-xs text-emerald-600">{feedback}</p>}

          <div className="mt-4 space-y-2">
            <div className="flex items-center gap-2">
              <h1 className="font-display text-2xl font-bold">{targetProfile.displayName}</h1>
              {targetProfile.isPrivate && <Lock className="w-4 h-4 text-neutral-400" />}
            </div>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              @{targetProfile.username}
              {targetProfile.createdAt
                ? ` · ${t('profile.joined')} ${formatDate(targetProfile.createdAt.toDate())}`
                : ''}
            </p>
            {targetProfile.bio && (
              <div>
                <p className="text-sm text-neutral-800 dark:text-neutral-200 max-w-2xl whitespace-pre-wrap">
                  {targetProfile.bio}
                </p>
                {!isOwn && <TranslateInline text={targetProfile.bio} compact />}
              </div>
            )}
          </div>

          {/* Stats row */}
          <div className="mt-5 pt-4 border-t border-neutral-100 dark:border-neutral-800 flex flex-wrap gap-6 text-sm">
            <div>
              <span className="font-bold tabular-nums">{formatNumber(targetProfile.postsCount)}</span>{' '}
              <span className="text-neutral-500">{t('profile.posts')}</span>
            </div>
            <div>
              <span className="font-bold tabular-nums">{formatNumber(targetProfile.videosCount)}</span>{' '}
              <span className="text-neutral-500">{t('profile.videos')}</span>
            </div>
            <button
              type="button"
              onClick={() => canViewPrivateContent && setFollowModal('followers')}
              className="hover:underline cursor-pointer"
            >
              <span className="font-bold tabular-nums">{formatNumber(targetProfile.followersCount)}</span>{' '}
              <span className="text-neutral-500">{t('profile.followers')}</span>
            </button>
            <button
              type="button"
              onClick={() => canViewPrivateContent && setFollowModal('following')}
              className="hover:underline cursor-pointer"
            >
              <span className="font-bold tabular-nums">{formatNumber(targetProfile.followingCount)}</span>{' '}
              <span className="text-neutral-500">{t('profile.following')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Digital VYNEX Identity Card */}
      <VynexIdCard
        displayName={targetProfile.displayName}
        username={targetProfile.username}
        vynexNumber={targetProfile.vynexNumber}
        avatarUrl={targetProfile.avatarUrl}
      />

      {!canViewPrivateContent ? (
        <div className="p-10 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-center space-y-2">
          <Lock className="w-7 h-7 mx-auto text-neutral-400" />
          <p className="font-semibold text-sm">{t('profile.privateAccount')}</p>
          <p className="text-xs text-neutral-500">Follow this account to see their photos and videos.</p>
        </div>
      ) : (
        <>
          {/* Profile Content Tabs */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 w-fit">
            <button
              type="button"
              onClick={() => setTab('posts')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                tab === 'posts' ? 'bg-white dark:bg-neutral-800 shadow-sm' : 'text-neutral-500'
              }`}
            >
              <Grid className="w-3.5 h-3.5" />
              {t('profile.posts')} ({userPosts.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('videos')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                tab === 'videos' ? 'bg-white dark:bg-neutral-800 shadow-sm' : 'text-neutral-500'
              }`}
            >
              <Film className="w-3.5 h-3.5" />
              {t('profile.videos')} ({userVideos.length})
            </button>
            {isOwn && (
              <>
                <button
                  type="button"
                  onClick={() => setTab('saved')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                    tab === 'saved' ? 'bg-white dark:bg-neutral-800 shadow-sm' : 'text-neutral-500'
                  }`}
                >
                  <Bookmark className="w-3.5 h-3.5" />
                  {t('nav.saved')} ({savedPosts.length})
                </button>
                {pendingRequests.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setTab('requests')}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      tab === 'requests' ? 'bg-white dark:bg-neutral-800 shadow-sm' : 'text-indigo-600'
                    }`}
                  >
                    {t('profile.followRequests')} ({pendingRequests.length})
                  </button>
                )}
              </>
            )}
          </div>

          {tab === 'requests' && (
            <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl divide-y divide-neutral-100 dark:divide-neutral-800">
              {pendingRequests.map((req) => {
                const requester = profilesById[req.followerId];
                return (
                  <div key={req.id} className="p-4 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => onSelectUser(req.followerId)}
                      className="flex items-center gap-3 text-left cursor-pointer"
                    >
                      <VynexAvatar
                        src={req.followerAvatar || requester?.avatarUrl}
                        name={req.followerDisplayName || requester?.displayName || req.followerId}
                        size="sm"
                      />
                      <div>
                        <p className="text-sm font-semibold">
                          {req.followerDisplayName || requester?.displayName}
                        </p>
                        <p className="text-xs text-neutral-500">@{req.followerUsername || requester?.username}</p>
                      </div>
                    </button>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          requester && respondToFollowRequest(req, true, currentUser, requester)
                        }
                        className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        {t('profile.approve')}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          requester && respondToFollowRequest(req, false, currentUser, requester)
                        }
                        className="px-3 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-semibold cursor-pointer"
                      >
                        {t('profile.decline')}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab !== 'requests' && (
            <div className="space-y-5">
              {(tab === 'posts' ? userPosts : tab === 'videos' ? userVideos : savedPosts).length === 0 ? (
                <div className="p-8 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-center text-xs text-neutral-500">
                  No items here yet.
                </div>
              ) : (
                (tab === 'posts' ? userPosts : tab === 'videos' ? userVideos : savedPosts).map((p) => (
                  <PostCard
                    key={p.id}
                    post={p}
                    currentUser={currentUser}
                    onSelectUser={onSelectUser}
                  />
                ))
              )}
            </div>
          )}
        </>
      )}

      {/* Edit Profile Modal */}
      {editOpen && (
        <EditProfileModal profile={currentUser} onClose={() => setEditOpen(false)} />
      )}

      {/* Followers / Following Modal */}
      {followModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">
                {followModal === 'followers' ? t('profile.followers') : t('profile.following')}
              </h3>
              <button type="button" onClick={() => setFollowModal(null)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto space-y-2">
              {(followModal === 'followers' ? followersList : followingList).map((f) => {
                const uid = followModal === 'followers' ? f.followerId : f.followingId;
                const u = profilesById[uid];
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setFollowModal(null);
                      onSelectUser(uid);
                    }}
                    className="w-full px-3 py-2 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 flex items-center gap-3 text-left cursor-pointer"
                  >
                    <VynexAvatar src={u?.avatarUrl} name={u?.displayName || uid} size="sm" />
                    <div>
                      <p className="text-sm font-semibold">{u?.displayName || uid}</p>
                      <p className="text-xs text-neutral-500">@{u?.username || uid}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function EditProfileModal({
  profile,
  onClose,
}: {
  profile: PublicProfile;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [bio, setBio] = useState(profile.bio || '');
  const [avatarUrl, setAvatarUrl] = useState(profile.avatarUrl || '');
  const [coverUrl, setCoverUrl] = useState(profile.coverUrl || '');
  const [isPrivate, setIsPrivate] = useState(profile.isPrivate);
  const [saving, setSaving] = useState(false);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>, target: 'avatar' | 'cover') => {
    const file = e.target.files?.[0];
    if (!file) return;
    const res = await uploadMedia(file);
    if (target === 'avatar') setAvatarUrl(res.url);
    else setCoverUrl(res.url);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateMyProfile(profile.uid, {
        displayName,
        bio,
        avatarUrl,
        coverUrl,
        isPrivate,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <form
        onSubmit={handleSave}
        className="w-full max-w-md bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-display text-lg font-bold">{t('profile.editProfile')}</h3>
          <button type="button" onClick={onClose} className="cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-center gap-3">
          <VynexAvatar src={avatarUrl} name={displayName} size="lg" />
          <div className="flex flex-col gap-2">
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-medium cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Change avatar
              <input type="file" accept="image/*" className="hidden" onChange={(e) => handleUpload(e, 'avatar')} />
            </label>
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-medium cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Change cover photo
              <input type="file" accept="image/*" className="hidden" onChange={(e) => handleUpload(e, 'cover')} />
            </label>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-neutral-500 mb-1">{t('auth.displayName')}</label>
          <input
            type="text"
            required
            maxLength={60}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="w-full px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-neutral-500 mb-1">{t('auth.bio')}</label>
          <textarea
            rows={3}
            maxLength={300}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className="w-full px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-sm"
          />
        </div>

        <label className="flex items-center justify-between py-2 cursor-pointer">
          <span className="text-sm font-medium">Private account</span>
          <input
            type="checkbox"
            checked={isPrivate}
            onChange={(e) => setIsPrivate(e.target.checked)}
            className="w-4 h-4 accent-indigo-600"
          />
        </label>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 text-xs font-medium cursor-pointer"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
          >
            {saving ? t('common.loading') : t('common.save')}
          </button>
        </div>
      </form>
    </div>
  );
}
