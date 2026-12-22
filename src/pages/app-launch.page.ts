import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { Device, Dialog, Locator, Screen } from 'mobilewright';
import { expect } from '@mobilewright/test';
import BasePage from './base.page';
import { HTMLSubStepLogger } from '../utils/htmlSubStepLogger';
import { androidConfig } from '../config/android';
import { iosConfig } from '../config/ios';
import { browserStackConfig } from '../config/browserstack';

type ResetMode = 'reinstall' | 'relaunch';

const execFileAsync = promisify(execFile);

/**
 * Shared launch / precondition page. Owns app start-up only — screen locators live in their own Page Objects.
 *
 * Launch policy (`APP_RESET` in .env):
 * - `reinstall` — uninstall (if present) + install from ANDROID_APP / IOS_APP + launch. Clean app data every scenario.
 *   Default whenever an app path is configured.
 * - `relaunch` (Freshly Launch the App) — terminate + clear the app's data + cold launch, no reinstall: every
 *   scenario starts on the app's first screen, logged out (user rule, 2026-12-12 — a kept login reopened on a screen
 *   the capture never saw). Default when no app path is configured. The installed build is kept; only its data is
 *   cleared. When the app is not installed, it is installed fresh from ANDROID_APP / IOS_APP first.
 *
 * Which of the two is used is the user's Step 1a item 3 answer (Freshly Launch → relaunch, New Install → reinstall).
 *
 * BrowserStack (`RUN_ON=browserstack`): the session starts with the app freshly installed from its bs:// app ID, so
 * nothing is installed, uninstalled or cleared here — every scenario terminates and relaunches the app, and the OS
 * permission prompts are drained after the first launch of the worker's session. Scenarios of one session therefore
 * share app data (APP_RESET does not apply there).
 *
 * iOS (confirmed live on a real iPhone, 2026-11-11/12): `terminateApp` throws when the app is not running,
 * `clearAppData` is not supported on real devices, and the UI dump comes back empty right after a cold launch —
 * each is handled below so the same steps run on both platforms.
 */
export class AppLaunchPage extends BasePage {
  private static readonly FULL_ACCESS_CAPTIONS = [
    'Allow all',
    'Allow',
    'While using the app',
    'Allow While Using App',
    'OK',
  ];
  private dialogHandlerRegistered = false;
  /** True once this scenario cleared the app's data (relaunch clears once per scenario, on its first launch). */
  private dataCleared = false;
  /** A data clear resets runtime permissions: the next launch drains the OS prompts again. */
  private promptsPending = false;
  /** BrowserStack: true once this worker's session launched the app (its fresh install raised the OS prompts). */
  private static cloudSessionLaunched = false;

  constructor(
    screen: Screen,
    platform: 'ios' | 'android' | undefined,
    subStepLogger: HTMLSubStepLogger | undefined,
    private readonly device: Device,
    private readonly bundleId: string | undefined,
  ) {
    super(screen, platform, subStepLogger);
  }

  // ==================== Locators ====================

  /**
   * OS-owned permission prompts raised after a fresh install. Exact matches only: the prompt body
   * ("Allow <app> to …") contains the same word as the button (confirmed live on Android 16 and iOS 17).
   * Android verified 2026-12-22 on emulator-5554 (fresh install, "Allow semnox to send you notifications?"):
   * docs/dom-snapshots/os-permission-prompt.flow.mjs → os-permission-prompt.android.probes.json (01-permission-prompt:
   * permission_allow_button = 1, text "Allow" = 1, permission_allow_foreground_only_button = 0 — that one belongs to
   * location prompts, which this app does not raise); library: docs/ui-snapshots/mobile/android/os-permission-prompt.md.
   * The iOS candidates have no iOS capture (iOS not targeted in this run).
   */
  private get systemAllowCandidates(): Locator[] {
    return this.isIOS()
      ? [
          this.screen.getByLabel('Allow', { exact: true }),
          this.screen.getByLabel('Allow While Using App', { exact: true }),
          this.screen.getByLabel('Allow Once', { exact: true }),
        ]
      : [
          this.screen.getByTestId('com.android.permissioncontroller:id/permission_allow_button'),
          this.screen.getByTestId('com.android.permissioncontroller:id/permission_allow_foreground_only_button'),
          this.screen.getByText('Allow', { exact: true }),
        ];
  }

  // ==================== Actions ====================

  /**
   * Clears the app's local data (setup, login, caches) without reinstalling. `launchFresh()` already does this for
   * `relaunch`; calling it first (step "the app is launched with its data cleared") clears once, not twice. On
   * Android it also resets runtime permissions, so the
   * next launch drains the OS permission prompts again. Real iOS devices reject `clearAppData`, so there the data
   * container is wiped through devicectl instead (reinstall from IOS_APP only when the container is unreachable).
   * The iOS Keychain survives both — an app that keeps its login there still opens logged in (see the standards →
   * "iOS Keychain login").
   */
  async clearAppData(): Promise<void> {
    if (!this.bundleId) throw new Error('bundleId is not configured — set ANDROID_PACKAGE / IOS_BUNDLE_ID in .env');
    if (browserStackConfig.enabled) {
      // The BrowserStack driver has no clearAppData; each session already starts from a fresh install.
      await this.logInfo('App data clear skipped (BrowserStack: the session started with a fresh install)');
      return;
    }
    // Nothing to clear when the app is missing (launchFresh() installs it fresh) or about to be reinstalled.
    const installed = (await this.device.listApps()).some((app) => app.bundleId === this.bundleId);
    if (!installed || this.resetMode() === 'reinstall') {
      await this.logInfo(`App data clear skipped (${installed ? 'reinstall clears it' : 'app not installed yet'})`);
      return;
    }
    if (this.dataCleared) return; // already cleared in this scenario
    await this.terminateIfRunning(this.bundleId);
    await this.clearDataOrReinstall(this.bundleId);
    this.dataCleared = true;
    this.promptsPending = true;
  }

  async launchFresh(): Promise<void> {
    if (!this.bundleId) throw new Error('bundleId is not configured — set ANDROID_PACKAGE / IOS_BUNDLE_ID in .env');
    this.registerSystemDialogHandler();
    if (browserStackConfig.enabled) {
      await this.launchOnBrowserStack(this.bundleId);
      return;
    }
    const mode = this.resetMode();

    const installed = (await this.device.listApps()).some((app) => app.bundleId === this.bundleId);
    let freshInstall = false;

    if (mode === 'reinstall') {
      if (installed) await this.device.uninstallApp(this.bundleId);
      await this.device.installApp(this.appPath());
      freshInstall = true;
      await this.logInfo(`Reinstalled ${this.bundleId} (clean app data)`);
    } else if (!installed) {
      // relaunch on a device without the app: install it fresh instead of failing on a missing app.
      if (!this.appPath()) {
        throw new Error(`${this.bundleId} is not installed and no ANDROID_APP / IOS_APP is set to install it from`);
      }
      await this.device.installApp(this.appPath());
      freshInstall = true;
      await this.logInfo(`${this.bundleId} was not installed — installed it fresh`);
    } else {
      await this.terminateIfRunning(this.bundleId);
      // Freshly Launch: clear the app's data once per scenario (its first launch), so it starts on the first screen,
      // logged out. A later relaunch inside the same scenario (e.g. "relaunched after logout") keeps that state.
      if (!this.dataCleared) {
        await this.clearDataOrReinstall(this.bundleId);
        this.dataCleared = true;
        this.promptsPending = true;
      }
    }

    // A fresh install raises OS permission prompts that own the foreground, so Mobilewright's post-launch
    // foreground check would time out. Skip it, drain the prompts, and let the next step wait for the app's anchor.
    await this.device.launchApp(this.bundleId, { noWaitAfter: true });
    if (this.isIOS()) await this.waitForUiTree();
    if (freshInstall || this.promptsPending) await this.acceptSystemPrompts();
    this.promptsPending = false;
    await this.logSuccess(`App launched (${mode}${freshInstall && mode === 'relaunch' ? ', fresh install' : ''})`);
  }

  /** Taps "Allow" on up to 3 queued OS prompts; a missing prompt is the normal case and never fails. */
  async acceptSystemPrompts(firstPromptTimeout = 8_000): Promise<void> {
    for (let attempt = 0; attempt < 3; attempt++) {
      const allow = await this.findFirstVisible(this.systemAllowCandidates, attempt === 0 ? firstPromptTimeout : 2_000);
      if (!allow) return;
      await allow.tap().catch(() => undefined);
      await this.logInfo('Accepted an OS permission prompt');
    }
  }

  /**
   * Which of `locators` shows first — e.g. the start screen or a logged-in screen after launch. Public so a step can
   * branch on it. Waits on ONE combined `anyOf()` locator (one view-tree dump per poll), then names the candidate that
   * is shown. expect.poll() is used instead of findFirstVisible() because it retries a poll that throws: the iOS
   * agent's transient empty dumps right after launch make a plain waitFor() give up at once (live 2026-11-11).
   */
  async firstShown(locators: Locator[], timeout: number): Promise<Locator | undefined> {
    const combined = this.anyOf(locators).first();
    const shown = await expect
      .poll(() => combined.isVisible(), { timeout })
      .toBe(true)
      .then(
        () => true,
        () => false,
      );
    if (!shown) return undefined;
    for (const locator of locators) {
      if (await locator.isVisible().catch(() => false)) return locator;
    }
    return undefined;
  }

  /**
   * Which screen the launch opened: the logged-out start (`loggedOutAnchor`) or one of `keptSessionAnchors` — a login
   * kept because the app data could not be cleared (BrowserStack: later scenarios of one session). Anchors come from the
   * screens' own Page Objects (passed in by the launch step), which then resets a kept login through the app (Logout).
   * Locally under relaunch / reinstall the data is always cleared, so it finds the logged-out start and does nothing.
   */
  async startScreen(loggedOutAnchor: Locator, keptSessionAnchors: Locator[], timeout = 60_000): Promise<Locator> {
    const shown = await this.firstShown([loggedOutAnchor, ...keptSessionAnchors], timeout);
    if (!shown) throw new Error('Neither the logged-out start screen nor a logged-in screen appeared after the launch');
    if (shown === loggedOutAnchor) {
      await this.logInfo('App opened on the logged-out start screen');
    } else {
      await this.logInfo(`App opened with a kept login (data not cleared${this.dataCleared ? ' — unexpected' : ''})`);
    }
    return shown;
  }

  /** BrowserStack: the app is installed by the session — terminate (when running) and relaunch only. */
  private async launchOnBrowserStack(bundleId: string): Promise<void> {
    await this.terminateIfRunning(bundleId);
    await this.device.launchApp(bundleId, { noWaitAfter: true });
    if (this.isIOS()) await this.waitForUiTree();
    const firstLaunch = !AppLaunchPage.cloudSessionLaunched;
    AppLaunchPage.cloudSessionLaunched = true;
    if (firstLaunch) await this.acceptSystemPrompts();
    await this.logSuccess(
      `App launched on BrowserStack (${firstLaunch ? 'fresh install of this session' : 'relaunch'})`,
    );
  }

  /** iOS rejects terminating an app that is not running ("process of <id> not found", live 2026-11-12). */
  private async terminateIfRunning(bundleId: string): Promise<void> {
    try {
      await this.device.terminateApp(bundleId);
    } catch (error) {
      if (!/process of .* not found/i.test(String(error))) throw error;
    }
  }

  /**
   * Right after a cold launch the iOS agent answers the UI dump without `elements`, and Mobilewright's locators then
   * throw "Cannot read properties of undefined (reading 'map')" instead of retrying (live 2026-11-11). Poll until a
   * non-empty tree comes back. iOS only: right after `pm clear` Android's uiautomator dump fails while the permission
   * prompts come up, and acceptSystemPrompts() already tolerates that (a 30 s wait here failed the Android launch).
   */
  private async waitForUiTree(timeout = 30_000): Promise<void> {
    // expect.poll retries a dump that throws or comes back empty, with its own back-off (no literal sleep).
    await expect
      .poll(async () => (await this.screen.viewTree()).length, {
        timeout,
        message: `UI tree still empty ${timeout / 1000}s after launching the app`,
      })
      .toBeGreaterThan(0);
  }

  /**
   * Android / iOS simulator: clear in place. Real iOS device ("clearing app data is not supported on real iOS
   * devices"): wipe the data container through devicectl; reinstall from IOS_APP only when the container is unreachable.
   */
  private async clearDataOrReinstall(bundleId: string): Promise<void> {
    try {
      await this.device.clearAppData(bundleId);
      await this.logInfo(`Cleared app data of ${bundleId} (no reinstall)`);
      return;
    } catch (error) {
      if (!this.isIOS() || !/not supported/i.test(String(error))) throw error;
    }
    try {
      await this.wipeIosDataContainer(bundleId);
      await this.logInfo(`Wiped the app data container of ${bundleId} (real iOS device, no reinstall)`);
      return;
    } catch (error) {
      // An App Store / TestFlight build has no reachable container — reinstalling is the only other clean start.
      // Checked before uninstalling: without a build to reinstall, uninstalling would leave no app on the device.
      if (!this.appPath()) {
        throw new Error(
          `Could not wipe ${bundleId}'s data on the real iOS device (${String(error).trim()}) and IOS_APP is empty — ` +
            'install a developer-signed build or set IOS_APP to a device-signed .ipa',
          { cause: error },
        );
      }
    }
    await this.device.uninstallApp(bundleId);
    await this.device.installApp(this.appPath());
    await this.logInfo(`Reinstalled ${bundleId} from IOS_APP (real iOS device, clean app data)`);
  }

  /**
   * Empties a developer-signed app's data container on a real iPhone: Documents / Library / tmp are replaced with
   * empty folders through Xcode's devicectl — the same wipe as Android's `pm clear` (live 2026-11-11).
   */
  private async wipeIosDataContainer(bundleId: string): Promise<void> {
    const empty = mkdtempSync(join(tmpdir(), 'mw-empty-'));
    try {
      for (const folder of ['Documents', 'Library', 'tmp']) {
        await execFileAsync('xcrun', [
          'devicectl',
          'device',
          'copy',
          'to',
          '--device',
          this.device.id,
          '--domain-type',
          'appDataContainer',
          '--domain-identifier',
          bundleId,
          '--source',
          empty,
          '--destination',
          folder,
          '--remove-existing-content',
          'true',
          '--quiet',
        ]);
      }
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  }

  private resetMode(): ResetMode {
    const configuredMode = (process.env['APP_RESET'] ?? '').toLowerCase();
    if (configuredMode === 'reinstall' || configuredMode === 'relaunch') {
      if (configuredMode === 'reinstall' && !this.appPath()) {
        throw new Error('APP_RESET=reinstall needs ANDROID_APP / IOS_APP to point at the build to install');
      }
      return configuredMode;
    }
    return this.appPath() ? 'reinstall' : 'relaunch';
  }

  private appPath(): string {
    return this.isIOS() ? iosConfig.appPath : androidConfig.appPath;
  }

  /** Accept only OS-owned prompts so app dialogs stay on screen for assertions. */
  private registerSystemDialogHandler(): void {
    if (this.dialogHandlerRegistered) return;
    this.screen.on('dialog', async (dialog: Dialog) => {
      if (!dialog.isSystem()) return;
      // Dialog.accept() takes the first "_allow_" button — on Android's photos/media prompt that is "Allow limited
      // access", which opens the photo picker and sends the app to the background (live 2026-11-06). Prefer the
      // full-access captions; accept() only when none is shown.
      const caption = AppLaunchPage.FULL_ACCESS_CAPTIONS.find((c) =>
        dialog.buttons().some((b) => b.toLowerCase() === c.toLowerCase()),
      );
      await (caption ? dialog.tap(caption) : dialog.accept()).catch(() => undefined);
    });
    this.dialogHandlerRegistered = true;
  }
}
