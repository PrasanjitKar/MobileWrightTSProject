import { Locator, Screen } from 'mobilewright';
import { expect } from '@mobilewright/test';
import BasePage from './base.page';
import { HTMLSubStepLogger } from '../utils/htmlSubStepLogger';

/**
 * In-app "Access Location" screen shown after login — the TC's "store location access request" (user decision
 * 2026-12-07: an app screen, not an OS permission prompt). It is answered with "I'LL LOCATE THE STORE MANUALLY";
 * location services are never enabled.
 */
export class LocationAccessPage extends BasePage {
  constructor(screen: Screen, platform?: 'ios' | 'android', subStepLogger?: HTMLSubStepLogger) {
    super(screen, platform, subStepLogger);
  }

  // ==================== Locators ====================
  // Ported from Run4 (verified there 2026-12-07 by capture-flow: Run4 docs/dom-snapshots/login.flow.mjs → login.android.probes.json) (03-location-access)

  get accessLocationTitle(): Locator {
    return this.screen.getByLabel('Access Location', { exact: true });
  }

  get locateManuallyButton(): Locator {
    return this.screen.getByRole('button', { name: this.exactName("I'LL LOCATE THE STORE MANUALLY") });
  }

  // ==================== Actions ====================

  /** `storeListAnchor` comes from StoreSelectionPage (the step passes it in). */
  async chooseToLocateStoreManually(storeListAnchor: Locator): Promise<void> {
    await this.tapAndExpect(this.locateManuallyButton, storeListAnchor, { hint: "I'LL LOCATE THE STORE MANUALLY" });
    await this.logSuccess('Chose to locate the store manually');
  }

  // ==================== Validations ====================

  async verifyLocationAccessRequestDisplayed(): Promise<void> {
    await expect(this.accessLocationTitle).toBeVisible({ timeout: 45_000 }); // shown after the login round trip
    await expect(this.locateManuallyButton).toBeVisible();
    await this.logSuccess('Store location access request is displayed');
  }
}
