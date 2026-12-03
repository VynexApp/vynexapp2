import React, { useState } from 'react';
import { AlignLeft, Film, Image as ImageIcon, Sparkles, Upload, Video, X } from 'lucide-react';
import type { PostType, PublicProfile, StoryPrivacy, StoryType } from '../types/vynex.ts';
import { useI18n } from '../i18n/I18nContext.tsx';
import { uploadMedia } from '../services/api.ts';
import { createPost, createStory, extractHashtagsFromText } from '../services/vynexService.ts';

export type CreateKind = 'text' | 'photo' | 'video' | 'short_video' | 'story';

export function CreateModal({
  currentUser,
  initialKind = 'photo',
  onClose,
  onCreated,
}: {
  currentUser: PublicProfile;
  initialKind?: CreateKind;
  onClose: () => void;
  onCreated: (kind: CreateKind) => void;
}) {
  const { t } = useI18n();
  const [kind, setKind] = useState<CreateKind>(initialKind);
  const [storyType, setStoryType] = useState<StoryType>('photo');
  const [storyPrivacy, setStoryPrivacy] = useState<StoryPrivacy>('everyone');
  const [bgColor, setBgColor] = useState('#1e1b4b');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [caption, setCaption] = useState('');
  const [hashtags, setHashtags] = useState('');
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    setError(null);
    if (selected.size > 25 * 1024 * 1024) {
      setError('File exceeds 25 MB upload limit.');
      return;
    }
    setFile(selected);
    setPreviewUrl(URL.createObjectURL(selected));
    if (kind === 'story') {
      setStoryType(selected.type.startsWith('video/') ? 'video' : 'photo');
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (kind === 'story' && storyType === 'text') {
      if (!caption.trim()) {
        setError('Please enter text for your text story.');
        return;
      }
      setBusy(true);
      try {
        await createStory({
          author: currentUser,
          type: 'text',
          textContent: caption,
          bgColor,
          privacy: storyPrivacy,
        });
        onCreated('story');
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to create story');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (kind === 'text') {
      if (!caption.trim()) {
        setError('Please write something to publish.');
        return;
      }
      setBusy(true);
      try {
        const manualTags = hashtags
          .split(/[\s,]+/)
          .map((s) => s.replace(/^#/, '').trim().toLowerCase())
          .filter(Boolean);
        const parsedTags = Array.from(
          new Set([...extractHashtagsFromText(caption), ...manualTags])
        ).slice(0, 10);
        await createPost({
          author: currentUser,
          type: 'text',
          mediaUrl: '',
          caption,
          hashtags: parsedTags,
        });
        onCreated('text');
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Publish failed');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!file) {
      setError('Please select a photo or video file.');
      return;
    }

    setBusy(true);
    try {
      const uploaded = await uploadMedia(file, file.name, setProgress);
      if (kind === 'story') {
        await createStory({
          author: currentUser,
          type: file.type.startsWith('video/') ? 'video' : 'photo',
          mediaUrl: uploaded.url,
          textContent: caption,
          privacy: storyPrivacy,
        });
      } else {
        const manualTags = hashtags
          .split(/[\s,]+/)
          .map((s) => s.replace(/^#/, '').trim().toLowerCase())
          .filter(Boolean);
        const parsedTags = Array.from(
          new Set([...extractHashtagsFromText(caption), ...manualTags])
        ).slice(0, 10);
        await createPost({
          author: currentUser,
          type: kind as PostType,
          mediaUrl: uploaded.url,
          caption,
          hashtags: parsedTags,
        });
      }
      onCreated(kind);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Publish failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-100 dark:border-neutral-800 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">{t('create.title')}</h2>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handlePublish} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          {/* Type selector */}
          <div className="grid grid-cols-5 gap-1.5 p-1 rounded-xl bg-neutral-100 dark:bg-neutral-800">
            {[
              { id: 'photo' as const, label: t('create.photoPost'), icon: ImageIcon },
              { id: 'text' as const, label: t('create.textPost', 'Text'), icon: AlignLeft },
              { id: 'video' as const, label: t('create.videoPost'), icon: Video },
              { id: 'short_video' as const, label: t('create.shortVideo'), icon: Film },
              { id: 'story' as const, label: t('create.story'), icon: Sparkles },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setKind(item.id);
                    setFile(null);
                    setPreviewUrl('');
                  }}
                  className={`py-2 px-1.5 rounded-lg text-[11px] font-semibold flex flex-col items-center gap-1 transition-colors cursor-pointer ${
                    kind === item.id
                      ? 'bg-white dark:bg-neutral-950 text-indigo-600 dark:text-indigo-400 shadow-sm'
                      : 'text-neutral-600 dark:text-neutral-400'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="truncate max-w-full">{item.label}</span>
                </button>
              );
            })}
          </div>

          {kind === 'story' && (
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 p-1 bg-neutral-100 dark:bg-neutral-800 rounded-lg">
                {(['photo', 'video', 'text'] as StoryType[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStoryType(st)}
                    className={`px-3 py-1 rounded-md text-xs font-medium capitalize cursor-pointer ${
                      storyType === st ? 'bg-white dark:bg-neutral-950 shadow-sm' : 'text-neutral-500'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
              <select
                value={storyPrivacy}
                onChange={(e) => setStoryPrivacy(e.target.value as StoryPrivacy)}
                className="px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-xs"
              >
                <option value="everyone">{t('stories.privacyEveryone')}</option>
                <option value="followers">{t('stories.privacyFollowers')}</option>
                <option value="close_friends">{t('stories.privacyCloseFriends')}</option>
              </select>
            </div>
          )}

          {kind === 'text' ? null : kind === 'story' && storyType === 'text' ? (
            <div className="space-y-3">
              <div
                className="rounded-2xl p-6 text-white text-center min-h-[160px] flex items-center justify-center"
                style={{ backgroundColor: bgColor }}
              >
                <p className="font-display text-xl font-semibold">{caption || 'Write your 24h story...'}</p>
              </div>
              <div className="flex items-center gap-2">
                {['#1e1b4b', '#0f172a', '#312e81', '#064e3b', '#7f1d1d'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setBgColor(c)}
                    className={`w-7 h-7 rounded-full cursor-pointer ${bgColor === c ? 'ring-2 ring-indigo-500 ring-offset-2' : ''}`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>
          ) : (
            <label className="block border border-dashed border-neutral-300 dark:border-neutral-700 rounded-2xl p-4 text-center cursor-pointer hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors">
              {previewUrl ? (
                file?.type.startsWith('video/') ? (
                  <video src={previewUrl} controls className="w-full max-h-64 rounded-xl bg-black" />
                ) : (
                  <img src={previewUrl} alt="Preview" className="w-full max-h-64 object-cover rounded-xl" />
                )
              ) : (
                <div className="py-8 flex flex-col items-center gap-2 text-neutral-500">
                  <Upload className="w-6 h-6" />
                  <span className="text-xs font-medium">{t('create.selectFile')}</span>
                  <span className="text-[11px] text-neutral-400">
                    {kind === 'photo' ? 'JPG, PNG, WEBP up to 7 MB' : 'MP4, WEBM, MOV up to 7 MB'}
                  </span>
                </div>
              )}
              <input
                type="file"
                accept={kind === 'photo' ? 'image/*' : kind === 'video' || kind === 'short_video' ? 'video/*' : 'image/*,video/*'}
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          )}

          <div>
            <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
              {t('create.caption')}
            </label>
            <textarea
              rows={3}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              maxLength={kind === 'story' ? 500 : 2000}
              placeholder="Write something..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {kind !== 'story' && (
            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                {t('create.hashtags')}
              </label>
              <input
                type="text"
                value={hashtags}
                onChange={(e) => setHashtags(e.target.value)}
                placeholder="design, travel, architecture"
                className="w-full px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          )}

          {busy && progress > 0 && progress < 100 && (
            <div className="space-y-1">
              <div className="h-1.5 w-full rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
                <div className="h-full bg-indigo-600 transition-all" style={{ width: `${progress}%` }} />
              </div>
              <p className="text-[11px] text-neutral-500 tabular-nums">{progress}% uploaded</p>
            </div>
          )}

          {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 text-xs font-medium cursor-pointer"
            >
              {t('create.cancel')}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
            >
              {busy ? t('common.loading') : t('create.publish')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
