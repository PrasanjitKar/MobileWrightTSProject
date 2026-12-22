import type { Device } from 'mobilewright';

/**
 * During screen transitions the iOS agent sometimes answers the UI dump without `elements`, and driver-mobilecli
 * (0.0.67, still in 0.0.69) then throws "Cannot read properties of undefined (reading 'map')" from every locator,
 * expect() and dialog check — which fails the step at once instead of polling (live 2026-11-12: login step).
 * Re-dumps for up to `retryFor` ms; a real failure still surfaces after that.
 */
export function guardIosViewTree(device: Device, retryFor = 5_000): void {
  const driver = device.driver as { getViewHierarchy: () => Promise<unknown> };
  const original = driver.getViewHierarchy.bind(driver);
  driver.getViewHierarchy = async () => {
    const deadline = Date.now() + retryFor;
    for (;;) {
      try {
        return await original();
      } catch (error) {
        const emptyDump = error instanceof TypeError && /reading 'map'/.test(error.message);
        if (!emptyDump || Date.now() >= deadline) throw error;
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }
  };
}
