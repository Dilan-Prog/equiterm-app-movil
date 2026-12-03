import { router, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { View } from 'react-native';
import { ModuleRecordDetail } from '../../../../src/features/modulos/ModuleRecordDetail';
import { useTheme } from '../../../../src/theme';
import { EmptyState, Header } from '../../../../src/ui';

/** Detalle de un registro de «Más módulos» (teléfono). En tablet vive en el panel derecho de la lista. */
export default function ModuloRegistroScreen() {
  const { key, id, title, label } = useLocalSearchParams<{ key: string; id: string; title?: string; label?: string }>();
  const { colors } = useTheme();
  const back = () =>
    router.canGoBack() ? router.back() : router.navigate({ pathname: '/modulos/[key]', params: { key: String(key ?? '') } });

  if (!key || !id) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <Header variant="compact" title="Registro" onBack={() => router.navigate('/modulos')} />
        <EmptyState icon="apps" title="Registro no encontrado" />
      </View>
    );
  }
  return (
    <ModuleRecordDetail
      moduleKey={String(key)}
      id={String(id)}
      initialTitle={title ? String(title) : undefined}
      moduleLabel={label ? String(label) : undefined}
      variant="screen"
      onBack={back}
    />
  );
}
