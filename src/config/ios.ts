import './env';

/** Empty when the platform is not configured yet — config/mobilewright.config.ts then leaves the project out. */
export const iosConfig = {
  bundleId: process.env['IOS_BUNDLE_ID'] || '',
  appPath: process.env['IOS_APP'] || '', // .app / .ipa / .zip; empty = use the installed app
  deviceName: process.env['IOS_DEVICE_NAME'] || 'iPhone',
  udid: process.env['IOS_UDID'] || undefined,
  osVersion: process.env['IOS_OS_VERSION'] || undefined,
} as const;
