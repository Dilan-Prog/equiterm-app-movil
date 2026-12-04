import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, BackHandler, Image, Linking, View, useWindowDimensions } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { useResponsive } from '../../hooks/useResponsive';
import { preparePhoto } from '../../lib/photos';
import { useTheme } from '../../theme';
import {
  Button,
  ConfirmDialog,
  Header,
  Icon,
  IconButton,
  LabeledField,
  Screen,
  ScreenFooter,
  SignaturePad,
  StepIndicator,
  Text,
  useToast,
  type SignatureResult,
} from '../../ui';
import { Notice } from '../formularios/ModuleFormScreen';
import type { LocalFileValue } from '../formularios/schema';
import { MAX_PHOTOS, type DeliverInput } from './actions';
import { entregaTitle, type Entrega } from './api';
import { ItemsList } from './ItemsList';

const STEPS = ['Fotos', 'Entregar', 'Firma'];
type Step = 0 | 1 | 2;

export interface DeliveryReportProps {
  entrega: Entrega;
  /** Encola la acción; devuelve un mensaje de error (se queda en el reporte) o null si terminó. */
  onSubmit: (input: DeliverInput) => Promise<string | null>;
  /** Descartar (ya confirmado). */
  onDiscard: () => void;
}

/**
 * Reporte de entrega a pantalla completa:
 * 1) fotos de lo entregado (1–10) · 2) «Pásale el dispositivo a quien recibe» ·
 * 3) quien recibe revisa, escribe su nombre y firma.
 */
export function DeliveryReport({ entrega, onSubmit, onDiscard }: DeliveryReportProps) {
  const { s } = useTheme();
  const [step, setStep] = useState<Step>(0);
  const [photos, setPhotos] = useState<LocalFileValue[]>([]);
  const [name, setName] = useState('');
  const [signature, setSignature] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);

  const requestDiscard = () => {
    if (busy) return;
    setConfirmDiscard(true);
  };
  const back = () => {
    if (busy) return;
    if (step > 0) setStep((step - 1) as Step);
    else requestDiscard();
  };

  // «Atrás» de Android: paso anterior; en el primero pide confirmar antes de descartar.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (confirmDiscard) setConfirmDiscard(false);
      else back();
      return true;
    });
    return () => sub.remove();
  });

  const finish = async () => {
    if (busy) return;
    if (!photos.length) {
      setStep(0);
      return;
    }
    if (!name.trim() || !signature) return;
    setBusy(true);
    setBanner(null);
    try {
      const err = await onSubmit({ photos, signature, signedBy: name });
      if (err) setBanner(err);
    } finally {
      setBusy(false);
    }
  };

  const title = 'Reporte de entrega';
  const subtitle = `Paso ${step + 1} de 3 · ${entregaTitle(entrega)}`;

  let body: React.ReactNode;
  let footer: React.ReactNode;
  if (step === 0) {
    body = <PhotosStep photos={photos} onChange={setPhotos} />;
    footer = (
      <ScreenFooter>
        <Button title="Cancelar" variant="secondary" size="lg" onPress={requestDiscard} style={{ flex: 1 }} />
        <Button
          title={photos.length ? 'Siguiente' : 'Toma al menos 1 foto'}
          iconRight={photos.length ? 'arrow_forward' : undefined}
          size="lg"
          disabled={!photos.length}
          onPress={() => setStep(1)}
          style={{ flex: 2 }}
        />
      </ScreenFooter>
    );
  } else if (step === 1) {
    body = <HandoffStep />;
    footer = (
      <ScreenFooter>
        <Button title="Atrás" icon="arrow_back" variant="secondary" size="lg" onPress={back} style={{ flex: 1 }} />
        <Button title="Listo, ya lo tiene" icon="check" size="lg" onPress={() => setStep(2)} style={{ flex: 2 }} />
      </ScreenFooter>
    );
  } else {
    body = (
      <SignStep
        entrega={entrega}
        photos={photos}
        name={name}
        onName={setName}
        signature={signature}
        onSignature={setSignature}
        onScrollLock={setLocked}
        banner={banner}
        disabled={busy}
      />
    );
    const missing = !name.trim() ? 'Escribe tu nombre' : !signature ? 'Firma y toca «Aceptar»' : null;
    footer = (
      <ScreenFooter>
        <Button title="Atrás" icon="arrow_back" variant="secondary" size="lg" onPress={back} disabled={busy} style={{ flex: 1 }} />
        <Button
          title={missing ?? 'Firmar y terminar'}
          icon={missing ? undefined : 'draw'}
          size="lg"
          disabled={!!missing}
          loading={busy}
          loadingTitle="Guardando…"
          onPress={() => void finish()}
          style={{ flex: 2 }}
        />
      </ScreenFooter>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <Screen
        header={
          <Header variant="compact" title={title} subtitle={subtitle} backIcon="close" onBack={requestDiscard}>
            <StepIndicator steps={STEPS} current={step} style={{ paddingHorizontal: s(16), paddingBottom: s(12) }} />
          </Header>
        }
        footer={footer}
        maxWidth={900}
        scrollProps={{ scrollEnabled: !locked, keyboardShouldPersistTaps: 'handled' }}
      >
        {body}
      </Screen>
      <ConfirmDialog
        visible={confirmDiscard}
        icon="delete"
        danger
        title="¿Descartar el reporte?"
        message="Se perderán las fotos y la firma capturadas. La entrega seguirá pendiente."
        confirmLabel="Descartar"
        cancelLabel="Seguir con el reporte"
        onCancel={() => setConfirmDiscard(false)}
        onConfirm={() => {
          setConfirmDiscard(false);
          onDiscard();
        }}
      />
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Paso 1: fotos                                                        */
/* ------------------------------------------------------------------ */

function deniedAlert(what: string) {
  Alert.alert('Permiso necesario', `Activa el acceso a ${what} en Ajustes para tomar las fotos de la entrega.`, [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Abrir Ajustes', onPress: () => void Linking.openSettings() },
  ]);
}

function PhotosStep({ photos, onChange }: { photos: LocalFileValue[]; onChange: React.Dispatch<React.SetStateAction<LocalFileValue[]>> }) {
  const { colors, s } = useTheme();
  const { isTablet } = useResponsive();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const remaining = Math.max(0, MAX_PHOTOS - photos.length);

  const add = async (assets: ImagePicker.ImagePickerAsset[]) => {
    const out: LocalFileValue[] = [];
    for (const a of assets.slice(0, remaining)) {
      // Misma compresión que los formularios (1800 px, JPEG 0.7).
      const p = await preparePhoto(a.uri, a.width, a.height);
      out.push({ local: true, uri: p.uri, name: `entrega-${Date.now()}-${out.length + 1}.jpg`, type: 'image/jpeg', width: p.width, height: p.height });
    }
    if (out.length) onChange((prev) => [...prev, ...out].slice(0, MAX_PHOTOS));
  };

  const pick = async (source: 'camera' | 'gallery') => {
    if (busy || remaining <= 0) return;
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
          allowsMultipleSelection: true,
          selectionLimit: remaining,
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

  const thumb = s(isTablet ? 160 : 104);

  return (
    <View style={{ gap: s(18) }}>
      <View style={{ gap: s(6) }}>
        <Text size={26} weight="bold" accessibilityRole="header">
          Toma la foto de lo que entregaste
        </Text>
        <Text size={16} color="ink2">
          Que se vean bien los materiales. Mínimo 1 foto, hasta {MAX_PHOTOS}.
        </Text>
      </View>

      {remaining > 0 ? (
        <Button
          title={photos.length ? 'Tomar otra foto' : 'Tomar foto'}
          icon="add_a_photo"
          size="lg"
          variant={photos.length ? 'secondary' : 'dark'}
          loading={busy}
          onPress={() => void pick('camera')}
          style={{ minHeight: s(photos.length ? 56 : 120) }}
        />
      ) : (
        <Notice icon="info" tone="info" text={`Ya tienes ${MAX_PHOTOS} fotos (el máximo).`} />
      )}

      {photos.length ? (
        <View style={{ gap: s(8) }}>
          <Text size={15} weight="semibold" color="muted">
            {photos.length} de {MAX_PHOTOS} fotos
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: s(10) }}>
            {photos.map((p, i) => (
              <View key={p.uri} style={{ width: thumb, height: thumb, borderRadius: s(12), overflow: 'hidden', backgroundColor: colors.soft }}>
                <Image source={{ uri: p.uri }} style={{ width: '100%', height: '100%' }} accessibilityLabel={`Foto ${i + 1}`} />
                <View style={{ position: 'absolute', top: s(4), right: s(4) }}>
                  <IconButton
                    icon="close"
                    variant="soft"
                    iconSize={20}
                    accessibilityLabel={`Quitar foto ${i + 1}`}
                    onPress={() => onChange((prev) => prev.filter((_, j) => j !== i))}
                  />
                </View>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {remaining > 0 ? (
        <Button title="Elegir de la galería" icon="photo_library" variant="ghostMuted" size="md" disabled={busy} onPress={() => void pick('gallery')} />
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Paso 2: pasar el dispositivo                                         */
/* ------------------------------------------------------------------ */

function HandoffStep() {
  const { colors, s } = useTheme();
  return (
    <View style={{ alignItems: 'center', justifyContent: 'center', gap: s(20), paddingVertical: s(32), minHeight: s(380) }}>
      <View
        style={{
          width: s(160),
          height: s(160),
          borderRadius: s(80),
          backgroundColor: colors.brandSoft,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="send_to_mobile" size={88} color="brand" />
      </View>
      <Text size={30} weight="bold" align="center" accessibilityRole="header">
        Pásale el dispositivo a quien recibe
      </Text>
      <Text size={19} color="ink2" align="center" style={{ maxWidth: 620 }}>
        Entrégale el dispositivo a la persona que recibe para que revise lo entregado y firme.
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: s(8) }}>
        <Icon name="handshake" size={26} color="muted" />
        <Text size={15} color="muted">
          Cuando lo tenga, toca «Listo, ya lo tiene».
        </Text>
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Paso 3: quien recibe revisa y firma                                  */
/* ------------------------------------------------------------------ */

function SignStep({
  entrega,
  photos,
  name,
  onName,
  signature,
  onSignature,
  onScrollLock,
  banner,
  disabled,
}: {
  entrega: Entrega;
  photos: LocalFileValue[];
  name: string;
  onName: (v: string) => void;
  signature: string | null;
  onSignature: (v: string | null) => void;
  onScrollLock: (v: boolean) => void;
  banner: string | null;
  disabled: boolean;
}) {
  const { colors, s } = useTheme();
  const { isTablet, isLandscape } = useResponsive();
  const svgRef = useRef<Svg>(null);
  const [capture, setCapture] = useState<SignatureResult | null>(null);

  // Trazo → PNG con fondo blanco (igual que el campo `signature` de los formularios).
  useEffect(() => {
    if (!capture) return;
    const t = setTimeout(() => {
      try {
        svgRef.current?.toDataURL(
          (b64: string) => {
            onSignature(`data:image/png;base64,${b64}`);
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

  const items = entrega.items ?? [];
  // Horizontal (tablet): dos columnas para que nombre y firma quepan sin desplazar; así quien
  // recibe no «dibuja» sin querer al intentar hacer scroll sobre el recuadro de firma.
  const wide = isTablet && isLandscape;
  // Alto del recuadro en horizontal: lo que sobra tras encabezado, pasos, nombre, botones del
  // recuadro y pie (~360 dp), para que «Limpiar»/«Aceptar» queden a la vista sin desplazar.
  const { height: winH } = useWindowDimensions();
  const padWide = Math.max(130, Math.min(260, Math.round(winH - 360)));

  const resumen = (
    <View style={{ gap: s(14), flex: wide ? 2 : undefined }}>
      <View style={{ gap: s(4) }}>
        <Text size={wide ? 22 : 26} weight="bold" accessibilityRole="header">
          Revisa lo que recibes
        </Text>
        <Text size={wide ? 14 : 16} color="ink2">
          {[entregaTitle(entrega), entrega.address].filter(Boolean).join(' · ')}
        </Text>
      </View>
      <View style={{ flexDirection: isTablet && !wide ? 'row' : 'column', gap: s(14) }}>
        <View style={{ flex: isTablet && !wide ? 3 : undefined }}>
          <ItemsList items={items} large={isTablet} />
        </View>
        {photos[0] ? (
          <View style={{ flex: isTablet && !wide ? 2 : undefined, gap: s(6), flexDirection: wide ? 'row' : 'column', alignItems: wide ? 'center' : undefined }}>
            <Image
              source={{ uri: photos[0].uri }}
              style={wide ? { width: s(150), height: s(112), borderRadius: s(12), backgroundColor: colors.soft } : { width: '100%', aspectRatio: 4 / 3, borderRadius: s(12), backgroundColor: colors.soft }}
              resizeMode="cover"
              accessibilityLabel="Foto de lo entregado"
            />
            {photos.length > 1 ? (
              <Text size={14} color="muted">
                y {photos.length - 1} foto{photos.length - 1 === 1 ? '' : 's'} más
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  );

  const firma = (
    <View style={{ gap: s(wide ? 12 : 18), flex: wide ? 3 : undefined }}>
      {banner ? <Notice icon="error" tone="err" text={banner} /> : null}
      <LabeledField
        label="Tu nombre (quien recibe)"
        value={name}
        onChangeText={onName}
        placeholder="Nombre y apellido"
        autoCapitalize="words"
        autoComplete="name"
        returnKeyType="done"
        disabled={disabled}
      />
      <View style={{ gap: s(8) }}>
        <Text size={16} weight="semibold">
          Tu firma
        </Text>
        {signature ? (
          <View style={{ gap: s(8) }}>
            <View style={{ borderWidth: 2, borderColor: colors.ok, borderRadius: s(12), backgroundColor: '#ffffff', overflow: 'hidden' }}>
              <Image source={{ uri: signature }} style={{ width: '100%', height: s(wide ? 150 : 180) }} resizeMode="contain" accessibilityLabel="Firma capturada" />
            </View>
            <Button title="Volver a firmar" icon="refresh" variant="secondary" size="md" block={false} disabled={disabled} onPress={() => onSignature(null)} />
          </View>
        ) : (
          <SignaturePad onAccept={(r) => setCapture(r)} onDrawingChange={onScrollLock} height={wide ? padWide : isTablet ? 320 : 240} placeholder="Firme aquí con el dedo" />
        )}
      </View>
    </View>
  );

  return (
    <View style={{ gap: s(18), flexDirection: wide ? 'row' : 'column' }}>
      {resumen}
      {firma}
      {capture ? (
        <View style={{ position: 'absolute', opacity: 0, left: 0, top: 0 }} pointerEvents="none">
          <Svg ref={svgRef} width={capture.width} height={capture.height} viewBox={`0 0 ${capture.width} ${capture.height}`}>
            <Rect x={0} y={0} width={capture.width} height={capture.height} fill="#ffffff" />
            <Path d={capture.path} stroke="#111111" strokeWidth={2.6} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
        </View>
      ) : null}
    </View>
  );
}
