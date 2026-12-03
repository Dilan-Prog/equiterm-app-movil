import React from 'react';
import { Image, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../../theme';

export interface LogoProps {
  /** `lg` 48 px de alto (login teléfono) · `md` 44 (login tablet) · `sm` 34 (menú lateral). Default lg. */
  size?: 'lg' | 'md' | 'sm';
  /** Versión blanca (sobre fondos oscuros). Default: según tema. */
  onDark?: boolean;
  style?: StyleProp<ViewStyle>;
}

const HEIGHT = { lg: 48, md: 44, sm: 34 };
/** Proporción del logotipo horizontal (1696 × 443 px). */
const RATIO = 1696 / 443;

const LOGO_DARK_TEXT = require('../../../assets/brand/equiterm-logo-negro-color.png');
const LOGO_WHITE_TEXT = require('../../../assets/brand/equiterm-logo-blanco-color.png');

/** Logotipo oficial de Equiterm Industries (mismo archivo que usa el panel web). */
export function Logo({ size = 'lg', onDark, style }: LogoProps) {
  const { isDark, s } = useTheme();
  const h = s(HEIGHT[size]);
  const white = onDark ?? isDark;
  return (
    <View style={style} accessible accessibilityRole="image" accessibilityLabel="Equiterm Industries">
      <Image source={white ? LOGO_WHITE_TEXT : LOGO_DARK_TEXT} style={{ height: h, width: h * RATIO }} resizeMode="contain" />
    </View>
  );
}
