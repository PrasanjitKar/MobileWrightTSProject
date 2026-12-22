import { Locator, Screen } from 'mobilewright';
import { expect } from '@mobilewright/test';
import BasePage from './base.page';
import { HTMLSubStepLogger } from '../utils/htmlSubStepLogger';

/**
 * Dashboard = the logged-in Home tab (tab 1 of 3: Home / My Orders / More) with My Cards, Promotions, Quick Links,
 * RECHARGE NOW and CARD DETAILS. The app shows no "Dashboard" caption; it is identified by these stable captions only —
 * never by the customer's name or card number (account data).
 */
export class DashboardPage extends BasePage {
  constructor(screen: Screen, platform?: 'ios' | 'android', subStepLogger?: HTMLSubStepLogger) {
    super(screen, platform, subStepLogger);
  }

  // ==================== Locators ====================
  // Ported from Run4 (verified there 2026-12-07 by capture-flow: Run4 docs/dom-snapshots/login.flow.mjs → login.android.probes.json) (06-dashboard)

  get homeTab(): Locator {
    return this.screen.getByRole('button', { name: this.exactName('Home\nTab 1 of 3') });
  }

  get myOrdersTab(): Locator {
    return this.screen.getByRole('button', { name: this.exactName('My Orders\nTab 2 of 3') });
  }

  get rechargeNowButton(): Locator {
    return this.screen.getByRole('button', { name: this.exactName('RECHARGE NOW') });
  }

  get cardDetailsButton(): Locator {
    return this.screen.getByRole('button', { name: this.exactName('CARD DETAILS') });
  }

  // ==================== Validations ====================

  async verifyDashboardDisplayed(): Promise<void> {
    await expect(this.homeTab).toBeVisible({ timeout: 45_000 });
    await expect(this.myOrdersTab).toBeVisible();
    await expect(this.rechargeNowButton).toBeVisible();
    await expect(this.cardDetailsButton).toBeVisible();
    await this.logSuccess('Dashboard is displayed');
  }
}
