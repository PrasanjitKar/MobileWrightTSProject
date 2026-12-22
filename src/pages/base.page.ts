import { Locator, Screen } from 'mobilewright';
import { HTMLSubStepLogger } from '../utils/htmlSubStepLogger';
import { findHealedLocator } from '../utils/SelfHealer';

export interface SwipeOptions {
  direction: 'up' | 'down' | 'left' | 'right';
  distance?: number;
  duration?: number;
  startX?: number;
  startY?: number;
}

export interface ScrollToEndOptions {
  maxSwipes?: number; // default 10
  direction?: SwipeOptions['direction']; // default 'up' — reveals content below the fold
  duration?: number;
  settleDelay?: number; // default 600 ms — the only permitted literal wait
}

type Box = { x: number; y: number; width: number; height: number };

export default class BasePage {
  protected readonly DEFAULT_TIMEOUT = 10_000;

  constructor(
    protected readonly screen: Screen,
    protected readonly platform?: 'ios' | 'android',
    protected readonly subStepLogger?: HTMLSubStepLogger,
  ) {}

  // ---------- platform ----------
  protected isAndroid(): boolean {
    return this.platform === 'android';
  }

  protected isIOS(): boolean {
    return this.platform === 'ios';
  }

  // ---------- report badges ----------
  protected async logInfo(msg: string): Promise<void> {
    await this.subStepLogger?.info(msg);
  }
  protected async logSuccess(msg: string): Promise<void> {
    await this.subStepLogger?.success(msg);
  }
  protected async logWarning(msg: string): Promise<void> {
    await this.subStepLogger?.warning(msg);
  }
  protected async logFailure(msg: string): Promise<void> {
    await this.subStepLogger?.logFailure(msg);
  }

  // ---------- actions (Mobilewright auto-waits; timeout only overrides the default) ----------
  async tap(locator: Locator, timeout = this.DEFAULT_TIMEOUT): Promise<void> {
    await locator.tap({ timeout });
  }

  async doubleTap(locator: Locator, timeout = this.DEFAULT_TIMEOUT): Promise<void> {
    await locator.doubleTap({ timeout });
  }

  async longPress(locator: Locator, duration?: number, timeout = this.DEFAULT_TIMEOUT): Promise<void> {
    await locator.longPress({ duration, timeout });
  }

  async fill(locator: Locator, value: string, timeout = this.DEFAULT_TIMEOUT): Promise<void> {
    await locator.fill(value, { timeout });
  }

  /**
   * Fill a credential or personal value without it reaching any report. Mobilewright records every locator action
   * as a step titled `locator.fill("<value>")`, which lands in the HTML report, Allure results and trace (review
   * finding, 2026-10-27). Clearing `_stepFn` on this one locator instance turns that recording off for this call.
   * `_stepFn` is declared on `Locator` but underscore-prefixed — re-check after every Mobilewright upgrade.
   */
  async fillSensitive(locator: Locator, value: string, timeout = this.DEFAULT_TIMEOUT): Promise<void> {
    locator._stepFn = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      await locator.fill(value, { timeout });
      // Verify the text landed (live 2026-10-28: on a loaded emulator the password field stayed empty after fill()).
      // Compare lengths only — masked fields read back as "•••", and the value itself must never be logged.
      // getValue() reads the field's own value; when a field exposes none, getText() (the read-back used since
      // 2026-10-28) is the fallback.
      const readBack = await locator.getValue({ timeout }).catch(() => '');
      const landed = (readBack || (await locator.getText({ timeout }).catch(() => ''))).length;
      if (landed === value.length) return;
      await this.logWarning(`Field read back ${landed} of ${value.length} characters (attempt ${attempt}) — retyping`);
    }
    throw new Error('fillSensitive: the field did not accept the value after 2 attempts');
  }

  // ---------- self-healing ----------
  async tapWithHeal(locator: Locator, hint: string, timeout = this.DEFAULT_TIMEOUT): Promise<void> {
    try {
      await locator.tap({ timeout });
    } catch (error) {
      const healed = await this.heal(hint, error);
      await healed.tap({ timeout });
    }
  }

  async fillWithHeal(locator: Locator, hint: string, value: string, timeout = this.DEFAULT_TIMEOUT): Promise<void> {
    try {
      await locator.fill(value, { timeout });
    } catch (error) {
      const healed = await this.heal(hint, error);
      await healed.fill(value, { timeout });
    }
  }

  private async heal(hint: string, originalError: unknown): Promise<Locator> {
    const healed = await findHealedLocator(this.screen, hint);
    if (!healed) throw originalError;
    await this.logWarning(`Self-healed "${hint}": primary locator failed — update the Page Object`);
    return healed;
  }

  /** Whole-name match for getByRole, which takes no `exact` option: "LOGIN" must not match "LOGIN WITH OTP". */
  protected exactName(name: string): RegExp {
    return new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
  }

  // ---------- navigation ----------
  /**
   * Tap a control that navigates, then prove the destination appeared; retry when the tap was dropped.
   * Flutter ignores pointer events while a route transition is still animating, so a tap issued the moment a
   * screen's widgets become visible can be silently lost (confirmed live 2026-10-27: Semnox Account screen Back
   * arrow). Never a fixed sleep — each attempt waits for the destination anchor, and the first success returns.
   * Only for taps WITHOUT side effects: never use it for pay / submit / add-to-cart / delete (a retry can repeat them).
   */
  async tapAndExpect(
    target: Locator,
    destination: Locator,
    {
      attempts = 3,
      perAttemptTimeout = 5_000,
      hint,
    }: { attempts?: number; perAttemptTimeout?: number; hint?: string } = {},
  ): Promise<void> {
    for (let attempt = 1; attempt <= attempts; attempt++) {
      if (await target.isVisible().catch(() => false)) {
        if (hint) await this.tapWithHeal(target, hint);
        else await target.tap();
      }
      const arrived = await destination.waitFor({ state: 'visible', timeout: perAttemptTimeout }).then(
        () => true,
        () => false,
      );
      if (arrived) {
        if (attempt > 1) await this.logWarning(`Navigation needed ${attempt} taps (tap dropped during a transition)`);
        return;
      }
    }
    throw new Error(`Tap did not reach the expected screen after ${attempts} attempts`);
  }

  // ---------- multi-candidate helpers ----------
  /** One combined locator → one view-tree dump per poll instead of one per candidate. */
  protected anyOf(locators: Locator[]): Locator {
    if (!locators.length) throw new Error('anyOf() requires at least one locator');
    return locators.reduce((combined, next) => combined.or(next));
  }

  protected async findFirstVisible(locators: Locator[], timeout: number): Promise<Locator | undefined> {
    try {
      await this.anyOf(locators).first().waitFor({ state: 'visible', timeout });
    } catch {
      return undefined;
    }
    for (const locator of locators) {
      if (await locator.isVisible().catch(() => false)) return locator;
    }
    return undefined;
  }

  protected async boundingBox(locator: Locator, timeout = 500): Promise<Box | null> {
    try {
      return await locator.boundingBox({ timeout });
    } catch {
      return null;
    }
  }

  protected async findFirstTappable(locators: Locator[], timeout: number): Promise<Locator | undefined> {
    const deadline = Date.now() + timeout;
    do {
      for (const locator of locators) {
        const box = await this.boundingBox(locator, Math.min(500, Math.max(1, deadline - Date.now())));
        if (box && box.width > 0 && box.height > 0) return locator;
      }
    } while (Date.now() < deadline);
    return undefined;
  }

  /**
   * A control below the fold of a scrollable dialog can report as visible with a thin clipped box at the
   * screen edge, so visibility cannot decide whether to scroll. Swipe until the target's box stops moving.
   */
  protected async scrollToEndAndFind(
    locators: Locator[],
    options: ScrollToEndOptions = {},
  ): Promise<Locator | undefined> {
    const maxSwipes = options.maxSwipes ?? 10;
    let target = await this.findFirstTappable(locators, 2_000);
    let previous = target ? await this.boundingBox(target) : null;

    for (let i = 0; i < maxSwipes; i++) {
      try {
        await this.screen.swipe(options.direction ?? 'up', { duration: options.duration });
      } catch {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, options.settleDelay ?? 600)); // settle after swipe
      target ??= await this.findFirstTappable(locators, 1_000);
      const current = target ? await this.boundingBox(target) : null;
      if (previous && current && JSON.stringify(previous) === JSON.stringify(current)) return target;
      previous = current;
    }
    return target;
  }

  // ---------- gestures ----------
  async swipeScreen(options: SwipeOptions): Promise<void> {
    await this.screen.swipe(options.direction, options);
  }

  async swipeElement(locator: Locator, direction: SwipeOptions['direction']): Promise<void> {
    await locator.swipe({ direction });
  }

  async scrollIntoView(locator: Locator): Promise<void> {
    await locator.scrollIntoViewIfNeeded();
  }

  async takeScreenshot(path?: string): Promise<Buffer> {
    return this.screen.screenshot({ path });
  }
}
