import fs from 'fs';
import path from 'path';
import type { Result } from './result';

const COLORS: Record<Result['status'], string> = { PASSED: '#2e7d32', FAILED: '#c62828', SKIPPED: '#757575' };

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
}

function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}

/** Self-contained, inline-styled HTML summary suitable for pasting into an email. */
export class HtmlEmailReport {
  static async generate(results: Result[], outputDirectory = 'test-results'): Promise<string> {
    const total = results.length;
    const passed = results.filter((r) => r.status === 'PASSED').length;
    const failed = results.filter((r) => r.status === 'FAILED').length;
    const skipped = results.filter((r) => r.status === 'SKIPPED').length;
    const passPct = total ? Math.round((passed / total) * 100) : 0;
    const env = process.env['ENV'] || 'STG';
    const platform = [...new Set(results.map((r) => r.platform))].join(', ') || '-';

    const modules = [...new Set(results.map((r) => r.module))];
    const moduleRows = modules
      .map((m) => {
        const rs = results.filter((r) => r.module === m);
        const p = rs.filter((r) => r.status === 'PASSED').length;
        const f = rs.filter((r) => r.status === 'FAILED').length;
        const s = rs.filter((r) => r.status === 'SKIPPED').length;
        return `<tr><td style="padding:4px 8px">${esc(m)}</td><td>${rs.length}</td><td style="color:${COLORS.PASSED}">${p}</td><td style="color:${COLORS.FAILED}">${f}</td><td style="color:${COLORS.SKIPPED}">${s}</td></tr>`;
      })
      .join('');

    const scenarioRows = results
      .map((r) => {
        const error = r.error
          ? `<details><summary>error</summary><pre style="white-space:pre-wrap;font-size:11px">${esc(r.error)}</pre></details>`
          : '';
        return `<tr><td style="padding:4px 8px">${esc(r.module)}</td><td>${esc(r.name)}${error}</td><td style="color:${COLORS[r.status]};font-weight:bold">${r.status}</td><td>${seconds(r.duration)}</td><td>${r.startTime}</td><td>${r.endTime}</td></tr>`;
      })
      .join('');

    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Execution Report</title></head>
<body style="font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#222">
<h2 style="margin:0 0 8px">Mobilewright Execution Report</h2>
<p>Environment: <b>${esc(env)}</b> · Platform: <b>${esc(platform)}</b> · Generated: ${new Date().toISOString()}</p>
<p>Total: <b>${total}</b> · <span style="color:${COLORS.PASSED}">Passed: ${passed}</span> · <span style="color:${COLORS.FAILED}">Failed: ${failed}</span> · <span style="color:${COLORS.SKIPPED}">Skipped: ${skipped}</span> · Pass rate: <b>${passPct}%</b></p>
<h3>By module</h3>
<table border="1" cellspacing="0" style="border-collapse:collapse"><tr><th>Module</th><th>Total</th><th>Passed</th><th>Failed</th><th>Skipped</th></tr>${moduleRows}</table>
<h3>Scenarios</h3>
<table border="1" cellspacing="0" style="border-collapse:collapse"><tr><th>Module</th><th>Scenario</th><th>Status</th><th>Duration</th><th>Start</th><th>End</th></tr>${scenarioRows}</table>
</body></html>`;

    fs.mkdirSync(outputDirectory, { recursive: true });
    const file = path.join(outputDirectory, 'execution-report.html');
    await fs.promises.writeFile(file, html, 'utf8');
    return file;
  }
}
