import React from 'react';
import { Pressable, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../../theme';
import { Icon, type IconName } from '../atoms/Icon';
import { Text } from '../atoms/Text';

export interface PickerFieldProps {
  /** Texto mostrado (vacío → placeholder). */
  value?: string;
  placeholder?: string;
  icon?: IconName;
  /** Ícono a la derecha (default `expand_more`; `null` para ocultarlo). */
  trailingIcon?: IconName | null;
  onPress: () => void;
  invalid?: boolean;
  disabled?: boolean;
  accessibilityLabel: string;
  /** Texto de ayuda para lectores de pantalla. */
  accessibilityHint?: string;
  /** Permite varias líneas (multiselección). */
  multiline?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** Campo de selección con el aspecto del campo de texto (A·11): alto 52, radio 10. Abre una hoja/diálogo. */
export function PickerField({
  value,
  placeholder,
  icon,
  trailingIcon = 'expand_more',
  onPress,
  invalid,
  disabled,
  accessibilityLabel,
  accessibilityHint,
  multiline,
  style,
}: PickerFieldProps) {
  const { colors, s, touch, radius } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      accessibilityLabel={`${accessibilityLabel}: ${value || placeholder || 'sin seleccionar'}`}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [
        {
          minHeight: touch(52),
          borderRadius: radius.field,
          borderWidth: invalid ? 1.5 : 1,
          borderColor: invalid ? colors.err : pressed ? colors.linePressed : colors.line,
          backgroundColor: disabled ? colors.fieldDisabled : pressed ? colors.soft : colors.field,
          flexDirection: 'row',
          alignItems: 'center',
          paddingLeft: s(icon ? 12 : 14),
          paddingRight: s(12),
          paddingVertical: s(multiline ? 10 : 6),
          gap: s(10),
        },
        style,
      ]}
    >
      {icon ? <Icon name={icon} size={22} color={colors.muted} /> : null}
      <Text size={16} color={disabled ? 'textDisabled' : value ? 'ink' : 'muted'} style={{ flex: 1 }} numberOfLines={multiline ? 4 : 2}>
        {value || placeholder}
      </Text>
      {trailingIcon ? <Icon name={trailingIcon} size={22} color={colors.muted} /> : null}
    </Pressable>
  );
}
