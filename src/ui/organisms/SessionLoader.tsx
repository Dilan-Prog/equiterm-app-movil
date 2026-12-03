import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useTheme } from '../../theme';
import { Logo } from '../atoms/Logo';
import { Spinner } from '../atoms/Spinner';
import { Text } from '../atoms/Text';

export interface SessionLoaderProps {
  /** Texto bajo el spinner («Iniciando…», «Entrando…», «Cerrando sesión…»). */
  text: string;
  /** Encima de todo (absoluto) en lugar de ocupar su contenedor. Default false. */
  overlay?: boolean;
}

/**
 * Pantalla de carga de sesión: logotipo de Equiterm + spinner. Se usa al abrir
 * la app (validando el token), al iniciar sesión y al cerrarla.
 */
export function SessionLoader({ text, overlay }: SessionLoaderProps) {
  const { colors, s } = useTheme();
  const fade = useRef(new Animated.Value(overlay ? 0 : 1)).current;

  useEffect(() => {
    if (overlay) Animated.timing(fade, { toValue: 1, duration: 150, useNativeDriver: true }).start();
  }, [fade, overlay]);

  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      accessibilityLabel={text}
      style={[overlay ? StyleSheet.absoluteFill : { flex: 1 }, { backgroundColor: colors.card, opacity: fade, zIndex: 100, elevation: 100 }]}
    >
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: s(36), padding: s(24) }}>
        <Logo size="lg" />
        <View style={{ alignItems: 'center', gap: s(14) }}>
          <Spinner size="lg" />
          <Text size={15} color={colors.muted} align="center">
            {text}
          </Text>
        </View>
      </View>
    </Animated.View>
  );
}
