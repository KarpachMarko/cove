import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { mediaLinks } from './media-navigation';
import type { RootStackParams } from '../../app/navigation-types';
import { Pressable } from '../../components/ui/pressable';
import { Text } from '../../components/ui/text';
import type { ComponentProps } from 'react';

export function useMediaLinks() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParams>>();
  return mediaLinks(navigation);
}

export function MediaLabel({
  onPress,
  onLongPress,
  ...props
}: ComponentProps<typeof Text> & { onPress?: () => void }) {
  if (!onPress) return <Text {...props} />;
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="link"
      className="self-start rounded-sm"
    >
      <Text {...props} />
    </Pressable>
  );
}
