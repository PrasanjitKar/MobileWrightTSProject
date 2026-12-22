import { defineConfig, type MobilewrightDriver } from 'mobilewright';
import { browserStackDriver } from '@browserstack/mobilewright';
import { defineBddConfig } from 'playwright-bdd';
import { androidConfig } from '../src/config/android';
import { iosConfig } from '../src/config/ios';
import { browserStackConfig, missingBrowserStackValues } from '../src/config/browserstack';

const testDir = defineBddConfig({
  features: '../features/**/*.feature',
  featuresRoot: '..',
  steps: ['../src/helper/**/*.ts', '../src/steps/**/*.ts'],
  outputDir: '../.features-gen',
  missingSteps: 'fail-on-run',
});

const platform = process.env['PLATFORM'] || undefined; // empty = every configured platform
if (platform && platform !== 'android' && platform !== 'ios') {
  throw new Error(`PLATFORM must be android, ios or empty — got "${platform}"`);
}

// RUN_ON=browserstack (npm run test:bs:*): real devices on BrowserStack App Automate instead of the local mobilecli.
// One platform per run: the driver starts every session with one app (the platform's bs:// app ID).
const cloud = browserStackConfig.enabled;
if (cloud && !platform) {
  throw new Error('A BrowserStack run covers one platform (one app per run) — set PLATFORM=android or PLATFORM=ios');
}

/** Device-name RegExp: AVD "Pixel_9_Pro_XL" must match device name "Pixel 9 Pro XL"; other characters are literal. */
const nameRegExp = (name: string) =>
  new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/_/g, '[_ ]?'), 'i');

// Video: off by default (screen recording loads a busy emulator and slows local runs); CI sets
// VIDEO=retain-on-failure so failed scenarios keep a video. 'on' keeps every video.
const video = process.env['VIDEO'] || 'off';
if (video !== 'off' && video !== 'on' && video !== 'retain-on-failure') {
  throw new Error(`VIDEO must be off, on or retain-on-failure — got "${video}"`);
}
// BrowserStack records every session server-side (video on its dashboard), so no local recording there.
const videoOption = video === 'off' || cloud ? {} : { video: video as 'on' | 'retain-on-failure' };

/** BrowserStack device name: exact match, so "Samsung Galaxy S23" never picks a "Samsung Galaxy S23 Ultra". */
const exactName = (name: string) => new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');

/** BrowserStack → configured device + OS; real-device serial → exact deviceId; emulator → name RegExp; else any emulator. */
const androidDevice = () => {
  if (cloud) {
    const bs = browserStackConfig.android;
    return { deviceName: exactName(bs.deviceName), osVersion: bs.osVersion };
  }
  const serial = androidConfig.serial;
  const name = androidConfig.deviceName;
  if (serial && !serial.startsWith('emulator-')) return { deviceId: serial };
  if (name && !name.startsWith('emulator-')) return { deviceName: nameRegExp(name) };
  return { deviceName: /(emulator|pixel|sdk_gphone)/i };
};

const iosDevice = () => {
  if (cloud) {
    const bs = browserStackConfig.ios;
    return { deviceName: exactName(bs.deviceName), osVersion: bs.osVersion };
  }
  return iosConfig.udid ? { deviceId: iosConfig.udid } : { deviceName: nameRegExp(iosConfig.deviceName) };
};

// @notTestedInAndroid / @notTestedInIOS mark a scenario that was never validated on that platform. A normal run skips
// it there; the other-platform validation run sets VALIDATE_PENDING=1 to include it, then removes the tag once it passes.
const validatePending = process.env['VALIDATE_PENDING'] === '1';

const androidProject = {
  name: 'android',
  grep: /@android|@both/,
  ...(validatePending ? {} : { grepInvert: /@notTestedInAndroid/ }),
  use: {
    platform: 'android' as const,
    bundleId: androidConfig.packageName,
    ...(androidConfig.osVersion ? { osVersion: androidConfig.osVersion } : {}),
    appLaunchTimeout: 60_000,
    installTimeout: 180_000,
    ...videoOption,
    ...androidDevice(),
  },
};

const iosProject = {
  name: 'ios',
  grep: /@ios|@both/,
  ...(validatePending ? {} : { grepInvert: /@notTestedInIOS/ }),
  use: {
    platform: 'ios' as const,
    bundleId: iosConfig.bundleId,
    ...(iosConfig.osVersion ? { osVersion: iosConfig.osVersion } : {}),
    appLaunchTimeout: 60_000,
    installTimeout: 180_000,
    ...videoOption,
    ...iosDevice(),
  },
};

// No `installApps` in the projects: AppLaunchPage owns install/reinstall per APP_RESET, so a large build is
// never installed twice (once by the worker, once by the launch step).
// PLATFORM selects one project; without it, every platform whose app identity is configured in .env runs —
// an iOS project appears automatically once IOS_BUNDLE_ID is filled in.
// A local iOS device needs a macOS host (Xcode, simctl / devicectl). On Windows / Linux the iOS project is left out even
// when IOS_BUNDLE_ID is set — the iOS values stay in .env for a Mac. BrowserStack runs iOS from any host (its devices
// are remote); IOS_ON_NON_MAC=1 allows another remote iOS device.
const iosHost = process.platform === 'darwin' || process.env['IOS_ON_NON_MAC'] === '1' || cloud;
if (platform === 'ios' && !iosHost) {
  throw new Error(`PLATFORM=ios needs a macOS host (this host: ${process.platform}) — run the iOS scenarios on a Mac`);
}
const configured = [
  ...(iosConfig.bundleId && iosHost ? [iosProject] : []),
  ...(androidConfig.packageName ? [androidProject] : []),
];
const projects = platform === 'ios' ? [iosProject] : platform === 'android' ? [androidProject] : configured;
const missing = projects.find((p) => !p.use.bundleId);
if (missing) {
  throw new Error(
    `PLATFORM=${missing.name} but its app identity is empty — set ${missing.name === 'ios' ? 'IOS_BUNDLE_ID' : 'ANDROID_PACKAGE'} in .env`,
  );
}
if (!projects.length) {
  throw new Error(
    iosConfig.bundleId && !iosHost
      ? `Only iOS is configured, and iOS needs a macOS host (this host: ${process.platform}) — set ANDROID_PACKAGE in .env`
      : 'No platform configured — set ANDROID_PACKAGE and/or IOS_BUNDLE_ID in .env',
  );
}
// workers = devices available (local) or parallel sessions of the BrowserStack plan
const workersVar = cloud ? 'BROWSERSTACK_PARALLELS' : 'WORKERS';
const workers = Number(process.env[workersVar] || 1);
if (!Number.isInteger(workers) || workers < 1) {
  throw new Error(`${workersVar} must be a whole number ≥ 1 — got "${process.env[workersVar]}"`);
}

/**
 * BrowserStack driver. Credentials come from BROWSERSTACK_USERNAME / BROWSERSTACK_ACCESS_KEY (read by the driver,
 * never logged). The build name is fixed once in the main process, so every worker joins the same build.
 * @browserstack/mobilewright 0.2.0 is typed against mobilewright 0.0.x; package.json → "overrides" runs it on this
 * mobilewright. Its driver has no clearAppData / keyboard / fold-state calls: AppLaunchPage skips clearAppData on
 * BrowserStack, and fill() is provided by Mobilewright from the driver's clearText + typeText.
 */
function cloudDriver(target: 'android' | 'ios'): MobilewrightDriver {
  const missingValues = missingBrowserStackValues(target);
  if (missingValues.length) {
    throw new Error(`BrowserStack run on ${target}: set ${missingValues.join(', ')} in .env`);
  }
  const project = browserStackConfig.project || 'Mobilewright';
  const now = new Date(); // local time, so the build name matches the clock of the person who started the run
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}`;
  process.env['BROWSERSTACK_BUILD_NAME'] ||= `${project}-${process.env['ENV'] || 'STG'}-${target}-${stamp}`;
  const { local } = browserStackConfig; // opt-in tunnel: sessions join this run's BrowserStack Local tunnel
  return browserStackDriver({
    app: browserStackConfig[target].appId,
    project,
    build: process.env['BROWSERSTACK_BUILD_NAME'],
    ...(local.enabled
      ? { capabilities: { 'bstack:options': { local: true, localIdentifier: local.identifier } } }
      : {}),
  }) as unknown as MobilewrightDriver;
}
const driver = cloud && platform ? cloudDriver(platform as 'android' | 'ios') : undefined; // PLATFORM checked above

/** Allure "Environment" panel — non-secret run context only (no app paths, serials, UDIDs or credentials). */
function allureEnvironment(): Record<string, string> {
  const info: Record<string, string> = {
    Platforms: projects.map((p) => p.name).join(', '),
    'Run on': cloud
      ? `BrowserStack (${process.env['BROWSERSTACK_BUILD_NAME']}${browserStackConfig.local.enabled ? ', Local tunnel' : ''})`
      : 'Local',
    Environment: process.env['ENV'] || '',
    'App reset': process.env['APP_RESET'] || '',
  };
  if (projects.some((p) => p.name === 'android')) {
    info['Android app'] = androidConfig.packageName;
    info['Android device'] = cloud
      ? `${browserStackConfig.android.deviceName} (Android ${browserStackConfig.android.osVersion})`
      : androidConfig.deviceName;
  }
  if (projects.some((p) => p.name === 'ios')) {
    info['iOS app'] = iosConfig.bundleId;
    info['iOS device'] = cloud
      ? `${browserStackConfig.ios.deviceName} (iOS ${browserStackConfig.ios.osVersion})`
      : iosConfig.deviceName;
  }
  return Object.fromEntries(Object.entries(info).filter(([, v]) => v));
}

export default defineConfig({
  testDir,
  timeout: 300_000,
  expect: { timeout: 10_000 },
  retries: process.env['CI'] ? 2 : 0,
  workers,
  fullyParallel: workers > 1,
  autoAppLaunch: false, // the "app is launched" step owns launch/dialog handling
  ...(driver ? { driver } : {}),
  viewTree: 'on-failure',
  // Clears the email-report results once per run; with BROWSERSTACK_LOCAL=true also opens (and afterwards closes) the
  // BrowserStack Local tunnel.
  globalSetup: browserStackConfig.local.enabled
    ? ['../src/report/email-html/global-setup.ts', '../src/config/browserstack-tunnel.ts']
    : '../src/report/email-html/global-setup.ts',
  reporter: [
    ['list'],
    ['html', { outputFolder: '../mobilewright-report', open: 'never' }],
    // Allure results live inside test-results/, which the runner clears at the start of every run, so each run
    // gives a fresh report. Every Gherkin step, the Mobilewright actions and assertions inside it, the sub-step
    // badges, failure screenshots, the failed scenario's log and its view tree are recorded.
    [
      'allure-playwright',
      {
        resultsDir: 'test-results/allure-results',
        detail: true,
        suiteTitle: true,
        environmentInfo: allureEnvironment(),
        categories: [
          {
            name: 'Locator / element not found',
            messageRegex: '.*(waiting for|not visible|No element|resolved to 0).*',
          },
          { name: 'Assertion failed', matchedStatuses: ['failed'], messageRegex: '.*expect.*' },
          { name: 'Timeout', messageRegex: '.*(Timeout|timed out).*' },
        ],
      },
    ],
  ],
  projects,
});
