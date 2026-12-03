import { View } from 'react-native';
import { Artwork } from './artwork';
import { Text } from './text';

export function CatalogHeading({
  name,
  subtitle,
  artwork,
}: {
  name: string;
  subtitle: string;
  artwork?: string;
}) {
  return (
    <View className="bg-secondary">
      <View className="mx-auto w-full max-w-sm px-5 pt-4">
        <Artwork uri={artwork} size="large" />
      </View>
      <View className="gap-1 px-5 pb-6 pt-4">
        <Text accessibilityRole="header" variant="title">
          {name}
        </Text>
        <Text variant="caption">{subtitle}</Text>
      </View>
    </View>
  );
}
