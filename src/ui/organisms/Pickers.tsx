import React, { useEffect, useState } from 'react';
import { FlatList, Pressable, ScrollView, View } from 'react-native';
import { fontFamily, useTheme } from '../../theme';
import { Button } from '../atoms/Button';
import { Icon, type IconName } from '../atoms/Icon';
import { IconButton } from '../atoms/IconButton';
import { Spinner } from '../atoms/Spinner';
import { Text } from '../atoms/Text';
import { SearchBar } from '../molecules/SearchBar';
import { Sheet } from './Sheet';

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const DOW_HEAD = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const pad2 = (n: number) => String(n).padStart(2, '0');
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/* ------------------------------------------------------------------ */
/* Fecha                                                               */
/* ------------------------------------------------------------------ */

export interface DatePickerSheetProps {
  visible: boolean;
  /** Fecha seleccionada (null = ninguna; el calendario abre en hoy). */
  value: Date | null;
  title?: string;
  minDate?: Date;
  maxDate?: Date;
  onChange: (d: Date) => void;
  /** Muestra «Borrar» (campos opcionales). */
  onClear?: () => void;
  onClose: () => void;
}

/** Calendario mensual (lunes primero) con navegación por mes y año, «Hoy» y «Borrar». */
export function DatePickerSheet({ visible, value, title = 'Fecha', minDate, maxDate, onChange, onClear, onClose }: DatePickerSheetProps) {
  const { colors, s, scale } = useTheme();
  const dayDim = Math.max(40, s(44));
  const base = value ?? new Date();
  const [month, setMonth] = useState(() => new Date(base.getFullYear(), base.getMonth(), 1));
  useEffect(() => {
    if (visible) {
      const b = value ?? new Date();
      setMonth(new Date(b.getFullYear(), b.getMonth(), 1));
    }
  }, [visible, value]);
  // Al 135 % o más el mes va en su propio renglón para que las flechas no lo aprieten.
  const stacked = scale >= 1.35;
  const monthLabel = (
    <Text variant="title3" align="center" style={stacked ? undefined : { flex: 1 }} numberOfLines={2} accessibilityLiveRegion="polite">
      {cap(MONTHS[month.getMonth()])} {month.getFullYear()}
    </Text>
  );

  const today = startOfDay(new Date());
  const min = minDate ? startOfDay(minDate) : undefined;
  const max = maxDate ? startOfDay(maxDate) : undefined;
  const firstDow = (month.getDay() + 6) % 7;
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: (Date | null)[] = [
    ...Array.from({ length: firstDow }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1)),
  ];
  while (cells.length % 7) cells.push(null);
  const shift = (months: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + months, 1));
  const pick = (d: Date) => {
    onChange(d);
    onClose();
  };
  const outOfRange = (d: Date) => (!!min && d < min) || (!!max && d > max);

  return (
    <Sheet visible={visible} title={title} onClose={onClose}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: s(16), paddingTop: s(8) }}>
        {stacked ? monthLabel : null}
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <IconButton icon="keyboard_double_arrow_left" accessibilityLabel="Año anterior" onPress={() => shift(-12)} />
          <IconButton icon="chevron_left" accessibilityLabel="Mes anterior" onPress={() => shift(-1)} />
          {stacked ? <View style={{ flex: 1 }} /> : monthLabel}
          <IconButton icon="chevron_right" accessibilityLabel="Mes siguiente" onPress={() => shift(1)} />
          <IconButton icon="keyboard_double_arrow_right" accessibilityLabel="Año siguiente" onPress={() => shift(12)} />
        </View>
        <View style={{ flexDirection: 'row', marginTop: s(4) }}>
          {DOW_HEAD.map((d, i) => (
            <Text key={i} size={12} color="muted" align="center" style={{ flex: 1, fontFamily: fontFamily.semibold }}>
              {d}
            </Text>
          ))}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: s(4) }}>
          {cells.map((d, i) => {
            if (!d) return <View key={i} style={{ width: `${100 / 7}%`, aspectRatio: 1, maxHeight: dayDim + s(4) }} />;
            const sel = !!value && sameDay(d, value);
            const isToday = sameDay(d, today);
            const disabled = outOfRange(d);
            return (
              <View key={i} style={{ width: `${100 / 7}%`, paddingVertical: s(2), alignItems: 'center', justifyContent: 'center' }}>
                <Pressable
                  disabled={disabled}
                  onPress={() => pick(d)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: sel, disabled }}
                  accessibilityLabel={`${WEEKDAYS[d.getDay()]} ${d.getDate()} de ${MONTHS[d.getMonth()]} de ${d.getFullYear()}${isToday ? ', hoy' : ''}`}
                  style={({ pressed }) => ({
                    width: '100%',
                    maxWidth: dayDim,
                    aspectRatio: 1,
                    borderRadius: 999,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: sel ? colors.brand : pressed ? colors.soft : 'transparent',
                    borderWidth: isToday && !sel ? 1 : 0,
                    borderColor: colors.brand,
                    opacity: disabled ? 0.35 : 1,
                  })}
                >
                  <Text
                    size={16}
                    tabular
                    style={{ fontFamily: sel || isToday ? fontFamily.bold : fontFamily.regular, color: sel ? colors.onBrand : isToday ? colors.brandInk : colors.ink }}
                  >
                    {d.getDate()}
                  </Text>
                </Pressable>
              </View>
            );
          })}
        </View>
        <View style={{ flexDirection: 'row', gap: s(8), marginTop: s(8) }}>
          {onClear ? (
            <Button
              title="Borrar"
              variant="ghostMuted"
              size="sm"
              style={{ flex: 1 }}
              onPress={() => {
                onClear();
                onClose();
              }}
            />
          ) : null}
          <Button title="Hoy" variant="secondary" size="sm" style={{ flex: 1 }} disabled={outOfRange(today)} onPress={() => pick(today)} />
        </View>
      </ScrollView>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ */
/* Hora                                                                */
/* ------------------------------------------------------------------ */

export interface TimePickerSheetProps {
  visible: boolean;
  /** `HH:mm` o vacío. */
  value: string;
  title?: string;
  /** Minutos entre opciones (default 5). */
  minuteStep?: number;
  onChange: (t: string) => void;
  onClear?: () => void;
  onClose: () => void;
}

/** Hora en dos pasos: hora (00–23) y minutos (cada `minuteStep`). */
export function TimePickerSheet({ visible, value, title = 'Hora', minuteStep = 5, onChange, onClear, onClose }: TimePickerSheetProps) {
  const { colors, s, touch, scale } = useTheme();
  // Al 150 % o más, 4 columnas en lugar de 6 para que «:05» no se corte.
  const cellW = scale >= 1.5 ? '25%' : '16.66%';
  const [h0, m0] = /^\d{1,2}:\d{2}/.test(value) ? value.split(':').map((x) => parseInt(x, 10)) : [NaN, NaN];
  const [hour, setHour] = useState<number | null>(Number.isFinite(h0) ? h0 : null);
  useEffect(() => {
    if (visible) setHour(Number.isFinite(h0) ? h0 : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);
  const minutes = Array.from({ length: Math.ceil(60 / minuteStep) }, (_, i) => i * minuteStep);
  if (Number.isFinite(m0) && !minutes.includes(m0)) minutes.push(m0);
  minutes.sort((a, b) => a - b);

  const cell = (label: string, sel: boolean, onPress: () => void, a11y: string) => (
    <View key={label} style={{ width: cellW, padding: s(3) }}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityState={{ selected: sel }}
        accessibilityLabel={a11y}
        style={({ pressed }) => ({
          minHeight: touch(48),
          borderRadius: s(10),
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: 1,
          borderColor: sel ? colors.brand : colors.line,
          backgroundColor: sel ? colors.brandSoft : pressed ? colors.soft : colors.card,
        })}
      >
        <Text size={15} tabular style={{ fontFamily: fontFamily.semibold, color: sel ? colors.brandInk : colors.ink2 }}>
          {label}
        </Text>
      </Pressable>
    </View>
  );

  return (
    <Sheet visible={visible} title={title} subtitle={hour === null ? 'Elige la hora' : `Elige los minutos (${pad2(hour)}:__)`} onClose={onClose}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: s(13), paddingTop: s(8), paddingBottom: s(4), gap: s(12) }}>
        <View style={{ gap: s(4) }}>
          <Text variant="legend" color="muted" style={{ paddingHorizontal: s(3) }}>
            Hora
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {Array.from({ length: 24 }, (_, h) => cell(pad2(h), hour === h, () => setHour(h), `${h} horas`))}
          </View>
        </View>
        {hour !== null ? (
          <View style={{ gap: s(4) }}>
            <Text variant="legend" color="muted" style={{ paddingHorizontal: s(3) }}>
              Minutos
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {minutes.map((m) =>
                cell(
                  `:${pad2(m)}`,
                  hour === h0 && m === m0,
                  () => {
                    onChange(`${pad2(hour)}:${pad2(m)}`);
                    onClose();
                  },
                  `${pad2(hour)}:${pad2(m)}`,
                ),
              )}
            </View>
          </View>
        ) : null}
        {onClear ? (
          <Button
            title="Borrar hora"
            variant="ghostMuted"
            size="sm"
            onPress={() => {
              onClear();
              onClose();
            }}
          />
        ) : null}
      </ScrollView>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ */
/* Opciones (selector, multiselección, catálogos con buscador)          */
/* ------------------------------------------------------------------ */

export interface SheetOption {
  value: string;
  label: string;
  subtitle?: string | null;
}

export interface OptionSheetProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  options: SheetOption[];
  /** Valores seleccionados (como texto). */
  selected: string[];
  multiple?: boolean;
  onSelect: (values: string[]) => void;
  onClose: () => void;
  /** Muestra el buscador. Sin `onSearch` filtra localmente. */
  searchable?: boolean;
  /** Búsqueda remota/local controlada por el padre. */
  onSearch?: (q: string) => void;
  loading?: boolean;
  onEndReached?: () => void;
  /** Texto cuando no hay opciones. */
  emptyText?: string;
  /** Aviso arriba de la lista (p. ej. «Sin conexión: opciones guardadas»). */
  notice?: string;
  icon?: IconName;
  /** Opción «Ninguno» (campos opcionales de selección única). */
  allowClear?: boolean;
}

/** Lista de opciones en hoja: selección única (cierra al elegir) o múltiple (botón «Listo»). */
export function OptionSheet({
  visible,
  title,
  subtitle,
  options,
  selected,
  multiple,
  onSelect,
  onClose,
  searchable,
  onSearch,
  loading,
  onEndReached,
  emptyText = 'Sin opciones.',
  notice,
  icon,
  allowClear,
}: OptionSheetProps) {
  const { colors, s } = useTheme();
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<string[]>(selected);
  useEffect(() => {
    if (visible) {
      setQ('');
      setPicked(selected);
      onSearch?.('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const term = q
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
  const shown =
    onSearch || !term
      ? options
      : options.filter((o) =>
          `${o.label} ${o.subtitle ?? ''}`
            .normalize('NFD')
            .replace(/[̀-ͯ]/g, '')
            .toLowerCase()
            .includes(term),
        );

  const toggle = (v: string) => {
    if (!multiple) {
      onSelect([v]);
      onClose();
      return;
    }
    setPicked((p) => (p.includes(v) ? p.filter((x) => x !== v) : [...p, v]));
  };

  return (
    <Sheet
      visible={visible}
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      maxHeight={0.9}
      fixedHeight={searchable ? 0.9 : undefined}
      footer={
        multiple ? (
          <>
            <Button title="Cancelar" variant="secondary" onPress={onClose} style={{ flex: 1 }} />
            <Button
              title={picked.length ? `Listo (${picked.length})` : 'Listo'}
              onPress={() => {
                onSelect(picked);
                onClose();
              }}
              style={{ flex: 1 }}
            />
          </>
        ) : undefined
      }
    >
      {searchable ? (
        <View style={{ paddingHorizontal: s(16), paddingTop: s(8), paddingBottom: s(8) }}>
          <SearchBar
            value={q}
            onChangeText={(t) => {
              setQ(t);
              onSearch?.(t);
            }}
            onClear={() => {
              setQ('');
              onSearch?.('');
            }}
            placeholder="Buscar"
            loading={loading}
            returnKeyType="search"
          />
        </View>
      ) : null}
      {notice ? (
        <View style={{ flexDirection: 'row', gap: s(6), alignItems: 'center', paddingHorizontal: s(20), paddingBottom: s(6) }}>
          <Icon name="cloud_off" size={16} color="muted" />
          <Text variant="caption" color="muted" style={{ flex: 1 }}>
            {notice}
          </Text>
        </View>
      ) : null}
      <FlatList
        data={shown}
        keyExtractor={(o) => o.value}
        keyboardShouldPersistTaps="handled"
        style={{ flexGrow: searchable ? 1 : 0 }}
        contentContainerStyle={{ paddingHorizontal: s(16), paddingBottom: s(8) }}
        onEndReached={onEndReached}
        onEndReachedThreshold={0.4}
        ListHeaderComponent={
          allowClear && !multiple && !term ? (
            <OptionRow
              label="Ninguno"
              selected={!picked.length}
              multiple={false}
              onPress={() => {
                onSelect([]);
                onClose();
              }}
            />
          ) : undefined
        }
        ListEmptyComponent={
          loading ? (
            <View style={{ paddingVertical: s(24), alignItems: 'center' }}>
              <Spinner size="sm" />
            </View>
          ) : (
            <Text variant="caption" color="muted" align="center" style={{ paddingVertical: s(20), paddingHorizontal: s(12) }}>
              {emptyText}
            </Text>
          )
        }
        ListFooterComponent={
          loading && shown.length ? (
            <View style={{ paddingVertical: s(12), alignItems: 'center' }}>
              <Spinner size="sm" />
            </View>
          ) : undefined
        }
        renderItem={({ item }) => (
          <OptionRow
            label={item.label}
            subtitle={item.subtitle}
            icon={icon}
            selected={picked.includes(item.value)}
            multiple={!!multiple}
            onPress={() => toggle(item.value)}
          />
        )}
      />
      {!searchable && !multiple ? <View style={{ height: s(4), backgroundColor: colors.card }} /> : null}
    </Sheet>
  );
}

function OptionRow({
  label,
  subtitle,
  icon,
  selected,
  multiple,
  onPress,
}: {
  label: string;
  subtitle?: string | null;
  icon?: IconName;
  selected: boolean;
  multiple: boolean;
  onPress: () => void;
}) {
  const { colors, s, touch } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={multiple ? 'checkbox' : 'radio'}
      accessibilityState={{ checked: selected }}
      accessibilityLabel={subtitle ? `${label}, ${subtitle}` : label}
      style={({ pressed }) => ({
        minHeight: touch(subtitle ? 60 : 52),
        flexDirection: 'row',
        alignItems: 'center',
        gap: s(12),
        paddingHorizontal: s(12),
        paddingVertical: s(8),
        borderRadius: s(10),
        backgroundColor: selected ? colors.brandSoft : pressed ? colors.soft : 'transparent',
      })}
    >
      {multiple ? (
        <Icon name={selected ? 'check_box' : 'check_box_outline_blank'} size={24} color={selected ? colors.brand : colors.muted} />
      ) : icon ? (
        <Icon name={icon} size={22} color={selected ? 'brandInk' : 'muted'} />
      ) : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text size={15} weight="semibold" numberOfLines={2}>
          {label}
        </Text>
        {subtitle ? (
          <Text variant="caption" color="muted" numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {!multiple && selected ? <Icon name="check" size={22} color="brandInk" /> : null}
    </Pressable>
  );
}
