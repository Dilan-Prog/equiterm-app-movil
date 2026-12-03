import React from 'react';
import { Text as RNText, StyleSheet, type TextProps as RNTextProps } from 'react-native';
import { fontFamily, useTheme, type ColorToken, type FontWeightName, type TypographyVariant } from '../../theme';

export interface TextProps extends RNTextProps {
  /** Estilo tipográfico del sistema (default `body`). Escala con «Tamaño de la app». */
  variant?: TypographyVariant;
  /** Sobrescribe el peso (familia Inter correspondiente). Nunca uses `fontWeight` con Inter. */
  weight?: FontWeightName;
  /** Token de color del tema (`ink`, `muted`, `brandInk`…) o color literal. Default `ink`. */
  color?: ColorToken | (string & {});
  /**
   * Tamaño en dp **al 100 %** (sobrescribe el de la variante; ajusta lineHeight ×1.35).
   * Se multiplica por «Tamaño de la app»: no le pases valores ya escalados.
   */
  size?: number;
  align?: 'left' | 'center' | 'right';
  /** Números tabulares (horas, folios, contadores). */
  tabular?: boolean;
}

/**
 * Texto base con Inter. Todos los textos de la app deben usarlo
 * (o aplicar `fontFamily.*` a mano en `TextInput`).
 *
 * Tamaño de la app (anotación 2): la variante y `size` escalan con el factor
 * de `useTheme()`. Un `lineHeight` suelto en `style` (sin `fontSize` propio)
 * también se escala, para que al 180 % los renglones no se encimen.
 */
export function Text({ variant = 'body', weight, color = 'ink', size, align, tabular, style, ...rest }: TextProps) {
  const { colors, typography, fs, scale } = useTheme();
  const v = typography[variant];
  const resolved = (colors as Record<string, string>)[color] ?? color;
  const px = size ? fs(size) : undefined;
  let fix: { lineHeight: number } | null = null;
  if (scale !== 1 && style) {
    const flat = StyleSheet.flatten(style);
    if (flat && typeof flat.lineHeight === 'number') {
      if (flat.fontSize == null) {
        const fontPx = px ?? v.fontSize;
        fix = { lineHeight: Math.max(Math.round(flat.lineHeight * scale), Math.ceil(fontPx * 1.15)) };
      } else if (flat.lineHeight < flat.fontSize * 1.15) {
        // `fontSize` propio ya escalado (p. ej. `useResponsive().font`) con un lineHeight fijo.
        fix = { lineHeight: Math.round(flat.fontSize * 1.35) };
      }
    }
  }
  return (
    <RNText
      {...rest}
      style={[
        v,
        px ? { fontSize: px, lineHeight: Math.round(px * 1.35) } : null,
        weight ? { fontFamily: fontFamily[weight] } : null,
        { color: resolved },
        align ? { textAlign: align } : null,
        tabular ? { fontVariant: ['tabular-nums'] } : null,
        style,
        fix,
      ]}
    />
  );
}
