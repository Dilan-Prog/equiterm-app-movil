/**
 * Controles de cada tipo de campo del contrato (§ 1). Todos usan componentes
 * de src/ui. Los valores tienen la forma descrita en `schema.ts`.
 */
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Image, Linking, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import type { CatalogOption, FormField } from '../../api/forms';
import { useOnline } from '../../hooks/useOnline';
import { listLocalRecords } from '../../lib/db';
import { LOCAL_PREFIX } from '../../lib/moduleWrites';
import { preparePhoto } from '../../lib/photos';
import { fontFamily, useTheme } from '../../theme';
import {
  Button,
  DatePickerSheet,
  IconButton,
  LabeledField,
  OptionChip,
  OptionSheet,
  PickerField,
  SignaturePad,
  Switch,
  Text,
  TextField,
  TimePickerSheet,
  useToast,
  type SheetOption,
} from '../../ui';
import { useCatalog, useCatalogLabels } from './hooks';
import { catalogFilter, isLocalFile, missingFilterField, newLine, remoteUrl, type FormErrors, type FormValues, type LocalFileValue } from './schema';

/* ------------------------------------------------------------------ */
/* Contexto común                                                      */
/* ------------------------------------------------------------------ */

export interface FieldEnv {
  module: string;
  /** Prefijo de la ruta del catálogo (`accion.` en diálogos de acción, `items.` en renglones). */
  catalogPrefix: string;
  /** Valores del formulario completo (para `filter_by_field`). */
  form: FormValues;
  /** Valores actuales del registro (para `filter_by_record`). */
  record: FormValues | null;
  disabled?: boolean;
  /** Bloquear el scroll del padre mientras se firma. */
  onScrollLock?: (locked: boolean) => void;
}

export interface FieldProps {
  field: FormField;
  value: unknown;
  onChange: (v: unknown) => void;
  error?: string;
  /** Errores de subcampos (`lines`): claves `key.i.sub`. */
  errors?: FormErrors;
  env: FieldEnv;
  readOnly?: boolean;
}

function labelOf(f: FormField) {
  return f.required ? `${f.label} *` : f.label;
}

const pad2 = (n: number) => String(n).padStart(2, '0');
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function ymdToDate(s: unknown): Date | null {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(s)) return null;
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}
function dateToYmd(d: Date) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
function prettyDate(s: unknown): string {
  const d = ymdToDate(s);
  return d ? `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}` : '';
}
/** ISO local con desfase (`2026-12-03T10:30:00-06:00`). */
function localIso(ymd: string, hm: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const [h, mi] = hm.split(':').map(Number);
  const dt = new Date(y, m - 1, d, h, mi, 0);
  const off = -dt.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  const abs = Math.abs(off);
  return `${ymd}T${hm}:00${sign}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)}`;
}
function splitIso(v: unknown): { ymd: string; hm: string } {
  if (typeof v !== 'string' || !v) return { ymd: '', hm: '' };
  const d = new Date(v);
  if (isNaN(d.getTime())) return { ymd: v.slice(0, 10), hm: v.slice(11, 16) };
  return { ymd: dateToYmd(d), hm: `${pad2(d.getHours())}:${pad2(d.getMinutes())}` };
}

/* ------------------------------------------------------------------ */
/* Campo genérico                                                      */
/* ------------------------------------------------------------------ */

export function FieldControl(props: FieldProps) {
  const { field } = props;
  switch (field.type) {
    case 'number':
    case 'integer':
    case 'money':
    case 'percent':
      return <NumberField {...props} />;
    case 'date':
      return <DateField {...props} />;
    case 'time':
      return <TimeField {...props} />;
    case 'datetime':
      return <DateTimeField {...props} />;
    case 'bool':
      return <BoolField {...props} />;
    case 'select':
    case 'multiselect':
      return <SelectField {...props} />;
    case 'relation':
      return <RelationField {...props} />;
    case 'lines':
      return <LinesField {...props} />;
    case 'photo':
    case 'photos':
      return <PhotosField {...props} />;
    case 'file':
      return <FileField {...props} />;
    case 'signature':
      return <SignatureField {...props} />;
    case 'tags':
      return <TagsField {...props} />;
    case 'keyvalue':
      return <KeyValueField {...props} />;
    case 'color':
      return <ColorField {...props} />;
    default:
      return <TextLikeField {...props} />;
  }
}

/* ------------------------------------------------------------------ */
/* Texto                                                               */
/* ------------------------------------------------------------------ */

function TextLikeField({ field, value, onChange, error, env, readOnly }: FieldProps) {
  const t = field.type;
  const secret = t === 'secret';
  const hint =
    field.help ||
    (secret ? (field.has_value ? 'Hay un valor guardado. Déjalo vacío para conservarlo.' : 'Se guarda cifrado; nunca se vuelve a mostrar.') : undefined);
  return (
    <LabeledField
      label={labelOf(field)}
      hint={hint ?? undefined}
      error={error}
      value={typeof value === 'string' ? value : value == null ? '' : String(value)}
      onChangeText={onChange}
      placeholder={field.placeholder ?? (secret && field.has_value ? '••••••••' : undefined)}
      multiline={t === 'longtext'}
      keyboardType={t === 'email' ? 'email-address' : t === 'phone' ? 'phone-pad' : t === 'url' ? 'url' : 'default'}
      autoCapitalize={t === 'email' || t === 'url' || secret ? 'none' : 'sentences'}
      autoCorrect={!(t === 'email' || t === 'url' || secret)}
      autoComplete={t === 'email' ? 'email' : t === 'phone' ? 'tel' : 'off'}
      password={secret}
      maxLength={typeof field.max === 'number' && t !== 'longtext' ? field.max : undefined}
      disabled={env.disabled || readOnly}
      leftIcon={t === 'email' ? 'mail' : t === 'phone' ? 'phone' : t === 'url' ? 'link' : undefined}
    />
  );
}

function NumberField({ field, value, onChange, error, env, readOnly }: FieldProps) {
  const t = field.type;
  const unit = field.unit ?? (t === 'money' ? 'MXN' : t === 'percent' ? '%' : undefined);
  return (
    <LabeledField
      label={labelOf(field)}
      hint={field.help ?? undefined}
      error={error}
      value={typeof value === 'string' ? value : value == null ? '' : String(value)}
      onChangeText={(txt) => onChange(t === 'integer' ? txt.replace(/[^\d-]/g, '') : txt.replace(/[^\d.,-]/g, ''))}
      keyboardType={t === 'integer' ? 'number-pad' : 'decimal-pad'}
      leftIcon={t === 'money' ? 'attach_money' : undefined}
      unit={unit}
      placeholder={field.placeholder ?? '0'}
      disabled={env.disabled || readOnly}
    />
  );
}

function ColorField({ field, value, onChange, error, env, readOnly }: FieldProps) {
  const { colors } = useTheme();
  const v = typeof value === 'string' ? value : '';
  const valid = /^#[0-9a-f]{6}$/i.test(v);
  return (
    <LabeledField label={labelOf(field)} hint={field.help ?? 'Formato #RRGGBB'} error={error}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <View
          accessibilityLabel={valid ? `Muestra del color ${v}` : 'Sin color'}
          style={{ width: 48, height: 48, borderRadius: 10, borderWidth: 1, borderColor: colors.line, backgroundColor: valid ? v : colors.soft }}
        />
        <TextField
          value={v}
          onChangeText={(txt) => onChange(txt.startsWith('#') || !txt ? txt : `#${txt}`)}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={7}
          placeholder="#FF6213"
          invalid={!!error}
          disabled={env.disabled || readOnly}
          accessibilityLabel={field.label}
          style={{ flex: 1 }}
        />
      </View>
    </LabeledField>
  );
}

/* ------------------------------------------------------------------ */
/* Fecha y hora                                                        */
/* ------------------------------------------------------------------ */

function DateField({ field, value, onChange, error, env, readOnly }: FieldProps) {
  const [open, setOpen] = useState(false);
  return (
    <LabeledField label={labelOf(field)} hint={field.help ?? undefined} error={error}>
      <PickerField
        value={prettyDate(value)}
        placeholder="Elegir fecha"
        icon="event"
        onPress={() => setOpen(true)}
        invalid={!!error}
        disabled={env.disabled || readOnly}
        accessibilityLabel={field.label}
      />
      <DatePickerSheet
        visible={open}
        title={field.label}
        value={ymdToDate(value)}
        onChange={(d) => onChange(dateToYmd(d))}
        onClear={field.required ? undefined : () => onChange('')}
        onClose={() => setOpen(false)}
      />
    </LabeledField>
  );
}

function TimeField({ field, value, onChange, error, env, readOnly }: FieldProps) {
  const [open, setOpen] = useState(false);
  const v = typeof value === 'string' ? value.slice(0, 5) : '';
  return (
    <LabeledField label={labelOf(field)} hint={field.help ?? undefined} error={error}>
      <PickerField value={v} placeholder="Elegir hora" icon="schedule" onPress={() => setOpen(true)} invalid={!!error} disabled={env.disabled || readOnly} accessibilityLabel={field.label} />
      <TimePickerSheet
        visible={open}
        title={field.label}
        value={v}
        onChange={onChange}
        onClear={field.required ? undefined : () => onChange('')}
        onClose={() => setOpen(false)}
      />
    </LabeledField>
  );
}

function DateTimeField({ field, value, onChange, error, env, readOnly }: FieldProps) {
  const [open, setOpen] = useState<'date' | 'time' | null>(null);
  const { ymd, hm } = splitIso(value);
  const set = (d: string, t: string) => {
    if (!d) return onChange('');
    onChange(localIso(d, t || '00:00'));
  };
  return (
    <LabeledField label={labelOf(field)} hint={field.help ?? undefined} error={error}>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <PickerField
          value={prettyDate(ymd)}
          placeholder="Fecha"
          icon="event"
          onPress={() => setOpen('date')}
          invalid={!!error}
          disabled={env.disabled || readOnly}
          accessibilityLabel={`${field.label}, fecha`}
          style={{ flex: 3 }}
        />
        <PickerField
          value={hm}
          placeholder="Hora"
          icon="schedule"
          onPress={() => setOpen('time')}
          invalid={!!error}
          disabled={env.disabled || readOnly || !ymd}
          accessibilityLabel={`${field.label}, hora`}
          style={{ flex: 2 }}
        />
      </View>
      <DatePickerSheet
        visible={open === 'date'}
        title={field.label}
        value={ymdToDate(ymd)}
        onChange={(d) => set(dateToYmd(d), hm)}
        onClear={field.required ? undefined : () => onChange('')}
        onClose={() => setOpen(null)}
      />
      <TimePickerSheet visible={open === 'time'} title={field.label} value={hm} onChange={(t) => set(ymd, t)} onClose={() => setOpen(null)} />
    </LabeledField>
  );
}

/* ------------------------------------------------------------------ */
/* Sí/No y selección                                                   */
/* ------------------------------------------------------------------ */

function BoolField({ field, value, onChange, error, env, readOnly }: FieldProps) {
  const { colors } = useTheme();
  const on = value === true;
  return (
    <View style={{ gap: 6 }}>
      <View
        style={{
          minHeight: 56,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          paddingHorizontal: 14,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: error ? colors.err : colors.line,
          backgroundColor: colors.field,
        }}
      >
        <View style={{ flex: 1 }}>
          <Text variant="label">{labelOf(field)}</Text>
          {field.help ? (
            <Text variant="caption" color="muted">
              {field.help}
            </Text>
          ) : null}
        </View>
        <Switch value={on} onValueChange={(v) => onChange(v)} disabled={env.disabled || readOnly} accessibilityLabel={field.label} />
      </View>
      {error ? (
        <Text variant="caption" color="err" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

function SelectField({ field, value, onChange, error, env, readOnly }: FieldProps) {
  const [open, setOpen] = useState(false);
  const multiple = field.type === 'multiselect';
  const options: SheetOption[] = (field.options ?? []).map((o) => ({ value: String(o.value), label: o.label, subtitle: o.subtitle }));
  const selected = multiple ? (Array.isArray(value) ? value.map(String) : []) : value === null || value === undefined || value === '' ? [] : [String(value)];
  const disabled = env.disabled || readOnly;
  const chips = options.length <= (multiple ? 8 : 5) && options.every((o) => o.label.length <= 24);
  if (chips) {
    return (
      <LabeledField label={labelOf(field)} hint={field.help ?? undefined} error={error}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }} accessibilityRole={multiple ? undefined : 'radiogroup'}>
          {options.map((o) => {
            const sel = selected.includes(o.value);
            return (
              <OptionChip
                key={o.value}
                label={o.label}
                selected={sel}
                disabled={disabled}
                icon={multiple ? (sel ? 'check_box' : 'check_box_outline_blank') : undefined}
                onPress={() => {
                  if (multiple) onChange(sel ? selected.filter((x) => x !== o.value) : [...selected, o.value]);
                  else onChange(sel && !field.required ? null : o.value);
                }}
              />
            );
          })}
        </View>
      </LabeledField>
    );
  }
  const text = selected.map((v) => options.find((o) => o.value === v)?.label ?? v).join(', ');
  return (
    <LabeledField label={labelOf(field)} hint={field.help ?? undefined} error={error}>
      <PickerField
        value={text}
        placeholder={multiple ? 'Elegir opciones' : 'Elegir opción'}
        onPress={() => setOpen(true)}
        invalid={!!error}
        disabled={disabled}
        multiline={multiple}
        accessibilityLabel={field.label}
      />
      <OptionSheet
        visible={open}
        title={field.label}
        options={options}
        selected={selected}
        multiple={multiple}
        searchable={options.length > 12}
        allowClear={!multiple && !field.required}
        onSelect={(vals) => onChange(multiple ? vals : (vals[0] ?? null))}
        onClose={() => setOpen(false)}
      />
    </LabeledField>
  );
}

/* ------------------------------------------------------------------ */
/* Relación (catálogo con buscador y caché local)                      */
/* ------------------------------------------------------------------ */

function RelationField({ field, value, onChange, error, env, readOnly }: FieldProps) {
  const online = useOnline();
  const [open, setOpen] = useState(false);
  const multiple = !!field.multiple;
  const path = `${env.catalogPrefix}${field.key}`;
  const filter = catalogFilter(field, env.form, env.record);
  const waitingFor = missingFilterField(field, env.form);
  const cat = useCatalog(env.module, path, open, filter);
  const selected = multiple ? (Array.isArray(value) ? value.map(String) : []) : value === null || value === undefined || value === '' ? [] : [String(value)];
  const labels = useCatalogLabels(env.module, path, selected, filter);
  const target = (field as FormField & { target_module?: string }).target_module;
  const [pendingOpts, setPendingOpts] = useState<CatalogOption[]>([]);
  // Registros creados sin internet en el módulo destino (si el esquema lo indica).
  useEffect(() => {
    if (!target || !open) return;
    let alive = true;
    void listLocalRecords(target, { limit: 50 }).then((r) => {
      if (!alive) return;
      setPendingOpts(
        r.items
          .filter((x) => x.isLocal && x.clientId)
          .map((x) => ({ value: `${LOCAL_PREFIX}${x.clientId}`, label: x.row.subtitle || x.row.title, subtitle: 'Pendiente de envío' })),
      );
    });
    return () => {
      alive = false;
    };
  }, [target, open]);

  const options: SheetOption[] = useMemo(
    () => [...pendingOpts, ...cat.options].map((o) => ({ value: String(o.value), label: String(o.label ?? o.value), subtitle: o.subtitle })),
    [pendingOpts, cat.options],
  );
  const known = useMemo(() => {
    const m: Record<string, string> = {};
    for (const o of options) m[o.value] = o.label;
    for (const [k, o] of Object.entries(labels)) m[k] = String(o.label);
    return m;
  }, [options, labels]);
  const text = selected.map((v) => known[v] ?? (v.startsWith(LOCAL_PREFIX) ? 'Registro pendiente de envío' : `#${v}`)).join(', ');
  const disabled = env.disabled || readOnly || !!waitingFor;

  return (
    <LabeledField
      label={labelOf(field)}
      hint={waitingFor ? 'Primero completa el campo del que depende.' : (field.help ?? undefined)}
      error={error}
    >
      <PickerField
        value={text}
        placeholder={multiple ? 'Elegir…' : 'Buscar y elegir…'}
        icon="search"
        onPress={() => setOpen(true)}
        invalid={!!error}
        disabled={disabled}
        multiline={multiple}
        accessibilityLabel={field.label}
        accessibilityHint="Abre un buscador del catálogo"
      />
      <OptionSheet
        visible={open}
        title={field.label}
        options={options}
        selected={selected}
        multiple={multiple}
        searchable
        onSearch={cat.search}
        loading={cat.loading}
        onEndReached={cat.loadMore}
        allowClear={!multiple && !field.required}
        notice={cat.offline || online === false ? 'Sin conexión: se muestran las opciones guardadas en el teléfono.' : undefined}
        emptyText={
          cat.offline || online === false
            ? 'No hay opciones guardadas. Conéctate a internet para cargar el catálogo.'
            : 'No hay resultados con esa búsqueda.'
        }
        onSelect={(vals) => onChange(multiple ? vals : (vals[0] ?? null))}
        onClose={() => setOpen(false)}
      />
    </LabeledField>
  );
}

/* ------------------------------------------------------------------ */
/* Renglones                                                           */
/* ------------------------------------------------------------------ */

function LinesField({ field, value, onChange, error, errors, env, readOnly }: FieldProps) {
  const { colors } = useTheme();
  const rows = Array.isArray(value) ? (value as FormValues[]) : [];
  const sub = (field.fields ?? []).filter((s) => !s.hidden);
  const disabled = env.disabled || readOnly;
  const setRow = (i: number, key: string, v: unknown) => onChange(rows.map((r, j) => (j === i ? { ...r, [key]: v } : r)));
  const canAdd = !disabled && !(typeof field.max === 'number' && rows.length >= field.max);
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text variant="label" style={{ flex: 1 }}>
          {labelOf(field)}
        </Text>
        <Text variant="caption" color="muted" tabular>
          {rows.length === 1 ? '1 renglón' : `${rows.length} renglones`}
        </Text>
      </View>
      {field.help ? (
        <Text variant="caption" color="muted">
          {field.help}
        </Text>
      ) : null}
      {rows.map((row, i) => (
        <View key={i} style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 12, gap: 12, backgroundColor: colors.soft }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text size={14} style={{ flex: 1, fontFamily: fontFamily.semibold }}>
              Renglón {i + 1}
            </Text>
            {!disabled ? (
              <IconButton
                icon="delete"
                accessibilityLabel={`Quitar renglón ${i + 1}`}
                color={colors.err}
                onPress={() => onChange(rows.filter((_, j) => j !== i))}
              />
            ) : null}
          </View>
          {sub.map((s) => (
            <FieldControl
              key={s.key}
              field={s}
              value={row[s.key]}
              onChange={(v) => setRow(i, s.key, v)}
              error={errors?.[`${field.key}.${i}.${s.key}`]}
              env={{ ...env, catalogPrefix: `${env.catalogPrefix}${field.key}.`, form: { ...env.form, ...row } }}
            />
          ))}
        </View>
      ))}
      {canAdd ? (
        <Button title="Agregar renglón" icon="add" variant="secondary" size="sm" onPress={() => onChange([...rows, newLine(field)])} />
      ) : null}
      {error ? (
        <Text variant="caption" color="err" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Fotos y archivos                                                    */
/* ------------------------------------------------------------------ */

function deniedAlert(what: string) {
  Alert.alert('Permiso necesario', `Activa el acceso a ${what} en Ajustes para adjuntar archivos.`, [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Abrir Ajustes', onPress: () => void Linking.openSettings() },
  ]);
}

function PhotosField({ field, value, onChange, error, env, readOnly }: FieldProps) {
  const { colors } = useTheme();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const multiple = field.type === 'photos';
  const list: unknown[] = multiple ? (Array.isArray(value) ? value : []) : value ? [value] : [];
  const max = multiple ? (typeof field.max === 'number' ? field.max : 20) : 1;
  const remaining = Math.max(0, max - list.length);
  const disabled = env.disabled || readOnly;

  const add = async (assets: ImagePicker.ImagePickerAsset[]) => {
    const out: LocalFileValue[] = [];
    for (const a of assets.slice(0, multiple ? remaining : 1)) {
      const p = await preparePhoto(a.uri, a.width, a.height);
      out.push({ local: true, uri: p.uri, name: `foto-${Date.now()}-${out.length + 1}.jpg`, type: 'image/jpeg', width: p.width, height: p.height });
    }
    if (!out.length) return;
    onChange(multiple ? [...list, ...out] : out[0]);
  };

  const pick = async (source: 'camera' | 'gallery') => {
    if (busy || (multiple && remaining <= 0)) return;
    setBusy(true);
    try {
      if (source === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) return deniedAlert('la cámara');
        const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.85, exif: false });
        if (!res.canceled) await add(res.assets);
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted && perm.accessPrivileges !== 'limited') return deniedAlert('tus fotos');
        const res = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          quality: 0.85,
          allowsMultipleSelection: multiple,
          selectionLimit: multiple ? remaining : 1,
          exif: false,
        });
        if (!res.canceled) await add(res.assets);
      }
    } catch (e) {
      toast.show({ kind: 'error', title: 'No se pudo agregar la foto', message: e instanceof Error ? e.message : undefined });
    } finally {
      setBusy(false);
    }
  };

  const remove = (i: number) => {
    if (multiple) onChange(list.filter((_, j) => j !== i));
    else onChange(null);
  };

  return (
    <LabeledField label={labelOf(field)} hint={field.help ?? (multiple ? `Hasta ${max} fotos.` : undefined)} error={error}>
      <View style={{ gap: 10 }}>
        {list.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {list.map((p, i) => {
              const uri = isLocalFile(p) ? p.uri : remoteUrl(p);
              return (
                <View key={i} style={{ width: 96, height: 96, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.soft }}>
                  {uri ? <Image source={{ uri }} style={{ width: '100%', height: '100%' }} accessibilityLabel={`Foto ${i + 1}`} /> : null}
                  {!disabled ? (
                    <View style={{ position: 'absolute', top: 0, right: 0 }}>
                      <IconButton icon="close" variant="soft" iconSize={18} accessibilityLabel={`Quitar foto ${i + 1}`} onPress={() => remove(i)} />
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        ) : null}
        {!disabled && (multiple ? remaining > 0 : list.length === 0) ? (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button title="Cámara" icon="photo_camera" variant="secondary" size="sm" loading={busy} onPress={() => void pick('camera')} style={{ flex: 1 }} />
            <Button title="Galería" icon="photo_library" variant="secondary" size="sm" disabled={busy} onPress={() => void pick('gallery')} style={{ flex: 1 }} />
          </View>
        ) : null}
      </View>
    </LabeledField>
  );
}

function FileField({ field, value, onChange, error, env, readOnly }: FieldProps) {
  const { colors } = useTheme();
  const toast = useToast();
  const disabled = env.disabled || readOnly;
  const name = isLocalFile(value) ? value.name : remoteUrl(value)?.split('/').pop()?.split('?')[0];
  const pick = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
      if (res.canceled || !res.assets?.length) return;
      const a = res.assets[0];
      onChange({ local: true, uri: a.uri, name: a.name || 'archivo', type: a.mimeType || 'application/octet-stream' } satisfies LocalFileValue);
    } catch (e) {
      toast.show({ kind: 'error', title: 'No se pudo elegir el archivo', message: e instanceof Error ? e.message : undefined });
    }
  };
  return (
    <LabeledField label={labelOf(field)} hint={field.help ?? undefined} error={error}>
      {name ? (
        <View
          style={{
            minHeight: 52,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            paddingLeft: 12,
            borderWidth: 1,
            borderColor: colors.line,
            borderRadius: 10,
            backgroundColor: colors.field,
          }}
        >
          <Text size={15} style={{ flex: 1 }} numberOfLines={1}>
            {name}
          </Text>
          {!disabled ? <IconButton icon="close" accessibilityLabel={`Quitar ${name}`} onPress={() => onChange(null)} /> : null}
        </View>
      ) : (
        <Button title="Elegir archivo" icon="attach_file" variant="secondary" size="sm" disabled={disabled} onPress={() => void pick()} />
      )}
    </LabeledField>
  );
}

/* ------------------------------------------------------------------ */
/* Firma (PNG en data URI)                                             */
/* ------------------------------------------------------------------ */

function SignatureField({ field, value, onChange, error, env, readOnly }: FieldProps) {
  const { colors } = useTheme();
  const svgRef = useRef<Svg>(null);
  const [capture, setCapture] = useState<{ path: string; width: number; height: number } | null>(null);
  const disabled = env.disabled || readOnly;
  const uri = typeof value === 'string' && value ? value : null;

  // Convierte el trazo a PNG (fondo blanco) con el Svg oculto.
  useEffect(() => {
    if (!capture) return;
    const t = setTimeout(() => {
      try {
        svgRef.current?.toDataURL(
          (b64: string) => {
            onChange(`data:image/png;base64,${b64}`);
            setCapture(null);
          },
          { width: Math.round(capture.width), height: Math.round(capture.height) },
        );
      } catch {
        setCapture(null);
      }
    }, 60);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [capture]);

  return (
    <LabeledField label={labelOf(field)} hint={field.help ?? undefined} error={error}>
      {uri ? (
        <View style={{ gap: 8 }}>
          <View style={{ borderWidth: 1, borderColor: colors.ok, borderRadius: 12, backgroundColor: '#ffffff', overflow: 'hidden' }}>
            <Image source={{ uri }} style={{ width: '100%', height: 160 }} resizeMode="contain" accessibilityLabel="Firma capturada" />
          </View>
          {!disabled ? <Button title="Volver a firmar" icon="refresh" variant="secondary" size="sm" onPress={() => onChange(null)} /> : null}
        </View>
      ) : disabled ? (
        <Text size={15} color="muted">
          Sin firma
        </Text>
      ) : (
        <SignaturePad onAccept={(r) => setCapture(r)} onDrawingChange={env.onScrollLock} />
      )}
      {capture ? (
        <View style={{ position: 'absolute', opacity: 0, left: 0, top: 0 }} pointerEvents="none">
          <Svg ref={svgRef} width={capture.width} height={capture.height} viewBox={`0 0 ${capture.width} ${capture.height}`}>
            <Rect x={0} y={0} width={capture.width} height={capture.height} fill="#ffffff" />
            <Path d={capture.path} stroke="#111111" strokeWidth={2.6} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
        </View>
      ) : null}
    </LabeledField>
  );
}

/* ------------------------------------------------------------------ */
/* Etiquetas y clave/valor                                             */
/* ------------------------------------------------------------------ */

function TagsField({ field, value, onChange, error, env, readOnly }: FieldProps) {
  const [text, setText] = useState('');
  const tags = Array.isArray(value) ? value.map(String) : [];
  const disabled = env.disabled || readOnly;
  const add = () => {
    const parts = text
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t && !tags.includes(t));
    if (parts.length) onChange([...tags, ...parts]);
    setText('');
  };
  return (
    <LabeledField label={labelOf(field)} hint={field.help ?? 'Escribe y toca «Agregar» (o separa con comas).'} error={error}>
      <View style={{ gap: 8 }}>
        {!disabled ? (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextField value={text} onChangeText={setText} onSubmitEditing={add} returnKeyType="done" placeholder="Nueva etiqueta" accessibilityLabel={field.label} style={{ flex: 1 }} />
            <Button title="Agregar" variant="secondary" size="md" block={false} onPress={add} disabled={!text.trim()} />
          </View>
        ) : null}
        {tags.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {tags.map((t) => (
              <OptionChip
                key={t}
                label={t}
                selected
                icon={disabled ? undefined : 'close'}
                disabled={disabled}
                onPress={() => onChange(tags.filter((x) => x !== t))}
              />
            ))}
          </View>
        ) : null}
      </View>
    </LabeledField>
  );
}

function KeyValueField({ field, value, onChange, error, env, readOnly }: FieldProps) {
  const rows = Array.isArray(value) ? (value as { key: string; value: string }[]) : [];
  const disabled = env.disabled || readOnly;
  const set = (i: number, k: 'key' | 'value', v: string) => onChange(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <LabeledField label={labelOf(field)} hint={field.help ?? undefined} error={error}>
      <View style={{ gap: 8 }}>
        {rows.map((r, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <TextField value={r.key} onChangeText={(t) => set(i, 'key', t)} placeholder="Clave" autoCapitalize="none" disabled={disabled} accessibilityLabel={`Clave ${i + 1}`} style={{ flex: 2 }} />
            <TextField value={r.value} onChangeText={(t) => set(i, 'value', t)} placeholder="Valor" disabled={disabled} accessibilityLabel={`Valor ${i + 1}`} style={{ flex: 3 }} />
            {!disabled ? <IconButton icon="close" accessibilityLabel={`Quitar fila ${i + 1}`} onPress={() => onChange(rows.filter((_, j) => j !== i))} /> : null}
          </View>
        ))}
        {!disabled ? <Button title="Agregar fila" icon="add" variant="secondary" size="sm" onPress={() => onChange([...rows, { key: '', value: '' }])} /> : null}
      </View>
    </LabeledField>
  );
}
