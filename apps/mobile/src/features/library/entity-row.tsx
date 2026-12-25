import { View } from 'react-native';
import { Pressable } from '../../components/ui/pressable';
import { ChevronRight } from 'lucide-react-native';
import { MediaLabel } from './media-links';
import { Artwork } from '../../components/ui/artwork';
import { Text } from '../../components/ui/text';
import { colors } from '../../theme/tokens';
export function EntityRow({
  title,
  subtitle,
  subtitleDetail,
  onSubtitlePress,
  artwork,
  onPress,
  onLongPress,
}: {
  title: string;
  subtitle?: string;
  subtitleDetail?: string;
  onSubtitlePress?: () => void;
  artwork?: string;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      onLongPress={onLongPress}
      accessibilityActions={[
        ...(onSubtitlePress
          ? [{ name: 'artist', label: `Open ${subtitle}` }]
          : []),
        ...(onLongPress
          ? [{ name: 'longpress', label: `Actions for ${title}` }]
          : []),
      ]}
      onAccessibilityAction={({ nativeEvent }) => {
        if (nativeEvent.actionName === 'artist') onSubtitlePress?.();
        if (nativeEvent.actionName === 'longpress') onLongPress?.();
      }}
      accessibilityLabel={[title, subtitle, subtitleDetail]
        .filter(Boolean)
        .join(', ')}
      className="min-h-16 flex-row items-center gap-3 border-b border-line px-5 py-3"
    >
      <Artwork uri={artwork} />
      <View className="flex-1 gap-1">
        <Text variant="label">{title}</Text>
        {subtitle && (
          <MediaLabel variant="caption" onPress={onSubtitlePress}>
            {subtitle}
          </MediaLabel>
        )}
        {subtitleDetail && <Text variant="caption">{subtitleDetail}</Text>}
      </View>
      <ChevronRight size={20} color={colors.muted} />
    </Pressable>
  );
}
