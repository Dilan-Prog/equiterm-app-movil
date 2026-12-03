import { useWindowDimensions } from 'react-native';
import { useUiScale } from '../theme/ThemeProvider';
import { getScale, type Scale } from '../theme/responsive';

export type Responsive = Scale & { width: number; height: number; isLandscape: boolean };

/** Dimensiones de la ventana + `isTablet` (ancho ≥ 768) + márgenes/letras escalados por «Tamaño de la app». */
export function useResponsive(): Responsive {
  const { width, height } = useWindowDimensions();
  const uiScale = useUiScale();
  return { ...getScale(width, uiScale), width, height, isLandscape: width > height };
}
