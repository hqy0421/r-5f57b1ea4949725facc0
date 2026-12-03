import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ui } from './theme';

export function Panel({ children }: { children: ReactNode }) {
  return <View style={ui.panel}>{children}</View>;
}

export function Action({ label, onPress, disabled = false }: {
  label: string; onPress: () => void; disabled?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled}
    onPress={onPress} style={[ui.action, disabled && ui.disabled]}>
    <Text style={ui.actionText}>{label}</Text>
  </Pressable>;
}

export function Picker({ label, choices, value, onChange }: {
  label: string;
  choices: readonly { id: string; label: string }[];
  value: string | undefined;
  onChange: (id: string) => void;
}) {
  return <View style={ui.stack}>
    <Text style={ui.label}>{label}</Text>
    <View style={ui.row}>
      {choices.map((choice) => <Pressable key={choice.id} accessibilityRole="button"
        accessibilityLabel={`${label}: ${choice.label}`} accessibilityState={{ selected: value === choice.id }}
        onPress={() => onChange(choice.id)} style={[ui.pill, value === choice.id && ui.selected]}>
        <Text style={value === choice.id ? ui.actionText : ui.bold}>{choice.label}</Text>
      </Pressable>)}
    </View>
  </View>;
}
