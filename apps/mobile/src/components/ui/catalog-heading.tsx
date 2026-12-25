import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Artwork } from './artwork';
import { Text } from './text';

export function CatalogHeading({
  name,
  subtitle,
  artwork,
  action,
}: {
  name: string;
  subtitle: ReactNode;
  artwork?: string;
  action?: ReactNode;
}) {
  return (
    <View className="bg-secondary">
      <View className="mx-auto w-full max-w-sm px-5 pt-4">
        <Artwork uri={artwork} size="large" />
      </View>
      <View className="flex-row items-center gap-2 px-5 pb-6 pt-4">
        <View className="flex-1 gap-1">
          <Text accessibilityRole="header" variant="title">
            {name}
          </Text>
          {typeof subtitle === 'string' ? (
            <Text variant="caption">{subtitle}</Text>
          ) : (
            subtitle
          )}
        </View>
        {action}
      </View>
    </View>
  );
}
