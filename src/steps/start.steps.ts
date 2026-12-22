import { Then } from '../helper/hooks';
import { ScenarioContext } from '../utils/ScenarioContext';

// TC_APP_LAUNCH_001 — Install and open the app
// (install, launch and OS-prompt handling are the shared "the app is launched" step in app-launch.steps.ts)

Then('the app is open in the foreground', async function (this: ScenarioContext) {
  await this.startPage.verifyAppOpenOnStartScreen();
});
