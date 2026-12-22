import { Locator, Screen } from 'mobilewright';
import { expect } from '@mobilewright/test';
import BasePage from './base.page';
import { HTMLSubStepLogger } from '../utils/htmlSubStepLogger';

/**
 * The app's first screen after install / launch, logged out ("Have an account?" → LOGIN, "New to SmartFun?" → SIGN UP).
 * Library: docs/ui-snapshots/mobile/android/start.md.
 */
export class StartPage extends BasePage {
  constructor(screen: Screen, platform?: 'ios' | 'android', subStepLogger?: HTMLSubStepLogger) {
    super(screen, platform, subStepLogger);
  }

  // ==================== Locators ====================
  // Verified 2026-12-22 by capture-flow — docs/dom-snapshots/app-launch.flow.mjs → app-launch.android.probes.json
  // (step 01-start: loginButton = 1, signUpButton = 1). Android only; iOS not targeted yet.

  /** Anchor of the logged-out start screen — `- android.widget.Button "LOGIN"`. */
  get loginButton(): Locator {
    return this.screen.getByRole('button', { name: this.exactName('LOGIN') });
  }

  /** `- android.widget.Button "SIGN UP"`. */
  get signUpButton(): Locator {
    return this.screen.getByRole('button', { name: this.exactName('SIGN UP') });
  }

  // ==================== Actions ====================

  /** Opens the email / password login screen. `loginScreenAnchor` comes from LoginPage (the step passes it in). */
  async chooseToLogIn(loginScreenAnchor: Locator): Promise<void> {
    await this.tapAndExpect(this.loginButton, loginScreenAnchor, { hint: 'LOGIN' });
    await this.logSuccess('Login screen opened');
  }

  // ==================== Validations ====================

  /**
   * The app is open in the foreground on its first screen. Both start-screen controls are visible only when the app
   * owns the foreground (an OS prompt or the launcher would hide them). Generous timeout: first launch after install.
   */
  async verifyAppOpenOnStartScreen(): Promise<void> {
    await expect(this.loginButton).toBeVisible({ timeout: 60_000 });
    await expect(this.signUpButton).toBeVisible();
    await this.logSuccess('The app is open in the foreground on its start screen');
  }
}
