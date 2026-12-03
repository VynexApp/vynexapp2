import React, { useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
} from 'firebase/auth';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Film,
  Globe,
  KeyRound,
  Lock,
  Mail,
  MessageSquare,
  PhoneCall,
  RefreshCw,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useI18n } from '../i18n/I18nContext.tsx';
import { SUPPORTED_LANGUAGES } from '../i18n/languages.ts';
import { uploadMedia } from '../services/api.ts';
import { createUserProfileWithUniqueVynexNumber, isUsernameAvailable } from '../services/vynexService.ts';
import { VynexAvatar, VynexLogo } from './VynexCommon.tsx';

type AuthStep = 'welcome' | 'login' | 'register' | 'forgot';

export function AuthFlow() {
  const { firebaseUser, profile, refreshUser, logout } = useAuth();
  const { t, language, setLanguage } = useI18n();
  const [step, setStep] = useState<AuthStep>('welcome');
  const [copiedDemo, setCopiedDemo] = useState(false);

  // If signed in & needs email verification
  if (firebaseUser && !firebaseUser.emailVerified) {
    return <EmailVerificationScreen email={firebaseUser.email || ''} onRefresh={refreshUser} onLogout={logout} />;
  }

  // If signed in & verified & needs initial profile + VYNEX ID setup
  if (firebaseUser && firebaseUser.emailVerified && !profile) {
    return (
      <OnboardingSetupScreen
        uid={firebaseUser.uid}
        email={firebaseUser.email || ''}
        initialName={firebaseUser.displayName || ''}
        initialAvatar={firebaseUser.photoURL || ''}
        onLogout={logout}
      />
    );
  }

  const copyDemoId = async () => {
    try {
      await navigator.clipboard.writeText('+§ 21 333 333 33 33');
      setCopiedDemo(true);
      setTimeout(() => setCopiedDemo(false), 1800);
    } catch {
      // ignore clipboard restriction
    }
  };

  return (
    <div className="min-h-screen bg-white dark:bg-neutral-950 text-neutral-950 dark:text-neutral-50 flex flex-col">
      {/* Sticky Website Navigation Bar */}
      <header className="sticky top-0 z-30 w-full bg-white/90 dark:bg-neutral-950/90 backdrop-blur border-b border-neutral-100 dark:border-neutral-900">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-6">
          <button type="button" onClick={() => setStep('welcome')} className="cursor-pointer">
            <VynexLogo />
          </button>

          {step === 'welcome' && (
            <nav className="hidden md:flex items-center gap-7 text-xs font-medium text-neutral-600 dark:text-neutral-400">
              <a href="#features" className="hover:text-neutral-950 dark:hover:text-white transition-colors">
                Ecosystem
              </a>
              <a href="#vynex-id" className="hover:text-neutral-950 dark:hover:text-white transition-colors">
                +§ VYNEX ID
              </a>
              <a href="#global" className="hover:text-neutral-950 dark:hover:text-white transition-colors">
                50 Languages
              </a>
            </nav>
          )}

          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400">
              <Globe className="w-4 h-4 shrink-0" />
              <select
                aria-label={t('settings.appLanguage')}
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg px-2.5 py-1.5 text-xs font-medium text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {SUPPORTED_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code} className="bg-white dark:bg-neutral-900">
                    {l.nativeName}
                  </option>
                ))}
              </select>
            </label>
            {step === 'welcome' && (
              <>
                <button
                  type="button"
                  onClick={() => setStep('login')}
                  className="inline-flex px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 text-xs font-semibold hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors whitespace-nowrap cursor-pointer"
                >
                  {t('auth.signIn')}
                </button>
                <button
                  type="button"
                  onClick={() => setStep('register')}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                >
                  {t('auth.getStarted')}
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero / Auth Split */}
      <main className="flex-1">
        <section className="w-full max-w-7xl mx-auto px-6 py-10 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          {/* Left column: Form / Welcome copy */}
          <div className="lg:col-span-5 flex flex-col justify-center">
            {step === 'welcome' && (
              <div className="space-y-6">
                <div className="space-y-4">
                  <p className="text-xs font-semibold tracking-wide text-indigo-600 dark:text-indigo-400">
                    {t('brand.name')} · vynexapp.github.io
                  </p>
                  <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-neutral-950 dark:text-white leading-[1.08] [text-wrap:balance]">
                    {t('auth.welcomeTitle')}
                  </h1>
                  <p className="text-base text-neutral-600 dark:text-neutral-400 leading-relaxed max-w-lg">
                    {t('auth.welcomeSubtitle')}
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setStep('register')}
                    className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {t('auth.getStarted')}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep('login')}
                    className="inline-flex items-center justify-center px-6 py-3 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {t('auth.signIn')}
                  </button>
                </div>

                <div className="pt-4 border-t border-neutral-100 dark:border-neutral-900 grid grid-cols-3 gap-4 text-xs text-neutral-600 dark:text-neutral-400">
                  <div>
                    <p className="font-semibold text-neutral-950 dark:text-neutral-100 font-mono tabular-nums">+§ ID</p>
                    <p className="mt-0.5">Unique digital identity</p>
                  </div>
                  <div>
                    <p className="font-semibold text-neutral-950 dark:text-neutral-100 tabular-nums">WebRTC</p>
                    <p className="mt-0.5">Live voice & video</p>
                  </div>
                  <div>
                    <p className="font-semibold text-neutral-950 dark:text-neutral-100 tabular-nums">50 Languages</p>
                    <p className="mt-0.5">RTL & AI translation</p>
                  </div>
                </div>
              </div>
            )}

            {step === 'login' && (
              <EmailAuthForm
                mode="login"
                onSwitchMode={(m) => setStep(m)}
              />
            )}

            {step === 'register' && (
              <EmailAuthForm
                mode="register"
                onSwitchMode={(m) => setStep(m)}
              />
            )}

            {step === 'forgot' && (
              <ForgotPasswordForm onBack={() => setStep('login')} />
            )}
          </div>

          {/* Right column: Editorial visual showcase */}
          <div className="lg:col-span-7 flex">
            <div className="relative w-full rounded-3xl overflow-hidden border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-neutral-900 min-h-[340px] lg:min-h-[540px]">
              <img
                src={`${import.meta.env.BASE_URL}src/assets/images/vynex_hero_welcome_1796324498557.jpg`}
                alt="International creators collaborating across VYNEX"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent flex flex-col justify-end p-6 sm:p-8 text-white">
                <p className="font-mono text-xs text-indigo-300 tracking-wide">+§ 21 333 333 33 33</p>
                <p className="font-display text-xl sm:text-2xl font-semibold mt-1 max-w-lg [text-wrap:balance]">
                  Private chats, 24h stories, vertical reels, and HD WebRTC calls in one quiet workspace.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Official Website Ecosystem & Identity Sections (shown on Welcome) */}
        {step === 'welcome' && (
          <>
            <section id="features" className="border-t border-neutral-100 dark:border-neutral-900 bg-neutral-50/70 dark:bg-neutral-900/30">
              <div className="max-w-7xl mx-auto px-6 py-16 space-y-10">
                <div className="max-w-2xl space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-widest text-indigo-600 dark:text-indigo-400">
                    Unified Social Architecture
                  </p>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight [text-wrap:balance]">
                    Messaging, visual stories, and short vertical cinema under one roof.
                  </h2>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <article className="rounded-2xl overflow-hidden border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 flex flex-col">
                    <div className="aspect-[4/3] bg-neutral-100 dark:bg-neutral-900 overflow-hidden">
                      <img
                        src={`${import.meta.env.BASE_URL}src/assets/images/vynex_post_tokyo_1796324498305.jpg`}
                        alt="VYNEX Messaging and Real-Time Presence"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-6 space-y-2 flex-1">
                      <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 text-xs font-semibold">
                        <MessageSquare className="w-4 h-4" />
                        Direct & Group Messaging
                      </div>
                      <h3 className="font-display text-lg font-bold">Real-Time Conversations</h3>
                      <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                        1-to-1 and group rooms with typing indicators, voice notes, media attachments, replies, reactions, and inline message translation.
                      </p>
                    </div>
                  </article>

                  <article className="rounded-2xl overflow-hidden border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 flex flex-col">
                    <div className="aspect-[4/3] bg-neutral-100 dark:bg-neutral-900 overflow-hidden">
                      <img
                        src={`${import.meta.env.BASE_URL}src/assets/images/vynex_post_alps_1796324498834.jpg`}
                        alt="VYNEX Profiles and 24-Hour Stories"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-6 space-y-2 flex-1">
                      <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 text-xs font-semibold">
                        <Lock className="w-4 h-4" />
                        Profiles & 24h Stories
                      </div>
                      <h3 className="font-display text-lg font-bold">Creator Profiles & Feeds</h3>
                      <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                        Public or private accounts with follow approval workflows, hashtag discovery, saved collections, and 24-hour expiring stories.
                      </p>
                    </div>
                  </article>

                  <article className="rounded-2xl overflow-hidden border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 flex flex-col">
                    <div className="aspect-[4/3] bg-neutral-100 dark:bg-neutral-900 overflow-hidden">
                      <img
                        src={`${import.meta.env.BASE_URL}src/assets/images/vynex_post_studio_1796324499437.jpg`}
                        alt="VYNEX Short Videos and WebRTC Calls"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-6 space-y-2 flex-1">
                      <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 text-xs font-semibold">
                        <Film className="w-4 h-4" />
                        Vertical Reels & Calls
                      </div>
                      <h3 className="font-display text-lg font-bold">Short Videos & WebRTC</h3>
                      <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                        Snap-scrolling 9:16 vertical short video feed alongside encrypted peer-to-peer WebRTC voice and camera-switchable video calls.
                      </p>
                    </div>
                  </article>
                </div>
              </div>
            </section>

            <section id="vynex-id" className="border-t border-neutral-100 dark:border-neutral-900">
              <div className="max-w-7xl mx-auto px-6 py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
                <div className="lg:col-span-6 space-y-4">
                  <p className="text-xs font-semibold uppercase tracking-widest text-indigo-600 dark:text-indigo-400">
                    Permanent Platform Identifier
                  </p>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight [text-wrap:balance]">
                    Your own permanent +§ VYNEX number on signup.
                  </h2>
                  <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed max-w-xl">
                    Every member receives an atomically reserved +§ identifier in Firestore. Share your digital identity card so friends can look you up, start chats, or place WebRTC voice and video calls without exposing personal phone numbers.
                  </p>
                  <div className="flex flex-wrap gap-6 pt-2 text-xs text-neutral-600 dark:text-neutral-400">
                    <span className="inline-flex items-center gap-2">
                      <PhoneCall className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                      Instant WebRTC calling
                    </span>
                    <span className="inline-flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      Zero duplicate numbers
                    </span>
                  </div>
                </div>

                <div className="lg:col-span-6">
                  <div className="rounded-3xl border border-neutral-200 dark:border-neutral-800 bg-neutral-950 text-white p-7 space-y-6 shadow-xl">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <p className="text-[11px] uppercase tracking-widest text-indigo-300 font-semibold">
                          VYNEX Digital Identity
                        </p>
                        <p className="font-display text-lg font-bold mt-0.5">Elena Vance · @elena</p>
                      </div>
                      <VynexLogo size={32} showWordmark={false} />
                    </div>
                    <div className="p-4 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-between gap-4">
                      <p className="font-mono text-lg sm:text-2xl font-semibold tracking-wider tabular-nums">
                        +§ 21 333 333 33 33
                      </p>
                      <button
                        type="button"
                        onClick={copyDemoId}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium cursor-pointer"
                      >
                        {copiedDemo ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedDemo ? t('vynexId.copied') : t('vynexId.copy')}
                      </button>
                    </div>
                    <p className="text-xs text-neutral-400">{t('vynexId.notice')}</p>
                  </div>
                </div>
              </div>
            </section>

            <section id="global" className="border-t border-neutral-100 dark:border-neutral-900 bg-neutral-50/70 dark:bg-neutral-900/30">
              <div className="max-w-7xl mx-auto px-6 py-14 flex flex-col md:flex-row md:items-center justify-between gap-8">
                <div className="space-y-2 max-w-xl">
                  <p className="text-xs font-semibold uppercase tracking-widest text-indigo-600 dark:text-indigo-400">
                    Multilingual Infrastructure
                  </p>
                  <h2 className="font-display text-2xl font-bold tracking-tight">
                    Built for 50 languages, RTL scripts, and on-demand post & chat translation.
                  </h2>
                  <p className="text-sm text-neutral-600 dark:text-neutral-400">
                    Switch interface language instantly or translate captions, stories, and direct messages in your preferred language.
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {[
                    { code: 'tr', label: 'Türkçe' },
                    { code: 'en', label: 'English' },
                    { code: 'de', label: 'Deutsch' },
                    { code: 'fr', label: 'Français' },
                    { code: 'es', label: 'Español' },
                    { code: 'ar', label: 'العربية' },
                  ].map((item) => (
                    <button
                      key={item.code}
                      type="button"
                      onClick={() => setLanguage(item.code)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                        language === item.code
                          ? 'bg-indigo-600 border-indigo-600 text-white'
                          : 'bg-white dark:bg-neutral-950 border-neutral-200 dark:border-neutral-800 hover:border-indigo-400'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      {/* Website Footer */}
      <footer className="border-t border-neutral-100 dark:border-neutral-900 bg-white dark:bg-neutral-950">
        <div className="max-w-7xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-neutral-500 dark:text-neutral-400">
          <div className="flex items-center gap-4">
            <VynexLogo size={24} />
            <span>·</span>
            <span>{t('brand.slogan')}</span>
          </div>
          <div className="flex items-center gap-5">
            <span className="font-mono">VynexApp.github.io</span>
            <button
              type="button"
              onClick={() => setStep('login')}
              className="hover:text-neutral-950 dark:hover:text-white cursor-pointer"
            >
              {t('auth.signIn')}
            </button>
            <button
              type="button"
              onClick={() => setStep('register')}
              className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              {t('auth.getStarted')}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

function EmailAuthForm({
  mode,
  onSwitchMode,
}: {
  mode: 'login' | 'register';
  onSwitchMode: (step: AuthStep) => void;
}) {
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsEmailProviderSetup, setNeedsEmailProviderSetup] = useState(false);
  const [popupBlockedHint, setPopupBlockedHint] = useState(false);

  const handleGoogle = async () => {
    setError(null);
    setPopupBlockedHint(false);
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/unauthorized-domain') {
        setError(
          `Bu alan adı (${window.location.hostname}) Firebase Yetkili Alan Adları listesinde ekli değil. E-posta ve şifre ile giriş yapabilir veya uygulamayı yeni sekmede açabilirsiniz.`
        );
        setPopupBlockedHint(true);
      } else if (
        code === 'auth/popup-blocked' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        setError('Google giriş penceresi tarayıcı/çerçeve tarafından engellendi. Aşağıdaki bağlantı ile yeni sekmede açıp tekrar deneyin.');
        setPopupBlockedHint(true);
      } else {
        setError(err instanceof Error ? err.message : 'Google Sign-In failed');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNeedsEmailProviderSetup(false);
    setPopupBlockedHint(false);

    if (!email.trim() || !password) {
      setError('Please enter your email and password.');
      return;
    }
    if (mode === 'register') {
      if (password.length < 8) {
        setError('Password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setLoading(true);
    try {
      if (mode === 'register') {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await sendEmailVerification(cred.user);
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      }
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed') {
        setNeedsEmailProviderSetup(true);
        setError('Email/Password sign-in is not yet enabled in this Firebase project.');
      } else if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
        setError('E-posta veya şifre hatalı (hesabınızı Google ile açtıysanız yukarıdaki "Google ile devam et" butonunu kullanın veya "Şifremi unuttum" ile şifre belirleyin).');
      } else {
        setError(err instanceof Error ? err.message : 'Authentication failed');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 sm:p-8 space-y-5">
      <div>
        <h2 className="font-display text-2xl font-bold text-neutral-950 dark:text-white">
          {mode === 'login' ? t('auth.loginTitle') : t('auth.registerTitle')}
        </h2>
        <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">{t('brand.slogan')}</p>
      </div>

      <button
        type="button"
        onClick={handleGoogle}
        disabled={loading}
        className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-700 text-sm font-semibold text-neutral-900 dark:text-neutral-100 transition-colors cursor-pointer"
      >
        <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
          <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
          <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
          <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
        </svg>
        {t('auth.googleSignIn')}
      </button>

      <div className="flex items-center gap-3 text-xs text-neutral-400">
        <div className="flex-1 h-px bg-neutral-200 dark:bg-neutral-800" />
        <span>or</span>
        <div className="flex-1 h-px bg-neutral-200 dark:bg-neutral-800" />
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
            {t('auth.email')}
          </label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
            className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
            {t('auth.password')}
          </label>
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        {mode === 'register' && (
          <div>
            <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
              {t('auth.confirmPassword')}
            </label>
            <input
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 space-y-1.5">
            <p className="font-medium">{error}</p>
            {needsEmailProviderSetup && (
              <p className="text-neutral-600 dark:text-neutral-300">
                To enable Email/Password auth: Open Firebase Console → Authentication → Sign-in method → Enable Email/Password. You can also sign in immediately using Google Sign-In above.
              </p>
            )}
            {popupBlockedHint && typeof window !== 'undefined' && (
              <a
                href={window.location.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block font-semibold text-indigo-600 dark:text-indigo-400 underline"
              >
                Yeni sekmede aç
              </a>
            )}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
        >
          {loading ? t('common.loading') : mode === 'login' ? t('auth.signIn') : t('auth.getStarted')}
        </button>
      </form>

      <div className="flex items-center justify-between text-xs pt-2">
        {mode === 'login' ? (
          <>
            <button
              type="button"
              onClick={() => onSwitchMode('forgot')}
              className="text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              {t('auth.forgotPassword')}
            </button>
            <button
              type="button"
              onClick={() => onSwitchMode('register')}
              className="text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white cursor-pointer"
            >
              {t('auth.getStarted')}
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => onSwitchMode('login')}
            className="text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white cursor-pointer"
          >
            {t('auth.backToLogin')}
          </button>
        )}
      </div>
    </div>
  );
}

function ForgotPasswordForm({ onBack }: { onBack: () => void }) {
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send reset email');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 sm:p-8 space-y-5">
      <div className="w-11 h-11 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
        <KeyRound className="w-5 h-5" />
      </div>
      <div>
        <h2 className="font-display text-2xl font-bold">{t('auth.resetPassword')}</h2>
        <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
          Enter the email associated with your VYNEX account.
        </p>
      </div>

      {sent ? (
        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-sm flex items-start gap-2.5">
          <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
          <span>Recovery link sent to {email}. Check your inbox and spam folder.</span>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
            className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer"
          >
            {loading ? t('common.loading') : t('auth.sendResetLink')}
          </button>
        </form>
      )}

      <button
        type="button"
        onClick={onBack}
        className="text-xs font-medium text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white cursor-pointer"
      >
        {t('auth.backToLogin')}
      </button>
    </div>
  );
}

function EmailVerificationScreen({
  email,
  onRefresh,
  onLogout,
}: {
  email: string;
  onRefresh: () => Promise<void>;
  onLogout: () => Promise<void>;
}) {
  const { t } = useI18n();
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleResend = async () => {
    if (!auth.currentUser) return;
    setBusy(true);
    try {
      await sendEmailVerification(auth.currentUser);
      setStatusMsg('Verification email sent.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Unable to send email right now.');
    } finally {
      setBusy(false);
    }
  };

  const handleCheck = async () => {
    setBusy(true);
    await onRefresh();
    if (!auth.currentUser?.emailVerified) {
      setStatusMsg('Not verified yet. Please click the link inside your email inbox.');
    }
    setBusy(false);
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-neutral-50 dark:bg-neutral-950 px-6">
      <div className="max-w-md w-full bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 sm:p-8 space-y-5 text-center">
        <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto">
          <Mail className="w-6 h-6" />
        </div>
        <h1 className="font-display text-2xl font-bold text-neutral-950 dark:text-white">
          {t('auth.verifyEmailTitle')}
        </h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          {t('auth.verifyEmailBody')} <strong className="text-neutral-950 dark:text-white">{email}</strong>
        </p>

        {statusMsg && (
          <p className="text-xs px-3 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200">
            {statusMsg}
          </p>
        )}

        <div className="space-y-2.5 pt-2">
          <button
            type="button"
            disabled={busy}
            onClick={handleCheck}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            {t('auth.iveVerified')}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleResend}
            className="w-full py-2.5 px-4 rounded-xl border border-neutral-200 dark:border-neutral-800 text-sm font-medium hover:bg-neutral-50 dark:hover:bg-neutral-800 cursor-pointer"
          >
            {t('auth.resendVerification')}
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="w-full py-2 text-xs text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200 cursor-pointer"
          >
            {t('nav.logout')}
          </button>
        </div>
      </div>
    </div>
  );
}

function OnboardingSetupScreen({
  uid,
  email,
  initialName,
  initialAvatar,
  onLogout,
}: {
  uid: string;
  email: string;
  initialName: string;
  initialAvatar: string;
  onLogout: () => Promise<void>;
}) {
  const { t, language, setLanguage } = useI18n();
  const [username, setUsername] = useState(() =>
    (initialName || email.split('@')[0] || 'vynexuser')
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_')
      .slice(0, 24)
  );
  const [displayName, setDisplayName] = useState(initialName || email.split('@')[0] || 'VYNEX Member');
  const [bio, setBio] = useState('');
  const [avatarUrl, setAvatarUrl] = useState(initialAvatar);
  const [usernameOk, setUsernameOk] = useState<boolean | null>(null);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const clean = username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,30}$/.test(clean)) {
      setUsernameOk(false);
      return;
    }
    let active = true;
    setChecking(true);
    const timer = window.setTimeout(async () => {
      try {
        const available = await isUsernameAvailable(clean);
        if (active) setUsernameOk(available);
      } catch {
        if (active) setUsernameOk(null);
      } finally {
        if (active) setChecking(false);
      }
    }, 350);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [username]);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadMedia(file);
      setAvatarUrl(res.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await createUserProfileWithUniqueVynexNumber({
        uid,
        email,
        username,
        displayName,
        bio,
        avatarUrl,
        language,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Setup failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-neutral-50 dark:bg-neutral-950 px-4 py-10">
      <div className="max-w-lg w-full bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between">
          <VynexLogo size={28} />
          <button
            type="button"
            onClick={onLogout}
            className="text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 cursor-pointer"
          >
            {t('nav.logout')}
          </button>
        </div>

        <div>
          <h1 className="font-display text-2xl font-bold text-neutral-950 dark:text-white">
            {t('auth.onboardingTitle')}
          </h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1">
            {t('auth.onboardingSubtitle')}
          </p>
        </div>

        <form onSubmit={handleComplete} className="space-y-4">
          <div className="flex items-center gap-4">
            <VynexAvatar src={avatarUrl} name={displayName} size="lg" />
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 text-xs font-medium hover:bg-neutral-50 dark:hover:bg-neutral-800 cursor-pointer">
              <Upload className="w-4 h-4" />
              {uploading ? 'Uploading...' : 'Upload profile photo'}
              <input type="file" accept="image/*" className="hidden" onChange={handleAvatarUpload} />
            </label>
          </div>

          <div>
            <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
              {t('auth.username')}
            </label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
              minLength={3}
              maxLength={30}
              className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <p className="text-xs mt-1 text-neutral-500">
              {checking
                ? 'Checking availability...'
                : usernameOk === true
                ? 'Available'
                : usernameOk === false
                ? '3–30 lowercase letters, numbers, or _ required (and must be unique)'
                : ''}
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
              {t('auth.displayName')}
            </label>
            <input
              type="text"
              required
              maxLength={60}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
              {t('auth.bio')}
            </label>
            <textarea
              rows={2}
              maxLength={300}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Tell the world what you create..."
              className="w-full px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
              {t('settings.appLanguage')}
            </label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.nativeName} ({l.englishName})
                </option>
              ))}
            </select>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={saving || usernameOk === false}
            className="w-full py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            {saving ? 'Assigning unique +§ VYNEX ID...' : t('auth.completeSetup')}
          </button>
        </form>
      </div>
    </div>
  );
}
