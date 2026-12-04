import React, { useState } from 'react';
import { Pressable, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { customerName, toYmd } from '../../lib/format';
import { fontFamily, useTheme } from '../../theme';
import { Icon, IconButton, Text, statusTone, toneColors, type ChipTone } from '../../ui';
import type { AgendaService } from './types';
import { MONTHS, WEEKDAYS, WEEKDAYS_SHORT, addDays, cap, formatMonth, monthGridRange, plural, sameDay, startOfDay, timeOf } from './utils';

/** Máximo de puntos/chips por día; el resto se resume en «+N». */
const MAX_MARKS = 3;
/** Ancho de celda (al 100 %) a partir del cual se muestran chips con hora y cliente en lugar de puntos. */
const CHIP_MIN_CELL = 84;

/* ------------------------------------------------------------------ */
/* Navegación                                                          */
/* ------------------------------------------------------------------ */

export interface MonthNavProps {
  month: Date;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
  style?: StyleProp<ViewStyle>;
}

/** ‹ Diciembre 2026 › · Hoy */
export function MonthNav({ month, onPrev, onNext, onToday, style }: MonthNavProps) {
  const { touch, s } = useTheme();
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center' }, style]}>
      <IconButton icon="chevron_left" accessibilityLabel="Mes anterior" onPress={onPrev} />
      <Text size={17} weight="semibold" align="center" style={{ flex: 1 }} numberOfLines={1} accessibilityRole="header" accessibilityLiveRegion="polite">
        {formatMonth(month)}
      </Text>
      <IconButton icon="chevron_right" accessibilityLabel="Mes siguiente" onPress={onNext} />
      <Pressable
        onPress={onToday}
        accessibilityRole="button"
        accessibilityLabel="Ir a hoy"
        style={({ pressed }) => ({ minHeight: touch(48), paddingHorizontal: s(12), justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}
      >
        <Text size={15} weight="semibold" color="brandInk">
          Hoy
        </Text>
      </Pressable>
    </View>
  );
}

/** «12 servicios en los próximos 30 días · 9 pendientes». */
export function MonthSummary({ total, pending, label, style }: { total: number; pending: number; label: string; style?: StyleProp<ViewStyle> }) {
  const { s } = useTheme();
  const text = `${plural(total, 'servicio', 'servicios')} en ${label} · ${plural(pending, 'pendiente', 'pendientes')}`;
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: s(8) }, style]} accessible accessibilityLabel={text}>
      <Icon name="date_range" size={18} color="muted" />
      <Text size={14} color="ink2" style={{ flex: 1 }}>
        {plural(total, 'servicio', 'servicios')} en {label}
        <Text size={14} color="muted">
          {'  ·  '}
        </Text>
        <Text size={14} weight="semibold" color={pending ? 'brandInk' : 'ink2'}>
          {plural(pending, 'pendiente', 'pendientes')}
        </Text>
      </Text>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Cuadrícula                                                          */
/* ------------------------------------------------------------------ */

export interface MonthGridProps {
  /** Cualquier día del mes visible. */
  month: Date;
  selected: Date;
  onSelect: (d: Date) => void;
  /** Servicios agrupados por día (YYYY-MM-DD), ordenados por hora. */
  byDay: Map<string, AgendaService[]>;
  style?: StyleProp<ViewStyle>;
}

/**
 * Calendario mensual lunes–domingo (semanas completas). Cada día muestra hasta
 * 3 marcas de color por estado (puntos en celdas angostas, chips con hora y
 * cliente en celdas anchas) y «+N» si hay más. Hoy en círculo naranja,
 * seleccionado con borde naranja y días de otros meses atenuados.
 */
export function MonthGrid({ month, selected, onSelect, byDay, style }: MonthGridProps) {
  const { colors, s } = useTheme();
  const [width, setWidth] = useState(0);
  const { start, weeks } = monthGridRange(month);
  const today = startOfDay(new Date());
  const chips = width > 0 && width / 7 >= s(CHIP_MIN_CELL);
  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    if (w !== width) setWidth(w);
  };

  return (
    <View
      onLayout={onLayout}
      style={[{ backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: s(12), overflow: 'hidden' }, style]}
    >
      {/* Encabezado lun–dom */}
      <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.line }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {Array.from({ length: 7 }, (_, i) => {
          const d = addDays(start, i);
          return (
            <View key={i} style={{ flex: 1, alignItems: 'center', paddingVertical: s(8) }}>
              <Text size={11} numberOfLines={1} style={{ fontFamily: fontFamily.semibold, letterSpacing: 0.4 }} color="muted">
                {chips ? WEEKDAYS_SHORT[d.getDay()] : WEEKDAYS_SHORT[d.getDay()].charAt(0)}
              </Text>
            </View>
          );
        })}
      </View>

      {Array.from({ length: weeks }, (_, w) => (
        <View key={w} style={{ flexDirection: 'row', borderTopWidth: w ? 1 : 0, borderTopColor: colors.line }}>
          {Array.from({ length: 7 }, (_, i) => {
            const d = addDays(start, w * 7 + i);
            return (
              <DayCell
                key={i}
                date={d}
                items={byDay.get(toYmd(d)) ?? []}
                inMonth={d.getMonth() === month.getMonth()}
                isToday={sameDay(d, today)}
                selected={sameDay(d, selected)}
                chips={chips}
                first={i === 0}
                onPress={() => onSelect(d)}
              />
            );
          })}
        </View>
      ))}
    </View>
  );
}

function markColors(s: AgendaService, colors: ReturnType<typeof useTheme>['colors']): { tone: ChipTone; bg: string; fg: string } {
  const tone = statusTone(s.status ?? s.status_label).tone;
  const c = toneColors(tone, colors);
  // Pendiente/programado (neutro): punto gris oscuro legible en claro y oscuro.
  if (tone === 'neutral') return { tone, bg: colors.soft, fg: colors.ink2 };
  return { tone, ...c };
}

interface DayCellProps {
  date: Date;
  items: AgendaService[];
  inMonth: boolean;
  isToday: boolean;
  selected: boolean;
  chips: boolean;
  first: boolean;
  onPress: () => void;
}

function DayCell({ date, items, inMonth, isToday, selected, chips, first, onPress }: DayCellProps) {
  const { colors, s, touch } = useTheme();
  const n = items.length;
  const shown = items.slice(0, MAX_MARKS);
  const extra = n - shown.length;
  const label = `${cap(WEEKDAYS[date.getDay()])} ${date.getDate()} de ${MONTHS[date.getMonth()]}${
    inMonth ? '' : ` de ${date.getFullYear()}`
  }, ${n ? plural(n, 'servicio', 'servicios') : 'sin servicios'}${isToday ? ', hoy' : ''}`;
  const circle = s(chips ? 30 : 28);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      style={({ pressed }) => ({
        flex: 1,
        minWidth: 0,
        minHeight: chips ? s(104) : Math.max(touch(56), s(60)),
        paddingVertical: s(4),
        paddingHorizontal: chips ? s(4) : s(2),
        alignItems: chips ? 'stretch' : 'center',
        gap: s(3),
        borderLeftWidth: first ? 0 : 1,
        borderLeftColor: colors.line,
        backgroundColor: selected ? colors.brandSoft : pressed ? colors.soft : 'transparent',
      })}
    >
      {selected ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderWidth: 1.5, borderColor: colors.brand }} />
      ) : null}
      <View style={{ opacity: inMonth ? 1 : 0.4, alignItems: chips ? 'flex-start' : 'center', gap: s(3) }}>
        <View
          style={{
            width: circle,
            height: circle,
            borderRadius: circle / 2,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: isToday ? colors.brand : 'transparent',
          }}
        >
          <Text
            size={chips ? 15 : 14}
            tabular
            numberOfLines={1}
            style={{ fontFamily: isToday || selected ? fontFamily.bold : fontFamily.medium, color: isToday ? colors.onBrand : selected ? colors.brandInk : colors.ink }}
          >
            {date.getDate()}
          </Text>
        </View>

        {chips ? (
          <View style={{ alignSelf: 'stretch', gap: s(3) }}>
            {shown.map((sv) => (
              <ServiceChip key={sv.id} service={sv} />
            ))}
            {extra > 0 ? (
              <Text size={11} weight="semibold" color="muted" numberOfLines={1} style={{ paddingHorizontal: s(4) }}>
                +{extra} más
              </Text>
            ) : null}
          </View>
        ) : n ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: s(3) }}>
            {shown.map((sv) => (
              <View key={sv.id} style={{ width: s(6), height: s(6), borderRadius: s(3), backgroundColor: markColors(sv, colors).fg }} />
            ))}
            {extra > 0 ? (
              <Text size={10} weight="semibold" color="muted" numberOfLines={1}>
                +{extra}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

function ServiceChip({ service }: { service: AgendaService }) {
  const { colors, s } = useTheme();
  const { bg, fg } = markColors(service, colors);
  const time = timeOf(service.scheduled_at);
  const name = customerName(service.customer) || service.title || `Servicio #${service.id}`;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: s(4), backgroundColor: bg, borderRadius: s(6), paddingHorizontal: s(4), paddingVertical: s(2) }}>
      <View style={{ width: s(3), alignSelf: 'stretch', borderRadius: s(2), backgroundColor: fg }} />
      <Text size={11} numberOfLines={1} style={{ flex: 1, fontFamily: fontFamily.medium }}>
        {time ? (
          <Text size={11} tabular style={{ fontFamily: fontFamily.bold, color: fg }}>
            {time}{' '}
          </Text>
        ) : null}
        {name}
      </Text>
    </View>
  );
}
