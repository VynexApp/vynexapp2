import React, { useState } from 'react';
import { Check, Copy, Languages, Share2, ShieldCheck } from 'lucide-react';
import { translateContent } from '../services/api.ts';
import { useI18n } from '../i18n/I18nContext.tsx';

export function VynexLogo({ size = 32, showWordmark = true }: { size?: number; showWordmark?: boolean }) {
  return (
    <div className="inline-flex items-center gap-2.5 shrink-0 select-none">
      <svg
        width={size}
        height={size}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="40" height="40" rx="11" className="fill-neutral-950 dark:fill-white" />
        <path
          d="M11 12L20 28L29 12"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="stroke-white dark:stroke-neutral-950"
        />
        <circle cx="20" cy="14" r="2.3" className="fill-indigo-500" />
      </svg>
      {showWordmark && (
        <span className="font-display text-lg font-bold tracking-tight text-neutral-950 dark:text-neutral-50 whitespace-nowrap">
          VYNEX
        </span>
      )}
    </div>
  );
}

export function VynexAvatar({
  src,
  name,
  size = 'md',
  online,
  hasStory,
}: {
  src?: string;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  online?: boolean;
  hasStory?: boolean;
}) {
  const [imgError, setImgError] = useState(false);
  const sizeClass = {
    xs: 'w-7 h-7 text-xs',
    sm: 'w-9 h-9 text-xs',
    md: 'w-11 h-11 text-sm',
    lg: 'w-16 h-16 text-lg',
    xl: 'w-24 h-24 text-2xl',
  }[size];

  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('') || 'V';

  return (
    <div className={`relative inline-flex shrink-0 ${hasStory ? 'p-[2px] rounded-full bg-gradient-to-tr from-indigo-600 to-sky-400' : ''}`}>
      <div
        className={`${sizeClass} rounded-full overflow-hidden bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 font-semibold flex items-center justify-center ${
          hasStory ? 'ring-2 ring-white dark:ring-neutral-950' : ''
        }`}
      >
        {src && !imgError ? (
          <img
            src={src}
            alt={name}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <span>{initials}</span>
        )}
      </div>
      {online && (
        <span
          title="Online"
          className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-neutral-950"
        />
      )}
    </div>
  );
}

export function VynexIdCard({
  displayName,
  username,
  vynexNumber,
  avatarUrl,
}: {
  displayName: string;
  username: string;
  vynexNumber: string;
  avatarUrl?: string;
}) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const [sharedFeedback, setSharedFeedback] = useState('');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(vynexNumber);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard blocked
    }
  };

  const handleShare = async () => {
    const shareText = `${displayName} (@${username}) — VYNEX ID: ${vynexNumber}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'VYNEX ID', text: shareText });
        return;
      } catch {
        // cancelled or unsupported
      }
    }
    await handleCopy();
    setSharedFeedback(t('vynexId.copied'));
    setTimeout(() => setSharedFeedback(''), 1800);
  };

  return (
    <div className="relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-neutral-950 dark:bg-neutral-900 text-white p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <VynexAvatar src={avatarUrl} name={displayName} size="md" />
          <div className="min-w-0">
            <p className="text-xs text-neutral-400 font-medium">{t('vynexId.title')}</p>
            <p className="text-base font-semibold truncate">{displayName}</p>
            <p className="text-xs text-neutral-400 truncate">@{username}</p>
          </div>
        </div>
        <ShieldCheck className="w-5 h-5 text-indigo-400 shrink-0" />
      </div>

      <div className="mt-5 pt-4 border-t border-neutral-800 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-mono text-lg sm:text-xl font-medium tracking-wide tabular-nums text-white">
            {vynexNumber}
          </p>
          <p className="text-[11px] text-neutral-400 mt-1">{t('vynexId.notice')}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-xs font-medium text-white transition-colors whitespace-nowrap cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? t('vynexId.copied') : t('vynexId.copy')}
          </button>
          <button
            type="button"
            onClick={handleShare}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white transition-colors whitespace-nowrap cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5" />
            {sharedFeedback || t('vynexId.share')}
          </button>
        </div>
      </div>
    </div>
  );
}

export function TranslateInline({
  text,
  compact = false,
}: {
  text: string;
  compact?: boolean;
}) {
  const { t, translationLanguage } = useI18n();
  const [translated, setTranslated] = useState<string | null>(null);
  const [showTranslated, setShowTranslated] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!text.trim()) return null;

  const handleToggle = async () => {
    if (translated) {
      setShowTranslated((v) => !v);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await translateContent(text, translationLanguage);
      setTranslated(res.translatedText);
      setShowTranslated(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Translation failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={compact ? 'mt-1' : 'mt-1.5'}>
      {showTranslated && translated && (
        <div className="mb-1.5 px-3 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-800/80 text-xs sm:text-sm text-neutral-800 dark:text-neutral-200 whitespace-pre-wrap">
          {translated}
        </div>
      )}
      {errorMsg && <p className="text-xs text-rose-600 dark:text-rose-400 mb-1">{errorMsg}</p>}
      <button
        type="button"
        onClick={handleToggle}
        disabled={loading}
        className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline disabled:opacity-50 cursor-pointer"
      >
        <Languages className="w-3.5 h-3.5" />
        {loading
          ? t('feed.translating')
          : showTranslated
          ? t('feed.showOriginal')
          : t('feed.translate')}
      </button>
    </div>
  );
}
