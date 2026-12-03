import React, { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import type { ActionDef, FormField, OperationDef } from '../../api/forms';
import { useOnline } from '../../hooks/useOnline';
import { MODULE_WRITE_MSG, type WriteOutcome } from '../../lib/moduleWrites';
import { Button, ConfirmDialog, Sheet, Text, useToast, type IconName } from '../../ui';
import { FormRenderer } from './FormRenderer';
import { Notice } from './ModuleFormScreen';
import { actionInitialValues, serverErrors, validate, type FormErrors, type FormValues } from './schema';
import { submitAction, submitDelete } from './submit';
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

  const fields: FormField[] = operation?.kind === 'action' ? (operation.action.fields ?? []) : [];
  const visibleFields = fields.filter((f) => !f.hidden);

  useEffect(() => {
    if (!operation) return;
    setValues(actionInitialValues(fields, record));
    setErrors({});
    setBanner(null);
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

  const run = async () => {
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
            onlineOnly,
            recordId,
            baseVersion,
            recordTitle,
          });
      if (out.kind === 'error' && !out.conflict && fields.length) {
        const se = serverErrors(out.errors);
        setErrors(se);
        setBanner(Object.keys(se).length ? null : out.message);
        return;
      }
      onDone(out, operation);
    } finally {
      setBusy(false);
    }
  };

  if (!visibleFields.length) {
    return (
      <ConfirmDialog
        visible
        icon={icon}
        danger={danger}
        title={blocked ? MODULE_WRITE_MSG.needsInternet : label}
        message={blocked ? 'Esta operación solo se puede hacer con conexión a internet.' : confirm}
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
      onClose={onClose}
      maxHeight={0.92}
      tabletMaxWidth={560}
      footer={
        <>
          <Button title="Cancelar" variant="secondary" onPress={onClose} disabled={busy} style={{ flex: 1 }} />
          <Button
            title={blocked ? 'Necesitas internet' : label}
            variant={danger ? 'danger' : 'primary'}
            icon={blocked ? 'cloud_off' : undefined}
            disabled={blocked}
            loading={busy}
            onPress={() => void run()}
            style={{ flex: 1 }}
          />
        </>
      }
    >
      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 8, gap: 14 }} keyboardShouldPersistTaps="handled" scrollEnabled={!locked}>
        {blocked ? <Notice icon="cloud_off" tone="warn" text={`${MODULE_WRITE_MSG.needsInternet}.`} /> : null}
        {confirm ? (
          <Text size={15} color="ink2" style={{ lineHeight: 22 }}>
            {confirm}
          </Text>
        ) : null}
        {banner ? <Notice icon="error" tone="err" text={banner} /> : null}
        <View>
          <FormRenderer
            module={module}
            fields={fields}
            values={values}
            onChange={(k, v) => {
              setValues((p) => ({ ...p, [k]: v }));
              setErrors((p) => {
                if (!p[k]) return p;
                const n = { ...p };
                delete n[k];
                return n;
              });
            }}
            errors={errors}
            mode="create"
            catalogPrefix={operation.kind === 'action' ? `${operation.action.key}.` : ''}
            record={record}
            disabled={busy}
            onScrollLock={setLocked}
            plain
          />
        </View>
      </ScrollView>
    </Sheet>
  );
}
