import fs from 'fs';
import path from 'path';
import type { TestInfo } from '@playwright/test';
import { createLogger } from 'winston';
import { createBdd } from 'playwright-bdd';
import { test } from './test-fixtures';
import { ScenarioContext } from '../utils/ScenarioContext';
import { HTMLSubStepLogger } from '../utils/htmlSubStepLogger';
import { CSVParser } from '../utils/CSVParser';
import { loadPasswordsMap } from '../utils/passwordResolver';
import logger, { logFilePath, options } from '../utils/logger';
import { ConfigurationManager } from '../config/ConfigurationManager';
import { ResultStore } from '../report/email-html/result-store';
import { HtmlEmailReport } from '../report/email-html/html-report';

export const { Given, When, Then, Before, After, BeforeAll, AfterAll, BeforeStep, AfterStep } = createBdd(test, {
  worldFixture: 'world',
});

type BddAuto = {
  $testInfo: TestInfo;
  $tags: string[];
  $step: { title: string; error?: unknown };
  $bddContext: { featureUri: string; tags: string[] };
};

BeforeAll(async function () {
  // The email-report results are cleared once per run by src/report/email-html/global-setup.ts, not here:
  // BeforeAll runs again in every new worker.
  fs.mkdirSync(ConfigurationManager.config().screenshotPath, { recursive: true });
});

Before(async function (this: ScenarioContext, { $tags }: Pick<BddAuto, '$tags'>) {
  const config = ConfigurationManager.config();
  this.scenarioStart = Date.now();
  this.env = config.envName;
  this.resetSoftAssertState();
  this.logger = createLogger(options(scenarioLogName(this.testInfo)));
  this.subStepLogger = new HTMLSubStepLogger((data, mediaType) => this.attach(data, mediaType), this, this.logger);

  const keyTag = $tags.find((t) => t.startsWith('@Key:'));
  if (!keyTag) {
    this.testData = {};
    return;
  }
  const dataFileTag = $tags.find((t) => t.startsWith('@DataFile:'));
  if (!dataFileTag) throw new Error(`Scenario uses ${keyTag} but has no @DataFile: tag`);

  const key = keyTag.replace('@Key:', '').trim();
  const file = path.resolve(process.cwd(), dataFileTag.replace('@DataFile:', '').trim());
  if (!fs.existsSync(file)) throw new Error(`Data file not found: ${file}`);

  const rows =
    path.extname(file).toLowerCase() === '.json'
      ? (JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>[])
      : await CSVParser.parseData(file, '|');
  const row = rows.find(
    (r) =>
      String(r['Key'] ?? '').trim() === key &&
      String(r['Env'] ?? '')
        .trim()
        .toLowerCase() === config.envName.toLowerCase(),
  );
  if (!row) throw new Error(`No data for Key="${key}" Env="${config.envName}" in ${file}`);

  this.testData = { ...row, password: loadPasswordsMap() };
});

BeforeStep(async function (this: ScenarioContext, { $step }: Pick<BddAuto, '$step'>) {
  this.startStep(maskPasswords($step.title));
  await this.subStepLogger?.info(`Step started → ${this.currentStep}`);
});

AfterStep(async function (this: ScenarioContext, { $step }: Pick<BddAuto, '$step'>) {
  const stepText = maskPasswords($step.title);
  if ($step.error) {
    this.logger?.error(`Step failed: ${stepText}`);
    await this.subStepLogger?.logFailure(`Step failed → ${stepText}`);
    try {
      // Native screens have no browser page — capture from the Mobilewright screen. Attached under a name that
      // says which step failed, so it appears on that step in the HTML and Allure reports.
      const file = path.join(
        ConfigurationManager.config().screenshotPath,
        `${this.testInfo.testId.slice(0, 8)}_${safe(stepText)}.png`,
      );
      await this.screen.screenshot({ path: file });
      await this.testInfo.attach(`failure-screenshot — ${stepText}`, { path: file, contentType: 'image/png' });
    } catch (err) {
      logger.warn(`Step-failure screenshot not captured: ${String(err)}`);
    }
  } else if (this.currentStepHasSoftFailure) {
    await this.subStepLogger?.logFailure(`Step soft-failed → ${stepText}`);
  } else if (this.currentStepHasWarning) {
    await this.subStepLogger?.warning(`Step has warning → ${stepText}`);
  }
  this.endStep();
});

After({ timeout: 120_000 }, async function (this: ScenarioContext, { $bddContext }: Pick<BddAuto, '$bddContext'>) {
  const end = Date.now();
  const softFailures = [...this.softAssertStepFailures];
  const passed = this.testInfo.status === 'passed';

  try {
    // Final state of the app (passed or failed) — the last thing a reviewer sees in the report.
    await this.testInfo.attach(passed ? 'final-screenshot' : 'final-screenshot (failed)', {
      body: await this.screen.screenshot(),
      contentType: 'image/png',
    });
  } catch (err) {
    logger.warn(`Final screenshot not captured: ${String(err)}`);
  }

  ResultStore.add({
    module: path.basename($bddContext.featureUri, '.feature'),
    platform: this.testInfo.project.name,
    name: this.testInfo.title,
    status:
      passed && softFailures.length
        ? 'FAILED'
        : passed
          ? 'PASSED'
          : this.testInfo.status === 'skipped'
            ? 'SKIPPED'
            : 'FAILED',
    duration: end - this.scenarioStart,
    error: this.testInfo.error?.message ?? softFailures.map((f) => f.message).join('\n'),
    startTime: new Date(this.scenarioStart).toLocaleTimeString('en-GB', { hour12: false }),
    endTime: new Date(end).toLocaleTimeString('en-GB', { hour12: false }),
  });

  this.resetSoftAssertState();
  await closeLogger(this.logger); // one file transport per scenario — flush and release it
  if (!passed || softFailures.length) {
    // Failed scenario: put its log next to the screenshots and error in the HTML and Allure reports.
    const logFile = logFilePath(scenarioLogName(this.testInfo));
    if (fs.existsSync(logFile)) {
      await this.testInfo.attach('scenario-log', { path: logFile, contentType: 'text/plain' });
    }
  }
  if (passed && softFailures.length) {
    throw new Error(
      'Soft assertion failures:\n' + softFailures.map((f, i) => `${i + 1}. [${f.step}] ${f.message}`).join('\n'),
    );
  }
});

AfterAll(async function () {
  await HtmlEmailReport.generate(ResultStore.all());
});

/** Ends the scenario logger and waits (max 5 s) until its file transport has written everything. */
async function closeLogger(log: ScenarioContext['logger']): Promise<void> {
  if (!log) return;
  const flushed = Promise.all(
    log.transports.map((t) => new Promise<void>((resolve) => t.once('finish', () => resolve()))),
  );
  log.end();
  await Promise.race([flushed, new Promise<void>((resolve) => setTimeout(resolve, 5_000))]);
}

function scenarioLogName(testInfo: TestInfo): string {
  return `${safe(testInfo.title)}_${testInfo.testId.slice(0, 8)}`;
}

function safe(name: string): string {
  return name.replace(/[^a-z0-9-_]+/gi, '_').toLowerCase();
}

function maskPasswords(step: string): string {
  return /password/i.test(step) ? step.replace(/"([^"]+)"/g, (m) => (m.startsWith('"td.') ? m : '"********"')) : step;
}
