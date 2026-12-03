import { router, usePreventRemove } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { ApiError } from '../../api/client';
import { formsApi } from '../../api/forms';
import { useFrozenWhile, useKeyboardVisible } from '../../hooks/useKeyboardVisible';
import { useOnline } from '../../hooks/useOnline';
import { useResponsive } from '../../hooks/useResponsive';
import { getLocalRecord, getRecordValues, saveRecordValues } from '../../lib/db';
import { MODULE_WRITE_MSG } from '../../lib/moduleWrites';
import { getOutboxSnapshot, loadOutbox } from '../../lib/outbox';
import { useTheme } from '../../theme';
import { Button, ConfirmDialog, EmptyState, Header, Icon, Screen, ScreenFooter, SectionLoader, Text, useToast } from '../../ui';
import { FormRenderer } from './FormRenderer';
import { useFormSchema, useModuleAbilities } from './hooks';
import { initialValues, serverErrors, validate, withChange, type FormErrors, type FormValues } from './schema';
import { responseWarnings, submitForm } from './submit';

export interface ModuleFormScreenProps {
  module: string;
  mode: 'create' | 'update';
  recordId?: string;
  /** Reenviar un elemento de la Bandeja con error 422. */
  outboxId?: string;
  moduleLabel?: string;
}

/** `record`: valores del servidor (`/valores`) para dependencias y `{has_value}` de secretos. */
type Loaded = { values: FormValues; baseVersion: string | null; title?: string; errors?: FormErrors; message?: string; record?: FormValues | null };

/** Alta / edición genérica de un registro a partir del esquema del módulo. */
export function ModuleFormScreen({ module, mode, recordId, outboxId, moduleLabel }: ModuleFormScreenProps) {
  const { colors } = useTheme();
  const { isTablet } = useResponsive();
  const online = useOnline();
  // Aviso de conexión dentro del formulario: no cambia mientras se escribe (no empuja los campos).
  const noticeOnline = useFrozenWhile(useKeyboardVisible(), online);
  const toast = useToast();
  const { schema, loading: schemaLoading, error: schemaError, reload } = useFormSchema(module);
  const abilities = useModuleAbilities(module, schema);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [values, setValues] = useState<FormValues>({});
  const [errors, setErrors] = useState<FormErrors>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [locked, setLocked] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const dirty = useRef(false);
  const [isDirty, setIsDirty] = useState(false);
  const leaving = useRef(false);

  const label = schema?.label || moduleLabel || 'Registro';
  const op = mode === 'create' ? schema?.create : schema?.update;
  const needsInternet = abilities.needsInternet(op);
  const blockedOffline = needsInternet && online === false;

  /* Carga de valores iniciales ---------------------------------------- */
  useEffect(() => {
    if (!schema) return;
    let alive = true;
    (async () => {
      setLoadError(null);
      try {
        if (outboxId) {
          await loadOutbox();
          const e = getOutboxSnapshot().items.find((i) => i.id === outboxId);
          if (!e?.module) throw new Error('El envío ya no está en la Bandeja.');
          const src = e.module.formValues ?? e.module.data;
          const vals = mode === 'create' ? { ...initialValues(schema.fields, null, 'create'), ...src } : { ...initialValues(schema.fields, src, 'update'), ...src };
          if (alive) setLoaded({ values: vals, baseVersion: e.module.baseVersion ?? null, title: e.module.title, errors: serverErrors(e.module.errors, schema.fields), message: e.lastError });
          return;
        }
        if (mode === 'create') {
          if (alive) setLoaded({ values: initialValues(schema.fields, null, 'create'), baseVersion: null });
          return;
        }
        const id = recordId ?? '';
        const rec = await getLocalRecord(module, id).catch(() => null);
        // Cambios en cola: se parte de lo último que capturó el usuario.
        if (rec?.pending && rec.pendingValues) {
          const cached = await getRecordValues(module, id).catch(() => null);
          if (alive)
            setLoaded({
              values: initialValues(schema.fields, rec.pendingValues, 'update'),
              baseVersion: cached?.version ?? rec.serverVersion ?? rec.version,
              title: rec.row.title,
              record: cached?.values ?? null,
            });
          return;
        }
        let v = null;
        if (online !== false && !id.startsWith('local:')) {
          try {
            v = await formsApi.values(module, id);
            await saveRecordValues(module, id, v).catch(() => undefined);
          } catch (e) {
            if (e instanceof ApiError && (e.status === 403 || e.status === 404)) throw e;
          }
        }
        if (!v) v = await getRecordValues(module, id).catch(() => null);
        if (!v) {
          if (rec?.isLocal && rec.pendingValues) {
            if (alive) setLoaded({ values: initialValues(schema.fields, rec.pendingValues, 'update'), baseVersion: null, title: rec.row.title });
            return;
          }
          throw new Error('Necesitas internet para cargar este registro la primera vez.');
        }
        if (alive) setLoaded({ values: initialValues(schema.fields, v.values, 'update'), baseVersion: v.version ?? rec?.version ?? null, title: rec?.row.title, record: v.values });
      } catch (e) {
        if (alive) setLoadError(e instanceof Error ? e.message : 'No se pudo cargar el registro.');
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schema, module, mode, recordId, outboxId]);

  useEffect(() => {
    if (!loaded) return;
    setValues(loaded.values);
    setErrors(loaded.errors ?? {});
    setBanner(loaded.errors && Object.keys(loaded.errors).length ? null : (loaded.message ?? null));
    dirty.current = false;
    setIsDirty(false);
  }, [loaded]);

  const fieldsRef = useRef(schema?.fields ?? []);
  fieldsRef.current = schema?.fields ?? [];
  const onChange = useCallback((key: string, v: unknown) => {
    if (!dirty.current) setIsDirty(true);
    dirty.current = true;
    // Cambiar un campo limpia los que dependen de él (catálogos dependientes).
    setValues((prev) => withChange(fieldsRef.current, prev, key, v));
    setErrors((prev) => {
      if (!Object.keys(prev).some((k) => k === key || k.startsWith(`${key}.`))) return prev;
      const next: FormErrors = {};
      for (const [k, m] of Object.entries(prev)) if (k !== key && !k.startsWith(`${key}.`)) next[k] = m;
      return next;
    });
  }, []);

  /* Salir sin guardar --------------------------------------------------- */
  const allowLeave = usePreventRemove(isDirty, () => setConfirmLeave(true));
  const goBack = useCallback(() => {
    leaving.current = true;
    allowLeave();
    if (router.canGoBack()) router.back();
    else router.navigate({ pathname: '/modulos/[key]', params: { key: module } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [module, allowLeave]);

  /* Guardar ------------------------------------------------------------- */
  const save = async () => {
    if (!schema || saving) return;
    const errs = validate(schema.fields, values, mode);
    setErrors(errs);
    if (Object.keys(errs).length) {
      toast.show({ kind: 'error', title: 'Revisa los campos marcados' });
      return;
    }
    if (blockedOffline) {
      toast.show({ kind: 'warning', title: MODULE_WRITE_MSG.needsInternet });
      return;
    }
    setSaving(true);
    setBanner(null);
    try {
      const out = await submitForm({
        module,
        moduleLabel: label,
        fields: schema.fields,
        values,
        mode,
        op,
        onlineOnly: !!schema.online_only,
        recordId,
        baseVersion: loaded?.baseVersion ?? null,
        recordTitle: loaded?.title,
        outboxId,
      });
      if (out.kind === 'sent') {
        const warns = responseWarnings(out.response);
        toast.show({
          kind: warns.length ? 'warning' : 'success',
          title: mode === 'create' ? `Guardado${out.title ? ` · ${out.title}` : ''}` : 'Cambios guardados',
          message: warns.length ? warns.join(' ') : undefined,
        });
        leaving.current = true;
        allowLeave();
        if (mode === 'create' && out.id && !isTablet && !outboxId) {
          router.replace({ pathname: '/modulos/[key]/[id]', params: { key: module, id: out.id, title: out.title ?? '', label } });
        } else goBack();
      } else if (out.kind === 'queued') {
        toast.show({
          kind: 'info',
          title: 'Guardado en la Bandeja',
          message: online === false ? 'Se enviará automáticamente al reconectar.' : out.reason || 'Se enviará en cuanto sea posible.',
        });
        goBack();
      } else if (out.conflict) {
        toast.show({ kind: 'warning', title: 'El registro cambió en el servidor', message: 'Resuélvelo en la Bandeja de salida.' });
        goBack();
      } else {
        const se = serverErrors(out.errors, schema.fields);
        setErrors(se);
        setBanner(Object.keys(se).length ? null : out.message);
        toast.show({ kind: 'error', title: 'No se pudo guardar', message: out.message });
      }
    } catch (e) {
      toast.show({ kind: 'error', title: 'No se pudo guardar', message: e instanceof Error ? e.message : undefined });
    } finally {
      setSaving(false);
    }
  };

  /* Render -------------------------------------------------------------- */
  const title = mode === 'create' ? `Nuevo · ${label}` : `Editar${loaded?.title ? ` · ${loaded.title}` : ''}`;
  const header = <Header variant="compact" title={title} subtitle={mode === 'update' ? label : undefined} backIcon="close" onBack={() => (dirty.current ? setConfirmLeave(true) : goBack())} />;

  let body: React.ReactNode;
  const allowed = schema && (mode === 'create' ? abilities.canCreate : abilities.canEdit);
  if (schema === undefined && schemaLoading) body = <SectionLoader text="Cargando formulario…" />;
  else if (schema === undefined)
    body = (
      <EmptyState
        icon="cloud_off"
        title="Formulario no disponible"
        text={online === false ? 'Necesitas internet para cargar este formulario la primera vez.' : (schemaError?.message ?? 'No se pudo cargar el formulario.')}
        action={online === false ? undefined : { label: 'Reintentar', icon: 'refresh', onPress: reload }}
      />
    );
  else if (!allowed) body = <EmptyState icon="lock" title="Sin permiso" text="No puedes hacer esta operación en este módulo desde la app." />;
  else if (loadError) body = <EmptyState icon="cloud_off" title="No se pudo cargar" text={loadError} />;
  else if (!loaded) body = <SectionLoader text="Cargando registro…" />;
  else
    body = (
      <View style={{ gap: 16 }}>
        {needsInternet && noticeOnline === false ? (
          <Notice icon="cloud_off" tone="warn" text={`${MODULE_WRITE_MSG.needsInternet}. Este formulario solo se guarda con conexión.`} />
        ) : noticeOnline === false ? (
          <Notice icon="outbox" tone="info" text="Sin conexión: se guardará en la Bandeja de salida y se enviará al reconectar." />
        ) : null}
        {banner ? <Notice icon="error" tone="err" text={banner} /> : null}
        <FormRenderer
          module={module}
          fields={schema!.fields}
          values={values}
          onChange={onChange}
          errors={errors}
          mode={mode}
          record={loaded.record ?? null}
          recordId={mode === 'update' ? (recordId ?? null) : null}
          onScrollLock={setLocked}
          disabled={saving}
        />
      </View>
    );

  const ready = !!schema && !!allowed && !!loaded && !loadError;
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Screen
        header={header}
        maxWidth={isTablet ? 900 : 760}
        keyboard
        scrollProps={{ scrollEnabled: !locked, keyboardShouldPersistTaps: 'handled' }}
        footer={
          ready ? (
            <ScreenFooter>
              <Button title="Cancelar" variant="secondary" onPress={() => (dirty.current ? setConfirmLeave(true) : goBack())} style={{ flex: 1 }} disabled={saving} />
              <Button
                title={blockedOffline ? 'Necesitas internet' : 'Guardar'}
                icon={blockedOffline ? 'cloud_off' : 'check'}
                onPress={() => void save()}
                loading={saving}
                loadingTitle="Guardando…"
                disabled={blockedOffline}
                style={{ flex: 1 }}
              />
            </ScreenFooter>
          ) : undefined
        }
      >
        {body}
      </Screen>
      <ConfirmDialog
        visible={confirmLeave}
        icon="edit_off"
        title="¿Descartar cambios?"
        message="Lo que capturaste en este formulario no se guardará."
        confirmLabel="Descartar"
        cancelLabel="Seguir editando"
        onCancel={() => setConfirmLeave(false)}
        onConfirm={() => {
          setConfirmLeave(false);
          goBack();
        }}
      />
    </View>
  );
}

export function Notice({ icon, text, tone }: { icon: Parameters<typeof Icon>[0]['name']; text: string; tone: 'info' | 'warn' | 'err' | 'ok' }) {
  const { colors } = useTheme();
  const bg = tone === 'info' ? colors.infoBg : tone === 'warn' ? colors.warnBg : tone === 'ok' ? colors.okBg : colors.errBg;
  return (
    <View accessibilityRole={tone === 'err' ? 'alert' : undefined} style={{ flexDirection: 'row', gap: 8, padding: 12, borderRadius: 10, backgroundColor: bg, alignItems: 'flex-start' }}>
      <Icon name={icon} size={20} color={tone} />
      <Text size={14} color={tone} style={{ flex: 1 }}>
        {text}
      </Text>
    </View>
  );
}
