import { PixelRatio } from 'react-native';
import { radius as baseRadius, size as baseSize, space as baseSpace, typography as baseTypography } from './tokens';

/**
 * Tamaño de la app (anotación 2): factor que multiplica los tokens de diseño
 * (letra, espaciados, íconos, alto de controles, radios). 1 = 100 %.
 */
export const UI_SCALE_MIN = 0.5;
export const UI_SCALE_MAX = 1.8;
export const UI_SCALE_STEP = 0.05;
export const UI_SCALE_DEFAULT = 1;
/** Valores rápidos del selector en Perfil → Apariencia. */
export const UI_SCALE_PRESETS = [0.75, 1, 1.1, 1.25, 1.5] as const;
/** Área táctil mínima absoluta (dp) aunque la app esté al 50 %. */
export const MIN_TOUCH = 40;

/** Limita a 50–180 % y redondea al paso de 5 %. */
export function clampScale(value: number): number {
  if (!Number.isFinite(value)) return UI_SCALE_DEFAULT;
  const stepped = Math.round(value / UI_SCALE_STEP) * UI_SCALE_STEP;
  return Math.min(UI_SCALE_MAX, Math.max(UI_SCALE_MIN, Math.round(stepped * 100) / 100));
}

/** 1.25 → "125 %". */
export function formatScale(value: number): string {
  return `${Math.round(value * 100)} %`;
}

export type ScaledTypography = { [K in keyof typeof baseTypography]: (typeof baseTypography)[K] & { fontSize: number; lineHeight: number } };

export interface UiScaleTools {
  /** Factor actual (0.5–1.8). */
  scale: number;
  /** Escala una dimensión (espaciado, ícono, alto, radio) y la ajusta al píxel. */
  s: (n: number) => number;
  /** Escala un tamaño de letra. */
  fs: (n: number) => number;
  /** Área táctil: escala pero nunca baja de `MIN_TOUCH`. */
  touch: (n?: number) => number;
  /** `typography` ya escalada (usar en lugar de la constante). */
  typography: ScaledTypography;
  space: typeof baseSpace;
  size: typeof baseSize;
  radius: typeof baseRadius;
}

function mapValues<T extends Record<string | number, number>>(obj: T, f: (n: number) => number): T {
  const out = {} as Record<string | number, number>;
  for (const k of Object.keys(obj)) out[k] = f(obj[k as keyof T] as number);
  return out as T;
}

/** Herramientas de escala para un factor dado (memorizar por `scale`). */
export function createScaleTools(scale: number): UiScaleTools {
  const s = (n: number) => (scale === 1 ? n : PixelRatio.roundToNearestPixel(n * scale));
  const fs = (n: number) => (scale === 1 ? n : Math.round(n * scale * 2) / 2);
  const touch = (n = baseSize.touch) => Math.max(MIN_TOUCH, s(n));
  const typography = {} as Record<string, unknown>;
  for (const [k, v] of Object.entries(baseTypography)) {
    const t = v as { fontSize: number; lineHeight: number; letterSpacing?: number };
    typography[k] = {
      ...t,
      fontSize: fs(t.fontSize),
      lineHeight: Math.round(t.lineHeight * scale),
      ...(t.letterSpacing != null ? { letterSpacing: Math.round(t.letterSpacing * scale * 100) / 100 } : null),
    };
  }
  return {
    scale,
    s,
    fs,
    touch,
    typography: typography as ScaledTypography,
    space: mapValues(baseSpace, s),
    size: mapValues(baseSize, (n) => Math.max(MIN_TOUCH, s(n))),
    radius: mapValues(baseRadius, (n) => (n >= 999 ? n : s(n))),
  };
}
