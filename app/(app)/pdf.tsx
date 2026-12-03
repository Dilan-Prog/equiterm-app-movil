import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Platform, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { previewPdfWithSystemViewer, sharePdf } from '../../src/features/pdf/storage';
import { useTheme } from '../../src/theme';
import { Button, EmptyState, Header, Icon, IconButton, Spinner, Text, useToast } from '../../src/ui';

/**
 * Visor de PDF. Solo abre archivos locales (`file://`), así que funciona sin
 * conexión. El botón de compartir abre la hoja del sistema para guardarlo en
 * Archivos, enviarlo o imprimirlo.
 *
 * - iOS: muestra el PDF dentro de un WebView.
 * - Android: el WebView de Android NO muestra PDFs (se quedaba cargando), así
 *   que «Ver PDF» abre directo el visor de PDF del sistema (`openPdfViewer` en
 *   src/features/pdf/storage.ts). Esta pantalla solo aparece en Android si no
 *   hay app para PDF (`noviewer`) o por enlace directo: ofrece abrirlo con el
 *   visor del sistema o «Compartir» para abrirlo con otra app / guardarlo.
 */
export default function PdfViewerScreen() {
  const { uri, title, subtitle, provisional, noviewer } = useLocalSearchParams<{
    uri?: string;
    title?: string;
    subtitle?: string;
    provisional?: string;
    noviewer?: string;
  }>();
  const { colors } = useTheme();
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [noViewer, setNoViewer] = useState(!!noviewer);
  const [opening, setOpening] = useState(false);
  const back = () => (router.canGoBack() ? router.back() : router.navigate('/reportes'));
  const fileUri = typeof uri === 'string' && uri.startsWith('file://') ? uri : '';
  const name = (typeof title === 'string' && title) || 'Reporte de servicio';
  const isAndroid = Platform.OS === 'android';

  const share = async () => {
    if (!fileUri) return;
    try {
      const ok = await sharePdf(fileUri, name);
      if (!ok) toast.show({ kind: 'error', title: 'No se puede compartir en este dispositivo' });
    } catch (e) {
      toast.show({ kind: 'error', title: 'No se pudo compartir el PDF', message: e instanceof Error ? e.message : undefined });
    }
  };

  const openExternal = async () => {
    if (!fileUri || opening) return;
    setOpening(true);
    try {
      await previewPdfWithSystemViewer(fileUri, name);
      setNoViewer(false);
    } catch {
      setNoViewer(true);
    } finally {
      setOpening(false);
    }
  };

  let body: React.ReactNode;
  if (!fileUri || failed) {
    body = <EmptyState icon="picture_as_pdf" title="No se pudo abrir el PDF" text="Vuelve a generarlo desde el reporte." />;
  } else if (isAndroid) {
    body = (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 }}>
        <EmptyState
          fill={false}
          icon="picture_as_pdf"
          title={noViewer ? 'No hay una app para ver PDF' : 'Abrir el PDF'}
          text={
            noViewer
              ? 'Este teléfono no tiene un visor de PDF. Usa «Compartir» para abrirlo con otra app, enviarlo o guardarlo en Archivos.'
              : 'El PDF se abre con el visor de PDF del teléfono.'
          }
        />
        <View style={{ width: '100%', maxWidth: 360, gap: 10 }}>
          <Button
            title={noViewer ? 'Intentar abrir de nuevo' : 'Abrir PDF'}
            icon="open_in_new"
            variant={noViewer ? 'secondary' : 'primary'}
            loading={opening}
            onPress={openExternal}
          />
          <Button title="Compartir o guardar" icon="ios_share" variant={noViewer ? 'primary' : 'secondary'} onPress={share} />
        </View>
      </View>
    );
  } else {
    body = (
      <View style={{ flex: 1 }}>
        <WebView
          source={{ uri: fileUri }}
          originWhitelist={['file://*']}
          allowFileAccess
          allowingReadAccessToURL={fileUri}
          onLoadEnd={() => setLoading(false)}
          onError={() => setFailed(true)}
          style={{ flex: 1, backgroundColor: colors.bg }}
        />
        {loading ? (
          <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
            <Spinner />
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Header
        variant="compact"
        title={name}
        subtitle={typeof subtitle === 'string' && subtitle ? subtitle : undefined}
        onBack={back}
        right={fileUri ? <IconButton icon="ios_share" accessibilityLabel="Compartir o guardar PDF" onPress={share} /> : undefined}
      />
      {provisional ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            paddingHorizontal: 16,
            paddingVertical: 10,
            backgroundColor: colors.brandSoft,
          }}
        >
          <Icon name="schedule" size={18} color="brandInk" />
          <Text size={13} color="brandInk" style={{ flex: 1 }}>
            PDF provisional generado en el teléfono. El folio oficial se asigna al enviar el reporte.
          </Text>
        </View>
      ) : null}
      {body}
    </View>
  );
}
