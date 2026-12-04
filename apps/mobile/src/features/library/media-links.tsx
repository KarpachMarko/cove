import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { ProviderAlbum } from '@cove/core';
import type { RootStackParams } from '../../app/navigation-types';
import { Pressable } from '../../components/ui/pressable';
import { Text } from '../../components/ui/text';
import type { ComponentProps } from 'react';

export function useMediaLinks() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParams>>();
  return {
    libraryArtist(title: string, id?: string) {
      if (title && title !== 'Unknown artist')
        return () =>
          navigation.navigate('Artist', { id: id || undefined, title });
    },
    artist(name: string, id?: string, target?: string) {
      if (target)
        return () =>
          navigation.navigate('ProviderArtist', { artist: { name, target } });
      if (id) return () => navigation.navigate('Artist', { id, title: name });
    },
    album(title: string, id?: string, provider?: ProviderAlbum) {
      if (provider)
        return () => navigation.navigate('ProviderAlbum', { album: provider });
      if (id) return () => navigation.navigate('Album', { id, title });
    },
  };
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
