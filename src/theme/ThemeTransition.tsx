import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet } from 'react-native';
import { useTheme } from './ThemeProvider';
import { palettes } from './tokens';

/**
 * Fundido corto al cambiar de tema: al cambiar el esquema se pinta un velo
 * del fondo anterior encima de todo y se desvanece (220 ms), para que el
 * cambio claro ↔ oscuro no parpadee. No intercepta toques.
 * Montar una sola vez, al final del contenedor raíz.
 */
export function ThemeTransition() {
  const { scheme, ready } = useTheme();
  const prev = useRef(scheme);
  const opacity = useRef(new Animated.Value(0)).current;
  const [color, setColor] = useState<string>(palettes[scheme].bg);

  useEffect(() => {
    // Al abrir la app (preferencia aún cargándose) no hay fundido.
    if (!ready) {
      prev.current = scheme;
      return;
    }
    if (prev.current === scheme) return;
    setColor(palettes[prev.current].bg);
    prev.current = scheme;
    opacity.stopAnimation();
    opacity.setValue(1);
    Animated.timing(opacity, { toValue: 0, duration: 220, useNativeDriver: true }).start();
  }, [scheme, ready, opacity]);

  return <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: color, opacity, pointerEvents: 'none' }]} />;
}
