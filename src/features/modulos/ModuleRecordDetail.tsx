import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useOnline } from '../../hooks/useOnline';
import { useResponsive } from '../../hooks/useResponsive';
import { formatDateTime } from '../../lib/format';
import { MODULE_WRITE_MSG, discardModuleWrite, type WriteOutcome } from '../../lib/moduleWrites';
import { getOutboxSnapshot } from '../../lib/outbox';
import { useTheme } from '../../theme';
import { Button, EmptyState, Header, Icon, Text, useToast } from '../../ui';
import { ActionSheet, type PendingOperation } from '../formularios/ActionSheet';
import { useFormSchema, useModuleAbilities } from '../formularios/hooks';
import { Notice } from '../formularios/ModuleFormScreen';
import { matchesVisibleWhen, type FormValues } from '../formularios/schema';
import { responseWarnings } from '../formularios/submit';
import { CachedNotice } from '../reportes/components/States';
import { ChildSectionCard, FieldsCard, ModuleStatusChip, RecordDetailSkeleton, SummaryAmount } from './components';
import { useLocalRecord, useRecordValues } from './useLocalModule';
import { moduleIcon } from './useModules';

export interface ModuleRecordDetailProps {
  moduleKey: string;
  id: number | string;
  /** Título conocido (de la lista) mientras carga. */
  initialTitle?: string;
  /** Nombre del módulo conocido (de la lista) mientras carga. */
  moduleLabel?: string;
  /** `screen` (teléfono, ruta propia) o `pane` (tablet, panel derecho de la lista). */
  variant?: 'screen' | 'pane';
  onBack?: () => void;
  /** El registro se eliminó (tablet: limpiar la selección). */
  onDeleted?: () => void;
}

/**
 * Detalle de un registro de «Más módulos». Lee primero de SQLite (funciona sin
 * internet) y se actualiza en línea. Botones Editar / Eliminar / acciones según
 * el esquema, los permisos y `GET /valores`.
 */
export function ModuleRecordDetail({ moduleKey, id: rawId, initialTitle, moduleLabel, variant = 'screen', onBack, onDeleted }: ModuleRecordDetailProps) {
  const { colors, cardShadow } = useTheme();
  const { isTablet } = useResponsive();
  const insets = useSafeAreaInsets();
  const online = useOnline();
  const toast = useToast();
  const pane = variant === 'pane';
  const rec = useLocalRecord(moduleKey, String(rawId));
  const { schema } = useFormSchema(moduleKey);
  const ab = useModuleAbilities(moduleKey, schema);
  const allowedActions = ab.actions.filter((a) => ab.canAction(a));
  const wantsValues = !!schema && !ab.hidden && (ab.canEdit || ab.canDelete || allowedActions.length > 0);
  const vals = useRecordValues(moduleKey, rec.id, wantsValues);
  const [operation, setOperation] = useState<PendingOperation | null>(null);

  const data = rec.detail;
  const title = data?.title || initialTitle || 'Registro';
  const modLabel = data?.module_label || schema?.label || moduleLabel || '';
  const fields = Array.isArray(data?.fields) ? data!.fields! : [];
  const children = Array.isArray(data?.children) ? data!.children!.filter((c) => c && c.label) : [];
  const isLocal = !!rec.record?.isLocal || rec.id.startsWith('local:');

  // Valores del registro para visible_when / from_status / filter_by_record.
  const recordValues: FormValues | null = useMemo(() => {
    const base: FormValues = { status: data?.status ?? null };
    if (vals.values?.values) return { ...base, ...vals.values.values };
    if (rec.record?.pendingValues) return { ...base, ...rec.record.pendingValues };
    return data ? base : null;
  }, [vals.values, rec.record, data]);
  const baseVersion = vals.values?.version ?? rec.record?.serverVersion ?? rec.record?.version ?? null;

  const visibleActions = allowedActions.filter((a) => {
    const server = vals.values?.actions.find((x) => x.key === a.key);
    if (server && !vals.cached) return server.enabled;
    return matchesVisibleWhen(a.visible_when, recordValues);
  });

  const back = onBack ?? (() => (router.canGoBack() ? router.back() : router.navigate({ pathname: '/modulos/[key]', params: { key: moduleKey } })));

  const openEdit = () =>
    router.push({ pathname: '/modulos/[key]/[id]/editar', params: { key: moduleKey, id: rec.id, label: modLabel } });

  const onDone = (out: WriteOutcome, op: PendingOperation) => {
    setOperation(null);
    const what = op.kind === 'delete' ? 'Registro eliminado' : `${op.action.label}: listo`;
    if (out.kind === 'sent') {
      // Avisos no bloqueantes del servidor (p. ej. «Correo de prueba enviado a …»).
      const warns = responseWarnings(out.response);
      toast.show({ kind: warns.length ? 'warning' : 'success', title: what, message: warns.length ? warns.join(' ') : undefined });
      if (op.kind === 'delete') (onDeleted ?? back)();
    } else if (out.kind === 'queued') {
      toast.show({ kind: 'info', title: 'Guardado en la Bandeja', message: 'Se enviará automáticamente al reconectar.' });
      if (op.kind === 'delete') (onDeleted ?? back)();
    } else if (out.conflict) {
      toast.show({ kind: 'warning', title: 'El registro cambió en el servidor', message: 'Resuélvelo en la Bandeja de salida.' });
    } else {
      toast.show({ kind: 'error', title: 'No se pudo completar', message: out.message });
    }
  };

  const deleteLocal = async () => {
    const entry = getOutboxSnapshot().items.find((i) => i.module?.module === moduleKey && i.module?.recordId === rec.id && i.module.op === 'create');
    if (entry) await discardModuleWrite(entry.id);
    toast.show({ kind: 'info', title: 'Alta descartada' });
    (onDeleted ?? back)();
  };

  const header = pane ? (
    <View
      style={{
        paddingTop: 18 + insets.top,
        paddingBottom: 18,
        paddingHorizontal: 24,
        backgroundColor: colors.card,
        borderBottomWidth: 1,
        borderBottomColor: colors.line,
      }}
    >
      {modLabel ? (
        <Text size={13} weight="semibold" color="muted" numberOfLines={1}>
          {modLabel}
        </Text>
      ) : null}
      <Text size={20} weight="bold" numberOfLines={2} accessibilityRole="header">
        {title}
      </Text>
    </View>
  ) : (
    <Header variant="compact" title={title} subtitle={modLabel || undefined} onBack={back} />
  );

  /* Botones de operaciones ------------------------------------------- */
  const opButton = (key: string, label: string, icon: Parameters<typeof Button>[0]['icon'], variant: 'secondary' | 'tonal' | 'dangerSoft', needs: boolean, onPress: () => void) => {
    const blocked = needs && online === false;
    return (
      <View key={key} style={{ width: isTablet || pane ? '48%' : '100%', gap: 4 }}>
        <Button title={label} icon={icon} variant={variant} size="sm" disabled={blocked} onPress={onPress} />
        {blocked ? (
          <Text variant="caption" color="muted" align="center">
            {MODULE_WRITE_MSG.needsInternet}
          </Text>
        ) : null}
      </View>
    );
  };

  const ops: React.ReactNode[] = [];
  if (data && schema && !ab.hidden) {
    // `visible_when` de la operación (p. ej. servicios: editar solo en Borrador/Programado).
    if (ab.canEdit && matchesVisibleWhen(schema.update?.visible_when, recordValues)) ops.push(opButton('edit', 'Editar', 'edit', 'secondary', ab.needsInternet(schema.update), openEdit));
    if (!isLocal) {
      for (const a of visibleActions) {
        ops.push(opButton(`a-${a.key}`, a.label, moduleIcon(a.icon), a.danger ? 'dangerSoft' : 'tonal', ab.needsInternet(a), () => setOperation({ kind: 'action', action: a })));
      }
    }
    if (isLocal) ops.push(opButton('discard', 'Descartar alta', 'delete', 'dangerSoft', false, () => void deleteLocal()));
    else if (ab.canDelete && schema.delete && matchesVisibleWhen(schema.delete.visible_when, recordValues)) {
      const del = schema.delete;
      ops.push(opButton('delete', 'Eliminar', 'delete', 'dangerSoft', ab.needsInternet(del), () => setOperation({ kind: 'delete', op: del })));
    }
  }

  let body: React.ReactNode;
  if (!data && rec.loading) {
    body = (
      <View style={{ padding: pane ? 24 : 16, paddingTop: 16 }}>
        <RecordDetailSkeleton />
      </View>
    );
  } else if (!data) {
    const err = rec.error;
    const forbidden = err?.status === 403;
    const notFound = err?.status === 404;
    body = (
      <EmptyState
        icon={forbidden ? 'lock' : notFound ? 'search_off' : 'cloud_off'}
        title={forbidden ? 'Sin permiso' : notFound ? 'Registro no encontrado' : 'No se pudo cargar el registro'}
        text={
          forbidden
            ? 'No tienes permiso para ver este registro.'
            : notFound
              ? 'Es posible que se haya eliminado o que el módulo ya no esté disponible.'
              : online === false
                ? 'Este registro no está guardado en el teléfono. Conéctate a internet para verlo.'
                : (err?.message ?? 'Revisa tu conexión e inténtalo de nuevo.')
        }
        action={forbidden || notFound ? undefined : { label: 'Reintentar', icon: 'refresh', onPress: rec.refresh }}
      />
    );
  } else {
    const hasAmount = typeof data.amount === 'number' && isFinite(data.amount);
    const dateText = data.date ? formatDateTime(data.date, '') : '';
    body = (
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: pane ? 24 : 16,
          paddingTop: 16,
          paddingBottom: (pane ? 32 : 24) + (pane ? 0 : insets.bottom),
          gap: 12,
          width: '100%',
          maxWidth: pane ? undefined : 760,
          alignSelf: 'center',
        }}
        refreshControl={
          isLocal ? undefined : <RefreshControl refreshing={rec.refreshing} onRefresh={rec.refresh} tintColor={colors.brand} colors={[colors.brand]} />
        }
      >
        {rec.fromLocal && !isLocal && online !== false && rec.error ? <CachedNotice savedAt={null} message={rec.error.message} /> : null}
        {isLocal ? (
          <Notice icon="schedule_send" tone="warn" text="Se creó sin internet. Recibirá su folio oficial cuando se envíe desde la Bandeja de salida." />
        ) : rec.record?.pending ? (
          <Notice icon="schedule_send" tone="warn" text="Tiene cambios pendientes de enviar. Se ven aquí, pero el servidor aún no los tiene." />
        ) : null}

        {/* Encabezado: título, estatus, monto y fecha */}
        <View
          style={{
            backgroundColor: colors.card,
            borderWidth: 1,
            borderColor: colors.line,
            borderRadius: 12,
            boxShadow: cardShadow,
            padding: 18,
            gap: 12,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              {modLabel ? (
                <Text size={13} weight="semibold" color="muted" numberOfLines={1}>
                  {modLabel}
                </Text>
              ) : null}
              <Text size={20} weight="bold" style={{ lineHeight: 25, marginTop: modLabel ? 4 : 0 }} selectable>
                {data.title || `Registro #${data.id}`}
              </Text>
              {data.subtitle ? (
                <Text size={14} color="ink2" style={{ marginTop: 4 }} selectable>
                  {data.subtitle}
                </Text>
              ) : null}
            </View>
            <ModuleStatusChip status={data.status} label={data.status_label} size="md" />
          </View>
          {hasAmount || dateText ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 20, rowGap: 6 }}>
              {dateText ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Icon name="event" size={18} color="muted" />
                  <Text size={14} color="ink2">
                    {dateText}
                  </Text>
                </View>
              ) : null}
              {hasAmount ? <SummaryAmount record={data} size={20} /> : null}
            </View>
          ) : null}
        </View>

        {ops.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8 }} accessibilityLabel="Acciones del registro">
            {ops}
          </View>
        ) : null}

        <FieldsCard fields={fields} columns={isTablet ? 2 : 1} />

        {children.map((c, i) => (
          <ChildSectionCard key={`${c.label}-${i}`} section={c} />
        ))}

        {!fields.length && !children.length ? (
          <Text size={14} color="muted" align="center" style={{ paddingVertical: 12 }}>
            Este registro no tiene más información.
          </Text>
        ) : null}
      </ScrollView>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {header}
      {body}
      <ActionSheet
        operation={operation}
        module={moduleKey}
        moduleLabel={modLabel}
        onlineOnly={!!schema?.online_only}
        recordId={rec.id}
        recordTitle={title}
        baseVersion={baseVersion}
        record={recordValues}
        onClose={() => setOperation(null)}
        onDone={onDone}
      />
    </View>
  );
}
