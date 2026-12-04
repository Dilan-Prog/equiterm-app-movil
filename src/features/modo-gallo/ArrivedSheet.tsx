import React from 'react';
import { ScrollView, View } from 'react-native';
import { useTheme } from '../../theme';
import { Button, Icon, Sheet, Text } from '../../ui';
import { entregaTitle, type Entrega } from './api';
import { ItemsList } from './ItemsList';

/** «¡Llegaste a tu destino!»: cliente, dirección y lo que hay que dejar. */
export function ArrivedSheet({ entrega, onClose, onReport }: { entrega: Entrega | null; onClose: () => void; onReport: () => void }) {
  const { colors, s } = useTheme();
  if (!entrega) return null;
  const items = entrega.items ?? [];
  return (
    <Sheet
      visible
      title="¡Llegaste a tu destino!"
      subtitle={entrega.number ?? undefined}
      onClose={onClose}
      maxHeight={0.94}
      tabletMaxWidth={720}
      footer={
        <>
          <Button title="Todavía no" variant="secondary" size="lg" onPress={onClose} style={{ flex: 1 }} />
          <Button title="Hacer reporte" icon="photo_camera" size="lg" onPress={onReport} style={{ flex: 2 }} />
        </>
      }
    >
      <ScrollView contentContainerStyle={{ padding: s(20), paddingTop: s(8), gap: s(16) }}>
        <View style={{ flexDirection: 'row', gap: s(14), alignItems: 'center' }}>
          <View style={{ width: s(64), height: s(64), borderRadius: s(32), backgroundColor: colors.okBg, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="where_to_vote" size={38} color="ok" />
          </View>
          <View style={{ flex: 1, gap: s(4) }}>
            <Text size={22} weight="bold">
              {entregaTitle(entrega)}
            </Text>
            {entrega.address ? (
              <Text size={16} color="ink2">
                {entrega.address}
              </Text>
            ) : null}
          </View>
        </View>
        <Text size={18} weight="bold" accessibilityRole="header">
          Lo que hay que dejar aquí
        </Text>
        <ItemsList items={items} large />
      </ScrollView>
    </Sheet>
  );
}
