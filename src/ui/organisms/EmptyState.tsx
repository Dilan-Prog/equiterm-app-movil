import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { fontFamily, useTheme } from '../../theme';
import { Button, type ButtonVariant } from '../atoms/Button';
import { Icon, type IconName } from '../atoms/Icon';
import { Text } from '../atoms/Text';

export interface EmptyStateProps {
  /** Ícono en círculo soft de 64 (default `inbox`). */
  icon?: IconName;
  title: string;
  text?: string;
  /** Acción: "Nuevo reporte" (sin datos) o "Limpiar filtros" (sin resultados). */
  action?: { label: string; onPress: () => void; icon?: IconName; variant?: ButtonVariant };
  /** Centra en todo el espacio disponible (default true). */
  fill?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** Estado vacío (O·10). */
export function EmptyState({ icon = 'inbox', title, text, action, fill = true, style }: EmptyStateProps) {
  const { colors, s } = useTheme();
  return (
    <View style={[{ alignItems: 'center', justifyContent: 'center', gap: s(12), paddingVertical: s(28), paddingHorizontal: s(20) }, fill ? { flex: 1 } : null, style]}>
      <View style={{ width: s(64), height: s(64), borderRadius: s(32), backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={32} color="muted" />
      </View>
      <Text size={18} style={{ fontFamily: fontFamily.bold }} align="center" accessibilityRole="header">
        {title}
      </Text>
      {text ? (
        <Text size={14} color="muted" align="center" style={{ maxWidth: s(280), lineHeight: 21 }}>
          {text}
        </Text>
      ) : null}
      {action ? (
        <Button
          title={action.label}
          icon={action.icon}
          variant={action.variant ?? 'secondary'}
          size="sm"
          block={false}
          onPress={action.onPress}
          style={{ alignSelf: 'center', paddingHorizontal: s(18), maxWidth: '100%' }}
        />
      ) : null}
    </View>
  );
}
