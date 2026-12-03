import React from 'react';
import { View } from 'react-native';
import type { FormField } from '../../api/forms';
import { useResponsive } from '../../hooks/useResponsive';
import { useTheme } from '../../theme';
import { Icon, Text } from '../../ui';
import { FieldControl, type FieldEnv } from './FormFields';
import { groupBySection, isFieldShown, type FormErrors, type FormValues } from './schema';

export interface FormRendererProps {
  module: string;
  fields: FormField[];
  values: FormValues;
  onChange: (key: string, value: unknown) => void;
  errors?: FormErrors;
  mode: 'create' | 'update';
  /** `accion.` para los campos del diálogo de una acción. */
  catalogPrefix?: string;
  /** Valores actuales del registro (`values`: dependencias que no son campos, `{has_value}`). */
  record?: FormValues | null;
  /** Id del registro abierto (`record_id` de catálogos con `filter_by_record`). */
  recordId?: string | null;
  disabled?: boolean;
  onScrollLock?: (locked: boolean) => void;
  /** Sin tarjetas por sección (diálogos). */
  plain?: boolean;
}

/** Errores que no corresponden a ningún campo visible (se muestran arriba). */
export function orphanErrors(fields: FormField[], values: FormValues, errors: FormErrors, mode: 'create' | 'update' = 'create'): string[] {
  const visible = new Set(fields.filter((f) => isFieldShown(f, values, mode)).map((f) => f.key));
  return Object.entries(errors)
    .filter(([k]) => !visible.has(k.split('.')[0]))
    .map(([, v]) => v);
}

/** Formulario genérico a partir del esquema: secciones, ayuda, visible_when y errores por campo. */
export function FormRenderer({ module, fields, values, onChange, errors = {}, mode, catalogPrefix = '', record = null, recordId = null, disabled, onScrollLock, plain }: FormRendererProps) {
  const { colors, cardShadow } = useTheme();
  const { isTablet } = useResponsive();
  const labels: Record<string, string> = {};
  for (const f of fields) labels[f.key] = f.label;
  const env: FieldEnv = { module, catalogPrefix, form: values, record, recordId, labels, mode, disabled, onScrollLock };
  const shown = fields.filter((f) => isFieldShown(f, values, mode));
  const groups = groupBySection(shown);
  const orphans = orphanErrors(fields, values, errors, mode);

  const renderField = (f: FormField) => {
    const readOnly = mode === 'update' && !!f.readonly_on_update;
    const wide = isTablet && !plain && !['longtext', 'lines', 'photos', 'photo', 'signature', 'keyvalue', 'tags', 'multiselect', 'file', 'datetime'].includes(f.type);
    return (
      <View key={f.key} style={{ width: wide ? '48%' : '100%' }}>
        <FieldControl
          field={f}
          value={values[f.key]}
          onChange={(v) => onChange(f.key, v)}
          error={errors[f.key]}
          errors={errors}
          env={env}
          readOnly={readOnly}
        />
        {readOnly ? (
          <Text variant="caption" color="muted" style={{ marginTop: 4 }}>
            Solo se captura al dar de alta.
          </Text>
        ) : null}
      </View>
    );
  };

  return (
    <View style={{ gap: plain ? 16 : 20 }}>
      {orphans.length ? (
        <View
          accessibilityRole="alert"
          style={{ flexDirection: 'row', gap: 8, padding: 12, borderRadius: 10, backgroundColor: colors.errBg, alignItems: 'flex-start' }}
        >
          <Icon name="error" size={20} color="err" />
          <View style={{ flex: 1, gap: 2 }}>
            {orphans.map((m, i) => (
              <Text key={i} size={14} color="err">
                {m}
              </Text>
            ))}
          </View>
        </View>
      ) : null}
      {groups.map((g, gi) => {
        const body = (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 16 }}>{g.fields.map(renderField)}</View>
        );
        if (plain) {
          return (
            <View key={`${g.section ?? ''}-${gi}`} style={{ gap: 10 }}>
              {g.section ? (
                <Text variant="title3" accessibilityRole="header">
                  {g.section}
                </Text>
              ) : null}
              {body}
            </View>
          );
        }
        return (
          <View key={`${g.section ?? ''}-${gi}`} style={{ gap: 8 }}>
            {g.section ? (
              <Text variant="caption" weight="semibold" color="muted" accessibilityRole="header" style={{ paddingHorizontal: 4 }}>
                {g.section}
              </Text>
            ) : null}
            <View
              style={{
                backgroundColor: colors.card,
                borderWidth: 1,
                borderColor: colors.line,
                borderRadius: 12,
                boxShadow: cardShadow,
                padding: 16,
              }}
            >
              {body}
            </View>
          </View>
        );
      })}
      {!shown.length ? (
        <Text size={14} color="muted" align="center">
          Este formulario no tiene campos para capturar.
        </Text>
      ) : null}
    </View>
  );
}
