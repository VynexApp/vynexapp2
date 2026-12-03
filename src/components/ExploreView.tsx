import React, { useMemo, useState } from 'react';
import { Film, Hash, Search, UserPlus } from 'lucide-react';
import type { FollowRecord, PostItem, PublicProfile } from '../types/vynex.ts';
import { useI18n } from '../i18n/I18nContext.tsx';
import { followUser, unfollowUser } from '../services/vynexService.ts';
import { PostCard } from './PostCard.tsx';
import { MediaVideo, VynexAvatar } from './VynexCommon.tsx';

export function ExploreView({
  posts,
  users,
  currentUser,
  followingMap,
  initialHashtag = '',
  onSelectUser,
  onOpenVideos,
}: {
  posts: PostItem[];
  users: PublicProfile[];
  currentUser: PublicProfile;
  followingMap: Map<string, FollowRecord>;
  initialHashtag?: string;
  onSelectUser: (uid: string) => void;
  onOpenVideos: () => void;
}) {
  const { t, formatNumber } = useI18n();
  const [queryText, setQueryText] = useState(initialHashtag ? `#${initialHashtag}` : '');
  const [activeTag, setActiveTag] = useState(initialHashtag);

  const popularHashtags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of posts) {
      for (const h of p.hashtags) {
        counts.set(h, (counts.get(h) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12);
  }, [posts]);

  const cleanQuery = queryText.trim().toLowerCase();
  const digitsOnly = queryText.replace(/\D/g, '');

  const matchingUsers = useMemo(() => {
    return users.filter((u) => {
      if (u.uid === currentUser.uid) return false;
      if (!cleanQuery) return true;
      return (
        u.username.toLowerCase().includes(cleanQuery) ||
        u.displayName.toLowerCase().includes(cleanQuery) ||
        u.vynexNumber.toLowerCase().includes(cleanQuery) ||
        (digitsOnly.length >= 3 && u.vynexDigits.includes(digitsOnly))
      );
    });
  }, [users, currentUser.uid, cleanQuery, digitsOnly]);

  const filteredPosts = useMemo(() => {
    return posts.filter((p) => {
      if (activeTag && !p.hashtags.includes(activeTag)) return false;
      if (!cleanQuery) return true;
      const tagSearch = cleanQuery.replace(/^#/, '');
      return (
        p.caption.toLowerCase().includes(cleanQuery) ||
        p.authorUsername.toLowerCase().includes(cleanQuery) ||
        p.hashtags.some((h) => h.includes(tagSearch))
      );
    });
  }, [posts, activeTag, cleanQuery]);

  const trendingVideos = useMemo(
    () =>
      [...posts]
        .filter((p) => p.type === 'short_video' || p.type === 'video')
        .sort((a, b) => b.likesCount - a.likesCount)
        .slice(0, 6),
    [posts]
  );

  const popularPosts = useMemo(
    () => [...filteredPosts].sort((a, b) => b.likesCount - a.likesCount),
    [filteredPosts]
  );

  return (
    <div className="space-y-8 pb-12">
      {/* Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-neutral-400 absolute left-4 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={queryText}
          onChange={(e) => {
            setQueryText(e.target.value);
            if (!e.target.value.startsWith('#')) setActiveTag('');
          }}
          placeholder={t('explore.searchPlaceholder')}
          className="w-full pl-11 pr-4 py-3 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>

      {/* Popular Hashtags */}
      {popularHashtags.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider">
            {t('explore.popularHashtags')}
          </h2>
          <div className="flex flex-wrap gap-2">
            {activeTag && (
              <button
                type="button"
                onClick={() => {
                  setActiveTag('');
                  setQueryText('');
                }}
                className="px-3 py-1.5 rounded-lg bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 text-xs font-semibold cursor-pointer"
              >
                All
              </button>
            )}
            {popularHashtags.map(([tag, count]) => (
              <button
                key={tag}
                type="button"
                onClick={() => {
                  setActiveTag(tag);
                  setQueryText(`#${tag}`);
                }}
                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                  activeTag === tag
                    ? 'bg-indigo-600 border-indigo-600 text-white'
                    : 'bg-white dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 hover:border-indigo-400'
                }`}
              >
                <Hash className="w-3 h-3" />
                {tag} · {formatNumber(count)}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Suggested / Matching Users */}
      {matchingUsers.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider">
            {t('explore.suggestedUsers')}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {matchingUsers.slice(0, 8).map((u) => {
              const fol = followingMap.get(u.uid);
              return (
                <div
                  key={u.uid}
                  className="p-3.5 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => onSelectUser(u.uid)}
                    className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
                  >
                    <VynexAvatar src={u.avatarUrl} name={u.displayName} size="md" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{u.displayName}</p>
                      <p className="text-xs text-neutral-500 truncate">@{u.username}</p>
                      <p className="text-[11px] font-mono text-neutral-400 truncate">{u.vynexNumber}</p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      fol ? unfollowUser(currentUser, u, fol.status === 'accepted') : followUser(currentUser, u)
                    }
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer ${
                      fol
                        ? 'border border-neutral-200 dark:border-neutral-700'
                        : 'bg-indigo-600 text-white hover:bg-indigo-700'
                    }`}
                  >
                    {!fol && <UserPlus className="w-3.5 h-3.5" />}
                    {fol ? (fol.status === 'pending' ? t('profile.requested') : t('profile.unfollow')) : t('profile.follow')}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Trending Short Videos */}
      {trendingVideos.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider">
              {t('explore.trendingVideos')}
            </h2>
            <button
              type="button"
              onClick={onOpenVideos}
              className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              Open {t('nav.videos')}
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {trendingVideos.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={onOpenVideos}
                className="relative aspect-[9/14] rounded-2xl overflow-hidden bg-black border border-neutral-200 dark:border-neutral-800 group cursor-pointer text-left"
              >
                <MediaVideo
                  src={v.mediaUrl}
                  muted
                  controls={false}
                  playsInline
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent p-3 flex flex-col justify-end text-white">
                  <div className="flex items-center gap-1 text-[11px] font-medium">
                    <Film className="w-3.5 h-3.5" />
                    @{v.authorUsername}
                  </div>
                  <p className="text-xs line-clamp-1 mt-0.5 text-white/85">{v.caption}</p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Popular Posts */}
      <section className="space-y-3">
        <h2 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider">
          {t('explore.popularPosts')}
        </h2>
        {popularPosts.length === 0 ? (
          <div className="p-8 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-center text-xs text-neutral-500">
            No matching posts found.
          </div>
        ) : (
          <div className="space-y-5">
            {popularPosts.map((p) => (
              <PostCard
                key={p.id}
                post={p}
                currentUser={currentUser}
                onSelectUser={onSelectUser}
                onHashtagClick={(tag) => {
                  setActiveTag(tag);
                  setQueryText(`#${tag}`);
                }}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
