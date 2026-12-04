import React from 'react';
import { View } from 'react-native';
import { useTheme } from '../../theme';
import { Icon, Text } from '../../ui';
import { formatQuantity, itemName, type EntregaItem } from './api';

/** Materiales a dejar: nombre, cantidad + unidad (grande) y pedido. */
export function ItemsList({ items, large = false }: { items: EntregaItem[]; large?: boolean }) {
  const { colors, s } = useTheme();
  if (!items.length) {
    return (
      <Text size={16} color="muted">
        Esta entrega no tiene materiales registrados.
      </Text>
    );
  }
  return (
    <View style={{ borderWidth: 1, borderColor: colors.line, borderRadius: s(14), overflow: 'hidden', backgroundColor: colors.card }}>
      {items.map((it, i) => {
        const qty = formatQuantity(it.quantity);
        const desc = it.product_name && it.description && it.description.trim() !== it.product_name.trim() ? it.description.trim() : null;
        return (
          <View
            key={String(it.id ?? i)}
            accessible
            accessibilityLabel={[itemName(it), desc, qty ? `${qty} ${it.unit ?? ''}`.trim() : null, it.sales_order_number ? `pedido ${it.sales_order_number}` : null]
              .filter(Boolean)
              .join(', ')}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: s(12),
              padding: s(large ? 16 : 12),
              borderTopWidth: i ? 1 : 0,
              borderTopColor: colors.line,
            }}
          >
            <View style={{ width: s(40), height: s(40), borderRadius: s(20), backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="inventory_2" size={22} color="brandInk" />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: s(2) }}>
              <Text size={large ? 18 : 16} weight="semibold">
                {itemName(it)}
              </Text>
              {desc ? (
                <Text size={14} color="ink2">
                  {desc}
                </Text>
              ) : null}
              {it.sales_order_number ? (
                <Text size={13} color="muted">
                  Pedido {it.sales_order_number}
                </Text>
              ) : null}
            </View>
            {qty ? (
              <View style={{ alignItems: 'flex-end' }}>
                <Text size={large ? 26 : 22} weight="bold" tabular>
                  {qty}
                </Text>
                {it.unit ? (
                  <Text size={14} color="muted">
                    {it.unit}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
