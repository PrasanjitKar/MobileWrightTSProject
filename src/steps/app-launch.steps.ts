import { Given } from '../helper/hooks';
import { ScenarioContext } from '../utils/ScenarioContext';

// Shared precondition for every scenario. The generation agent adds module steps in src/steps/<module>.steps.ts.
// Apps with a login: the generation agent extends this step with the kept-login reset (BrowserStack sessions keep the
// login between scenarios) — after launchFresh(): const start = await this.appLaunchPage.startScreen(<loggedOutAnchor>,
// [<kept-session anchors>]); on a kept-session anchor walk to Logout (agent → "Kept-login reset").

Given('the app is launched', async function (this: ScenarioContext) {
  await this.appLaunchPage.launchFresh();
});

// Same start as "the app is launched" under relaunch (data cleared once per scenario); kept so features that name the
// clear explicitly still work. Under reinstall the reinstall itself gives the clean state.
Given('the app is launched with its data cleared', async function (this: ScenarioContext) {
  await this.appLaunchPage.clearAppData();
  await this.appLaunchPage.launchFresh();
});
