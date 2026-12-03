import React from 'react';
import { Pressable, View } from 'react-native';
import {
  UI_SCALE_DEFAULT,
  UI_SCALE_MAX,
  UI_SCALE_MIN,
  UI_SCALE_PRESETS,
  UI_SCALE_STEP,
  clampScale,
  fontFamily,
  formatScale,
  useTheme,
  type ThemeMode,
} from '../../theme';
import { Icon, IconButton, SegmentedControl, Text, type IconName } from '../../ui';

/**
 * Botón de un toque sol/luna (anotación 3): cambia entre claro y oscuro al
 * instante y lo guarda en el dispositivo. Para encabezados (Inicio, Perfil).
 */
export function ThemeToggleButton() {
  const { isDark, toggleScheme, s } = useTheme();
  return (
    <IconButton
      icon={isDark ? 'light_mode' : 'dark_mode'}
      iconSize={s(24)}
      accessibilityLabel={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
      onPress={toggleScheme}
    />
  );
}

/** Selector Sistema / Claro / Oscuro. */
export function ThemeModeSelector() {
  const { mode, setMode } = useTheme();
  return (
    <SegmentedControl<ThemeMode>
      value={mode}
      onChange={setMode}
      options={[
        { value: 'system', label: 'Sistema', icon: 'brightness_auto' },
        { value: 'light', label: 'Claro', icon: 'light_mode' },
        { value: 'dark', label: 'Oscuro', icon: 'dark_mode' },
      ]}
    />
  );
}

/** Botón cuadrado − / + escalado con el tamaño de la app (área táctil mínima 40). */
function StepButton({ icon, label, onPress, disabled }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean }) {
  const { colors, touch, s, radius } = useTheme();
  const dim = touch(48);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      hitSlop={dim < 48 ? (48 - dim) / 2 : undefined}
      style={({ pressed }) => ({
        width: dim,
        height: dim,
        borderRadius: radius.field,
        borderWidth: 1,
        borderColor: pressed ? colors.linePressed : colors.line,
        backgroundColor: pressed ? colors.soft : colors.card,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.4 : 1,
      })}
    >
      <Icon name={icon} size={s(22)} color="ink" />
    </Pressable>
  );
}

/** Chip de valor rápido (75 %, 100 %…). */
function PresetChip({ value, selected, onPress }: { value: number; selected: boolean; onPress: () => void }) {
  const { colors, touch, s, fs } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`Tamaño ${formatScale(value)}`}
      style={({ pressed }) => ({
        minHeight: touch(40),
        paddingHorizontal: s(14),
        borderRadius: 999,
        borderWidth: 1,
        borderColor: selected ? colors.brand : colors.line,
        backgroundColor: selected ? colors.brandSoft : pressed ? colors.soft : colors.card,
        alignItems: 'center',
        justifyContent: 'center',
      })}
    >
      <Text size={fs(14)} style={{ fontFamily: fontFamily.semibold, color: selected ? colors.brandInk : colors.ink2 }} tabular>
        {formatScale(value)}
      </Text>
    </Pressable>
  );
}

/** Muestra en vivo cómo se ven título, texto, renglón y botón con el tamaño elegido. */
function ScalePreview() {
  const { colors, s, typography, size, radius, space } = useTheme();
  return (
    <View
      accessibilityLabel="Vista previa del tamaño"
      style={{ borderWidth: 1, borderColor: colors.line, borderRadius: radius.card, backgroundColor: colors.bg, padding: space[4], gap: space[3] }}
    >
      <Text variant="legend" color="muted" style={typography.legend}>
        VISTA PREVIA
      </Text>
      <Text style={typography.title2}>Reporte de servicio</Text>
      <Text color="ink2" style={typography.bodySm}>
        Mantenimiento preventivo · Hoy, 10:30
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: s(52) }}>
        <View style={{ width: s(40), height: s(40), borderRadius: s(10), backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="description" size={s(22)} color="brandInk" />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={typography.bodyStrong}>Cliente de ejemplo</Text>
          <Text color="muted" style={typography.caption}>
            Folio R-0001
          </Text>
        </View>
        <Icon name="chevron_right" size={s(20)} color="muted" />
      </View>
      <View
        style={{
          height: size.button,
          borderRadius: radius.field,
          backgroundColor: colors.brand,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: space[2],
        }}
      >
        <Icon name="check" size={s(20)} color="onBrand" />
        <Text color="onBrand" style={typography.bodyStrong}>
          Botón de ejemplo
        </Text>
      </View>
    </View>
  );
}

/**
 * «Tamaño de la app» (anotación 2): 50–180 % en pasos de 5 %, valores rápidos,
 * vista previa en vivo y «Restablecer 100 %». Se aplica y guarda al instante.
 */
export function UiScaleControl() {
  const { scale, setScale, s, space, fs, touch } = useTheme();
  const atMin = scale <= UI_SCALE_MIN + 1e-6;
  const atMax = scale >= UI_SCALE_MAX - 1e-6;
  const isDefault = Math.abs(scale - UI_SCALE_DEFAULT) < 1e-6;

  return (
    <View style={{ gap: space[3] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
        <StepButton icon="remove" label="Reducir tamaño" disabled={atMin} onPress={() => setScale(clampScale(scale - UI_SCALE_STEP))} />
        <View style={{ flex: 1, alignItems: 'center' }} accessible accessibilityRole="adjustable" accessibilityLabel="Tamaño de la app" accessibilityValue={{ text: formatScale(scale) }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => {
            if (e.nativeEvent.actionName === 'increment') setScale(scale + UI_SCALE_STEP);
            if (e.nativeEvent.actionName === 'decrement') setScale(scale - UI_SCALE_STEP);
          }}
        >
          <Text size={fs(28)} style={{ fontFamily: fontFamily.bold, lineHeight: Math.round(fs(28) * 1.2) }} tabular>
            {formatScale(scale)}
          </Text>
          <Text size={fs(13)} color="muted">
            {`De ${formatScale(UI_SCALE_MIN)} a ${formatScale(UI_SCALE_MAX)}`}
          </Text>
        </View>
        <StepButton icon="add" label="Aumentar tamaño" disabled={atMax} onPress={() => setScale(clampScale(scale + UI_SCALE_STEP))} />
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: s(8), justifyContent: 'center' }}>
        {UI_SCALE_PRESETS.map((v) => (
          <PresetChip key={v} value={v} selected={Math.abs(scale - v) < 1e-6} onPress={() => setScale(v)} />
        ))}
      </View>

      <ScalePreview />

      <Pressable
        onPress={() => setScale(UI_SCALE_DEFAULT)}
        disabled={isDefault}
        accessibilityRole="button"
        accessibilityLabel="Restablecer tamaño al 100 %"
        style={({ pressed }) => ({
          alignSelf: 'center',
          minHeight: touch(44),
          paddingHorizontal: s(16),
          flexDirection: 'row',
          alignItems: 'center',
          gap: s(6),
          borderRadius: 999,
          opacity: isDefault ? 0.45 : pressed ? 0.7 : 1,
        })}
      >
        <Icon name="restart_alt" size={s(20)} color="brandInk" />
        <Text size={fs(15)} color="brandInk" style={{ fontFamily: fontFamily.semibold }}>
          Restablecer 100 %
        </Text>
      </Pressable>
    </View>
  );
}
