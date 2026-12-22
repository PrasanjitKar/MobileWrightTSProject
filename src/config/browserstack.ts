import './env';

/** RUN_ON=browserstack is set by `npm run test:bs:*`; anything else runs locally. */
const runOn = process.env['RUN_ON'] || 'local';
if (runOn !== 'local' && runOn !== 'browserstack') {
  throw new Error(`RUN_ON must be local or browserstack — got "${runOn}"`);
}

/**
 * Opt-in BrowserStack Local tunnel (BROWSERSTACK_LOCAL=true): only for an app that calls a host the internet cannot
 * reach (e.g. an internal STG API). Off by default; local runs never read it. The identifier is fixed once in the main
 * process and inherited by the workers, so every session of the run uses this run's tunnel.
 */
const localSetting = (process.env['BROWSERSTACK_LOCAL'] || 'false').toLowerCase();
if (runOn === 'browserstack' && localSetting !== 'true' && localSetting !== 'false') {
  throw new Error(`BROWSERSTACK_LOCAL must be true, false or empty — got "${process.env['BROWSERSTACK_LOCAL']}"`);
}
const localTunnel = runOn === 'browserstack' && localSetting === 'true';
if (localTunnel) process.env['BROWSERSTACK_LOCAL_IDENTIFIER'] ||= `mobilewright-${Date.now()}`;

/** Non-secret BrowserStack settings. Username and access key are read by the driver itself and never kept here. */
export const browserStackConfig = {
  enabled: runOn === 'browserstack',
  project: process.env['BROWSERSTACK_PROJECT'] || '',
  parallels: process.env['BROWSERSTACK_PARALLELS'] || '1',
  android: {
    appId: process.env['BROWSERSTACK_ANDROID_APP_ID'] || '', // bs://…
    // No default device: chosen by the user (written to .env) — an empty value is reported by missingBrowserStackValues.
    deviceName: process.env['BROWSERSTACK_ANDROID_DEVICE'] || '',
    osVersion: process.env['BROWSERSTACK_ANDROID_OS_VERSION'] || '',
  },
  ios: {
    appId: process.env['BROWSERSTACK_IOS_APP_ID'] || '', // bs://…
    deviceName: process.env['BROWSERSTACK_IOS_DEVICE'] || '',
    osVersion: process.env['BROWSERSTACK_IOS_OS_VERSION'] || '',
  },
  local: { enabled: localTunnel, identifier: process.env['BROWSERSTACK_LOCAL_IDENTIFIER'] || '' },
};

/** Names (never values — two are secrets) of the BrowserStack settings still empty for a run on `platform`. */
export function missingBrowserStackValues(platform: 'android' | 'ios'): string[] {
  const P = platform === 'ios' ? 'IOS' : 'ANDROID';
  return [
    'BROWSERSTACK_USERNAME',
    'BROWSERSTACK_ACCESS_KEY',
    `BROWSERSTACK_${P}_APP_ID`,
    `BROWSERSTACK_${P}_DEVICE`,
    `BROWSERSTACK_${P}_OS_VERSION`,
  ].filter((name) => !process.env[name]);
}
