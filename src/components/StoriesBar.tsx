import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye, Heart, Plus, Send, Trash2, X } from 'lucide-react';
import type { PublicProfile, StoryItem, StoryViewItem } from '../types/vynex.ts';
import { useI18n } from '../i18n/I18nContext.tsx';
import {
  deleteStory,
  fetchStoryViews,
  getOrCreateDirectConversation,
  getUserProfile,
  recordStoryView,
  sendMessage,
} from '../services/vynexService.ts';
import { MediaImage, MediaVideo, TranslateInline, VynexAvatar } from './VynexCommon.tsx';

export function StoriesBar({
  stories,
  currentUser,
  viewedStoryIds,
  onOpenCreateStory,
  onSelectUser,
}: {
  stories: StoryItem[];
  currentUser: PublicProfile;
  viewedStoryIds: Set<string>;
  onOpenCreateStory: () => void;
  onSelectUser: (uid: string) => void;
}) {
  const { t } = useI18n();
  const [viewerStories, setViewerStories] = useState<StoryItem[] | null>(null);
  const [viewerIndex, setViewerIndex] = useState(0);

  const groupedByAuthor = useMemo(() => {
    const map = new Map<string, StoryItem[]>();
    const now = Date.now();
    for (const s of stories) {
      if (s.expiresAt && s.expiresAt.toMillis() <= now) continue;
      const list = map.get(s.authorId) || [];
      list.push(s);
      map.set(s.authorId, list);
    }
    return Array.from(map.entries()).map(([authorId, items]) => ({
      authorId,
      items: items.sort((a, b) => (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0)),
      hasUnseen: items.some((it) => !viewedStoryIds.has(it.id)),
    }));
  }, [stories, viewedStoryIds]);

  return (
    <>
      <div className="flex items-center gap-3.5 overflow-x-auto no-scrollbar py-2">
        <button
          type="button"
          onClick={onOpenCreateStory}
          className="flex flex-col items-center gap-1.5 shrink-0 cursor-pointer group"
        >
          <div className="relative">
            <VynexAvatar src={currentUser.avatarUrl} name={currentUser.displayName} size="lg" />
            <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-indigo-600 text-white flex items-center justify-center ring-2 ring-white dark:ring-neutral-950">
              <Plus className="w-3.5 h-3.5" />
            </span>
          </div>
          <span className="text-xs font-medium text-neutral-700 dark:text-neutral-300 max-w-[68px] truncate">
            {t('feed.addStory')}
          </span>
        </button>

        {groupedByAuthor.map((group) => {
          const head = group.items[0];
          return (
            <button
              key={group.authorId}
              type="button"
              onClick={() => {
                setViewerStories(group.items);
                setViewerIndex(0);
              }}
              className="flex flex-col items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <VynexAvatar
                src={head.authorAvatar}
                name={head.authorDisplayName}
                size="lg"
                hasStory={group.hasUnseen}
              />
              <span className="text-xs font-medium text-neutral-700 dark:text-neutral-300 max-w-[68px] truncate">
                {head.authorId === currentUser.uid ? 'You' : head.authorUsername}
              </span>
            </button>
          );
        })}
      </div>

      {viewerStories && (
        <StoryViewerModal
          stories={viewerStories}
          initialIndex={viewerIndex}
          currentUser={currentUser}
          onClose={() => setViewerStories(null)}
          onSelectUser={(uid) => {
            setViewerStories(null);
            onSelectUser(uid);
          }}
        />
      )}
    </>
  );
}

function StoryViewerModal({
  stories,
  initialIndex,
  currentUser,
  onClose,
  onSelectUser,
}: {
  stories: StoryItem[];
  initialIndex: number;
  currentUser: PublicProfile;
  onClose: () => void;
  onSelectUser: (uid: string) => void;
}) {
  const { t, formatTime } = useI18n();
  const [idx, setIdx] = useState(initialIndex);
  const [replyText, setReplyText] = useState('');
  const [replyFeedback, setReplyFeedback] = useState('');
  const [viewsList, setViewsList] = useState<StoryViewItem[]>([]);
  const [showViews, setShowViews] = useState(false);

  const active = stories[idx];

  useEffect(() => {
    if (!active) return;
    void recordStoryView(active, currentUser);
    if (active.authorId === currentUser.uid) {
      void fetchStoryViews(active.id).then(setViewsList).catch(() => {});
    }
  }, [active?.id, currentUser.uid]);

  useEffect(() => {
    if (!active) return;
    const timer = window.setTimeout(() => {
      if (idx < stories.length - 1) setIdx((i) => i + 1);
      else onClose();
    }, 8000);
    return () => window.clearTimeout(timer);
  }, [idx, stories.length, active?.id]);

  if (!active) return null;

  const handleReact = async (emoji: string) => {
    await recordStoryView(active, currentUser, emoji);
    setReplyFeedback(`Reacted ${emoji}`);
    setTimeout(() => setReplyFeedback(''), 1500);
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyText.trim() || active.authorId === currentUser.uid) return;
    const author = await getUserProfile(active.authorId);
    if (!author) return;
    const conv = await getOrCreateDirectConversation(currentUser, author);
    await sendMessage({
      conversation: conv,
      sender: currentUser,
      type: 'story_reply',
      content: `Story reply: ${replyText.trim()}`,
    });
    setReplyText('');
    setReplyFeedback('Reply sent');
    setTimeout(() => setReplyFeedback(''), 1500);
  };

  const handleDelete = async () => {
    await deleteStory(active.id);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-0 sm:p-4">
      <div className="relative w-full max-w-md h-full sm:h-[85vh] sm:rounded-3xl overflow-hidden bg-neutral-950 text-white flex flex-col">
        {/* Progress bars */}
        <div className="absolute top-3 inset-x-3 z-20 flex gap-1.5">
          {stories.map((s, i) => (
            <div key={s.id} className="flex-1 h-1 rounded-full bg-white/25 overflow-hidden">
              <div
                className={`h-full bg-white transition-all duration-300 ${
                  i < idx ? 'w-full' : i === idx ? 'w-full' : 'w-0'
                }`}
              />
            </div>
          ))}
        </div>

        {/* Header */}
        <div className="absolute top-6 inset-x-3 z-20 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onSelectUser(active.authorId)}
            className="flex items-center gap-2.5 text-left cursor-pointer"
          >
            <VynexAvatar src={active.authorAvatar} name={active.authorDisplayName} size="sm" />
            <div>
              <p className="text-sm font-semibold leading-tight">@{active.authorUsername}</p>
              <p className="text-[11px] text-white/75">
                {active.createdAt ? formatTime(active.createdAt.toDate()) : ''} · {active.privacy}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-2">
            {active.authorId === currentUser.uid && (
              <button
                type="button"
                onClick={handleDelete}
                aria-label={t('feed.delete')}
                className="p-2 rounded-full bg-black/40 hover:bg-black/60 text-white cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={t('common.close')}
              className="p-2 rounded-full bg-black/40 hover:bg-black/60 text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div
          className="flex-1 relative flex items-center justify-center overflow-hidden"
          style={active.type === 'text' ? { backgroundColor: active.bgColor || '#1e1b4b' } : undefined}
        >
          {active.type === 'photo' && active.mediaUrl && (
            <MediaImage
              src={active.mediaUrl}
              alt={active.textContent || active.authorDisplayName}
              className="w-full h-full object-cover"
              fallbackClassName="w-full h-full"
            />
          )}
          {active.type === 'video' && active.mediaUrl && (
            <MediaVideo
              src={active.mediaUrl}
              autoPlay
              playsInline
              loop
              controls
              className="w-full h-full object-cover"
            />
          )}
          {active.type === 'text' && (
            <div className="p-8 text-center max-w-sm space-y-3">
              <p className="font-display text-2xl font-semibold leading-snug">{active.textContent}</p>
              <TranslateInline text={active.textContent || ''} compact />
            </div>
          )}

          {active.type !== 'text' && active.textContent && (
            <div className="absolute bottom-20 inset-x-4 p-3 rounded-2xl bg-black/60 backdrop-blur-sm">
              <p className="text-sm">{active.textContent}</p>
              <TranslateInline text={active.textContent} compact />
            </div>
          )}

          {/* Tap Left / Right Navigation */}
          <button
            type="button"
            aria-label="Previous story"
            onClick={() => idx > 0 && setIdx((i) => i - 1)}
            className="absolute inset-y-16 left-0 w-1/4 z-10 cursor-pointer flex items-center justify-start pl-2 opacity-0 hover:opacity-100"
          >
            <ChevronLeft className="w-6 h-6 text-white drop-shadow" />
          </button>
          <button
            type="button"
            aria-label="Next story"
            onClick={() => (idx < stories.length - 1 ? setIdx((i) => i + 1) : onClose())}
            className="absolute inset-y-16 right-0 w-1/4 z-10 cursor-pointer flex items-center justify-end pr-2 opacity-0 hover:opacity-100"
          >
            <ChevronRight className="w-6 h-6 text-white drop-shadow" />
          </button>
        </div>

        {/* Footer */}
        <div className="p-3 bg-neutral-950/90 border-t border-white/10 space-y-2 z-20">
          {replyFeedback && <p className="text-xs text-emerald-400 text-center">{replyFeedback}</p>}

          {active.authorId === currentUser.uid ? (
            <div>
              <button
                type="button"
                onClick={() => setShowViews((v) => !v)}
                className="inline-flex items-center gap-2 text-xs font-medium text-white/85 hover:text-white cursor-pointer"
              >
                <Eye className="w-4 h-4" />
                {active.viewsCount} {t('stories.views')}
              </button>
              {showViews && viewsList.length > 0 && (
                <div className="mt-2 max-h-32 overflow-y-auto space-y-1.5">
                  {viewsList.map((v) => (
                    <div key={v.viewerId} className="flex items-center justify-between text-xs">
                      <span>@{v.viewerUsername}</span>
                      <span>{v.reaction}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <form onSubmit={handleReply} className="flex-1 flex items-center gap-2">
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={t('stories.replyPlaceholder')}
                  className="flex-1 px-3.5 py-2 rounded-full bg-white/10 text-sm text-white placeholder:text-white/50 focus:outline-none focus:ring-1 focus:ring-white/40"
                />
                <button type="submit" aria-label="Send reply" className="p-2 rounded-full bg-indigo-600 hover:bg-indigo-500 cursor-pointer">
                  <Send className="w-4 h-4" />
                </button>
              </form>
              <button
                type="button"
                onClick={() => handleReact('❤️')}
                aria-label="React heart"
                className="p-2 rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                <Heart className="w-4 h-4 text-rose-400" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
