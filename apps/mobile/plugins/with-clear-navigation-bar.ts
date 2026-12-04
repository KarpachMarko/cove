import {
  AndroidConfig,
  withAndroidStyles,
  type ConfigPlugin,
} from 'expo/config-plugins';

const withClearNavigationBar: ConfigPlugin = (config) =>
  withAndroidStyles(config, (mod) => {
    const parent = AndroidConfig.Styles.getAppThemeGroup();
    // React Native applies edge-to-edge using this theme's contrast setting.
    mod.modResults = AndroidConfig.Styles.assignStylesValue(mod.modResults, {
      parent,
      name: 'android:enforceNavigationBarContrast',
      value: 'false',
      add: true,
    });
    mod.modResults = AndroidConfig.Styles.assignStylesValue(mod.modResults, {
      parent,
      name: 'android:windowLightNavigationBar',
      value: 'true',
      add: true,
    });
    return mod;
  });

export default withClearNavigationBar;
