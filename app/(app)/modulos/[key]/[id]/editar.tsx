import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { ModuleFormScreen } from '../../../../../src/features/formularios/ModuleFormScreen';

/** Edición genérica de un registro de «Más módulos». `outbox` = reenviar una edición de la Bandeja con error. */
export default function ModuloEditarScreen() {
  const { key, id, label, outbox } = useLocalSearchParams<{ key: string; id: string; label?: string; outbox?: string }>();
  return (
    <ModuleFormScreen
      module={String(key ?? '')}
      mode="update"
      recordId={String(id ?? '')}
      moduleLabel={label ? String(label) : undefined}
      outboxId={outbox ? String(outbox) : undefined}
    />
  );
}
