import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { StyleSheet, useColorScheme, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native';
import { UI_SCALE_DEFAULT, clampScale, createScaleTools, type UiScaleTools } from './scale';
import { boxShadow, palettes, type ColorScheme, type ThemeColors } from './tokens';

/** Preferencia del usuario: seguir al sistema o forzar claro/oscuro. */
export type ThemeMode = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'equiterm.themeMode';
const SCALE_KEY = 'equiterm.uiScale';

export interface Theme extends UiScaleTools {
  /** Preferencia guardada. */
  mode: ThemeMode;
  /** Esquema efectivo. */
  scheme: ColorScheme;
  isDark: boolean;
  colors: ThemeColors;
  /** Sombra de tarjeta adecuada al esquema (`boxShadow`). */
  cardShadow: string;
  setMode: (mode: ThemeMode) => void;
  /** Un toque: pasa a claro si se ve oscuro y viceversa (deja de seguir al sistema). */
  toggleScheme: () => void;
  /** Tamaño de la app (0.5–1.8, pasos de 0.05). Se guarda en el dispositivo. */
  setScale: (scale: number) => void;
  /** `false` mientras se leen las preferencias guardadas. */
  ready: boolean;
}

const ThemeContext = createContext<Theme | null>(null);

/**
 * Proveedor de tema y tamaño de la app. Guarda en AsyncStorage
 * `equiterm.themeMode` (system/light/dark) y `equiterm.uiScale` (0.5–1.8).
 * Requiere `userInterfaceStyle: "automatic"` en app.json para que el modo
 * "system" detecte el oscuro.
 */
export function ThemeProvider({ children, initialMode }: { children: React.ReactNode; initialMode?: ThemeMode }) {
  const system = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>(initialMode ?? 'system');
  const [scale, setScaleState] = useState<number>(UI_SCALE_DEFAULT);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    AsyncStorage.multiGet([STORAGE_KEY, SCALE_KEY])
      .then((entries) => {
        if (!alive) return;
        const map = Object.fromEntries(entries);
        const m = map[STORAGE_KEY];
        if (m === 'light' || m === 'dark' || m === 'system') setModeState(m);
        const s = map[SCALE_KEY] != null ? Number(map[SCALE_KEY]) : NaN;
        if (Number.isFinite(s)) setScaleState(clampScale(s));
      })
      .catch(() => undefined)
      .finally(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, []);

  const setMode = useCallback((m: ThemeMode) => {
    setModeState(m);
    AsyncStorage.setItem(STORAGE_KEY, m).catch(() => undefined);
  }, []);

  const setScale = useCallback((value: number) => {
    const v = clampScale(value);
    setScaleState(v);
    AsyncStorage.setItem(SCALE_KEY, String(v)).catch(() => undefined);
  }, []);

  const scheme: ColorScheme = mode === 'system' ? (system === 'dark' ? 'dark' : 'light') : mode;

  const toggleScheme = useCallback(() => setMode(scheme === 'dark' ? 'light' : 'dark'), [scheme, setMode]);

  const tools = useMemo(() => createScaleTools(scale), [scale]);

  const value = useMemo<Theme>(
    () => ({
      ...tools,
      mode,
      scheme,
      isDark: scheme === 'dark',
      colors: palettes[scheme],
      cardShadow: scheme === 'dark' ? boxShadow.smDark : boxShadow.sm,
      setMode,
      toggleScheme,
      setScale,
      ready,
    }),
    [tools, mode, scheme, setMode, toggleScheme, setScale, ready],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/**
 * Tema actual: `{ colors, scheme, isDark, mode, setMode, toggleScheme, cardShadow }`
 * + tamaño de la app `{ scale, setScale, s, fs, touch, typography, space, size, radius }`.
 */
export function useTheme(): Theme {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme debe usarse dentro de <ThemeProvider>');
  return ctx;
}

/** Factor de tamaño de la app; 1 fuera del proveedor (no lanza). */
export function useUiScale(): number {
  return useContext(ThemeContext)?.scale ?? UI_SCALE_DEFAULT;
}

/**
 * Crea estilos dependientes del tema, memorizados por esquema y tamaño.
 * Usa `theme.s(n)` / `theme.typography` para que escalen con «Tamaño de la app».
 *
 * ```ts
 * const useStyles = makeStyles((c, t) => ({ box: { backgroundColor: c.card, padding: t.s(16) } }));
 * function X() { const s = useStyles(); ... }
 * ```
 */
export function makeStyles<T extends Record<string, ViewStyle | TextStyle | ImageStyle>>(factory: (colors: ThemeColors, theme: Theme) => T) {
  return function useStyles(): T {
    const theme = useTheme();
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return useMemo(() => StyleSheet.create(factory(theme.colors, theme)), [theme.scheme, theme.scale]);
  };
}
