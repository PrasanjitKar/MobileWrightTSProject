// Coloured HTML badges attached as text/html (HTML + Allure reports); mirrored to the console and the scenario log.
import type { Logger } from 'winston';
import logger from './logger';

type Attach = (data: string, mediaType: string) => Promise<void>;
type Flags = { currentStepHasWarning: boolean; currentStepHasSoftFailure: boolean };

export class HTMLSubStepLogger {
  constructor(
    private readonly attach: Attach,
    private readonly flags?: Flags,
    private readonly scenarioLog?: Logger,
  ) {}

  private async badge(color: string, label: string, text: string): Promise<void> {
    logger.info(`[${label}] ${text}`);
    this.scenarioLog?.info(`[${label}] ${text}`);
    await this.attach(
      `<div style="border-left:4px solid ${color};padding:4px 8px;margin:2px 0;font-family:monospace">` +
        `<b style="color:${color}">${label}</b> ${escapeHtml(text)}</div>`,
      'text/html',
    );
  }

  success(text: string): Promise<void> {
    return this.badge('#2e7d32', 'PASS', text);
  }
  info(text: string): Promise<void> {
    return this.badge('#1565c0', 'INFO', text);
  }
  warning(text: string): Promise<void> {
    if (this.flags) this.flags.currentStepHasWarning = true;
    return this.badge('#ef6c00', 'WARN', text);
  }
  logFailure(text: string): Promise<void> {
    return this.badge('#c62828', 'FAIL', text);
  }
  failure(text: string): Promise<void> {
    return this.badge('#c62828', 'FAIL', text);
  }
  softFailure(text: string): Promise<void> {
    if (this.flags) this.flags.currentStepHasSoftFailure = true;
    return this.badge('#ad1457', 'SOFT-FAIL', text);
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
}
