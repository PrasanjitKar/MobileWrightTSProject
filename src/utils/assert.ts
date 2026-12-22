import { expect } from '@mobilewright/test';
import type { Locator } from 'mobilewright';
import type { ISoftAssertState } from './ScenarioContext';
import type { HTMLSubStepLogger } from './htmlSubStepLogger';

/**
 * Hard (`assert*`, throw) and soft (`softAssert*`, recorded on the ScenarioContext and raised by the After hook)
 * assertions. Every locator check wraps a retrying `expect` from `@mobilewright/test`.
 */
export default class Assert {
  static async assertVisible(locator: Locator, desc: string, logger?: HTMLSubStepLogger, timeout?: number) {
    await this.verify(
      () => expect(locator).toBeVisible({ timeout }),
      `${desc} is visible`,
      `${desc} is not visible`,
      logger,
    );
  }

  static async softAssertVisible(
    locator: Locator,
    desc: string,
    state: ISoftAssertState,
    logger?: HTMLSubStepLogger,
    timeout?: number,
  ) {
    await this.verify(
      () => expect(locator).toBeVisible({ timeout }),
      `${desc} is visible`,
      `${desc} is not visible`,
      logger,
      state,
    );
  }

  static async assertHidden(locator: Locator, desc: string, logger?: HTMLSubStepLogger, timeout?: number) {
    await this.verify(
      () => expect(locator).toBeHidden({ timeout }),
      `${desc} is hidden`,
      `${desc} is still visible`,
      logger,
    );
  }

  static async assertText(locator: Locator, expected: string, desc: string, logger?: HTMLSubStepLogger) {
    await this.verify(
      () => expect(locator).toHaveText(expected),
      `${desc} has text "${expected}"`,
      `${desc} does not have text "${expected}"`,
      logger,
    );
  }

  static async softAssertText(
    locator: Locator,
    expected: string,
    desc: string,
    state: ISoftAssertState,
    logger?: HTMLSubStepLogger,
  ) {
    await this.verify(
      () => expect(locator).toHaveText(expected),
      `${desc} has text "${expected}"`,
      `${desc} does not have text "${expected}"`,
      logger,
      state,
    );
  }

  static async assertContainsText(locator: Locator, expected: string, desc: string, logger?: HTMLSubStepLogger) {
    await this.verify(
      () => expect(locator).toContainText(expected),
      `${desc} contains "${expected}"`,
      `${desc} does not contain "${expected}"`,
      logger,
    );
  }

  static async assertEnabled(locator: Locator, desc: string, logger?: HTMLSubStepLogger, timeout?: number) {
    await this.verify(
      () => expect(locator).toBeEnabled({ timeout }),
      `${desc} is enabled`,
      `${desc} is not enabled`,
      logger,
    );
  }

  static async assertValue(locator: Locator, expected: string, desc: string, logger?: HTMLSubStepLogger) {
    await this.verify(
      () => expect(locator).toHaveValue(expected),
      `${desc} has value "${expected}"`,
      `${desc} does not have value "${expected}"`,
      logger,
    );
  }

  static async assertEquals<T>(actual: T, expected: T, desc: string, logger?: HTMLSubStepLogger) {
    await this.verify(
      () => expect(actual).toEqual(expected),
      `${desc} equals ${String(expected)}`,
      `${desc}: expected ${String(expected)} but was ${String(actual)}`,
      logger,
    );
  }

  static async softAssertEquals<T>(
    actual: T,
    expected: T,
    desc: string,
    state: ISoftAssertState,
    logger?: HTMLSubStepLogger,
  ) {
    await this.verify(
      () => expect(actual).toEqual(expected),
      `${desc} equals ${String(expected)}`,
      `${desc}: expected ${String(expected)} but was ${String(actual)}`,
      logger,
      state,
    );
  }

  static async assertCount(locator: Locator, expected: number, desc: string, logger?: HTMLSubStepLogger) {
    await this.verify(
      () => expect(locator).toHaveCount(expected),
      `${desc} count is ${expected}`,
      `${desc} count is not ${expected}`,
      logger,
    );
  }

  private static async verify(
    assertion: () => Promise<void> | void,
    ok: string,
    failure: string,
    logger?: HTMLSubStepLogger,
    softState?: ISoftAssertState,
  ): Promise<void> {
    try {
      await assertion();
      await logger?.success(ok);
    } catch (error) {
      if (!softState) {
        await logger?.failure(failure);
        throw error;
      }
      const step = softState.currentStep || 'Unknown step';
      softState.currentStepHasSoftFailure = true;
      softState.softAssertStepFailures.push({ step, message: failure });
      softState.softAssertErrors.push(`[${step}] ${failure}`);
      await logger?.softFailure(`SOFT ASSERT FAILED: ${failure}`);
    }
  }
}
