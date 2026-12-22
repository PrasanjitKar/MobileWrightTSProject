import { Locator, Screen } from 'mobilewright';
import { expect } from '@mobilewright/test';
import BasePage from './base.page';
import { HTMLSubStepLogger } from '../utils/htmlSubStepLogger';

/** "Select Location" store list (Search, "Locate nearest store using GPS", one button per store, CONFIRM LOCATION). */
export class StoreSelectionPage extends BasePage {
  constructor(screen: Screen, platform?: 'ios' | 'android', subStepLogger?: HTMLSubStepLogger) {
    super(screen, platform, subStepLogger);
  }

  // ==================== Locators ====================
  // Ported from Run4 (verified there 2026-12-07 by capture-flow: Run4 docs/dom-snapshots/login.flow.mjs → login.android.probes.json)
  // (04-store-selection, 05-store-chosen)

  get selectLocationTitle(): Locator {
    return this.screen.getByLabel('Select Location', { exact: true });
  }

  /** One store entry by its exact name (exact match: "SKIMMERSITEA" never matches "SKIMMERSITEB"). */
  storeOption(storeName: string): Locator {
    return this.screen.getByRole('button', { name: this.exactName(storeName) });
  }

  get confirmLocationButton(): Locator {
    return this.screen.getByRole('button', { name: this.exactName('CONFIRM LOCATION') });
  }

  // ==================== Actions ====================

  /**
   * Picks the store and confirms it. `dashboardAnchor` comes from DashboardPage (the step passes it in).
   * The store entry is a row resolved by its own name, so it is tapped plainly (never self-healed).
   */
  async chooseStore(storeName: string, dashboardAnchor: Locator): Promise<void> {
    await expect(this.storeOption(storeName)).toBeVisible({ timeout: 30_000 });
    await this.tap(this.storeOption(storeName));
    await this.logInfo(`Store "${storeName}" chosen`);
    await this.tapAndExpect(this.confirmLocationButton, dashboardAnchor, {
      hint: 'CONFIRM LOCATION',
      perAttemptTimeout: 15_000,
    });
    await this.logSuccess(`Store "${storeName}" confirmed`);
  }

  // ==================== Validations ====================

  async verifyStoreListDisplayed(): Promise<void> {
    await expect(this.selectLocationTitle).toBeVisible({ timeout: 30_000 });
    await this.logSuccess('Store list is displayed');
  }
}
