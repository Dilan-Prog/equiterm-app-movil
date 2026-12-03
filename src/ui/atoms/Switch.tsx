import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, type StyleProp, type ViewStyle } from 'react-native';
import { boxShadow, useTheme } from '../../theme';

export interface SwitchProps {
  value: boolean;
  onValueChange?: (v: boolean) => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

/** Interruptor (A·07): 44 × 26 dentro de un área táctil de 48 (escala con «Tamaño de la app»). Cambia al instante. */
export function Switch({ value, onValueChange, disabled, accessibilityLabel, style }: SwitchProps) {
  const { colors, s, touch } = useTheme();
  const w = s(44);
  const h = s(26);
  const knob = h - s(4);
  const x = useRef(new Animated.Value(value ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(x, { toValue: value ? 1 : 0, duration: 160, useNativeDriver: true }).start();
  }, [value, x]);
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value, disabled: !!disabled }}
      disabled={disabled}
      onPress={() => onValueChange?.(!value)}
      style={[{ minWidth: touch(), minHeight: touch(), alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.45 : 1 }, style]}
    >
      <Animated.View
        style={{ width: w, height: h, borderRadius: h / 2, backgroundColor: value ? colors.brand : colors.linePressed, justifyContent: 'center' }}
      >
        <Animated.View
          style={{
            position: 'absolute',
            top: s(2),
            left: s(2),
            width: knob,
            height: knob,
            borderRadius: knob / 2,
            // Perilla blanca sobre riel naranja o gris en ambos temas.
            backgroundColor: colors.onBrand,
            boxShadow: boxShadow.knob,
            transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [0, w - knob - s(4)] }) }],
          }}
        />
      </Animated.View>
    </Pressable>
  );
}
