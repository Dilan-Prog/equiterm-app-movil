import { router } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Pressable, ScrollView, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardAvoider } from '../../src/components/KeyboardAvoider';
import { useAuth } from '../../src/context/AuthContext';
import { useOutbox } from '../../src/context/OutboxContext';
import { useKnownOptions, type CustomerOption, type TechnicianOption } from '../../src/features/agenda/form/options';
import { PickerField } from '../../src/features/agenda/form/PickerField';
import { CustomerPickerSheet, DatePickerSheet, TimePickerSheet } from '../../src/features/agenda/form/Pickers';
import { SERVICE_TYPES, enqueueService, type ServiceType } from '../../src/features/agenda/form/schedule';
import { TechnicianGrid } from '../../src/features/agenda/form/TechnicianGrid';
import { addDays, formatShortDate, startOfDay } from '../../src/features/agenda/utils';
import { useResponsive } from '../../src/hooks/useResponsive';
import { boxShadow, useTheme } from '../../src/theme';
import { Button, ConfirmDialog, Header, IconButton, LabeledField, OptionChip, ScreenFooter, Text, useToast } from '../../src/ui';

/**
 * Programar servicio (1k / 3h). Pantalla completa en teléfono; modal centrado
 * de 620 en tablet (la ruta se presenta como `transparentModal`).
 * Se manda por la bandeja de salida (`POST /servicios`): se envía al momento si hay
 * internet; si no, queda guardado en el teléfono y se envía al reconectar.
 */
export default function ServicioNuevoScreen() {
  const { colors } = useTheme();
  const { isTablet } = useResponsive();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { user } = useAuth();
  const outbox = useOutbox();
  const { customers, technicians } = useKnownOptions(user);

  const [customer, setCustomer] = useState<CustomerOption | null>(null);
  const [serviceType, setServiceType] = useState<ServiceType>('Preventivo');
  const [date, setDate] = useState(() => addDays(new Date(), 1));
  const [time, setTime] = useState('09:00');
  const [technician, setTechnician] = useState<TechnicianOption | null>(null);
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [picker, setPicker] = useState<'customer' | 'date' | 'time' | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);

  const dirty = !!customer || !!technician || !!address.trim() || !!notes.trim();
  const customerError = submitted && !customer ? 'Elige o escribe el cliente.' : null;
  const techOptions = useMemo(() => technicians, [technicians]);

  const close = () => (router.canGoBack() ? router.back() : router.navigate('/agenda'));
  const requestClose = () => (dirty && !saving ? setConfirmDiscard(true) : close());

  // Botón «Atrás» de Android: pedir confirmación si hay datos capturados.
  // (Las hojas de fecha/hora/cliente registran su propio manejador encima de éste.)
  const backState = useRef({ dirty, saving, confirmDiscard });
  backState.current = { dirty, saving, confirmDiscard };
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const s = backState.current;
      if (s.confirmDiscard) {
        setConfirmDiscard(false);
        return true;
      }
      if (s.saving) return true;
      if (s.dirty) {
        setConfirmDiscard(true);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, []);

  const save = async () => {
    setSubmitted(true);
    if (!customer) return;
    setSaving(true);
    try {
      await enqueueService({ customer, serviceType, date, time, technician, address, notes });
      outbox.refresh().catch(() => undefined);
      toast.show({ kind: 'success', title: 'Servicio programado', message: 'Se enviará al servidor; si no hay internet, queda guardado en el teléfono.' });
      close();
    } catch (e) {
      toast.show({
        kind: 'error',
        title: 'No se pudo guardar el servicio',
        message: e instanceof Error ? e.message : 'Inténtalo de nuevo.',
      });
    } finally {
      setSaving(false);
    }
  };

  const form = (
    <View style={{ gap: 20 }}>
      <LabeledField label="Cliente" error={customerError}>
        <PickerField
          icon="apartment"
          value={customer?.name}
          placeholder="Selecciona un cliente"
          invalid={!!customerError}
          accessibilityLabel="Cliente"
          onPress={() => setPicker('customer')}
        />
      </LabeledField>

      <LabeledField label="Tipo de servicio">
        <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {SERVICE_TYPES.map((t) => (
            <OptionChip key={t} label={t} selected={serviceType === t} onPress={() => setServiceType(t)} />
          ))}
        </View>
      </LabeledField>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <LabeledField label="Fecha" containerStyle={{ flex: 1.45 }}>
          <PickerField icon="calendar_today" value={formatShortDate(date)} trailingIcon={null} accessibilityLabel="Fecha" onPress={() => setPicker('date')} />
        </LabeledField>
        <LabeledField label="Hora" containerStyle={{ flex: 1 }}>
          <PickerField icon="schedule" value={time} trailingIcon={null} accessibilityLabel="Hora" onPress={() => setPicker('time')} />
        </LabeledField>
      </View>

      <LabeledField label="Técnico asignado" hint={techOptions.length <= 1 ? 'Aparecerán más técnicos cuando la agenda se sincronice.' : undefined}>
        <TechnicianGrid options={techOptions} value={technician} onChange={setTechnician} />
      </LabeledField>

      <LabeledField
        label="Dirección"
        value={address}
        onChangeText={setAddress}
        placeholder="Calle, número, colonia, ciudad"
        multiline
        inputStyle={{ minHeight: 70 }}
        style={{ minHeight: 74 }}
      />

      <LabeledField
        label="Notas"
        value={notes}
        onChangeText={setNotes}
        placeholder="Equipo, falla reportada, contacto en sitio…"
        multiline
      />

      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', padding: 12, borderRadius: 10, backgroundColor: colors.infoBg }}>
        <Text size={13} color="info" style={{ flex: 1, lineHeight: 18 }}>
          Se enviará al servidor; si no hay internet, se guarda en el teléfono y se envía al reconectar.
        </Text>
      </View>
    </View>
  );

  const footerButtons = (
    <>
      <Button title="Cancelar" variant="secondary" onPress={requestClose} disabled={saving} style={{ flex: 1 }} />
      <Button title="Programar" onPress={save} loading={saving} loadingTitle="Guardando…" style={{ flex: 1 }} />
    </>
  );

  const sheets = (
    <>
      <CustomerPickerSheet
        visible={picker === 'customer'}
        options={customers}
        value={customer}
        onChange={(c) => {
          setCustomer(c);
          if (c.address && !address.trim()) setAddress(c.address);
        }}
        onClose={() => setPicker(null)}
      />
      <DatePickerSheet visible={picker === 'date'} value={date} minDate={startOfDay(new Date())} onChange={setDate} onClose={() => setPicker(null)} />
      <TimePickerSheet visible={picker === 'time'} value={time} onChange={setTime} onClose={() => setPicker(null)} />
      <ConfirmDialog
        visible={confirmDiscard}
        title="¿Descartar servicio?"
        message="Se perderán los datos que capturaste."
        icon="delete"
        confirmLabel="Descartar"
        onCancel={() => setConfirmDiscard(false)}
        onConfirm={() => {
          setConfirmDiscard(false);
          close();
        }}
      />
    </>
  );

  if (isTablet) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.overlay }}>
        <KeyboardAvoider scrollRef={scrollRef} style={{ alignItems: 'center', justifyContent: 'center', padding: 32 }}>
          <Pressable style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} onPress={requestClose} accessibilityLabel="Cerrar" />
          <View
            accessibilityViewIsModal
            style={{
              width: '100%',
              maxWidth: 620,
              maxHeight: '100%',
              backgroundColor: colors.card,
              borderRadius: 16,
              overflow: 'hidden',
              boxShadow: boxShadow.dialog,
              marginTop: insets.top,
            }}
          >
            <View style={{ height: 60, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6, borderBottomWidth: 1, borderBottomColor: colors.line }}>
              <IconButton icon="close" accessibilityLabel="Cerrar" onPress={requestClose} />
              <Text variant="title3" accessibilityRole="header">
                Programar servicio
              </Text>
            </View>
            <ScrollView ref={scrollRef} style={{ flexShrink: 1 }} contentContainerStyle={{ padding: 20 }} keyboardShouldPersistTaps="handled">
              {form}
            </ScrollView>
            <View style={{ flexDirection: 'row', gap: 10, padding: 16, paddingHorizontal: 20, borderTopWidth: 1, borderTopColor: colors.line }}>{footerButtons}</View>
          </View>
        </KeyboardAvoider>
        {sheets}
      </View>
    );
  }

  // Teléfono: encabezado, formulario con scroll y pie fijo. El teclado sube el
  // contenido con animación ease-in-out (anotación 1); las hojas van al nivel
  // raíz para cubrir toda la pantalla.
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Header variant="compact" title="Programar servicio" alignLeft backIcon="close" onBack={requestClose} />
      <KeyboardAvoider scrollRef={scrollRef}>
        <ScrollView ref={scrollRef} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
          {form}
        </ScrollView>
        <ScreenFooter>{footerButtons}</ScreenFooter>
      </KeyboardAvoider>
      {sheets}
    </View>
  );
}
