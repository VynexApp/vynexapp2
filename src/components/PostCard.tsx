import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  Flag,
  Heart,
  MessageCircle,
  MoreHorizontal,
  Share2,
  Trash2,
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase.ts';
import type { CommentItem, PostItem, PublicProfile } from '../types/vynex.ts';
import { useI18n } from '../i18n/I18nContext.tsx';
import {
  addComment,
  deleteComment,
  deletePost,
  fetchComments,
  submitReport,
  togglePostLike,
  toggleSavePost,
} from '../services/vynexService.ts';
import { MediaImage, MediaVideo, TranslateInline, VynexAvatar } from './VynexCommon.tsx';

export function PostCard({
  post,
  currentUser,
  onSelectUser,
  onHashtagClick,
}: {
  post: PostItem;
  currentUser: PublicProfile;
  onSelectUser: (uid: string) => void;
  onHashtagClick?: (tag: string) => void;
}) {
  const { t, formatDateTime, formatNumber } = useI18n();
  const [liked, setLiked] = useState(false);
  const [saved, setSaved] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [commentInput, setCommentInput] = useState('');
  const [replyTo, setReplyTo] = useState<CommentItem | null>(null);
  const [showMenu, setShowMenu] = useState(false);
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([
      getDoc(doc(db, 'posts', post.id, 'likes', currentUser.uid)),
      getDoc(doc(db, 'users', currentUser.uid, 'savedPosts', post.id)),
    ])
      .then(([likeSnap, saveSnap]) => {
        if (!active) return;
        setLiked(likeSnap.exists());
        setSaved(saveSnap.exists());
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [post.id, currentUser.uid]);

  const loadComments = async () => {
    const list = await fetchComments(post.id);
    setComments(list);
  };

  const handleToggleComments = async () => {
    const next = !showComments;
    setShowComments(next);
    if (next) {
      await loadComments();
    }
  };

  const handleLike = async () => {
    const next = await togglePostLike(post, currentUser, liked);
    setLiked(next);
  };

  const handleSave = async () => {
    const next = await toggleSavePost(currentUser.uid, post.id, saved);
    setSaved(next);
  };

  const handleShare = async () => {
    const shareText = `@${post.authorUsername} on VYNEX: ${post.caption}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'VYNEX Post', text: shareText });
        return;
      } catch {
        // fallback copy
      }
    }
    try {
      await navigator.clipboard.writeText(shareText);
      setFeedback('Copied link');
      setTimeout(() => setFeedback(''), 1800);
    } catch {
      // ignore
    }
  };

  const handleCommentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentInput.trim()) return;
    await addComment({
      post,
      author: currentUser,
      content: commentInput,
      parentId: replyTo?.id,
    });
    setCommentInput('');
    setReplyTo(null);
    await loadComments();
  };

  const handleReport = async (targetType: 'post' | 'comment', targetId: string) => {
    await submitReport({
      reporterId: currentUser.uid,
      targetType,
      targetId,
      reason: 'Inappropriate or abusive content',
    });
    setShowMenu(false);
    setFeedback('Report submitted');
    setTimeout(() => setFeedback(''), 2000);
  };

  return (
    <article className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onSelectUser(post.authorId)}
          className="flex items-center gap-3 text-left min-w-0 cursor-pointer"
        >
          <VynexAvatar src={post.authorAvatar} name={post.authorDisplayName} size="sm" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-neutral-950 dark:text-neutral-50 truncate">
              {post.authorDisplayName}
            </p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
              @{post.authorUsername}
              {post.createdAt ? ` · ${formatDateTime(post.createdAt.toDate())}` : ''}
            </p>
          </div>
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setShowMenu((v) => !v)}
            aria-label="Post options"
            className="p-2 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500 cursor-pointer"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>

          {showMenu && (
            <div className="absolute right-0 mt-1 w-44 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-lg py-1 z-20">
              {post.authorId === currentUser.uid ? (
                <button
                  type="button"
                  onClick={() => deletePost(post, currentUser)}
                  className="w-full px-3.5 py-2 text-left text-xs font-medium text-rose-600 hover:bg-neutral-50 dark:hover:bg-neutral-800 flex items-center gap-2 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {t('feed.delete')}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleReport('post', post.id)}
                  className="w-full px-3.5 py-2 text-left text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800 flex items-center gap-2 cursor-pointer"
                >
                  <Flag className="w-3.5 h-3.5" />
                  {t('feed.report')}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Media (for photo/video posts) */}
      {post.type !== 'text' && post.mediaUrl && (
        <div className="bg-neutral-100 dark:bg-neutral-950 relative">
          {post.type === 'photo' ? (
            <MediaImage
              src={post.mediaUrl}
              alt={post.caption || `Post by ${post.authorDisplayName}`}
              className="w-full max-h-[540px] object-cover"
              fallbackClassName="w-full aspect-[4/3]"
            />
          ) : (
            <MediaVideo
              src={post.mediaUrl}
              poster={post.thumbnailUrl || undefined}
              controls
              playsInline
              className="w-full max-h-[540px] bg-black"
            />
          )}
        </div>
      )}

      {post.type === 'text' && post.caption && (
        <div className="px-4 pt-1 pb-2">
          <p className="text-[15px] text-neutral-950 dark:text-neutral-50 leading-relaxed whitespace-pre-wrap">
            {post.caption}
          </p>
          <TranslateInline text={post.caption} />
        </div>
      )}

      {/* Actions & Caption */}
      <div className="p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={handleLike}
              className={`inline-flex items-center gap-1.5 text-sm font-medium cursor-pointer transition-colors ${
                liked
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-neutral-700 dark:text-neutral-300 hover:text-neutral-950 dark:hover:text-white'
              }`}
            >
              <Heart className={`w-5 h-5 ${liked ? 'fill-current' : ''}`} />
              <span className="tabular-nums">{formatNumber(post.likesCount)}</span>
            </button>

            <button
              type="button"
              onClick={handleToggleComments}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-neutral-700 dark:text-neutral-300 hover:text-neutral-950 dark:hover:text-white cursor-pointer"
            >
              <MessageCircle className="w-5 h-5" />
              <span className="tabular-nums">{formatNumber(post.commentsCount)}</span>
            </button>

            <button
              type="button"
              onClick={handleShare}
              aria-label={t('feed.share')}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-neutral-700 dark:text-neutral-300 hover:text-neutral-950 dark:hover:text-white cursor-pointer"
            >
              <Share2 className="w-5 h-5" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleSave}
            aria-label={t('feed.save')}
            className={`p-1.5 rounded-lg cursor-pointer ${
              saved
                ? 'text-indigo-600 dark:text-indigo-400'
                : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100'
            }`}
          >
            <Bookmark className={`w-5 h-5 ${saved ? 'fill-current' : ''}`} />
          </button>
        </div>

        {feedback && <p className="text-xs text-emerald-600 dark:text-emerald-400">{feedback}</p>}

        {post.type !== 'text' && post.caption && (
          <div>
            <p className="text-sm text-neutral-900 dark:text-neutral-100 leading-relaxed whitespace-pre-wrap">
              <span className="font-semibold mr-1.5">@{post.authorUsername}</span>
              {post.caption}
            </p>
            <TranslateInline text={post.caption} />
          </div>
        )}

        {post.hashtags.length > 0 && (
          <div className="flex flex-wrap gap-2 text-xs text-indigo-600 dark:text-indigo-400">
            {post.hashtags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => onHashtagClick?.(tag)}
                className="hover:underline cursor-pointer"
              >
                #{tag}
              </button>
            ))}
          </div>
        )}

        {/* Comments drawer */}
        {showComments && (
          <div className="pt-3 mt-3 border-t border-neutral-100 dark:border-neutral-800 space-y-3">
            <div className="space-y-2.5 max-h-60 overflow-y-auto">
              {comments.length === 0 ? (
                <p className="text-xs text-neutral-500">No comments yet.</p>
              ) : (
                comments.map((c) => (
                  <div
                    key={c.id}
                    className={`flex items-start justify-between gap-2 text-xs ${c.parentId ? 'pl-6' : ''}`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-neutral-900 dark:text-neutral-100">
                        <button
                          type="button"
                          onClick={() => onSelectUser(c.authorId)}
                          className="font-semibold mr-1.5 hover:underline cursor-pointer"
                        >
                          @{c.authorUsername}
                        </button>
                        <span>{c.content}</span>
                      </p>
                      <TranslateInline text={c.content} compact />
                      <div className="flex items-center gap-3 mt-1 text-[11px] text-neutral-400">
                        <button
                          type="button"
                          onClick={() => setReplyTo(c)}
                          className="hover:text-neutral-700 dark:hover:text-neutral-200 cursor-pointer"
                        >
                          {t('feed.reply')}
                        </button>
                        {c.authorId !== currentUser.uid ? (
                          <button
                            type="button"
                            onClick={() => handleReport('comment', c.id)}
                            className="hover:text-rose-500 cursor-pointer"
                          >
                            {t('feed.report')}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => deleteComment(post, c.id).then(loadComments)}
                            className="hover:text-rose-500 cursor-pointer"
                          >
                            {t('feed.delete')}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {replyTo && (
              <div className="flex items-center justify-between text-xs px-2.5 py-1 rounded-lg bg-neutral-100 dark:bg-neutral-800">
                <span>Replying to @{replyTo.authorUsername}</span>
                <button type="button" onClick={() => setReplyTo(null)} className="text-neutral-500 cursor-pointer">
                  ×
                </button>
              </div>
            )}

            <form onSubmit={handleCommentSubmit} className="flex items-center gap-2">
              <input
                type="text"
                value={commentInput}
                onChange={(e) => setCommentInput(e.target.value)}
                placeholder={t('feed.addComment')}
                maxLength={1000}
                className="flex-1 px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
              >
                {t('feed.post')}
              </button>
            </form>
          </div>
        )}
      </div>
    </article>
  );
}
