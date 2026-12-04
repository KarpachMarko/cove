import { View } from 'react-native';
import { Pressable } from './pressable';
import { Circle, CircleDot } from 'lucide-react-native';
import { colors } from '../../theme/tokens';
import { Text } from './text';

export function RadioGroup<T extends string>({
  label,
  options,
  selected,
  disabled,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  selected?: T;
  disabled: boolean;
  onChange: (value: T) => void;
}) {
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      className="overflow-hidden rounded-xl border border-line bg-surface"
    >
      {options.map(({ value, label }, index) => {
        const checked = selected === value;
        const Icon = checked ? CircleDot : Circle;
        return (
          <Pressable
            key={value}
            accessibilityRole="radio"
            accessibilityState={{ checked, disabled }}
            disabled={disabled}
            onPress={() => onChange(value)}
            className={`min-h-12 flex-row items-center gap-3 px-4 py-3 ${index > 0 ? 'border-t border-line' : ''}`}
          >
            <Icon color={checked ? colors.primary : colors.muted} size={21} />
            <Text>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
