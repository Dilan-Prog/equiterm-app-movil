import { PixelRatio } from 'react-native';
import { TABLET_BREAKPOINT } from './tokens';

/** Escalas heredadas (pantallas de la fase 1). Las nuevas usan `useTheme().space/typography`. */
export type Scale = {
  isTablet: boolean;
  /** Tamaño de la app (Perfil → Apariencia); 1 = 100 %. */
  uiScale: number;
  pad: number;
  gap: number;
  font: { xs: number; sm: number; md: number; lg: number; xl: number; xxl: number };
  radius: number;
};

/**
 * `width` decide teléfono/tablet (ancho real de la ventana); `uiScale`
 * multiplica márgenes, separaciones, radios y letras.
 */
export function getScale(width: number, uiScale = 1): Scale {
  const isTablet = width >= TABLET_BREAKPOINT;
  const s = (n: number) => (uiScale === 1 ? n : PixelRatio.roundToNearestPixel(n * uiScale));
  const f = (n: number) => (uiScale === 1 ? n : Math.round(n * uiScale * 2) / 2);
  return {
    isTablet,
    uiScale,
    // Margen de pantalla: 16 teléfono, 24-32 tablet (diseño).
    pad: s(isTablet ? 24 : 16),
    gap: s(12),
    radius: s(12),
    font: { xs: f(12), sm: f(13), md: f(15), lg: f(17), xl: f(19), xxl: f(28) },
  };
}
