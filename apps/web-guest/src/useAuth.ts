import { useCallback, useEffect, useState } from 'react';
import type { AccountUser, AuthResponse, ProfileResponse } from '@needle/shared';
import { SERVER_URL } from './useGame';

const TOKEN_KEY = 'needle_token';

export interface AuthClient {
  user: AccountUser | null;
  profile: ProfileResponse | null;
  token: string | null;
  ready: boolean; // finished the initial /me hydration
  busy: boolean;
  error: string | null;
  login: (username: string, password: string) => Promise<boolean>;
  register: (username: string, password: string, avatar: string) => Promise<boolean>;
  logout: () => void;
  refresh: () => void;
  clearError: () => void;
}

function readToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function useAuth(): AuthClient {
  const [token, setToken] = useState<string | null>(readToken);
  const [user, setUser] = useState<AccountUser | null>(null);
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const persist = useCallback((t: string | null) => {
    setToken(t);
    try {
      if (t) localStorage.setItem(TOKEN_KEY, t);
      else localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* storage unavailable — token still lives in memory for this session */
    }
  }, []);

  const fetchMe = useCallback(
    async (t: string) => {
      try {
        const res = await fetch(`${SERVER_URL}/api/auth/me`, { headers: { authorization: `Bearer ${t}` } });
        if (res.status === 401) {
          persist(null);
          setUser(null);
          setProfile(null);
          return;
        }
        if (!res.ok) return; // transient — keep the token, try again later
        const data = (await res.json()) as ProfileResponse;
        setUser(data.user);
        setProfile(data);
      } catch {
        /* offline — keep the token and retry on the next refresh */
      }
    },
    [persist],
  );

  // hydrate the session once on mount from a stored token
  useEffect(() => {
    (async () => {
      const t = readToken();
      if (t) await fetchMe(t);
      setReady(true);
    })();
  }, [fetchMe]);

  const submit = useCallback(
    async (path: 'login' | 'register', body: Record<string, unknown>): Promise<boolean> => {
      setBusy(true);
      setError(null);
      try {
        const res = await fetch(`${SERVER_URL}/api/auth/${path}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        });
        const data = (await res.json()) as AuthResponse & { error?: string };
        if (!res.ok) {
          setError(data?.error ?? 'Bir hata oluştu.');
          return false;
        }
        persist(data.token);
        setUser(data.user);
        await fetchMe(data.token);
        return true;
      } catch {
        setError('Sunucuya ulaşılamadı.');
        return false;
      } finally {
        setBusy(false);
      }
    },
    [persist, fetchMe],
  );

  return {
    user,
    profile,
    token,
    ready,
    busy,
    error,
    login: (username, password) => submit('login', { username, password }),
    register: (username, password, avatar) => submit('register', { username, password, avatar }),
    logout: () => {
      persist(null);
      setUser(null);
      setProfile(null);
    },
    refresh: () => {
      if (token) fetchMe(token);
    },
    clearError: () => setError(null),
  };
}
