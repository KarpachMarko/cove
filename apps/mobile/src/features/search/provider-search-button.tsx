import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParams } from '../../app/navigation-types';
import { Button } from '../../components/ui/button';

export function ProviderSearchButton({ query }: { query: string }) {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParams>>();
  return (
    <Button
      variant="ghost"
      className="mx-5"
      onPress={() => navigation.push('ProviderSearch', { query })}
    >
      Search providers
    </Button>
  );
}
