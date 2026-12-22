import { Then, When } from '../helper/hooks';
import { ScenarioContext } from '../utils/ScenarioContext';
import { resolveTestDataToken } from '../utils/testData';

// Customer login → store location access request → manual store selection → Dashboard.
// Ported from Run4 (TC_SEMNOX_001). Values may be literals or "td.<column>" / "td.password.<role>" tokens.

When('the customer chooses to log in', async function (this: ScenarioContext) {
  await this.startPage.chooseToLogIn(this.loginPage.emailCaption);
});

When(
  'the customer logs in with email {string} and password {string}',
  async function (this: ScenarioContext, email: string, password: string) {
    await this.loginPage.login(
      resolveTestDataToken(this.testData, email),
      resolveTestDataToken(this.testData, password),
      this.locationAccessPage.accessLocationTitle,
    );
  },
);

Then('the store location access request is displayed', async function (this: ScenarioContext) {
  await this.locationAccessPage.verifyLocationAccessRequestDisplayed();
});

When('the customer chooses the store {string} manually', async function (this: ScenarioContext, store: string) {
  await this.locationAccessPage.chooseToLocateStoreManually(this.storeSelectionPage.selectLocationTitle);
  await this.storeSelectionPage.chooseStore(resolveTestDataToken(this.testData, store), this.dashboardPage.homeTab);
});

Then('the Dashboard is displayed', async function (this: ScenarioContext) {
  await this.dashboardPage.verifyDashboardDisplayed();
});
