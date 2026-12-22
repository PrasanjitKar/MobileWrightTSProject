import './env';

/** Empty when the platform is not configured yet — config/mobilewright.config.ts then leaves the project out. */
export const androidConfig = {
  packageName: process.env['ANDROID_PACKAGE'] || '',
  appPath: process.env['ANDROID_APP'] || '', // .apk; empty = use the installed app
  deviceName: process.env['ANDROID_DEVICE_NAME'] || '',
  serial: process.env['ANDROID_DEVICE'] || undefined,
  osVersion: process.env['ANDROID_OS_VERSION'] || undefined,
} as const;
