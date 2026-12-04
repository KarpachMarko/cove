import { View } from 'react-native';
import { Repeat, Repeat1, Shuffle } from 'lucide-react-native';
import { IconButton } from '../../components/ui/button';
import { colors } from '../../theme/tokens';
import { usePlaybackActions, usePlaybackSummary } from './playback-provider';

export function QueueModeButtons() {
  const { shuffle, repeat } = usePlaybackSummary();
  const { toggleShuffle, cycleRepeat } = usePlaybackActions();
  const repeatLabel =
    repeat === 'single'
      ? 'Repeat one'
      : repeat === 'all'
        ? 'Repeat all'
        : 'Repeat off';

  return (
    <View className="flex-row items-center">
      <IconButton
        icon={Shuffle}
        label={shuffle ? 'Shuffle on' : 'Shuffle off'}
        accessibilityHint="Toggles shuffle for upcoming tracks"
        accessibilityState={{ selected: shuffle }}
        tint={shuffle ? colors.primary : colors.foreground}
        onPress={toggleShuffle}
      />
      <IconButton
        icon={repeat === 'single' ? Repeat1 : Repeat}
        label={repeatLabel}
        accessibilityHint="Cycles between repeat off, all tracks, and one track"
        accessibilityState={{ selected: repeat !== 'none' }}
        tint={repeat === 'none' ? colors.foreground : colors.primary}
        onPress={cycleRepeat}
      />
    </View>
  );
}
