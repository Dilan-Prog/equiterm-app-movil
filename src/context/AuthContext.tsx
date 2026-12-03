import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import {
  ApiError,
  SESSION_EXPIRED_MSG,
  api,
  getTokenExpiresAt,
  isTokenExpired,
  parseExpiresAt,
  setAuthToken,
  setUnauthorizedHandler,
} from '../api/client';
import type { User } from '../api/types';
import { cacheKeys, clearCache, getCache, setCache } from '../lib/cache';
import { loadServerConfig } from '../lib/config';
import { setOutboxUser } from '../lib/outbox';

const TOKEN_KEY = 'equiterm_token';
/** `expires_at` del login (ISO 8601). */
const EXPIRES_KEY = 'equiterm_token_expires';

type AuthStatus = 'loading' | 'signedOut' | 'signedIn';

/** Pantalla de carga a pantalla completa mientras se entra o se sale. */
export type AuthTransition = 'login' | 'logout' | null;

/** Tiempo que la pantalla de carga sigue visible tras cambiar de sesión (cubre el cambio de pantalla). */
const TRANSITION_TAIL_MS = 500;
/** setTimeout no acepta más de ~24.8 días. */
const MAX_TIMER_MS = 2_000_000_000;

interface AuthContextValue {
  status: AuthStatus;
  user: User | null;
  /** 'login' / 'logout' mientras se entra o se sale (spinner a pantalla completa). */
  transition: AuthTransition;
  /** Mensaje mostrado en login tras cierre de sesión forzado (401 o token vencido). */
  notice: string | null;
  login: (email: string, password: string) => Promise<void>;
  logout: (opts?: { notice?: string }) => Promise<void>;
  refreshUser: () => Promise<void>;
  can: (module: string, action?: string) => boolean;
  clearNotice: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function deviceName(): string {
  const name = Constants.deviceName;
  const os = Platform.OS === 'ios' ? 'iOS' : Platform.OS === 'android' ? 'Android' : Platform.OS;
  return `Equiterm App - ${name ? `${name} ` : ''}(${os} ${Platform.Version})`.slice(0, 120);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<User | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [transition, setTransition] = useState<AuthTransition>(null);
  const loggingOut = useRef(false);

  /**
   * `wipeCache`: borra los datos locales (cerrar sesión a mano). Al vencer la
   * sesión NO se borran: la Bandeja y la base local se conservan para el mismo
   * usuario (si entra otro, se limpian en `login`).
   */
  const clearSession = useCallback(async (wipeCache: boolean) => {
    setAuthToken(null);
    setOutboxUser(null);
    try {
      await SecureStore.deleteItemAsync(TOKEN_KEY);
      await SecureStore.deleteItemAsync(EXPIRES_KEY);
    } catch {
      // ignorar
    }
    if (wipeCache) await clearCache();
    setUser(null);
    setStatus('signedOut');
  }, []);

  const logout = useCallback(
    async (opts?: { notice?: string }) => {
      if (loggingOut.current) return;
      loggingOut.current = true;
      setTransition('logout');
      try {
        // Intentar revocar el token en el servidor (sin bloquear si no hay red).
        await Promise.race([api.logout().catch(() => undefined), new Promise((r) => setTimeout(r, 3000))]);
      } finally {
        await clearSession(true);
        setNotice(opts?.notice ?? null);
        loggingOut.current = false;
        setTimeout(() => setTransition(null), TRANSITION_TAIL_MS);
      }
    },
    [clearSession],
  );

  /** Sesión vencida o revocada (401): regresar al login conservando lo pendiente. */
  const expire = useCallback(() => {
    if (loggingOut.current) return;
    loggingOut.current = true;
    clearSession(false).finally(() => {
      setNotice(SESSION_EXPIRED_MSG);
      loggingOut.current = false;
    });
  }, [clearSession]);

  // 401 en cualquier petición (también la Bandeja) → regresar al login.
  useEffect(() => {
    setUnauthorizedHandler(expire);
    return () => setUnauthorizedHandler(null);
  }, [expire]);

  // Vencimiento del token mientras la app está abierta (timer + al volver a primer plano).
  useEffect(() => {
    if (status !== 'signedIn') return;
    const check = () => {
      if (isTokenExpired()) expire();
    };
    let timer: ReturnType<typeof setTimeout> | null = null;
    const at = getTokenExpiresAt();
    if (at !== null) timer = setTimeout(check, Math.min(MAX_TIMER_MS, Math.max(0, at - Date.now()) + 1000));
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') check();
    });
    check();
    return () => {
      if (timer) clearTimeout(timer);
      sub.remove();
    };
  }, [status, expire]);

  // La Bandeja solo envía con la sesión de quien capturó cada envío.
  useEffect(() => {
    setOutboxUser(status === 'signedIn' && user ? user.id : null);
  }, [status, user]);

  // Arranque: cargar servidor y token, validar con /me.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      await loadServerConfig();
      let token: string | null = null;
      let expiresAt: number | null = null;
      try {
        token = await SecureStore.getItemAsync(TOKEN_KEY);
        expiresAt = parseExpiresAt(await SecureStore.getItemAsync(EXPIRES_KEY));
      } catch {
        token = null;
      }
      if (!token) {
        if (!cancelled) setStatus('signedOut');
        return;
      }
      setAuthToken(token, expiresAt);
      if (isTokenExpired()) {
        // Vencido (aunque no haya internet): volver a entrar.
        await clearSession(false);
        if (!cancelled) setNotice(SESSION_EXPIRED_MSG);
        return;
      }
      try {
        const me = await api.me();
        if (cancelled) return;
        setUser(me);
        setStatus('signedIn');
        setCache(cacheKeys.user, me);
      } catch (e) {
        if (cancelled) return;
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
          await clearSession(false);
          setNotice(e.status === 401 ? SESSION_EXPIRED_MSG : e.message);
          return;
        }
        // Sin conexión o error del servidor: entrar con el usuario guardado.
        const cached = await getCache<User>(cacheKeys.user);
        if (cached?.data) {
          setUser(cached.data);
          setStatus('signedIn');
        } else {
          await clearSession(false);
          setNotice(e instanceof Error ? e.message : 'No se pudo validar la sesión.');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [clearSession]);

  const login = useCallback(async (email: string, password: string) => {
    setTransition('login');
    try {
      const res = await api.login(email.trim(), password, deviceName());
      if (!res?.token) throw new ApiError('Respuesta inválida del servidor al iniciar sesión.', 200, res);
      const expiresAt = parseExpiresAt(res.expires_at);
      setAuthToken(res.token, expiresAt);
      try {
        await SecureStore.setItemAsync(TOKEN_KEY, res.token);
        if (res.expires_at) await SecureStore.setItemAsync(EXPIRES_KEY, String(res.expires_at));
        else await SecureStore.deleteItemAsync(EXPIRES_KEY);
      } catch {
        // Si falla el almacenamiento seguro, la sesión dura sólo mientras la app esté abierta.
      }
      let u = res.user;
      if (!u) u = await api.me();
      // Otro usuario en este teléfono: no mostrarle los datos locales del anterior.
      // (La Bandeja se conserva: cada envío sale solo con la sesión de quien lo capturó.)
      const prev = await getCache<User>(cacheKeys.user).catch(() => null);
      if (prev?.data && String(prev.data.id) !== String(u.id)) await clearCache();
      await setCache(cacheKeys.user, u);
      setNotice(null);
      setUser(u);
      setStatus('signedIn');
    } catch (e) {
      // Error: quitar la pantalla de carga de inmediato para ver el aviso del login.
      setTransition(null);
      throw e;
    }
    setTimeout(() => setTransition(null), TRANSITION_TAIL_MS);
  }, []);

  const refreshUser = useCallback(async () => {
    const me = await api.me();
    setUser(me);
    setCache(cacheKeys.user, me);
  }, []);

  const can = useCallback(
    (module: string, action = 'view') => {
      if (!user) return false;
      if (user.is_admin) return true;
      const actions = user.permissions?.[module];
      return Array.isArray(actions) && actions.includes(action);
    },
    [user],
  );

  const value = useMemo<AuthContextValue>(
    () => ({ status, user, transition, notice, login, logout, refreshUser, can, clearNotice: () => setNotice(null) }),
    [status, user, transition, notice, login, logout, refreshUser, can],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de <AuthProvider>');
  return ctx;
}
