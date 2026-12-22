import { test as mobilewrightTest } from '@mobilewright/test';
import { mergeTests, type TestInfo } from '@playwright/test';
import { test as bddTest } from 'playwright-bdd';
import { ScenarioContext } from '../utils/ScenarioContext';
import { guardIosViewTree } from '../utils/iosViewTreeGuard';

const base = mergeTests(bddTest, mobilewrightTest);

export const test = base.extend<{ world: ScenarioContext }>({
  world: [
    async ({ screen, platform, device, bundleId, installApps }, use, testInfo: TestInfo) => {
      if (platform === 'ios') guardIosViewTree(device);
      const world = new ScenarioContext();
      world.screen = screen;
      world.platform = platform;
      world.device = device;
      world.bundleId = bundleId;
      world.installApps = installApps;
      world.testInfo = testInfo;
      await use(world);
    },
    { scope: 'test' },
  ],
});
