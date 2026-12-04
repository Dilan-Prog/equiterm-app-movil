import React, { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { WebView, type WebViewMessageEvent, type WebViewProps } from 'react-native-webview';
import { getServerUrl } from '../../lib/config';
import { useTheme } from '../../theme';
import { Spinner, Text } from '../../ui';
import type { LatLng } from './api';

/**
 * Mapa con Leaflet + teselas de OpenStreetMap dentro de un WebView (sin llaves).
 * Marcador del destino, marcador «Tú» y línea recta entre ambos, centrado para
 * ver los dos. Los puntos se actualizan con `injectJavaScript` (no recarga).
 */
export interface RouteMapProps {
  dest: LatLng;
  me: LatLng | null;
  destLabel?: string;
  /** No se pudo cargar Leaflet o las teselas (sin internet). */
  onFail: () => void;
}

function buildHtml(brand: string, info: string, dark: boolean): string {
  return `<!DOCTYPE html>
<html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<style>
  html, body, #map { margin:0; padding:0; height:100%; width:100%; background:${dark ? '#1a1b1d' : '#e5e7eb'}; }
  ${dark ? '.leaflet-tile-pane { filter: invert(1) hue-rotate(180deg) brightness(0.9) contrast(0.9); }' : ''}
  .leaflet-control-attribution { font: 12px sans-serif; }
  .pin { width:34px; height:34px; border-radius:50% 50% 50% 0; background:${brand}; transform: rotate(-45deg);
         border:3px solid #fff; box-shadow:0 2px 8px rgba(0,0,0,.35); }
  .pin::after { content:''; position:absolute; width:12px; height:12px; border-radius:50%; background:#fff; left:11px; top:11px; }
  .me { width:22px; height:22px; border-radius:50%; background:${info}; border:4px solid #fff; box-shadow:0 0 0 6px ${info}44, 0 2px 6px rgba(0,0,0,.3); }
  .lbl { font: 600 13px sans-serif; background:#fff; color:#141516; padding:3px 8px; border-radius:8px; box-shadow:0 1px 4px rgba(0,0,0,.3); white-space:nowrap; }
</style>
</head><body><div id="map"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
(function(){
  function h(v){ return String(v).replace(/[&<>"']/g, function(c){ return '&#' + c.charCodeAt(0) + ';'; }); }
  function post(t){ try { window.ReactNativeWebView.postMessage(t); } catch(e){} }
  if (typeof L === 'undefined') { post('fail'); return; }
  var map = L.map('map', { zoomControl: true, attributionControl: true });
  map.attributionControl.setPrefix(false);
  var tileErrors = 0, tileOk = 0;
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '\\u00a9 OpenStreetMap' })
    .on('tileerror', function(){ tileErrors++; if (tileErrors >= 6 && tileOk === 0) post('fail'); })
    .on('tileload', function(){ tileOk++; })
    .addTo(map);
  var destIcon = L.divIcon({ className: '', html: '<div class="pin"></div>', iconSize: [34,34], iconAnchor: [17,40] });
  var meIcon = L.divIcon({ className: '', html: '<div class="me"></div>', iconSize: [22,22], iconAnchor: [11,11] });
  var dest = null, me = null, line = null;
  window.setPoints = function(d, m, label){
    if (d) {
      if (!dest) dest = L.marker([d.lat, d.lng], { icon: destIcon, title: label || 'Destino' }).addTo(map);
      else dest.setLatLng([d.lat, d.lng]);
      if (label) dest.bindTooltip('<span class="lbl">' + h(label) + '</span>', { permanent: true, direction: 'top', offset: [0,-38], className: '' });
    }
    if (m) {
      if (!me) me = L.marker([m.lat, m.lng], { icon: meIcon, title: 'Tú' }).addTo(map).bindTooltip('<span class="lbl">Tú</span>', { direction: 'bottom', offset: [0,12] });
      else me.setLatLng([m.lat, m.lng]);
    } else if (me) { map.removeLayer(me); me = null; }
    if (line) { map.removeLayer(line); line = null; }
    if (d && m) {
      line = L.polyline([[m.lat, m.lng], [d.lat, d.lng]], { color: '${brand}', weight: 5, opacity: 0.85, dashArray: '10 10' }).addTo(map);
      map.fitBounds(L.latLngBounds([[m.lat, m.lng], [d.lat, d.lng]]), { padding: [60, 60], maxZoom: 16 });
    } else if (d) {
      map.setView([d.lat, d.lng], 15);
    }
  };
  post('ready');
})();
</script></body></html>`;
}

const esc = (v: unknown) => JSON.stringify(v ?? null);

/** Solo lo que se usa del WebView (sus tipos de `ref` no cuadran con React 19.3). */
interface MapHandle {
  injectJavaScript: (script: string) => void;
}
const MapWebView = WebView as unknown as React.ComponentType<WebViewProps & { ref?: React.Ref<MapHandle> }>;

export function RouteMap({ dest, me, destLabel, onFail }: RouteMapProps) {
  const { colors, isDark } = useTheme();
  const ref = useRef<MapHandle>(null);
  const [ready, setReady] = useState(false);
  const html = useMemo(() => buildHtml(colors.brand, colors.info, isDark), [colors.brand, colors.info, isDark]);
  // Origen real (el servidor de la empresa) para que OpenStreetMap reciba un Referer válido.
  const baseUrl = useMemo(() => getServerUrl() || 'https://localhost/', []);
  const fail = useEffectEvent(() => onFail());

  // Si Leaflet no responde en 15 s (sin red, red muy lenta) → panel con la dirección.
  useEffect(() => {
    if (ready) return;
    const t = setTimeout(() => fail(), 15000);
    return () => clearTimeout(t);
  }, [ready, html]);

  useEffect(() => {
    if (!ready) return;
    ref.current?.injectJavaScript(`window.setPoints && window.setPoints(${esc(dest)}, ${esc(me)}, ${esc(destLabel ?? null)}); true;`);
  }, [ready, dest, me, destLabel]);

  const onMessage = (e: WebViewMessageEvent) => {
    const msg = e.nativeEvent.data;
    if (msg === 'ready') setReady(true);
    else if (msg === 'fail') onFail();
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.soft }}>
      <MapWebView
        key={html}
        ref={ref}
        originWhitelist={['*']}
        source={{ html, baseUrl }}
        onMessage={onMessage}
        onError={() => onFail()}
        javaScriptEnabled
        domStorageEnabled
        setSupportMultipleWindows={false}
        style={{ flex: 1, backgroundColor: 'transparent' }}
        onLoadStart={() => setReady(false)}
      />
      {!ready ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
          <Spinner size="lg" />
          <Text size={16} color="muted">
            Cargando mapa…
          </Text>
        </View>
      ) : null}
    </View>
  );
}
