import React, { useEffect, useState } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import type { ActionDef, FormField, OperationDef } from '../../api/forms';
import { useOnline } from '../../hooks/useOnline';
import { MODULE_WRITE_MSG, type WriteOutcome } from '../../lib/moduleWrites';
import { Button, ConfirmDialog, Sheet, Text, useToast, type IconName } from '../../ui';
import { ActionResultView, needsConfirmation } from './ActionResult';
import { FormRenderer } from './FormRenderer';
import { Notice } from './ModuleFormScreen';
import { actionInitialValues, serverErrors, validate, withChange, type FormErrors, type FormValues } from './schema';
import { responseResult, responseWarnings, submitAction, submitDelete } from './submit';
import { moduleIcon } from '../modulos/useModules';

export type PendingOperation =
  | { kind: 'delete'; op: OperationDef }
  | { kind: 'action'; action: ActionDef & { key: string } };

export interface ActionSheetProps {
  operation: PendingOperation | null;
  module: string;
  moduleLabel?: string;
  onlineOnly?: boolean;
  recordId: string;
  recordTitle?: string;
  baseVersion?: string | null;
  /** Valores actuales del registro (default_from_record, filter_by_record, from_status). */
  record: FormValues | null;
  onClose: () => void;
  onDone: (outcome: WriteOutcome, operation: PendingOperation) => void;
}

/** Confirmación de borrar / ejecutar una acción, con su formulario si trae `fields`. */
export function ActionSheet({ operation, module, moduleLabel, onlineOnly, recordId, recordTitle, baseVersion, record, onClose, onDone }: ActionSheetProps) {
  const online = useOnline();
  const toast = useToast();
  const [values, setValues] = useState<FormValues>({});
  const [errors, setErrors] = useState<FormErrors>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [locked, setLocked] = useState(false);
  /** `result` de la respuesta (consola SQL…): se muestra en la hoja antes de cerrar. */
  const [shown, setShown] = useState<{ result: unknown; warnings: string[]; outcome: WriteOutcome } | null>(null);
  /** Rechazo con `requires_confirmation`: se pide confirmar mostrando la sentencia. */
  const [confirmAgain, setConfirmAgain] = useState<string | null>(null);

  const fields: FormField[] = operation?.kind === 'action' ? (operation.action.fields ?? []) : [];
  const visibleFields = fields.filter((f) => !f.hidden);

  useEffect(() => {
    if (!operation) return;
    setValues(actionInitialValues(fields, record));
    setErrors({});
    setBanner(null);
    setShown(null);
    setConfirmAgain(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [operation]);

  if (!operation) return null;

  const isDelete = operation.kind === 'delete';
  const label = isDelete ? 'Eliminar' : operation.action.label;
  const offline = onlineOnly ? 'online' : isDelete ? operation.op.offline : operation.action.offline;
  const needsInternet = (offline ?? 'online') === 'online';
  const blocked = needsInternet && online === false;
  const danger = isDelete || !!(operation.kind === 'action' && operation.action.danger);
  const confirm = isDelete
    ? operation.op.confirm || `¿Eliminar «${recordTitle ?? 'este registro'}»?`
    : operation.action.confirm || (visibleFields.length ? undefined : `¿${operation.action.label}?`);
  const icon: IconName = isDelete ? 'delete' : moduleIcon(operation.action.icon);
  /** Nota de la acción (p. ej. «Requiere además el permiso …»). */
  const help = !isDelete ? operation.action.help?.trim() || null : null;

  const run = async (extraData?: Record<string, unknown>) => {
    if (busy) return;
    if (blocked) {
      toast.show({ kind: 'warning', title: MODULE_WRITE_MSG.needsInternet });
      return;
    }
    if (fields.length) {
      const errs = validate(fields, values, 'create');
      setErrors(errs);
      if (Object.keys(errs).length) return;
    }
    setBusy(true);
    try {
      const out = isDelete
        ? await submitDelete({ module, moduleLabel, op: operation.op, onlineOnly, recordId, baseVersion, recordTitle })
        : await submitAction({
            module,
            moduleLabel,
            action: operation.action,
            fields,
            values,
            extraData,
            onlineOnly,
            recordId,
            baseVersion,
            recordTitle,
          });
      if (out.kind === 'sent') {
        const result = responseResult(out.response);
        if (result !== undefined) {
          // Mostrar el resultado; si es un rechazo que pide confirmación, preguntar.
          setShown({ result, warnings: responseWarnings(out.response), outcome: out });
          if (needsConfirmation(result) && !extraData?.confirmed) {
            setConfirmAgain(typeof values.sql === 'string' ? values.sql : '');
          }
          return;
        }
      }
      if (out.kind === 'error' && !out.conflict && fields.length) {
        const se = serverErrors(out.errors, fields);
        setErrors(se);
        setBanner(Object.keys(se).length ? null : out.message);
        return;
      }
      onDone(out, operation);
    } finally {
      setBusy(false);
    }
  };

  const closeWithResult = () => {
    const done = shown?.outcome;
    setShown(null);
    setConfirmAgain(null);
    if (done) onDone(done, operation);
    else onClose();
  };

  // Rechazo con `requires_confirmation`: mostrar la sentencia completa y reenviar con `confirmed: true`.
  const confirmDialog = (
    <ConfirmDialog
      visible={confirmAgain !== null}
      icon="warning"
      danger
      title="¿Ejecutar esta sentencia?"
      message={
        (shown && typeof shown.result === 'object' && shown.result && (shown.result as { message?: string }).message) ||
        'Esta sentencia modifica datos. Antes se hace un respaldo completo de la base.'
      }
      confirmLabel="Sí, ejecutar"
      cancelLabel="No ejecutar"
      loading={busy}
      onCancel={() => setConfirmAgain(null)}
      onConfirm={() => {
        setValues((p) => ('confirmed' in p ? { ...p, confirmed: true } : p));
        setConfirmAgain(null);
        void run({ confirmed: true });
      }}
    >
      <ScrollView style={{ maxHeight: 220 }} nestedScrollEnabled>
        <Text size={13} selectable style={{ fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }) }}>
          {confirmAgain ?? ''}
        </Text>
      </ScrollView>
    </ConfirmDialog>
  );

  if (!visibleFields.length && !shown) {
    return (
      <ConfirmDialog
        visible
        icon={icon}
        danger={danger}
        title={blocked ? MODULE_WRITE_MSG.needsInternet : label}
        message={blocked ? 'Esta operación solo se puede hacer con conexión a internet.' : [confirm, help].filter(Boolean).join('\n\n')}
        confirmLabel={label}
        loading={busy}
        onCancel={onClose}
        onConfirm={() => (blocked ? onClose() : void run())}
      />
    );
  }

  return (
    <Sheet
      visible
      title={label}
      subtitle={recordTitle}
      onClose={shown ? closeWithResult : onClose}
      maxHeight={0.92}
      tabletMaxWidth={shown ? 900 : 560}
      footer={
        <>
          <Button title={shown ? 'Cerrar' : 'Cancelar'} variant="secondary" onPress={shown ? closeWithResult : onClose} disabled={busy} style={{ flex: 1 }} />
          {visibleFields.length ? (
            <Button
              title={blocked ? 'Necesitas internet' : shown ? `${label} de nuevo` : label}
              variant={danger ? 'danger' : 'primary'}
              icon={blocked ? 'cloud_off' : undefined}
              disabled={blocked}
              loading={busy}
              onPress={() => void run()}
              style={{ flex: 1 }}
            />
          ) : null}
        </>
      }
    >
      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 8, gap: 14 }} keyboardShouldPersistTaps="handled" scrollEnabled={!locked}>
        {blocked ? <Notice icon="cloud_off" tone="warn" text={`${MODULE_WRITE_MSG.needsInternet}.`} /> : null}
        {confirm && !shown ? (
          <Text size={15} color="ink2" style={{ lineHeight: 22 }}>
            {confirm}
          </Text>
        ) : null}
        {help && !shown ? <Notice icon="info" tone="info" text={help} /> : null}
        {banner ? <Notice icon="error" tone="err" text={banner} /> : null}
        {visibleFields.length ? (
          <View>
            <FormRenderer
              module={module}
              fields={fields}
              values={values}
              onChange={(k, v) => {
                // Limpia los campos cuyo catálogo depende del que cambió.
                setValues((p) => withChange(fields, p, k, v));
                setErrors((p) => {
                  if (!Object.keys(p).some((e) => e === k || e.startsWith(`${k}.`))) return p;
                  const n: FormErrors = {};
                  for (const [e, m] of Object.entries(p)) if (e !== k && !e.startsWith(`${k}.`)) n[e] = m;
                  return n;
                });
              }}
              errors={errors}
              mode="create"
              catalogPrefix={operation.kind === 'action' ? `${operation.action.key}.` : ''}
              record={record}
              recordId={recordId}
              disabled={busy}
              onScrollLock={setLocked}
              plain
            />
          </View>
        ) : null}
        {shown ? (
          <View style={{ gap: 8 }}>
            <Text variant="title3" accessibilityRole="header">
              Resultado
            </Text>
            <ActionResultView result={shown.result} warnings={shown.warnings} />
          </View>
        ) : null}
      </ScrollView>
      {confirmDialog}
    </Sheet>
  );
}
