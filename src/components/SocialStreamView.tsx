import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Flag,
  Hash,
  Heart,
  Image as ImageIcon,
  MessageCircle,
  MessageSquarePlus,
  MoreHorizontal,
  Plus,
  Quote,
  Repeat2,
  Reply,
  Search,
  Send,
  Share2,
  Trash2,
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
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import type {
  FollowRecord,
  PublicProfile,
  PulseItem,
  PulseReplyItem,
  TopicChannelItem,
  TopicMessageItem,
} from '../types/vynex.ts';
import { useI18n } from '../i18n/I18nContext.tsx';
import { uploadMedia } from '../services/api.ts';
import {
  addPulseReply,
  createPulse,
  createTopicChannel,
  deletePulse,
  deletePulseReply,
  deleteTopicMessage,
  ensureStarterTopicChannels,
  extractHashtagsFromText,
  fetchPulseReplies,
  sendTopicMessage,
  submitReport,
  togglePulseLike,
  toggleSimpleRepost,
} from '../services/vynexService.ts';
import { MediaImage, TranslateInline, VynexAvatar } from './VynexCommon.tsx';

type SocialSubView = 'pulses' | 'channels';

export function SocialStreamView({
  currentUser,
  followingMap,
  onSelectUser,
}: {
  currentUser: PublicProfile;
  followingMap: Map<string, FollowRecord>;
  onSelectUser: (uid: string) => void;
}) {
  const { t, formatNumber } = useI18n();
  const [subView, setSubView] = useState<SocialSubView>('pulses');
  const [feedScope, setFeedScope] = useState<'all' | 'following'>('all');
  const [activeTag, setActiveTag] = useState('');
  const [pulses, setPulses] = useState<PulseItem[]>([]);
  const [pulsesLoading, setPulsesLoading] = useState(true);
  const [channels, setChannels] = useState<TopicChannelItem[]>([]);
  const [channelsLoading, setChannelsLoading] = useState(true);
  const [selectedChannelId, setSelectedChannelId] = useState<string | null>(null);
  const [quoteTarget, setQuoteTarget] = useState<PulseItem | null>(null);
  const [showCreateChannel, setShowCreateChannel] = useState(false);

  // Live Pulses subscription (public + own, sorted client-side without composite indexes)
  useEffect(() => {
    let publicList: PulseItem[] = [];
    let ownList: PulseItem[] = [];

    const mergePulses = () => {
      const map = new Map<string, PulseItem>();
      for (const item of [...publicList, ...ownList]) {
        map.set(item.id, item);
      }
      const sorted = Array.from(map.values()).sort(
        (a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)
      );
      setPulses(sorted);
      setPulsesLoading(false);
    };

    const unsubPublic = onSnapshot(
      query(collection(db, 'pulses'), where('authorIsPrivate', '==', false), limit(80)),
      (snap) => {
        publicList = snap.docs.map((d) => d.data() as PulseItem);
        mergePulses();
      },
      (err) => {
        setPulsesLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'pulses');
      }
    );

    const unsubOwn = onSnapshot(
      query(collection(db, 'pulses'), where('authorId', '==', currentUser.uid), limit(50)),
      (snap) => {
        ownList = snap.docs.map((d) => d.data() as PulseItem);
        mergePulses();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'pulses')
    );

    return () => {
      unsubPublic();
      unsubOwn();
    };
  }, [currentUser.uid]);

  // Seed starter public topic channels once if none exist & subscribe live
  useEffect(() => {
    void ensureStarterTopicChannels(currentUser);
    const unsub = onSnapshot(
      query(collection(db, 'topicChannels'), where('isPublic', '==', true), limit(50)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as TopicChannelItem)
          .sort(
            (a, b) =>
              (b.lastMessageAt?.toMillis?.() || b.createdAt?.toMillis?.() || 0) -
              (a.lastMessageAt?.toMillis?.() || a.createdAt?.toMillis?.() || 0)
          );
        setChannels(list);
        setChannelsLoading(false);
      },
      (err) => {
        setChannelsLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'topicChannels');
      }
    );
    return () => unsub();
  }, [currentUser.uid]);

  const myRepostMap = useMemo(() => {
    const map = new Map<string, PulseItem>();
    for (const p of pulses) {
      if (p.authorId === currentUser.uid && p.repostType === 'repost' && p.repostOfId) {
        map.set(p.repostOfId, p);
      }
    }
    return map;
  }, [pulses, currentUser.uid]);

  const trendingHashtags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of pulses) {
      for (const tag of p.hashtags || []) {
        counts.set(tag, (counts.get(tag) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10);
  }, [pulses]);

  const visiblePulses = useMemo(() => {
    return pulses.filter((p) => {
      if (feedScope === 'following') {
        const isFollowing = followingMap.get(p.authorId)?.status === 'accepted';
        if (p.authorId !== currentUser.uid && !isFollowing) return false;
      }
      if (activeTag) {
        if (!(p.hashtags || []).includes(activeTag)) return false;
      }
      return true;
    });
  }, [pulses, feedScope, followingMap, currentUser.uid, activeTag]);

  const activeChannel = useMemo(
    () => channels.find((c) => c.id === selectedChannelId) || null,
    [channels, selectedChannelId]
  );

  useEffect(() => {
    if (
      subView === 'channels' &&
      !selectedChannelId &&
      channels.length > 0 &&
      typeof window !== 'undefined' &&
      window.innerWidth >= 1024
    ) {
      setSelectedChannelId(channels[0].id);
    }
  }, [subView, selectedChannelId, channels]);

  return (
    <div className="space-y-5 pb-10">
      {/* Top Subview Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight">
            {t('social.title', 'Sosyal Akış & Sohbet')}
          </h1>
          <p className="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400">
            {t('social.subtitle', 'Kısa paylaşımlar, #etiket gündemi ve herkese açık konu sohbetleri')}
          </p>
        </div>

        <div className="inline-flex p-1 rounded-xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shrink-0">
          <button
            type="button"
            onClick={() => setSubView('pulses')}
            className={`min-h-[40px] px-4 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
              subView === 'pulses'
                ? 'bg-white dark:bg-neutral-800 text-indigo-600 dark:text-indigo-400 shadow-sm'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
            }`}
          >
            {t('social.feedTab', 'Sosyal Akış')}
          </button>
          <button
            type="button"
            onClick={() => setSubView('channels')}
            className={`min-h-[40px] px-4 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
              subView === 'channels'
                ? 'bg-white dark:bg-neutral-800 text-indigo-600 dark:text-indigo-400 shadow-sm'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
            }`}
          >
            <span>{t('social.channelsTab', 'Sohbet Kanalları')}</span>
            <span className="tabular-nums text-[11px] opacity-75">({formatNumber(channels.length)})</span>
          </button>
        </div>
      </div>

      {subView === 'pulses' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Primary Feed Stream */}
          <div className="lg:col-span-8 space-y-4">
            <PulseComposer currentUser={currentUser} />

            {/* Scope + Hashtag Filter Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex p-1 rounded-xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
                <button
                  type="button"
                  onClick={() => setFeedScope('all')}
                  className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    feedScope === 'all' ? 'bg-white dark:bg-neutral-800 shadow-sm' : 'text-neutral-500'
                  }`}
                >
                  {t('social.scopeAll', 'Herkese Açık')}
                </button>
                <button
                  type="button"
                  onClick={() => setFeedScope('following')}
                  className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    feedScope === 'following' ? 'bg-white dark:bg-neutral-800 shadow-sm' : 'text-neutral-500'
                  }`}
                >
                  {t('feed.following', 'Takip Edilenler')}
                </button>
              </div>

              {activeTag && (
                <button
                  type="button"
                  onClick={() => setActiveTag('')}
                  className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 text-xs font-semibold cursor-pointer"
                >
                  <span>#{activeTag}</span>
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Mobile Horizontal Hashtag Filter Strip */}
            {trendingHashtags.length > 0 && (
              <div className="lg:hidden flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                {trendingHashtags.map(([tag, count]) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setActiveTag(activeTag === tag ? '' : tag)}
                    className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-medium border whitespace-nowrap shrink-0 cursor-pointer ${
                      activeTag === tag
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'bg-white dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300'
                    }`}
                  >
                    #{tag} · <span className="tabular-nums">{formatNumber(count)}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Pulses List */}
            {pulsesLoading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="h-32 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 animate-pulse"
                  />
                ))}
              </div>
            ) : visiblePulses.length === 0 ? (
              <div className="p-10 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-center space-y-3">
                <h2 className="font-display text-lg font-bold">
                  {activeTag
                    ? `#${activeTag}`
                    : t('social.emptyFeedTitle', 'Henüz paylaşım yok')}
                </h2>
                <p className="text-sm text-neutral-500 dark:text-neutral-400 max-w-md mx-auto">
                  {t(
                    'social.emptyFeedBody',
                    'İlk kısa mesajı, fotoğrafı veya #etiket paylaşımını yukarıdan hemen yayınla.'
                  )}
                </p>
                {activeTag && (
                  <button
                    type="button"
                    onClick={() => setActiveTag('')}
                    className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    {t('social.clearFilter', 'Filtreyi Temizle')}
                  </button>
                )}
              </div>
            ) : (
              <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 divide-y divide-neutral-100 dark:divide-neutral-800 overflow-hidden">
                {visiblePulses.map((pulse) => (
                  <PulseCard
                    key={pulse.id}
                    pulse={pulse}
                    currentUser={currentUser}
                    existingMyRepost={myRepostMap.get(
                      pulse.repostType === 'repost' && pulse.repostOfId ? pulse.repostOfId : pulse.id
                    )}
                    onSelectUser={onSelectUser}
                    onHashtagClick={(tag) => setActiveTag(tag)}
                    onOpenQuote={(target) => setQuoteTarget(target)}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Desktop Right Sidebar: Trending Hashtags & Active Public Topic Rooms */}
          <aside className="hidden lg:block lg:col-span-4 space-y-5 sticky top-5">
            <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-bold">
                  {t('social.trendingHashtags', 'Gündemdeki Etiketler')}
                </h2>
                {activeTag && (
                  <button
                    type="button"
                    onClick={() => setActiveTag('')}
                    className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    {t('social.clearFilter', 'Temizle')}
                  </button>
                )}
              </div>

              {trendingHashtags.length === 0 ? (
                <p className="text-xs text-neutral-500">
                  {t('social.noHashtagsYet', 'Paylaşımlarda #etiket kullandıkça gündem burada oluşur.')}
                </p>
              ) : (
                <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
                  {trendingHashtags.map(([tag, count]) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => setActiveTag(activeTag === tag ? '' : tag)}
                      className={`w-full py-2.5 flex items-center justify-between text-left cursor-pointer transition-colors ${
                        activeTag === tag
                          ? 'text-indigo-600 dark:text-indigo-400 font-semibold'
                          : 'text-neutral-800 dark:text-neutral-200 hover:text-indigo-600 dark:hover:text-indigo-400'
                      }`}
                    >
                      <span className="text-sm truncate">#{tag}</span>
                      <span className="text-xs text-neutral-500 font-mono tabular-nums shrink-0">
                        {formatNumber(count)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-bold">
                  {t('social.channelsTab', 'Konu Sohbet Kanalları')}
                </h2>
                <button
                  type="button"
                  onClick={() => setSubView('channels')}
                  className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                >
                  {t('social.openChannels', 'Tümünü Aç')}
                </button>
              </div>
              <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {channels.slice(0, 5).map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => {
                      setSelectedChannelId(ch.id);
                      setSubView('channels');
                    }}
                    className="w-full py-2.5 text-left hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold truncate">#{ch.slug}</span>
                      <span className="text-[11px] text-neutral-400 font-mono tabular-nums shrink-0">
                        {formatNumber(ch.messagesCount)}
                      </span>
                    </div>
                    <p className="text-xs text-neutral-500 truncate mt-0.5">{ch.title}</p>
                  </button>
                ))}
              </div>
            </section>
          </aside>
        </div>
      ) : (
        <TopicChannelsWorkspace
          channels={channels}
          loading={channelsLoading}
          activeChannel={activeChannel}
          currentUser={currentUser}
          onSelectChannel={(id) => setSelectedChannelId(id)}
          onOpenCreate={() => setShowCreateChannel(true)}
          onSelectUser={onSelectUser}
        />
      )}

      {quoteTarget && (
        <QuotePulseModal
          currentUser={currentUser}
          target={quoteTarget}
          onClose={() => setQuoteTarget(null)}
        />
      )}

      {showCreateChannel && (
        <CreateTopicChannelModal
          currentUser={currentUser}
          onClose={() => setShowCreateChannel(false)}
          onCreated={(ch) => {
            setSelectedChannelId(ch.id);
            setShowCreateChannel(false);
          }}
        />
      )}
    </div>
  );
}

function PulseComposer({ currentUser }: { currentUser: PublicProfile }) {
  const { t } = useI18n();
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const detectedTags = useMemo(() => extractHashtagsFromText(text), [text]);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    if (!picked) return;
    setError(null);
    if (!picked.type.startsWith('image/')) {
      setError('Bu alana yalnızca fotoğraf yükleyebilirsiniz.');
      return;
    }
    if (picked.size > 20 * 1024 * 1024) {
      setError('Fotoğraf boyutu çok büyük.');
      return;
    }
    setFile(picked);
    setPreviewUrl(URL.createObjectURL(picked));
  };

  const clearFile = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPreviewUrl('');
    if (fileRef.current) fileRef.current.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!text.trim() && !file) {
      setError(t('social.composerRequired', 'Bir şeyler yazın veya fotoğraf ekleyin.'));
      return;
    }
    setBusy(true);
    setProgress(0);
    try {
      let mediaUrl = '';
      if (file) {
        const up = await uploadMedia(file, file.name, setProgress);
        mediaUrl = up.url;
      }
      await createPulse({
        author: currentUser,
        text,
        mediaUrl,
      });
      setText('');
      clearFile();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Paylaşım başarısız oldu.');
    } finally {
      setBusy(false);
      setProgress(0);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-4 sm:p-5 space-y-3"
    >
      <div className="flex items-start gap-3">
        <VynexAvatar src={currentUser.avatarUrl} name={currentUser.displayName} size="md" />
        <div className="flex-1 min-w-0 space-y-2.5">
          <textarea
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={500}
            placeholder={t(
              'social.composerPlaceholder',
              'Neler oluyor? Düşüncelerini paylaş veya #etiket ekle...'
            )}
            className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-neutral-950 dark:text-neutral-50 placeholder:text-neutral-400 focus:outline-none"
          />

          {previewUrl && (
            <div className="relative rounded-xl overflow-hidden bg-neutral-100 dark:bg-neutral-950 max-h-64">
              <img src={previewUrl} alt="Preview" className="w-full max-h-64 object-cover" />
              <button
                type="button"
                onClick={clearFile}
                aria-label="Remove image"
                className="absolute top-2 right-2 p-2 rounded-full bg-black/65 text-white hover:bg-black/80 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {detectedTags.length > 0 && (
            <div className="flex flex-wrap gap-2 text-xs text-indigo-600 dark:text-indigo-400">
              {detectedTags.map((tag) => (
                <span key={tag}>#{tag}</span>
              ))}
            </div>
          )}
        </div>
      </div>

      {busy && progress > 0 && progress < 100 && (
        <div className="h-1.5 w-full rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
          <div className="h-full bg-indigo-600 transition-all" style={{ width: `${progress}%` }} />
        </div>
      )}

      {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

      <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <label className="min-h-[44px] min-w-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-300 text-xs font-medium cursor-pointer">
            <ImageIcon className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <span>{t('social.addPhoto', 'Fotoğraf')}</span>
            <input ref={fileRef} type="file" accept="image/*" onChange={handleFile} className="hidden" />
          </label>
        </div>

        <div className="flex items-center gap-3">
          <span
            className={`text-xs font-mono tabular-nums ${
              text.length > 460 ? 'text-amber-600 dark:text-amber-400' : 'text-neutral-400'
            }`}
          >
            {text.length}/500
          </span>
          <button
            type="submit"
            disabled={busy || (!text.trim() && !file)}
            className="min-h-[44px] px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            {busy ? t('common.loading') : t('feed.post', 'Paylaş')}
          </button>
        </div>
      </div>
    </form>
  );
}

function PulseCard({
  pulse,
  currentUser,
  existingMyRepost,
  onSelectUser,
  onHashtagClick,
  onOpenQuote,
}: {
  pulse: PulseItem;
  currentUser: PublicProfile;
  existingMyRepost?: PulseItem;
  onSelectUser: (uid: string) => void;
  onHashtagClick: (tag: string) => void;
  onOpenQuote: (target: PulseItem) => void;
}) {
  const { t, formatDateTime, formatNumber } = useI18n();
  const [liked, setLiked] = useState(false);
  const [showReplies, setShowReplies] = useState(false);
  const [replies, setReplies] = useState<PulseReplyItem[]>([]);
  const [replyInput, setReplyInput] = useState('');
  const [replyTo, setReplyTo] = useState<PulseReplyItem | null>(null);
  const [showRepostMenu, setShowRepostMenu] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [feedback, setFeedback] = useState('');

  const isSimpleRepost = pulse.repostType === 'repost' && Boolean(pulse.repostOfId);
  const displayAuthorUsername = isSimpleRepost
    ? pulse.repostAuthorUsername || pulse.authorUsername
    : pulse.authorUsername;
  const displayAuthorName = isSimpleRepost
    ? pulse.repostAuthorDisplayName || pulse.authorDisplayName
    : pulse.authorDisplayName;
  const displayText = isSimpleRepost ? pulse.repostText || '' : pulse.text;
  const displayMedia = isSimpleRepost ? pulse.repostMediaUrl || '' : pulse.mediaUrl || '';

  useEffect(() => {
    let active = true;
    getDoc(doc(db, 'pulses', pulse.id, 'likes', currentUser.uid))
      .then((snap) => {
        if (active) setLiked(snap.exists());
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [pulse.id, currentUser.uid]);

  const loadReplies = async () => {
    const list = await fetchPulseReplies(pulse.id);
    setReplies(list);
  };

  const handleToggleReplies = async () => {
    const next = !showReplies;
    setShowReplies(next);
    if (next) {
      await loadReplies();
    }
  };

  const handleLike = async () => {
    const optimistic = !liked;
    setLiked(optimistic);
    try {
      await togglePulseLike(pulse, currentUser, liked);
    } catch {
      setLiked(liked);
    }
  };

  const handleDirectRepost = async () => {
    setShowRepostMenu(false);
    await toggleSimpleRepost(pulse, currentUser, existingMyRepost);
  };

  const handleReplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyInput.trim()) return;
    await addPulseReply({
      pulse,
      author: currentUser,
      content: replyInput,
      parentReplyId: replyTo?.id,
    });
    setReplyInput('');
    setReplyTo(null);
    await loadReplies();
  };

  const handleShare = async () => {
    const shareText = `@${displayAuthorUsername}: ${displayText}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'VYNEX', text: shareText });
        return;
      } catch {
        // fallback clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareText);
      setFeedback(t('vynexId.copied', 'Kopyalandı'));
      setTimeout(() => setFeedback(''), 1800);
    } catch {
      // ignore
    }
  };

  const handleReport = async () => {
    await submitReport({
      reporterId: currentUser.uid,
      targetType: 'pulse',
      targetId: pulse.id,
      reason: 'Inappropriate social stream content',
    });
    setShowMoreMenu(false);
    setFeedback('Şikayet iletildi');
    setTimeout(() => setFeedback(''), 2000);
  };

  return (
    <article className="p-4 sm:p-5 space-y-3">
      {isSimpleRepost && (
        <div className="flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
          <Repeat2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          <button
            type="button"
            onClick={() => onSelectUser(pulse.authorId)}
            className="hover:underline font-medium cursor-pointer"
          >
            @{pulse.authorUsername} {t('social.repostedLabel', 'yeniden paylaştı')}
          </button>
        </div>
      )}

      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={() => onSelectUser(pulse.authorId)}
          className="shrink-0 cursor-pointer"
        >
          <VynexAvatar src={pulse.authorAvatar} name={displayAuthorName} size="md" />
        </button>

        <div className="flex-1 min-w-0 space-y-2">
          {/* Header Metadata (Zero-Pill Rule: clean inline typography separated by middot) */}
          <div className="flex items-start justify-between gap-2">
            <button
              type="button"
              onClick={() => onSelectUser(pulse.authorId)}
              className="flex flex-wrap items-baseline gap-x-1.5 text-left min-w-0 cursor-pointer"
            >
              <span className="text-sm font-semibold text-neutral-950 dark:text-neutral-50 truncate">
                {displayAuthorName}
              </span>
              <span className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                @{displayAuthorUsername}
              </span>
              {pulse.createdAt && (
                <span className="text-xs text-neutral-400 tabular-nums">
                  · {formatDateTime(pulse.createdAt.toDate())}
                </span>
              )}
            </button>

            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setShowMoreMenu((v) => !v)}
                aria-label="Options"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500 cursor-pointer"
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>

              {showMoreMenu && (
                <div className="absolute right-0 mt-1 w-40 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-lg py-1 z-20">
                  {pulse.authorId === currentUser.uid ? (
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        void deletePulse(pulse.id);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium text-rose-600 hover:bg-neutral-50 dark:hover:bg-neutral-800 flex items-center gap-2 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {t('feed.delete')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleReport}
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

          {/* Text with interactive #hashtags */}
          {displayText && (
            <div>
              <RichPulseText text={displayText} onHashtagClick={onHashtagClick} />
              <TranslateInline text={displayText} compact />
            </div>
          )}

          {/* Attached Photo */}
          {displayMedia && (
            <div className="rounded-2xl overflow-hidden bg-neutral-100 dark:bg-neutral-950">
              <MediaImage
                src={displayMedia}
                alt={displayText || `Photo by ${displayAuthorName}`}
                className="w-full max-h-[420px] object-cover"
                fallbackClassName="w-full aspect-[4/3]"
              />
            </div>
          )}

          {/* Embedded Quote Block (clean surface contrast without thick left stripe or card border) */}
          {pulse.repostType === 'quote' && pulse.repostOfId && (
            <div className="rounded-xl bg-neutral-50 dark:bg-neutral-950/70 p-3.5 space-y-2">
              <p className="text-xs text-neutral-600 dark:text-neutral-300">
                <span className="font-semibold text-neutral-950 dark:text-neutral-50">
                  {pulse.repostAuthorDisplayName}
                </span>{' '}
                · @{pulse.repostAuthorUsername}
              </p>
              {pulse.repostText && (
                <p className="text-xs sm:text-sm text-neutral-800 dark:text-neutral-200 whitespace-pre-wrap">
                  {pulse.repostText}
                </p>
              )}
              {pulse.repostMediaUrl && (
                <div className="rounded-lg overflow-hidden max-h-48">
                  <MediaImage
                    src={pulse.repostMediaUrl}
                    alt="Quoted media"
                    className="w-full max-h-48 object-cover"
                    fallbackClassName="w-full h-32"
                  />
                </div>
              )}
            </div>
          )}

          {/* Action Row */}
          <div className="pt-1 flex items-center justify-between gap-2 max-w-md">
            <button
              type="button"
              onClick={handleToggleReplies}
              className={`min-h-[40px] inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer transition-colors ${
                showReplies
                  ? 'text-indigo-600 dark:text-indigo-400'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-indigo-600 dark:hover:text-indigo-400'
              }`}
            >
              <MessageCircle className="w-4 h-4" />
              <span className="tabular-nums">{formatNumber(pulse.repliesCount)}</span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowRepostMenu((v) => !v)}
                className={`min-h-[40px] inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer transition-colors ${
                  existingMyRepost
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-emerald-600 dark:hover:text-emerald-400'
                }`}
              >
                <Repeat2 className="w-4 h-4" />
                <span className="tabular-nums">{formatNumber(pulse.repostsCount)}</span>
              </button>

              {showRepostMenu && (
                <div className="absolute left-0 bottom-full mb-1 w-48 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-lg py-1 z-20">
                  <button
                    type="button"
                    onClick={handleDirectRepost}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium hover:bg-neutral-50 dark:hover:bg-neutral-800 flex items-center gap-2 cursor-pointer"
                  >
                    <Repeat2 className="w-3.5 h-3.5 text-emerald-600" />
                    {existingMyRepost
                      ? t('social.undoRepost', 'Repostu Geri Al')
                      : t('social.repost', 'Yeniden Paylaş')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowRepostMenu(false);
                      onOpenQuote(pulse);
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium hover:bg-neutral-50 dark:hover:bg-neutral-800 flex items-center gap-2 cursor-pointer"
                  >
                    <Quote className="w-3.5 h-3.5 text-indigo-600" />
                    {t('social.quote', 'Alıntıla')}
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleLike}
              className={`min-h-[40px] inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer transition-colors ${
                liked
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-rose-600 dark:hover:text-rose-400'
              }`}
            >
              <Heart className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} />
              <span className="tabular-nums">{formatNumber(pulse.likesCount)}</span>
            </button>

            <button
              type="button"
              onClick={handleShare}
              aria-label={t('feed.share')}
              className="min-h-[40px] inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
            </button>
          </div>

          {feedback && <p className="text-xs text-emerald-600 dark:text-emerald-400">{feedback}</p>}

          {/* Expandable Threaded Replies */}
          {showReplies && (
            <div className="pt-3 mt-2 border-t border-neutral-100 dark:border-neutral-800 space-y-3">
              {replies.length === 0 ? (
                <p className="text-xs text-neutral-500">
                  {t('social.noReplies', 'Henüz yanıt yok. İlk yanıtı sen yaz.')}
                </p>
              ) : (
                <div className="space-y-3">
                  {replies.map((r) => (
                    <div
                      key={r.id}
                      className={`flex items-start gap-2.5 text-xs ${r.parentReplyId ? 'pl-6' : ''}`}
                    >
                      <VynexAvatar src={r.authorAvatar} name={r.authorDisplayName} size="xs" />
                      <div className="flex-1 min-w-0">
                        <p className="text-neutral-900 dark:text-neutral-100 leading-relaxed">
                          <button
                            type="button"
                            onClick={() => onSelectUser(r.authorId)}
                            className="font-semibold mr-1.5 hover:underline cursor-pointer"
                          >
                            @{r.authorUsername}
                          </button>
                          <span>{r.content}</span>
                        </p>
                        <TranslateInline text={r.content} compact />
                        <div className="flex items-center gap-3 mt-1 text-[11px] text-neutral-400">
                          <button
                            type="button"
                            onClick={() => setReplyTo(r)}
                            className="hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                          >
                            {t('feed.reply', 'Yanıtla')}
                          </button>
                          {(r.authorId === currentUser.uid || pulse.authorId === currentUser.uid) && (
                            <button
                              type="button"
                              onClick={() => deletePulseReply(pulse, r.id).then(loadReplies)}
                              className="hover:text-rose-600 cursor-pointer"
                            >
                              {t('feed.delete', 'Sil')}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {replyTo && (
                <div className="flex items-center justify-between text-xs px-3 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-800">
                  <span>
                    {t('messages.replyingTo', 'Yanıtlanan')}: @{replyTo.authorUsername}
                  </span>
                  <button type="button" onClick={() => setReplyTo(null)} className="cursor-pointer">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <form onSubmit={handleReplySubmit} className="flex items-center gap-2">
                <input
                  type="text"
                  value={replyInput}
                  onChange={(e) => setReplyInput(e.target.value)}
                  maxLength={500}
                  placeholder={t('social.replyPlaceholder', 'Yanıtını yaz...')}
                  className="flex-1 min-h-[40px] px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="submit"
                  disabled={!replyInput.trim()}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 text-white text-xs font-semibold cursor-pointer"
                >
                  {t('feed.reply', 'Yanıtla')}
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

function RichPulseText({
  text,
  onHashtagClick,
}: {
  text: string;
  onHashtagClick: (tag: string) => void;
}) {
  const tokens = text.split(/(#[a-zA-Z0-9_çğıöşüÇĞİÖŞÜ]+)/g);
  return (
    <p className="text-[15px] text-neutral-950 dark:text-neutral-50 leading-relaxed whitespace-pre-wrap break-words">
      {tokens.map((tok, i) => {
        if (/^#[a-zA-Z0-9_çğıöşüÇĞİÖŞÜ]+$/.test(tok)) {
          const clean = tok.slice(1).toLowerCase();
          return (
            <button
              key={`${tok}_${i}`}
              type="button"
              onClick={() => onHashtagClick(clean)}
              className="text-indigo-600 dark:text-indigo-400 font-medium hover:underline cursor-pointer"
            >
              {tok}
            </button>
          );
        }
        return <React.Fragment key={i}>{tok}</React.Fragment>;
      })}
    </p>
  );
}

function QuotePulseModal({
  currentUser,
  target,
  onClose,
}: {
  currentUser: PublicProfile;
  target: PulseItem;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    try {
      await createPulse({
        author: currentUser,
        text,
        quoteOf: target,
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <form
        onSubmit={handlePublish}
        className="w-full max-w-lg bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-bold">
            {t('social.quote', 'Alıntılayarak Paylaş')}
          </h3>
          <button type="button" onClick={onClose} className="cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <textarea
          rows={3}
          required
          maxLength={500}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t('social.quotePlaceholder', 'Yorumunu ve #etiketlerini ekle...')}
          className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />

        <div className="rounded-xl bg-neutral-50 dark:bg-neutral-950/70 p-3 space-y-1.5 text-xs">
          <p className="font-semibold">
            {target.authorDisplayName} · <span className="font-normal text-neutral-500">@{target.authorUsername}</span>
          </p>
          <p className="text-neutral-700 dark:text-neutral-300 line-clamp-3">
            {target.text || target.repostText}
          </p>
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 text-xs font-medium cursor-pointer"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            disabled={busy || !text.trim()}
            className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
          >
            {busy ? t('common.loading') : t('feed.post')}
          </button>
        </div>
      </form>
    </div>
  );
}

function TopicChannelsWorkspace({
  channels,
  loading,
  activeChannel,
  currentUser,
  onSelectChannel,
  onOpenCreate,
  onSelectUser,
}: {
  channels: TopicChannelItem[];
  loading: boolean;
  activeChannel: TopicChannelItem | null;
  currentUser: PublicProfile;
  onSelectChannel: (id: string | null) => void;
  onOpenCreate: () => void;
  onSelectUser: (uid: string) => void;
}) {
  const { t, formatTime, formatNumber } = useI18n();
  const [search, setSearch] = useState('');
  const [messages, setMessages] = useState<TopicMessageItem[]>([]);
  const [textInput, setTextInput] = useState('');
  const [replyTo, setReplyTo] = useState<TopicMessageItem | null>(null);
  const [uploading, setUploading] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!activeChannel) {
      setMessages([]);
      return;
    }

    const q = query(
      collection(db, 'topicChannels', activeChannel.id, 'messages'),
      where('channelId', '==', activeChannel.id),
      limit(150)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as TopicMessageItem)
          .sort((a, b) => (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0));
        setMessages(list);
        setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `topicChannels/${activeChannel.id}/messages`)
    );
    return () => unsub();
  }, [activeChannel?.id]);

  const filteredChannels = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return channels;
    return channels.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.slug.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q)
    );
  }, [channels, search]);

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChannel || !textInput.trim()) return;
    const content = textInput;
    setTextInput('');
    await sendTopicMessage({
      channel: activeChannel,
      sender: currentUser,
      content,
      replyTo,
    });
    setReplyTo(null);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeChannel) return;
    setUploading(true);
    try {
      const up = await uploadMedia(file, file.name);
      await sendTopicMessage({
        channel: activeChannel,
        sender: currentUser,
        content: textInput.trim() || file.name,
        mediaUrl: up.url,
        replyTo,
      });
      setTextInput('');
      setReplyTo(null);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="h-[calc(100vh-12rem)] lg:h-[calc(100vh-9.5rem)] rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
      {/* Left Channel Directory */}
      <div
        className={`lg:col-span-4 border-r border-neutral-200 dark:border-neutral-800 flex flex-col min-h-0 ${
          activeChannel ? 'hidden lg:flex' : 'flex'
        }`}
      >
        <div className="p-4 border-b border-neutral-100 dark:border-neutral-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold">
              {t('social.topicRooms', 'Konu Başlıkları')}
            </h2>
            <button
              type="button"
              onClick={onOpenCreate}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              {t('social.newChannel', 'Yeni Kanal')}
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('social.searchChannels', 'Konu kanalı ara...')}
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800/70">
          {loading ? (
            <div className="p-4 space-y-2.5">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-14 rounded-xl bg-neutral-100 dark:bg-neutral-800 animate-pulse" />
              ))}
            </div>
          ) : filteredChannels.length === 0 ? (
            <div className="p-6 text-center text-xs text-neutral-500">
              {t('social.noChannelsMatch', 'Eşleşen konu kanalı bulunamadı.')}
            </div>
          ) : (
            filteredChannels.map((ch) => {
              const selected = ch.id === activeChannel?.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => onSelectChannel(ch.id)}
                  className={`w-full min-h-[60px] px-4 py-3 text-left transition-colors cursor-pointer ${
                    selected
                      ? 'bg-indigo-50/75 dark:bg-indigo-950/35'
                      : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-sm font-semibold truncate">
                      <Hash className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      <span className="truncate">{ch.title}</span>
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-neutral-400 shrink-0">
                      {formatNumber(ch.messagesCount)}
                    </span>
                  </div>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate mt-0.5">
                    {ch.category} ·{' '}
                    {ch.lastMessageText
                      ? `@${ch.lastMessageUsername}: ${ch.lastMessageText}`
                      : ch.description}
                  </p>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right Live Public Topic Chat Room */}
      <div className={`lg:col-span-8 flex flex-col min-h-0 ${!activeChannel ? 'hidden lg:flex' : 'flex'}`}>
        {activeChannel ? (
          <>
            <div className="px-4 py-3 border-b border-neutral-100 dark:border-neutral-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => onSelectChannel(null)}
                  className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Hash className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <h3 className="font-display text-sm sm:text-base font-bold truncate">
                      {activeChannel.title}
                    </h3>
                  </div>
                  <p className="text-xs text-neutral-500 truncate">
                    {activeChannel.category} · #{activeChannel.slug} · {activeChannel.description}
                  </p>
                </div>
              </div>
              <span className="text-xs font-mono tabular-nums text-neutral-500 shrink-0">
                {formatNumber(messages.length)} mesaj
              </span>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-neutral-50/60 dark:bg-neutral-950/60">
              {messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-2">
                  <MessageSquarePlus className="w-7 h-7 text-indigo-500" />
                  <p className="text-sm font-semibold">#{activeChannel.slug}</p>
                  <p className="text-xs text-neutral-500 max-w-sm">
                    {t('social.emptyRoom', 'Bu konu kanalında ilk mesajı göndererek sohbeti başlat!')}
                  </p>
                </div>
              ) : (
                messages.map((m) => {
                  const mine = m.senderId === currentUser.uid;
                  return (
                    <div key={m.id} className="group flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={() => onSelectUser(m.senderId)}
                        className="shrink-0 cursor-pointer"
                      >
                        <VynexAvatar src={m.senderAvatar} name={m.senderDisplayName} size="sm" />
                      </button>

                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-baseline gap-x-2 text-xs">
                          <button
                            type="button"
                            onClick={() => onSelectUser(m.senderId)}
                            className="font-semibold text-neutral-950 dark:text-neutral-50 hover:underline cursor-pointer"
                          >
                            {m.senderDisplayName}
                          </button>
                          <span className="text-neutral-500">@{m.senderUsername}</span>
                          {m.createdAt && (
                            <span className="text-[11px] text-neutral-400 tabular-nums">
                              · {formatTime(m.createdAt.toDate())}
                            </span>
                          )}
                        </div>

                        {m.replyToPreview && (
                          <div className="mt-1 px-2.5 py-1 rounded-lg bg-neutral-200/70 dark:bg-neutral-800 text-[11px] text-neutral-600 dark:text-neutral-300 truncate max-w-lg">
                            {m.replyToPreview}
                          </div>
                        )}

                        {m.content && (
                          <p className="mt-0.5 text-sm text-neutral-900 dark:text-neutral-100 whitespace-pre-wrap break-words leading-relaxed">
                            {m.content}
                          </p>
                        )}

                        {m.mediaUrl && (
                          <div className="mt-1.5 rounded-xl overflow-hidden max-w-xs">
                            <MediaImage
                              src={m.mediaUrl}
                              alt="Channel attachment"
                              className="w-full max-h-56 object-cover"
                              fallbackClassName="w-48 h-32"
                            />
                          </div>
                        )}

                        {m.content && !mine && <TranslateInline text={m.content} compact />}

                        <div className="flex items-center gap-3 mt-1 text-[11px] text-neutral-400">
                          <button
                            type="button"
                            onClick={() => setReplyTo(m)}
                            className="inline-flex items-center gap-1 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                          >
                            <Reply className="w-3 h-3" />
                            {t('feed.reply', 'Yanıtla')}
                          </button>
                          {(mine || activeChannel.createdBy === currentUser.uid) && (
                            <button
                              type="button"
                              onClick={() => deleteTopicMessage(activeChannel.id, m.id)}
                              className="inline-flex items-center gap-1 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              {t('feed.delete', 'Sil')}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={bottomRef} />
            </div>

            {replyTo && (
              <div className="px-4 py-2 bg-neutral-100 dark:bg-neutral-800 flex items-center justify-between text-xs">
                <span className="truncate">
                  {t('messages.replyingTo', 'Yanıtlanan')} @{replyTo.senderUsername}: {replyTo.content}
                </span>
                <button type="button" onClick={() => setReplyTo(null)} className="cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            <form
              onSubmit={handleSendText}
              className="p-3 border-t border-neutral-100 dark:border-neutral-800 flex items-center gap-2 bg-white dark:bg-neutral-900"
            >
              <label className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500 cursor-pointer shrink-0">
                <ImageIcon className="w-5 h-5" />
                <input type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload} />
              </label>

              <input
                type="text"
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                maxLength={1500}
                placeholder={
                  uploading
                    ? t('common.loading')
                    : `#${activeChannel.slug} kanalına yaz...`
                }
                className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />

              <button
                type="submit"
                disabled={!textInput.trim()}
                aria-label="Send"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white cursor-pointer shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
            <Hash className="w-8 h-8 text-indigo-500" />
            <h3 className="font-display text-lg font-bold">
              {t('social.channelsTab', 'Konu Sohbet Kanalları')}
            </h3>
            <p className="text-sm text-neutral-500 max-w-sm">
              {t(
                'social.selectChannelPrompt',
                'Sol listeden bir konu başlığı seçerek canlı topluluk sohbetine katıl ya da yeni bir kanal aç.'
              )}
            </p>
            <button
              type="button"
              onClick={onOpenCreate}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
            >
              {t('social.newChannel', 'Yeni Konu Kanalı')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function CreateTopicChannelModal({
  currentUser,
  onClose,
  onCreated,
}: {
  currentUser: PublicProfile;
  onClose: () => void;
  onCreated: (ch: TopicChannelItem) => void;
}) {
  const { t } = useI18n();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Genel');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    try {
      const ch = await createTopicChannel({
        creator: currentUser,
        title,
        category,
        description,
      });
      onCreated(ch);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-bold">
            {t('social.newChannel', 'Yeni Konu Kanalı Oluştur')}
          </h3>
          <button type="button" onClick={onClose} className="cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div>
          <label className="block text-xs font-medium text-neutral-500 mb-1">
            {t('social.channelTitle', 'Kanal Başlığı')}
          </label>
          <input
            type="text"
            required
            maxLength={60}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="ör. Yapay Zeka Sohbeti"
            className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-neutral-500 mb-1">
            {t('social.channelCategory', 'Kategori')}
          </label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-sm"
          >
            <option value="Genel">Genel</option>
            <option value="Teknoloji">Teknoloji</option>
            <option value="Gündem">Gündem</option>
            <option value="Kültür">Kültür & Müzik</option>
            <option value="Oyun">Oyun</option>
            <option value="Spor">Spor</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-neutral-500 mb-1">
            {t('social.channelDesc', 'Kısa Açıklama')}
          </label>
          <textarea
            rows={2}
            maxLength={240}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Bu odada neler konuşulacak?"
            className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-sm"
          />
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 text-xs font-medium cursor-pointer"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            disabled={busy || !title.trim()}
            className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
          >
            {busy ? t('common.loading') : t('common.confirm')}
          </button>
        </div>
      </form>
    </div>
  );
}
