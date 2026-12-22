#!/usr/bin/env node
// One command for both platforms on BrowserStack: Android, then iOS (one app per BrowserStack run, so two runs).
//   npm run test:bs:both                       every scenario, Android then iOS
//   npm run test:bs:both -- '@<TC ID>'         only the scenarios with that tag (quote the tag in PowerShell)
// Both platforms are pre-checked first (npm run bs:check), so nothing starts when either setup is incomplete. iOS
// runs even when Android failed. Each platform's reports are kept in browserstack-results/<platform>/ (the next run
// clears test-results/ and mobilewright-report/). Exit code 0 only when both platforms passed.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const tag = process.argv[2];
if (process.argv.length > 3 || (tag !== undefined && !tag.trim())) {
  console.error("Usage: npm run test:bs:both [-- '<tag>']");
  process.exit(2);
}

/** Runs `npm <command>` through the shell (one command string — npm is npm.cmd on Windows). */
const npm = (command) => spawnSync(`npm ${command}`, { stdio: 'inherit', shell: true }).status ?? 1;
const quoted = (value) => `"${value.replace(/"/g, '\\"')}"`;
const platforms = ['android', 'ios'];

for (const platform of platforms) {
  if (npm(`run bs:check -- ${platform}`) !== 0) {
    console.error(`\nBrowserStack setup for ${platform} is not ready — nothing was run.`);
    process.exit(1);
  }
}

const keep = (platform) => {
  const target = path.join('browserstack-results', platform);
  fs.rmSync(target, { recursive: true, force: true });
  for (const dir of ['test-results', 'mobilewright-report']) {
    if (fs.existsSync(dir)) fs.cpSync(dir, path.join(target, dir), { recursive: true });
  }
  return target;
};

const results = platforms.map((platform) => {
  console.log(`\n=== BrowserStack ${platform} ===`);
  const code = npm(`run test:bs:${platform}${tag ? ` -- --grep ${quoted(tag)}` : ''}`);
  return { platform, passed: code === 0, reports: keep(platform) };
});

console.log('\nBrowserStack — both platforms');
for (const r of results) console.log(`  ${r.platform.padEnd(8)} ${r.passed ? 'passed' : 'FAILED'}   reports: ${r.reports}`);
process.exit(results.every((r) => r.passed) ? 0 : 1);
