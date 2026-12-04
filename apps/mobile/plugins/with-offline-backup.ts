/// <reference types="node" />
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  withAndroidManifest,
  withDangerousMod,
  withAppDelegate,
  type ConfigPlugin,
} from 'expo/config-plugins';

// Media is redownloadable and must never be copied into device/cloud backups.
const withOfflineBackup: ConfigPlugin = (config) => {
  config = withAndroidManifest(config, (mod) => {
    const application = mod.modResults.manifest.application?.[0];
    if (application) {
      application.$['android:allowBackup'] = 'false';
      application.$['android:fullBackupContent'] = '@xml/cove_backup_rules';
      application.$['android:dataExtractionRules'] =
        '@xml/cove_data_extraction_rules';
    }
    return mod;
  });
  config = withDangerousMod(config, [
    'android',
    async (mod) => {
      const directory = join(
        mod.modRequest.platformProjectRoot,
        'app/src/main/res/xml',
      );
      await mkdir(directory, { recursive: true });
      const exclusions =
        '<exclude domain="file" path="cove-offline/"/><exclude domain="sharedpref" path="SecureStore"/>';
      await writeFile(
        join(directory, 'cove_backup_rules.xml'),
        `<?xml version="1.0" encoding="utf-8"?><full-backup-content>${exclusions}</full-backup-content>`,
      );
      await writeFile(
        join(directory, 'cove_data_extraction_rules.xml'),
        `<?xml version="1.0" encoding="utf-8"?><data-extraction-rules><cloud-backup>${exclusions}</cloud-backup><device-transfer>${exclusions}</device-transfer></data-extraction-rules>`,
      );
      return mod;
    },
  ]);
  return withAppDelegate(config, (mod) => {
    const marker = '    // Cove offline media backup exclusion';
    if (!mod.modResults.contents.includes(marker)) {
      const anchor =
        '    return super.application(application, didFinishLaunchingWithOptions: launchOptions)';
      if (!mod.modResults.contents.includes(anchor))
        throw new Error(
          'Could not configure offline media backup exclusion in AppDelegate.',
        );
      mod.modResults.contents = mod.modResults.contents.replace(
        anchor,
        `${marker}
    if var mediaURL = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first?.appendingPathComponent("cove-offline", isDirectory: true) {
      do {
        try FileManager.default.createDirectory(at: mediaURL, withIntermediateDirectories: true)
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try mediaURL.setResourceValues(values)
      } catch {
        fatalError("Could not exclude offline media from backups")
      }
    }
${anchor}`,
      );
    }
    return mod;
  });
};
export default withOfflineBackup;
