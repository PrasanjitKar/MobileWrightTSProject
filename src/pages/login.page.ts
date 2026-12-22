import { Locator, Screen } from 'mobilewright';
import { expect } from '@mobilewright/test';
import BasePage from './base.page';
import { HTMLSubStepLogger } from '../utils/htmlSubStepLogger';

/** Email / password login screen ("Enter registered email", "Password", LOGIN — not LOGIN WITH OTP). */
export class LoginPage extends BasePage {
  constructor(screen: Screen, platform?: 'ios' | 'android', subStepLogger?: HTMLSubStepLogger) {
    super(screen, platform, subStepLogger);
  }

  // ==================== Locators ====================
  // Ported from Run4 (verified there 2026-12-07 by capture-flow: Run4 docs/dom-snapshots/login.flow.mjs → login.android.probes.json) (02-login-form)

  get emailCaption(): Locator {
    return this.screen.getByLabel('Enter registered email', { exact: true });
  }

  get emailField(): Locator {
    // Unlabelled field under the "Enter registered email" caption; base pinned by `counts` textfields = 2 in Phase 0.
    return this.screen.getByRole('textfield').nth(0);
  }

  get passwordField(): Locator {
    // Unlabelled field under the "Password" caption; base pinned by `counts` textfields = 2 in Phase 0.
    return this.screen.getByRole('textfield').nth(1);
  }

  get loginButton(): Locator {
    return this.screen.getByRole('button', { name: this.exactName('LOGIN') }); // not "LOGIN WITH OTP"
  }

  // ==================== Actions ====================

  /** `nextScreenAnchor` comes from the destination's Page Object (the step passes it in). */
  async login(email: string, password: string, nextScreenAnchor: Locator): Promise<void> {
    await this.fillSensitive(this.emailField, email);
    await this.fillSensitive(this.passwordField, password);
    await this.logInfo('Credentials entered');
    // Login reaches the backend: allow a generous wait per attempt before a dropped tap is retried.
    await this.tapAndExpect(this.loginButton, nextScreenAnchor, { hint: 'LOGIN', perAttemptTimeout: 20_000 });
    await this.logSuccess('Logged in');
  }

  // ==================== Validations ====================

  async verifyLoginScreenDisplayed(): Promise<void> {
    await expect(this.emailCaption).toBeVisible({ timeout: 30_000 });
    await this.logSuccess('Login screen is displayed');
  }
}
