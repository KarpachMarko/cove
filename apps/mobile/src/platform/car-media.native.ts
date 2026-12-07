import { requireNativeModule } from 'expo';
import { Platform } from 'react-native';
import type { CarMediaModule } from './car-media.types';

const media =
  Platform.OS === 'android'
    ? requireNativeModule<CarMediaModule>('ExpoAudio')
    : undefined;

export const carMedia =
  typeof media?.setCarMediaReady === 'function' ? media : undefined;
