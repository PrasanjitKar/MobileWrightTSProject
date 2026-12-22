import type { TestInfo } from '@playwright/test';
import type { Device, Screen } from 'mobilewright';
import type { Logger } from 'winston';
import { HTMLSubStepLogger } from './htmlSubStepLogger';
import { AppLaunchPage } from '../pages/app-launch.page';
import { StartPage } from '../pages/start.page';
import { LoginPage } from '../pages/login.page';
import { LocationAccessPage } from '../pages/location-access.page';
import { StoreSelectionPage } from '../pages/store-selection.page';
import { DashboardPage } from '../pages/dashboard.page';

export interface ISoftAssertState {
  currentStep: string;
  softAssertErrors: string[];
  softAssertStepFailures: Array<{ step: string; message: string }>;
  currentStepHasSoftFailure: boolean;
  currentStepHasWarning: boolean;
}

export class ScenarioContext implements ISoftAssertState {
  // injected by the world fixture
  screen!: Screen;
  device!: Device;
  platform?: 'ios' | 'android';
  bundleId?: string;
  installApps?: string | string[];
  testInfo!: TestInfo;

  logger?: Logger;
  subStepLogger?: HTMLSubStepLogger;
  testData: Record<string, unknown> = {};
  env = '';
  scenarioStart = 0;

  currentStep = '';
  softAssertErrors: string[] = [];
  softAssertStepFailures: Array<{ step: string; message: string }> = [];
  currentStepHasSoftFailure = false;
  currentStepHasWarning = false;

  // ===== Page Objects (lazy, one instance per scenario) =====
  // The generation agent adds one private field + lazy getter per module Page Object, in this same shape.
  private _appLaunchPage?: AppLaunchPage;

  get appLaunchPage(): AppLaunchPage {
    if (!this._appLaunchPage)
      this._appLaunchPage = new AppLaunchPage(
        this.screen,
        this.platform,
        this.subStepLogger,
        this.device,
        this.bundleId,
      );
    return this._appLaunchPage;
  }

  private _startPage?: StartPage;

  get startPage(): StartPage {
    if (!this._startPage) this._startPage = new StartPage(this.screen, this.platform, this.subStepLogger);
    return this._startPage;
  }

  private _loginPage?: LoginPage;

  get loginPage(): LoginPage {
    if (!this._loginPage) this._loginPage = new LoginPage(this.screen, this.platform, this.subStepLogger);
    return this._loginPage;
  }

  private _locationAccessPage?: LocationAccessPage;

  get locationAccessPage(): LocationAccessPage {
    if (!this._locationAccessPage)
      this._locationAccessPage = new LocationAccessPage(this.screen, this.platform, this.subStepLogger);
    return this._locationAccessPage;
  }

  private _storeSelectionPage?: StoreSelectionPage;

  get storeSelectionPage(): StoreSelectionPage {
    if (!this._storeSelectionPage)
      this._storeSelectionPage = new StoreSelectionPage(this.screen, this.platform, this.subStepLogger);
    return this._storeSelectionPage;
  }

  private _dashboardPage?: DashboardPage;

  get dashboardPage(): DashboardPage {
    if (!this._dashboardPage) this._dashboardPage = new DashboardPage(this.screen, this.platform, this.subStepLogger);
    return this._dashboardPage;
  }

  startStep(step: string): void {
    this.currentStep = step;
    this.currentStepHasSoftFailure = false;
    this.currentStepHasWarning = false;
  }

  endStep(): void {
    this.startStep('');
  }

  resetSoftAssertState(): void {
    this.softAssertErrors = [];
    this.softAssertStepFailures = [];
    this.endStep();
  }

  async attach(data: Buffer | string, mediaType = 'text/plain'): Promise<void> {
    const name = mediaType.startsWith('image/') ? 'screenshot' : mediaType === 'text/html' ? 'sub-step' : 'attachment';
    await this.testInfo.attach(name, { body: data, contentType: mediaType });
  }
}
