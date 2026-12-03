import { Directory, File, Paths } from 'expo-file-system';
import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

/**
 * PDFs guardados en el teléfono para verlos sin conexión.
 *
 * - `report-<id>.pdf`: PDF oficial del servidor (se descarga al abrir el
 *   detalle con internet). Ver `officialPdf.ts`.
 * - `local-<outboxId>.pdf`: PDF provisional generado en el teléfono para un
 *   reporte que aún no se envía («Pendiente de folio»). Ver `localPdf.ts`.
 *
 * Viven en Documents (no en caché) para que iOS no los borre.
 */
export function pdfDir(): Directory {
  const dir = new Directory(Paths.document, 'pdfs');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

export function officialPdfFile(reportId: number | string): File {
  return new File(pdfDir(), `report-${String(reportId).replace(/[^0-9a-zA-Z_-]/g, '')}.pdf`);
}

export function localPdfFile(outboxId: string): File {
  return new File(pdfDir(), `local-${outboxId.replace(/[^0-9a-zA-Z_-]/g, '')}.pdf`);
}

/** Devuelve el archivo si existe y no está vacío. */
export function existingPdf(file: File): File | null {
  try {
    return file.exists && (file.size ?? 0) > 0 ? file : null;
  } catch {
    return null;
  }
}

export function deletePdf(file: File): void {
  try {
    if (file.exists) file.delete();
  } catch {
    // ignorar
  }
}

/**
 * Abre la hoja de compartir de iOS/Android con el PDF: desde ahí se puede
 * «Guardar en Archivos», mandar por WhatsApp/correo o imprimir. Funciona sin
 * conexión porque el archivo ya está en el teléfono.
 */
export async function sharePdf(uri: string, title?: string, fileName?: string): Promise<boolean> {
  if (!(await Sharing.isAvailableAsync())) return false;
  const shared = fileName ? await namedCopy(uri, fileName) : uri;
  await Sharing.shareAsync(shared, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: title ?? 'Compartir PDF' });
  return true;
}

/**
 * Copia el PDF a la caché con un nombre legible (p. ej. `RPT-2026-0131.pdf`)
 * para que quien lo recibe vea el folio y no `report-131.pdf`. El archivo
 * guardado conserva su nombre interno. Si la copia falla, se usa el original.
 */
async function namedCopy(uri: string, fileName: string): Promise<string> {
  const safe = fileName.replace(/.pdf$/i, '').replace(/[^0-9A-Za-zÁÉÍÓÚÜÑáéíóúüñ _.-]/g, '').trim();
  if (!safe) return uri;
  try {
    const dir = new Directory(Paths.cache, 'compartir');
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
    const dest = new File(dir, `${safe}.pdf`);
    if (dest.exists) dest.delete();
    await new File(uri).copy(dest, { overwrite: true });
    return dest.uri;
  } catch {
    return uri;
  }
}

export interface PdfViewerParams {
  uri: string;
  title: string;
  subtitle?: string;
  provisional?: boolean;
}

/**
 * Abre un PDF local en el visor de PDF del sistema.
 *
 * Solo Android: el WebView de Android no sabe mostrar PDFs, así que se usa
 * `File.preview()` de expo-file-system (intent `ACTION_VIEW` con una URI
 * `content://` de su FileProvider y permiso de lectura temporal). Lanza un
 * error si no hay ninguna app instalada que abra PDFs.
 */
export async function previewPdfWithSystemViewer(uri: string, title?: string): Promise<void> {
  const file = new File(uri);
  await file.preview({ mimeType: 'application/pdf', title });
}

function pushPdfScreen(params: PdfViewerParams, extra?: Record<string, string>) {
  router.push({
    pathname: '/pdf',
    params: {
      uri: params.uri,
      title: params.title,
      subtitle: params.subtitle ?? '',
      provisional: params.provisional ? '1' : '',
      ...extra,
    },
  });
}

/**
 * «Ver PDF» de un PDF local.
 * - iOS: visor de la app (`app/(app)/pdf.tsx`, WebView) con el aviso de
 *   «PDF provisional» si aplica.
 * - Android: abre directo el visor de PDF del sistema (el PDF provisional ya
 *   lleva impresa la marca «PROVISIONAL / PENDIENTE DE FOLIO»). Si no hay app
 *   para PDF, abre `app/(app)/pdf.tsx` con la alternativa de «Compartir».
 */
export function openPdfViewer(params: PdfViewerParams): void {
  if (Platform.OS !== 'android') {
    pushPdfScreen(params);
    return;
  }
  previewPdfWithSystemViewer(params.uri, params.title).catch(() => pushPdfScreen(params, { noviewer: '1' }));
}
