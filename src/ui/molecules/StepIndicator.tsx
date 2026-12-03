import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../../theme';
import { Text } from '../atoms/Text';

export interface StepIndicatorProps {
  /** Nombres de los pasos ("Cliente", "Equipo", "Trabajo", "Fotos", "Firma"). */
  steps: string[];
  /** Índice (0-based) del paso actual. */
  current: number;
  style?: StyleProp<ViewStyle>;
}

/** Indicador de pasos (M·07): barra naranja = paso hecho o actual; negrita = paso actual. */
export function StepIndicator({ steps, current, style }: StepIndicatorProps) {
  const { colors, s } = useTheme();
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={`Paso ${current + 1} de ${steps.length}: ${steps[current] ?? ''}`}
      style={[{ flexDirection: 'row', gap: s(6) }, style]}
    >
      {steps.map((name, i) => {
        const done = i <= current;
        const isCur = i === current;
        return (
          <View key={`${name}-${i}`} style={{ flex: 1, gap: s(6), minWidth: 0 }}>
            <View style={{ height: s(4), borderRadius: s(2), backgroundColor: done ? colors.brand : colors.line }} />
            <Text
              variant="legend"
              weight={isCur ? 'bold' : 'medium'}
              color={isCur ? 'ink' : done ? 'ink2' : 'muted'}
              numberOfLines={1}
            >
              {name}
            </Text>
          </View>
        );
      })}
    </View>
  );
}
