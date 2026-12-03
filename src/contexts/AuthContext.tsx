import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import type { AppTheme, PrivateAccount, PublicProfile } from '../types/vynex.ts';
import { checkIsAdmin } from '../services/vynexService.ts';
import { useI18n } from '../i18n/I18nContext.tsx';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: PublicProfile | null;
  account: PrivateAccount | null;
  isAdmin: boolean;
  authReady: boolean;
  theme: AppTheme;
  setTheme: (theme: AppTheme) => void;
  onlineUsers: Record<string, boolean>;
  wsSend: (payload: unknown) => void;
  wsSubscribe: (handler: (msg: Record<string, unknown>) => void) => () => void;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const THEME_STORAGE_KEY = 'vynex_theme';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { setLanguage, setTranslationLanguage, setTimeFormat } = useI18n();
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [account, setAccount] = useState<PrivateAccount | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [onlineUsers, setOnlineUsers] = useState<Record<string, boolean>>({});
  const [theme, setThemeState] = useState<AppTheme>(() => {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
    return 'system';
  });

  const wsRef = useRef<WebSocket | null>(null);
  const wsListenersRef = useRef<Set<(msg: Record<string, unknown>) => void>>(new Set());

  // Apply light/dark theme to <html>
  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const darkActive = theme === 'dark' || (theme === 'system' && media.matches);
      root.classList.toggle('dark', darkActive);
    };

    applyTheme();
    media.addEventListener('change', applyTheme);
    return () => media.removeEventListener('change', applyTheme);
  }, [theme]);

  const setTheme = (next: AppTheme) => {
    setThemeState(next);
    localStorage.setItem(THEME_STORAGE_KEY, next);
  };

  useEffect(() => {
    let unsubProfile: (() => void) | null = null;
    let unsubAccount: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }
      if (unsubAccount) {
        unsubAccount();
        unsubAccount = null;
      }

      setFirebaseUser(user);

      if (!user) {
        setProfile(null);
        setAccount(null);
        setIsAdmin(false);
        setAuthReady(true);
        return;
      }

      const adminStatus = await checkIsAdmin(user.uid, user.email, user.emailVerified);
      setIsAdmin(adminStatus);

      let profileLoaded = false;
      let accountLoaded = false;
      const maybeFinish = () => {
        if (profileLoaded && accountLoaded) setAuthReady(true);
      };

      unsubProfile = onSnapshot(
        doc(db, 'users', user.uid),
        (snap) => {
          const data = snap.exists() ? (snap.data() as PublicProfile) : null;
          setProfile(data);
          if (data?.language) {
            setLanguage(data.language);
          }
          profileLoaded = true;
          maybeFinish();
        },
        (error) => {
          profileLoaded = true;
          maybeFinish();
          handleFirestoreError(error, OperationType.GET, `users/${user.uid}`);
        }
      );

      unsubAccount = onSnapshot(
        doc(db, 'users', user.uid, 'private', 'account'),
        (snap) => {
          const data = snap.exists() ? (snap.data() as PrivateAccount) : null;
          setAccount(data);
          if (data?.translationLanguage) {
            setTranslationLanguage(data.translationLanguage);
          }
          if (data?.timeFormat) {
            setTimeFormat(data.timeFormat);
          }
          if (data?.theme) {
            setTheme(data.theme);
          }
          accountLoaded = true;
          maybeFinish();
        },
        (error) => {
          accountLoaded = true;
          maybeFinish();
          handleFirestoreError(error, OperationType.GET, `users/${user.uid}/private/account`);
        }
      );
    });

    return () => {
      unsubAuth();
      if (unsubProfile) unsubProfile();
      if (unsubAccount) unsubAccount();
    };
  }, []);

  // Connect WebSocket for real-time presence & typing indicators
  useEffect(() => {
    if (!firebaseUser) {
      wsRef.current?.close();
      wsRef.current = null;
      return;
    }

    let cancelled = false;
    let pingTimer: number | undefined;

    const connect = async () => {
      try {
        const apiBase = ((import.meta.env.VITE_API_BASE_URL as string | undefined) || '').replace(/\/+$/, '');
        if (!apiBase && window.location.hostname.toLowerCase().endsWith('.github.io')) {
          return;
        }
        const token = await firebaseUser.getIdToken();
        if (cancelled) return;
        let wsUrl: string;
        if (apiBase) {
          const parsed = new URL(apiBase);
          const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
          wsUrl = `${wsProto}//${parsed.host}/ws?token=${encodeURIComponent(token)}`;
        } else {
          const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
          wsUrl = `${proto}//${window.location.host}/ws?token=${encodeURIComponent(token)}`;
        }
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          pingTimer = window.setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'ping' }));
            }
          }, 25000);
        };

        ws.onmessage = (evt) => {
          try {
            const msg = JSON.parse(evt.data as string) as Record<string, unknown>;
            if (msg.type === 'presence:update' && typeof msg.userId === 'string') {
              setOnlineUsers((prev) => ({
                ...prev,
                [msg.userId as string]: Boolean(msg.online),
              }));
            } else if (msg.type === 'presence:snapshot' && typeof msg.onlineMap === 'object' && msg.onlineMap) {
              setOnlineUsers((prev) => ({ ...prev, ...(msg.onlineMap as Record<string, boolean>) }));
            }
            for (const listener of wsListenersRef.current) {
              listener(msg);
            }
          } catch {
            // ignore
          }
        };

        ws.onclose = () => {
          if (pingTimer) window.clearInterval(pingTimer);
        };
      } catch {
        // ignore WS connect error
      }
    };

    void connect();

    return () => {
      cancelled = true;
      if (pingTimer) window.clearInterval(pingTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [firebaseUser?.uid]);

  const wsSend = (payload: unknown) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  };

  const wsSubscribe = (handler: (msg: Record<string, unknown>) => void) => {
    wsListenersRef.current.add(handler);
    return () => {
      wsListenersRef.current.delete(handler);
    };
  };

  const refreshUser = async () => {
    if (auth.currentUser) {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      setFirebaseUser({ ...auth.currentUser } as User);
      const adminStatus = await checkIsAdmin(
        auth.currentUser.uid,
        auth.currentUser.email,
        auth.currentUser.emailVerified
      );
      setIsAdmin(adminStatus);
    }
  };

  const logout = async () => {
    await signOut(auth);
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        account,
        isAdmin,
        authReady,
        theme,
        setTheme,
        onlineUsers,
        wsSend,
        wsSubscribe,
        refreshUser,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
