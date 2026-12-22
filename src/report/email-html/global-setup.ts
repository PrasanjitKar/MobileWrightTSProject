import { ResultStore } from './result-store';

/** Runs once per test run (config `globalSetup`), before any worker starts. */
export default function globalSetup(): void {
  ResultStore.clear();
}
