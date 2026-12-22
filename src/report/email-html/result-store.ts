import fs from 'fs';
import path from 'path';
import type { Result } from './result';

/**
 * Results shared by every worker of one run. Playwright starts a new worker after a failure and runs several in
 * parallel when WORKERS > 1, so an in-memory list would lose earlier scenarios. Each result is appended as one
 * JSON line; global-setup.ts empties the file once per run, and each worker's AfterAll rebuilds the email report
 * from the whole file — the last worker to finish writes the complete report.
 */
export class ResultStore {
  static readonly file = path.join('test-results', 'email-results.jsonl');

  static add(result: Result): void {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.appendFileSync(this.file, JSON.stringify(result) + '\n', 'utf8');
  }

  static all(): Result[] {
    if (!fs.existsSync(this.file)) return [];
    return fs
      .readFileSync(this.file, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Result);
  }

  static clear(): void {
    fs.rmSync(this.file, { force: true });
  }
}
