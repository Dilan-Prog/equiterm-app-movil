import { router } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, SectionList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CachedNotice } from '../../../src/components/CachedNotice';
import { useAuth } from '../../../src/context/AuthContext';
import { agendaCacheKeys, fetchAgenda } from '../../../src/features/agenda/api';
import { AgendaServiceCard } from '../../../src/features/agenda/AgendaServiceCard';
import { AgendaError, AgendaSkeleton, DayHeader } from '../../../src/features/agenda/components';
import { MonthGrid, MonthNav, MonthSummary } from '../../../src/features/agenda/MonthGrid';
import type { AgendaService, AgendaView } from '../../../src/features/agenda/types';
import { useAgendaViewPref } from '../../../src/features/agenda/useAgendaViewPref';
import {
  MONTHS,
  UPCOMING_DAYS,
  addDays,
  addMonths,
  dayHeading,
  groupByDay,
  isPendingService,
  monthGridRange,
  monthKey,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from '../../../src/features/agenda/utils';
import { WeekGrid } from '../../../src/features/agenda/WeekGrid';
import { WeekNav, WeekStrip } from '../../../src/features/agenda/WeekStrip';
import { useCachedFetch } from '../../../src/hooks/useCachedFetch';
import { useResponsive } from '../../../src/hooks/useResponsive';
import { parseDate, toYmd } from '../../../src/lib/format';
import { boxShadow, useTheme } from '../../../src/theme';
import { Button, EmptyState, Header, SegmentedControl, Text, type SegmentOption } from '../../../src/ui';

const LIST_DAYS = 14;

const VIEW_OPTIONS: SegmentOption<AgendaView>[] = [
  { value: 'list', label: 'Lista', icon: 'view_agenda' },
  { value: 'week', label: 'Semana', icon: 'calendar_view_week' },
  { value: 'month', label: 'Mes', icon: 'calendar_month' },
];

const goSchedule = () => router.push('/servicio-nuevo');

/** "Sin servicios este día" con el nombre del día. */
function emptyDayText(ymd: string) {
  const h = dayHeading(ymd);
  return `No hay servicios programados para ${h.title === 'Hoy' || h.title === 'Mañana' ? h.title.toLowerCase() : h.subtitle ? `el ${h.subtitle}` : 'este día'}.`;
}

/**
 * Agenda de servicios.
 * - Teléfono: Lista (próximos 14 días agrupados Hoy/Mañana/fecha), Semana (tira de 7 días + lista del día)
 *   o Mes (calendario mensual + lista del día debajo).
 * - Tablet: Semana en columnas (default), Lista o Mes (calendario + lista del día a la derecha);
 *   botón flotante "Programar servicio".
 * La última vista elegida se guarda en el dispositivo (`equiterm.agendaView`).
 * Deslizar para actualizar, caché sin conexión (por semana / por mes) y 403 → sin acceso.
 */
export default function AgendaScreen() {
  const { colors, s } = useTheme();
  const { isTablet } = useResponsive();
  const insets = useSafeAreaInsets();
  const { can, user } = useAuth();
  const { view, setView, ready: viewReady } = useAgendaViewPref(isTablet ? 'week' : 'list');
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
  const [monthStart, setMonthStart] = useState(() => startOfMonth(new Date()));
  const [selectedDay, setSelectedDay] = useState(() => startOfDay(new Date()));
  // "Crear reporte" sólo si el rol puede crear reportes (sin mapa de permisos no se bloquea).
  const noPerms = !user?.permissions || Object.keys(user.permissions).length === 0;
  const canCreateReport = noPerms || can('service-reports', 'create') || can('service-reports', 'view');

  const range = useMemo(() => {
    const today = startOfDay(new Date());
    if (view === 'week') return { from: toYmd(weekStart), to: toYmd(addDays(weekStart, 6)), key: agendaCacheKeys.week(toYmd(weekStart)) };
    if (view === 'month') {
      // Semanas completas de la cuadrícula; en el mes actual se amplía hasta cubrir los próximos 30 días (resumen).
      const grid = monthGridRange(monthStart);
      const upcomingEnd = addDays(today, UPCOMING_DAYS - 1);
      const isCurrent = monthKey(monthStart) === monthKey(today);
      const end = isCurrent && upcomingEnd > grid.end ? upcomingEnd : grid.end;
      return { from: toYmd(grid.start), to: toYmd(end), key: agendaCacheKeys.month(monthKey(monthStart)) };
    }
    return { from: toYmd(today), to: toYmd(addDays(today, LIST_DAYS)), key: agendaCacheKeys.list };
  }, [view, weekStart, monthStart]);

  const fetcher = useCallback(() => fetchAgenda(range.from, range.to), [range.from, range.to]);
  const { data, loading, refreshing, error, fromCache, savedAt, refresh, reload } = useCachedFetch<AgendaService[]>(
    viewReady ? range.key : null,
    fetcher,
  );

  const groups = useMemo(() => groupByDay(data ?? []), [data]);

  /** Resumen de la vista Mes: próximos 30 días (mes actual) o el mes visible. */
  const summary = useMemo(() => {
    if (view !== 'month' || !data) return null;
    const today = startOfDay(new Date());
    const isCurrent = monthKey(monthStart) === monthKey(today);
    const from = isCurrent ? today : monthStart;
    const to = isCurrent ? addDays(today, UPCOMING_DAYS) : addMonths(monthStart, 1);
    const items = data.filter((sv) => {
      const d = parseDate(sv.scheduled_at);
      return !!d && d >= from && d < to;
    });
    const label = isCurrent
      ? `los próximos ${UPCOMING_DAYS} días`
      : `${MONTHS[monthStart.getMonth()]}${monthStart.getFullYear() !== today.getFullYear() ? ` de ${monthStart.getFullYear()}` : ''}`;
    return { total: items.length, pending: items.filter(isPendingService).length, label };
  }, [view, data, monthStart]);

  const changeView = (next: AgendaView) => {
    // La semana / el mes siguen al día seleccionado al cambiar de vista.
    if (next === 'week') setWeekStart(startOfWeek(selectedDay));
    if (next === 'month') setMonthStart(startOfMonth(selectedDay));
    setView(next);
  };
  const changeWeek = (delta: number) => {
    const next = addDays(weekStart, delta * 7);
    setWeekStart(next);
    // Conserva el día de la semana seleccionado.
    const dow = (selectedDay.getDay() + 6) % 7;
    setSelectedDay(addDays(next, dow));
  };
  const changeMonth = (delta: number) => {
    const next = addMonths(monthStart, delta);
    setMonthStart(next);
    // Hoy si cae en ese mes; si no, el día 1.
    const today = startOfDay(new Date());
    setSelectedDay(monthKey(next) === monthKey(today) ? today : next);
  };
  const selectMonthDay = (d: Date) => {
    setSelectedDay(d);
    // Un día atenuado de otro mes lleva a ese mes.
    if (monthKey(d) !== monthKey(monthStart)) setMonthStart(startOfMonth(d));
  };
  const goToday = () => {
    const today = startOfDay(new Date());
    setWeekStart(startOfWeek(today));
    setMonthStart(startOfMonth(today));
    setSelectedDay(today);
  };

  const notice = fromCache ? <CachedNotice savedAt={savedAt} message={error?.message} style={{ marginTop: 12 }} /> : undefined;
  const refreshControl = <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.brand} colors={[colors.brand]} />;
  const pad = isTablet ? 24 : 16;
  const fabSpace = isTablet ? 96 : 24;

  /** Servicios del día seleccionado (Semana en teléfono y Mes). */
  const dayKey = toYmd(selectedDay);
  const dayItems = groups.get(dayKey) ?? [];
  const dayList = (
    <>
      <DayHeader ymd={dayKey} count={dayItems.length} style={{ paddingTop: 18 }} />
      {dayItems.length ? (
        <View style={{ gap: 12 }}>
          {dayItems.map((sv) => (
            <AgendaServiceCard key={sv.id} service={sv} canCreateReport={canCreateReport} />
          ))}
        </View>
      ) : (
        <EmptyState fill icon="event_available" title="Sin servicios este día" text={emptyDayText(dayKey)} />
      )}
    </>
  );

  /* ------------------------------- Cuerpo ------------------------------- */
  let body: React.ReactNode;
  if (!data && loading) {
    body = (
      <ScrollView contentContainerStyle={{ padding: pad, paddingTop: 0 }} scrollEnabled={false}>
        <AgendaSkeleton />
      </ScrollView>
    );
  } else if (!data) {
    body = <AgendaError error={error} onRetry={reload} />;
  } else if (view === 'list') {
    const sections = [...groups.entries()]
      .sort(([a], [b]) => (a === 'sin-fecha' ? 1 : b === 'sin-fecha' ? -1 : a.localeCompare(b)))
      .map(([key, items]) => ({ key, data: items }));
    body = (
      <SectionList
        sections={sections}
        keyExtractor={(it) => String(it.id)}
        stickySectionHeadersEnabled
        refreshControl={refreshControl}
        contentContainerStyle={{ paddingHorizontal: pad, paddingBottom: fabSpace + 16, maxWidth: 820, width: '100%', alignSelf: 'center', flexGrow: 1 }}
        ListHeaderComponent={notice}
        ListEmptyComponent={
          <EmptyState
            icon="event"
            title="Sin servicios programados"
            text={`No hay servicios en los próximos ${LIST_DAYS} días.`}
            action={{ label: 'Programar servicio', icon: 'calendar_add_on', onPress: goSchedule }}
          />
        }
        renderSectionHeader={({ section }) => <DayHeader ymd={section.key} count={section.data.length} />}
        renderItem={({ item }) => <AgendaServiceCard service={item} canCreateReport={canCreateReport} style={{ marginBottom: 12 }} />}
      />
    );
  } else if (view === 'month') {
    const calendar = (
      <>
        {notice ? <View style={{ marginTop: -8, marginBottom: 8 }}>{notice}</View> : null}
        <MonthNav month={monthStart} onPrev={() => changeMonth(-1)} onNext={() => changeMonth(1)} onToday={goToday} />
        {summary ? <MonthSummary total={summary.total} pending={summary.pending} label={summary.label} style={{ marginTop: s(4), marginBottom: s(12) }} /> : null}
        <MonthGrid month={monthStart} selected={selectedDay} onSelect={selectMonthDay} byDay={groups} />
      </>
    );
    body = isTablet ? (
      <View style={{ flex: 1, flexDirection: 'row', gap: pad, paddingHorizontal: pad }}>
        <ScrollView style={{ flex: 3 }} refreshControl={refreshControl} contentContainerStyle={{ paddingBottom: pad }}>
          {calendar}
        </ScrollView>
        <ScrollView style={{ flex: 2, minWidth: 300 }} contentContainerStyle={{ paddingBottom: fabSpace + 16, flexGrow: 1 }}>
          {dayList}
        </ScrollView>
      </View>
    ) : (
      <ScrollView refreshControl={refreshControl} contentContainerStyle={{ padding: pad, paddingTop: 4, paddingBottom: 32, flexGrow: 1 }}>
        {calendar}
        {dayList}
      </ScrollView>
    );
  } else if (isTablet) {
    body = (
      <View style={{ flex: 1, paddingHorizontal: pad, paddingBottom: pad }}>
        {notice ? <View style={{ marginTop: -12, marginBottom: 12 }}>{notice}</View> : null}
        <WeekGrid
          weekStart={weekStart}
          services={data}
          refreshing={refreshing}
          onRefresh={refresh}
          canCreateReport={canCreateReport}
          bottomInset={fabSpace}
        />
      </View>
    );
  } else {
    const counts = new Map([...groups.entries()].map(([k, v]) => [k, v.length]));
    body = (
      <ScrollView refreshControl={refreshControl} contentContainerStyle={{ padding: pad, paddingTop: 4, paddingBottom: 32, flexGrow: 1 }}>
        {notice ? <View style={{ marginTop: -8, marginBottom: 8 }}>{notice}</View> : null}
        <WeekNav weekStart={weekStart} onPrev={() => changeWeek(-1)} onNext={() => changeWeek(1)} onToday={goToday} compact />
        <WeekStrip weekStart={weekStart} selected={selectedDay} onSelect={setSelectedDay} counts={counts} />
        {dayList}
      </ScrollView>
    );
  }

  /* ------------------------------ Encabezado ----------------------------- */
  const header = isTablet ? (
    <View
      style={{
        paddingTop: insets.top + 20,
        paddingHorizontal: pad,
        paddingBottom: 16,
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        columnGap: 16,
        rowGap: 8,
      }}
    >
      <Text variant="title1" accessibilityRole="header" style={{ flexGrow: 1, flexShrink: 1, minWidth: s(180) }} numberOfLines={1}>
        Agenda de servicios
      </Text>
      {view === 'week' ? <WeekNav weekStart={weekStart} days={6} onPrev={() => changeWeek(-1)} onNext={() => changeWeek(1)} onToday={goToday} /> : null}
      <SegmentedControl options={VIEW_OPTIONS} value={view} onChange={changeView} style={{ width: s(330) }} />
    </View>
  ) : (
    <Header title="Agenda" action={{ label: 'Programar', icon: 'calendar_add_on', onPress: goSchedule }}>
      <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
        <SegmentedControl options={VIEW_OPTIONS} value={view} onChange={changeView} />
      </View>
    </Header>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {header}
      {body}
      {isTablet ? (
        <Button
          title="Programar servicio"
          icon="add"
          size="lg"
          block={false}
          onPress={goSchedule}
          style={{ position: 'absolute', right: 24, bottom: insets.bottom + 24, borderRadius: 16, paddingHorizontal: 22, boxShadow: boxShadow.fab }}
        />
      ) : null}
    </View>
  );
}
