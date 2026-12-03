import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Film,
  Heart,
  MessageCircle,
  Plus,
  Share2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase.ts';
import type { CommentItem, FollowRecord, PostItem, PublicProfile } from '../types/vynex.ts';
import { useI18n } from '../i18n/I18nContext.tsx';
import {
  addComment,
  fetchComments,
  followUser,
  getUserProfile,
  togglePostLike,
  toggleSavePost,
  unfollowUser,
} from '../services/vynexService.ts';
import { useMediaSrc } from '../services/api.ts';
import { TranslateInline, VynexAvatar } from './VynexCommon.tsx';

export function ShortVideosView({
  videos,
  currentUser,
  followingMap,
  onSelectUser,
  onOpenCreateVideo,
}: {
  videos: PostItem[];
  currentUser: PublicProfile;
  followingMap: Map<string, FollowRecord>;
  onSelectUser: (uid: string) => void;
  onOpenCreateVideo: () => void;
}) {
  const { t } = useI18n();
  const [muted, setMuted] = useState(true);

  if (videos.length === 0) {
    return (
      <div className="max-w-md mx-auto my-12 p-8 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto">
          <Film className="w-6 h-6" />
        </div>
        <h2 className="font-display text-xl font-bold">{t('videos.title')}</h2>
        <p className="text-sm text-neutral-500 dark:text-neutral-400">{t('videos.empty')}</p>
        <button
          type="button"
          onClick={onOpenCreateVideo}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          {t('create.shortVideo')}
        </button>
      </div>
    );
  }

  return (
    <div className="h-[calc(100vh-8rem)] lg:h-[calc(100vh-3rem)] overflow-y-scroll snap-y snap-mandatory no-scrollbar space-y-6 pb-8">
      {videos.map((video) => (
        <ShortVideoReel
          key={video.id}
          video={video}
          currentUser={currentUser}
          followRecord={followingMap.get(video.authorId)}
          muted={muted}
          onToggleMute={() => setMuted((m) => !m)}
          onSelectUser={onSelectUser}
        />
      ))}
    </div>
  );
}

function ShortVideoReel({
  video,
  currentUser,
  followRecord,
  muted,
  onToggleMute,
  onSelectUser,
}: {
  video: PostItem;
  currentUser: PublicProfile;
  followRecord?: FollowRecord;
  muted: boolean;
  onToggleMute: () => void;
  onSelectUser: (uid: string) => void;
}) {
  const { t, formatNumber } = useI18n();
  const resolvedVideoSrc = useMediaSrc(video.mediaUrl);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [liked, setLiked] = useState(false);
  const [saved, setSaved] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [commentText, setCommentText] = useState('');

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          void el.play().catch(() => {});
        } else {
          el.pause();
        }
      },
      { threshold: 0.65 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    Promise.all([
      getDoc(doc(db, 'posts', video.id, 'likes', currentUser.uid)),
      getDoc(doc(db, 'users', currentUser.uid, 'savedPosts', video.id)),
    ])
      .then(([l, s]) => {
        setLiked(l.exists());
        setSaved(s.exists());
      })
      .catch(() => {});
  }, [video.id, currentUser.uid]);

  const handleTogglePlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) void el.play();
    else el.pause();
  };

  const handleFollowToggle = async () => {
    if (video.authorId === currentUser.uid) return;
    const target = await getUserProfile(video.authorId);
    if (!target) return;
    if (followRecord) {
      await unfollowUser(currentUser, target, followRecord.status === 'accepted');
    } else {
      await followUser(currentUser, target);
    }
  };

  const handleOpenComments = async () => {
    setCommentsOpen(true);
    const list = await fetchComments(video.id);
    setComments(list);
  };

  const handleSendComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    await addComment({ post: video, author: currentUser, content: commentText });
    setCommentText('');
    setComments(await fetchComments(video.id));
  };

  return (
    <div className="snap-start h-full flex items-center justify-center">
      <div className="relative w-full max-w-[400px] h-full max-h-[760px] aspect-[9/16] rounded-3xl overflow-hidden bg-black border border-neutral-800 shadow-2xl">
        <video
          ref={videoRef}
          src={resolvedVideoSrc || undefined}
          loop
          muted={muted}
          playsInline
          onClick={handleTogglePlay}
          className="w-full h-full object-cover cursor-pointer"
        />

        {/* Top audio toggle */}
        <button
          type="button"
          onClick={onToggleMute}
          aria-label="Toggle sound"
          className="absolute top-4 right-4 p-2.5 rounded-full bg-black/50 text-white hover:bg-black/70 cursor-pointer"
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>

        {/* Bottom metadata scrim */}
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-4 pr-16 text-white space-y-2">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onSelectUser(video.authorId)}
              className="flex items-center gap-2 cursor-pointer"
            >
              <VynexAvatar src={video.authorAvatar} name={video.authorDisplayName} size="sm" />
              <span className="text-sm font-semibold">@{video.authorUsername}</span>
            </button>
            {video.authorId !== currentUser.uid && (
              <button
                type="button"
                onClick={handleFollowToggle}
                className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold cursor-pointer"
              >
                {followRecord ? t('videos.followingCreator') : t('videos.followCreator')}
              </button>
            )}
          </div>

          {video.caption && (
            <div>
              <p className="text-xs sm:text-sm text-white/95 line-clamp-3">{video.caption}</p>
              <TranslateInline text={video.caption} compact />
            </div>
          )}

          {video.hashtags.length > 0 && (
            <p className="text-xs text-indigo-300">{video.hashtags.map((h) => `#${h}`).join(' ')}</p>
          )}
        </div>

        {/* Right vertical action rail */}
        <div className="absolute right-3 bottom-6 flex flex-col items-center gap-4 text-white">
          <button
            type="button"
            onClick={() => togglePostLike(video, currentUser, liked).then(setLiked)}
            className="flex flex-col items-center gap-1 cursor-pointer"
          >
            <span className="p-2.5 rounded-full bg-black/45 hover:bg-black/65">
              <Heart className={`w-5 h-5 ${liked ? 'fill-rose-500 text-rose-500' : ''}`} />
            </span>
            <span className="text-xs tabular-nums">{formatNumber(video.likesCount)}</span>
          </button>

          <button
            type="button"
            onClick={handleOpenComments}
            className="flex flex-col items-center gap-1 cursor-pointer"
          >
            <span className="p-2.5 rounded-full bg-black/45 hover:bg-black/65">
              <MessageCircle className="w-5 h-5" />
            </span>
            <span className="text-xs tabular-nums">{formatNumber(video.commentsCount)}</span>
          </button>

          <button
            type="button"
            onClick={() => toggleSavePost(currentUser.uid, video.id, saved).then(setSaved)}
            className="flex flex-col items-center gap-1 cursor-pointer"
          >
            <span className="p-2.5 rounded-full bg-black/45 hover:bg-black/65">
              <Bookmark className={`w-5 h-5 ${saved ? 'fill-indigo-400 text-indigo-400' : ''}`} />
            </span>
          </button>

          <button
            type="button"
            onClick={() => navigator.clipboard?.writeText(video.caption || `@${video.authorUsername}`)}
            aria-label={t('feed.share')}
            className="p-2.5 rounded-full bg-black/45 hover:bg-black/65 cursor-pointer"
          >
            <Share2 className="w-5 h-5" />
          </button>
        </div>

        {/* Comments drawer */}
        {commentsOpen && (
          <div className="absolute inset-x-0 bottom-0 h-[60%] bg-white dark:bg-neutral-900 text-neutral-950 dark:text-neutral-50 rounded-t-3xl p-4 flex flex-col z-30">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-100 dark:border-neutral-800">
              <span className="text-sm font-semibold">{t('feed.comment')}</span>
              <button type="button" onClick={() => setCommentsOpen(false)} className="text-xs font-medium text-neutral-500 cursor-pointer">
                {t('common.close')}
              </button>
            </div>
            <div className="flex-1 overflow-y-auto py-3 space-y-2.5">
              {comments.map((c) => (
                <div key={c.id} className="text-xs space-y-0.5">
                  <p>
                    <strong className="mr-1.5">@{c.authorUsername}</strong>
                    {c.content}
                  </p>
                  <TranslateInline text={c.content} compact />
                </div>
              ))}
            </div>
            <form onSubmit={handleSendComment} className="flex items-center gap-2 pt-2 border-t border-neutral-100 dark:border-neutral-800">
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder={t('feed.addComment')}
                className="flex-1 px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-xs"
              />
              <button type="submit" className="px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold cursor-pointer">
                {t('feed.post')}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
