import React from 'react';
import { View } from 'react-native';
import type { OutboxEntry } from '../../lib/outbox';
import { canGenerateLocalPdf } from '../pdf/localPdf';
import { fontFamily, useTheme } from '../../theme';
import { Button, DialogFrame, Icon, StatusChip, Text } from '../../ui';
import { canRetry, entryIcon, entryTitle, formatBytes, relativeWhen, uiStatus } from './format';

const OP_LABEL = { create: 'Alta', update: 'Edición', delete: 'Eliminar', action: 'Acción' } as const;

const LABEL = { pending: 'Pendiente', sending: 'Enviando', sent: 'Enviado', failed: 'Error' } as const;

function Row({ label, value }: { label: string; value?: string }) {
  if (!value) return null;
  return (
    <View style={{ flexDirection: 'row', gap: 12, paddingVertical: 4, alignSelf: 'stretch' }}>
      <Text size={14} color="muted" style={{ width: 104 }}>
        {label}
      </Text>
      <Text size={14} style={{ flex: 1, fontFamily: fontFamily.medium }}>
        {value}
      </Text>
    </View>
  );
}

/** Detalle de un elemento de la bandeja con acciones Ver PDF (reportes) / Reintentar / Eliminar. */
export function OutboxDetailDialog({
  entry,
  onClose,
  onRetry,
  onDelete,
  onViewPdf,
  pdfLoading,
  onResolveConflict,
  onEditResend,
}: {
  entry: OutboxEntry | null;
  onClose: () => void;
  onRetry: (e: OutboxEntry) => void;
  onDelete: (e: OutboxEntry) => void;
  /** «Ver PDF» provisional; solo se muestra en reportes sin enviar. */
  onViewPdf?: (e: OutboxEntry) => void;
  pdfLoading?: boolean;
  /** 409 con conflicto: abrir la comparación. */
  onResolveConflict?: (e: OutboxEntry) => void;
  /** 422 en alta/edición: abrir el formulario para corregir y reenviar. */
  onEditResend?: (e: OutboxEntry) => void;
}) {
  const { colors } = useTheme();
  if (!entry) return null;
  const st = uiStatus(entry);
  const photos = entry.files.filter((f) => f.field.startsWith('fotos') || f.field.startsWith('files[')).length;
  const m = entry.module;
  const conflict = entry.status === 'error' && !!m?.conflict;
  const editable = entry.status === 'error' && !!m && !m.conflict && entry.lastStatusCode === 422 && (m.op === 'create' || m.op === 'update');
  const fieldErrors = m?.errors ? Object.values(m.errors).flat().filter(Boolean).slice(0, 6) : [];
  const retryable = canRetry(entry) || entry.status === 'pending';
  return (
    <DialogFrame visible onRequestClose={onClose} maxWidth={420}>
      <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={entryIcon(entry)} size={26} />
      </View>
      <Text size={19} style={{ fontFamily: fontFamily.bold }} align="center" accessibilityRole="header">
        {entryTitle(entry)}
      </Text>
      <StatusChip status={st} label={LABEL[st]} />
      <View style={{ alignSelf: 'stretch', marginTop: 6 }}>
        {m ? (
          <>
            <Row label="Módulo" value={m.moduleLabel || m.module} />
            <Row label="Operación" value={m.op === 'action' ? m.actionLabel || m.action : OP_LABEL[m.op]} />
            <Row label="Registro" value={m.serverTitle || m.title} />
            {entry.status === 'pending' && entry.blockedReason ? <Row label="En espera" value={entry.blockedReason} /> : null}
          </>
        ) : (
          <Row label="Detalle" value={entry.subtitle} />
        )}
        <Row label="Guardado" value={relativeWhen(entry.createdAt)} />
        {entry.sentAt ? <Row label="Enviado" value={relativeWhen(entry.sentAt)} /> : null}
        <Row label="Fotos" value={photos ? String(photos) : undefined} />
        <Row label="Tamaño" value={formatBytes(entry.sizeBytes)} />
        <Row label="Intentos" value={entry.attempts ? String(entry.attempts) : undefined} />
        {entry.status === 'error' ? <Row label="Último error" value={entry.lastError} /> : null}
        {fieldErrors.length && entry.status === 'error'
          ? fieldErrors.map((t, i) => <Row key={i} label={i === 0 ? 'Campos' : ' '} value={`• ${t}`} />)
          : null}
        {entry.status === 'error' && entry.autoRetry && entry.nextAttemptAt ? (
          <Row label="Reintento" value={`Automático ${relativeWhen(entry.nextAttemptAt)}`} />
        ) : null}
      </View>
      {onViewPdf && canGenerateLocalPdf(entry) && entry.status !== 'sending' ? (
        <Button
          title="Ver PDF provisional"
          icon="picture_as_pdf"
          variant="secondary"
          loading={pdfLoading}
          loadingTitle="Generando PDF…"
          onPress={() => onViewPdf(entry)}
          style={{ alignSelf: 'stretch', marginTop: 8 }}
        />
      ) : null}
      {conflict && onResolveConflict ? (
        <Button title="Ver conflicto y decidir" icon="sync_problem" variant="dark" onPress={() => onResolveConflict(entry)} style={{ alignSelf: 'stretch', marginTop: 8 }} />
      ) : null}
      {editable && onEditResend ? (
        <Button title="Editar y reenviar" icon="edit" variant="dark" onPress={() => onEditResend(entry)} style={{ alignSelf: 'stretch', marginTop: 8 }} />
      ) : null}
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 8, alignSelf: 'stretch' }}>
        {entry.status !== 'sending' ? (
          <Button
            title={entry.status === 'sent' ? 'Quitar' : 'Eliminar'}
            icon="delete"
            variant="dangerSoft"
            onPress={() => onDelete(entry)}
            style={{ flex: 1 }}
          />
        ) : null}
        {retryable ? (
          <Button title={entry.status === 'error' ? 'Reintentar' : 'Enviar'} icon="refresh" variant="dark" onPress={() => onRetry(entry)} style={{ flex: 1 }} />
        ) : (
          <Button title="Cerrar" variant="secondary" onPress={onClose} style={{ flex: 1 }} />
        )}
      </View>
    </DialogFrame>
  );
}
