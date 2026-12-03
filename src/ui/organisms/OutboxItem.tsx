import React from 'react';
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import { fontFamily, useTheme } from '../../theme';
import { Button } from '../atoms/Button';
import { Icon, type IconName } from '../atoms/Icon';
import { ProgressBar } from '../atoms/ProgressBar';
import { StatusChip } from '../atoms/StatusChip';
import { Text } from '../atoms/Text';

export type OutboxItemStatus = 'pending' | 'sending' | 'sent' | 'failed';

/** Acción secundaria de la fila (p. ej. «Ver PDF»). No se muestra mientras `sending`. */
export interface OutboxItemAction {
  label: string;
  icon?: IconName;
  onPress: () => void;
  /** Muestra el indicador de carga en el botón (y lo desactiva). */
  loading?: boolean;
  /** Texto mientras `loading` (default: `label`). */
  loadingLabel?: string;
  disabled?: boolean;
  accessibilityLabel?: string;
}

export interface OutboxItemProps {
  /** "Reporte EQ-2026-0421". */
  title: string;
  /** "Lácteos del Bajío · 1.1 MB". */
  subtitle?: string;
  status: OutboxItemStatus;
  /** 0–100 mientras `sending`. */
  progress?: number;
  /** Mensaje cuando `failed`. */
  errorMessage?: string;
  /** Ícono del cuadro (default `description`; fotos `photo_library`, firma `signature`). */
  icon?: IconName;
  onRetry?: () => void;
  /** Acción secundaria genérica (botón chico bajo la fila), p. ej. «Ver PDF». */
  action?: OutboxItemAction;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}

const LABEL: Record<OutboxItemStatus, string> = { pending: 'Pendiente', sending: 'Enviando', sent: 'Enviado', failed: 'Error' };

/** Elemento de bandeja (O·06): Pendiente · Enviando (barra) · Enviado · Error (mensaje + Reintentar). */
export function OutboxItem({ title, subtitle, status, progress = 0, errorMessage, icon = 'description', onRetry, action, onPress, style }: OutboxItemProps) {
  const { colors, s } = useTheme();
  return (
    <Pressable
      disabled={!onPress}
      onPress={onPress}
      style={[{ backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: s(12), padding: s(14), gap: s(10) }, style]}
    >
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: s(12) }}>
        <View style={{ width: s(40), height: s(40), borderRadius: s(10), backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={icon} size={22} />
        </View>
        <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: s(140), minWidth: 0 }}>
          <Text size={15} style={{ fontFamily: fontFamily.semibold }} numberOfLines={2}>
            {title}
          </Text>
          {subtitle ? (
            <Text size={13} color="muted" numberOfLines={2}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        <StatusChip status={status} label={LABEL[status]} />
      </View>
      {status === 'sending' ? <ProgressBar value={progress} tone="info" showLabel /> : null}
      {status === 'failed' ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: s(12) }}>
          <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: s(160), flexDirection: 'row', gap: s(6), alignItems: 'flex-start' }}>
            <Icon name="error" size={18} color="err" />
            <Text size={13} color="err" style={{ flex: 1 }}>
              {errorMessage || 'No se pudo enviar.'}
            </Text>
          </View>
          {onRetry ? <Button title="Reintentar" icon="refresh" variant="secondary" size="sm" block={false} onPress={onRetry} /> : null}
        </View>
      ) : null}
      {action && status !== 'sending' ? (
        <View style={{ flexDirection: 'row' }}>
          <Button
            title={action.label}
            icon={action.icon}
            variant="secondary"
            size="sm"
            block={false}
            loading={action.loading}
            loadingTitle={action.loadingLabel ?? action.label}
            disabled={action.disabled}
            accessibilityLabel={action.accessibilityLabel}
            onPress={action.onPress}
          />
        </View>
      ) : null}
    </Pressable>
  );
}
