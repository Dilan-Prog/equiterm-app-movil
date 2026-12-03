import React from 'react';
import { Pressable, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import { fontFamily, useTheme } from '../../theme';
import { Icon } from '../atoms/Icon';
import { Spinner } from '../atoms/Spinner';

export interface SearchBarProps extends Omit<TextInputProps, 'style'> {
  value: string;
  onChangeText: (t: string) => void;
  /** Default "Buscar folio, cliente o técnico". */
  placeholder?: string;
  /** Se llama al tocar ✕ (default: `onChangeText('')`). */
  onClear?: () => void;
  /** Spinner chico mientras se busca. */
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** Buscador (M·02): alto 48, radio 12, ícono `search` 22 + botón ✕ de 40 para borrar. */
export function SearchBar({ value, onChangeText, placeholder = 'Buscar folio, cliente o técnico', onClear, loading, style, ...rest }: SearchBarProps) {
  const { colors, s, fs, touch } = useTheme();
  return (
    <View
      style={[
        {
          minHeight: touch(48),
          borderRadius: s(12),
          borderWidth: 1,
          borderColor: colors.line,
          backgroundColor: colors.card,
          flexDirection: 'row',
          alignItems: 'center',
          gap: s(10),
          paddingLeft: s(14),
          paddingRight: s(value ? 4 : 6),
        },
        style,
      ]}
    >
      <Icon name="search" size={22} color={colors.muted} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        selectionColor={colors.brand}
        returnKeyType="search"
        autoCorrect={false}
        autoCapitalize="none"
        accessibilityLabel={placeholder}
        {...rest}
        style={{ flex: 1, alignSelf: 'stretch', fontFamily: fontFamily.regular, fontSize: fs(16), minHeight: touch(48) - 2, color: colors.ink, paddingVertical: 0 }}
      />
      {loading ? <Spinner size="sm" /> : null}
      {value ? (
        <Pressable
          onPress={onClear ?? (() => onChangeText(''))}
          accessibilityRole="button"
          accessibilityLabel="Limpiar búsqueda"
          style={({ pressed }) => ({
            width: touch(40),
            height: touch(40),
            borderRadius: touch(40) / 2,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: pressed ? colors.soft : 'transparent',
          })}
        >
          <Icon name="close" size={20} color={colors.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}
