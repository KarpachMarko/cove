import {
  AndroidConfig,
  type ConfigPlugin,
  withAndroidManifest,
  withDangerousMod,
} from 'expo/config-plugins';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const withCarMedia: ConfigPlugin = (config) => {
  config = withAndroidManifest(config, (config) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(
      config.modResults,
    );
    const service = app.service?.find(
      (service) =>
        service.$['android:name'] ===
        'expo.modules.audio.service.AudioControlsService',
    );
    if (!service)
      throw new Error('Enable expo-audio background playback first.');

    service.$['android:exported'] = 'true';
    service['intent-filter'] = [
      {
        action: [
          {
            $: {
              'android:name': 'androidx.media3.session.MediaSessionService',
            },
          },
          {
            $: {
              'android:name': 'androidx.media3.session.MediaLibraryService',
            },
          },
          { $: { 'android:name': 'android.media.browse.MediaBrowserService' } },
        ],
      },
    ];

    AndroidConfig.Manifest.addMetaDataItemToMainApplication(
      app,
      'com.google.android.gms.car.application',
      '@xml/automotive_app_desc',
      'resource',
    );
    return config;
  });

  return withDangerousMod(config, [
    'android',
    async (config) => {
      const resources = join(
        config.modRequest.platformProjectRoot,
        'app/src/main/res/xml',
      );
      await mkdir(resources, { recursive: true });
      await writeFile(
        join(resources, 'automotive_app_desc.xml'),
        '<automotiveApp><uses name="media" /></automotiveApp>\n',
      );
      return config;
    },
  ]);
};

export default withCarMedia;
