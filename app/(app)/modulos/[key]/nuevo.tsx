import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { ModuleFormScreen } from '../../../../src/features/formularios/ModuleFormScreen';

/** Alta genérica de un registro de «Más módulos». `outbox` = reenviar un alta de la Bandeja con error. */
export default function ModuloNuevoScreen() {
  const { key, label, outbox } = useLocalSearchParams<{ key: string; label?: string; outbox?: string }>();
  return (
    <ModuleFormScreen
      module={String(key ?? '')}
      mode="create"
      moduleLabel={label ? String(label) : undefined}
      outboxId={outbox ? String(outbox) : undefined}
    />
  );
}
