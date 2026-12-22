// Promotes screens from a finished, green capture (docs/dom-snapshots) into this framework's UI library, so later jobs
// reuse them instead of capturing again (standards → "UI Library — reuse first"):
//
//   docs/ui-snapshots/<tablet|mobile>/<android|ios>/<screen>.md   + INDEX.md per folder
//
// One file per screen state (kebab-case, e.g. cart-one-item-added): the verified locators (probe expression, the count
// it had, the Page Object member of the same name), the anchor, how the flow leaves the screen, where it was captured,
// and the live tree. Agents read INDEX.md first, then only the screen files they need.
//
//   node scripts/save-screens.mjs <flow.mjs> <android|ios> <tablet|mobile> --screens=<step>=<screen-name>[,…]
//     --all               store every step of the flow under its step name
//     --skip-unreached    a partial capture: save the steps it reached, skip the rest (default: refuse)
//     --root=<dir>        library root (default docs/ui-snapshots)
//
// Merging: an existing screen keeps its rows; a key captured again overwrites its row (newer capture wins, the change is
// printed), new keys are added, the tree is replaced and the capture is added to Sources. Only probes that counted as
// expected are stored (key = 1, absent:key = 0, count:key = the pinned number, web:key = 1); a count that is off stops
// the script — a capture that is not green is never saved. INDEX.md is regenerated every time (never edit it by hand).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const opt = (n) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const [flowArg, platform, device] = args.filter((a) => !a.startsWith('--'));
const die = (m) => {
  console.error(`save-screens: ${m}`);
  process.exit(1);
};
if (!flowArg || !['android', 'ios'].includes(platform) || !['tablet', 'mobile'].includes(device)) {
  die('usage: save-screens.mjs <flow.mjs> <android|ios> <tablet|mobile> --screens=<step>=<name>,… | --all [--root=<dir>]');
}

const repoRoot = process.cwd();
const root = path.resolve(opt('root') ?? 'docs/ui-snapshots');
const outDir = path.join(root, device, platform);
const flowPath = path.resolve(flowArg);
const capDir = path.dirname(flowPath);
const rel = (p) => path.relative(repoRoot, p).split(path.sep).join('/');

process.env.PLATFORM = platform; // flow files may branch on it at module level
const flow = (await import(pathToFileURL(flowPath).href)).default;
const steps = flow.steps ?? [];
const probesFile = path.join(capDir, `${flow.module}.${platform}.probes.json`);
if (!fs.existsSync(probesFile)) die(`no ${rel(probesFile)} — run the capture on ${platform} first`);
const report = JSON.parse(fs.readFileSync(probesFile, 'utf8'));

const mapping = args.includes('--all')
  ? steps.map((s) => [s.name, s.name])
  : (opt('screens') ?? '').split(',').filter(Boolean).map((p) => p.split('='));
if (!mapping.length) die('give --screens=<step>=<screen-name>,… (or --all)');
for (const [, name] of mapping) if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name ?? '')) die(`screen name "${name}" must be kebab-case`);

// Page Object hint: src/pages files (.ts or .js) that DEFINE a getter / method named like the probe key (keys are named
// after the getter they prove). A hint only — common names (okButton) exist on several dialogs.
const pageFiles = fs.existsSync('src/pages')
  ? fs.readdirSync('src/pages', { recursive: true }).filter((f) => /\.(ts|js)$/.test(f)).map((f) => path.join('src/pages', f))
  : [];
const pageSrc = Object.fromEntries(pageFiles.map((f) => [f, fs.readFileSync(f, 'utf8')]));
const usedIn = (key) => {
  const name = key.replace(/^\w+:/, '');
  const re = new RegExp(`^\\s*(?:(?:public|private|protected|readonly|static|async)\\s+)*(?:get\\s+)?${name}\\s*\\(`, 'm');
  return Object.entries(pageSrc).filter(([, src]) => re.test(src)).map(([f]) => path.basename(f).replace(/\.page\.(ts|js)$|\.(ts|js)$/, '')).join(', ') || '—';
};

// Source text of a locator function without its parameter list: `(s) => …`, `(s, p) => …`, `screen => …`.
const fnText = (fn) =>
  (typeof fn === 'function' ? fn.toString() : String(fn))
    .replace(/^\s*(async\s*)?(\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
const cell = (s) => '`` ' + String(s).replace(/\|/g, '\\|') + ' ``'; // double backticks keep template literals
const uncell = (s) => s.trim().replace(/^`+ ?| ?`+$/g, '').replace(/\\\|/g, '|');
const today = new Date().toISOString().slice(0, 10);

const parseExisting = (file) => {
  if (!fs.existsSync(file)) return { rows: new Map(), sources: [] };
  const text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n'); // tolerate CRLF checkouts (Windows)
  const rows = new Map();
  const sect = text.split('## Locators')[1]?.split('\n## ')[0] ?? '';
  for (const line of sect.split('\n')) {
    if (!line.startsWith('| `')) continue;
    const c = line.slice(1, -1).split(/(?<!\\)\|/).map((x) => x.trim());
    rows.set(uncell(c[0]), { key: uncell(c[0]), kind: c[1], expr: uncell(c[2]), count: c[3], page: c[4], verified: c[5] });
  }
  const src = text.split('## Sources')[1]?.split('\n## ')[0] ?? '';
  return { rows, sources: src.split('\n').filter((l) => l.startsWith('- ')).map((l) => l.slice(2)) };
};

fs.mkdirSync(outDir, { recursive: true });
const saved = [];
for (const [stepName, screen] of mapping) {
  const idx = steps.findIndex((s) => s.name === stepName);
  if (idx < 0) die(`flow ${flow.module} has no step "${stepName}"`);
  const step = steps[idx];
  const label = `${String(idx + 1).padStart(2, '0')}-${step.name}`;
  const treeFile = path.join(capDir, `${flow.module}.${platform}.${label}.yml`);
  if (!fs.existsSync(treeFile)) die(`no tree ${rel(treeFile)} — capture that step first`);
  if (!(label in report)) {
    if (!args.includes('--skip-unreached')) die(`${label} has no result in ${rel(probesFile)} — the last capture did not reach it`);
    console.warn(`-- ${label} (${screen}) skipped: the last capture did not reach it`);
    continue;
  }
  const got = report[label];

  const file = path.join(outDir, `${screen}.md`);
  const { rows, sources } = parseExisting(file);
  const add = (key, kind, fn, expected, gotKey) => {
    if (!(gotKey in got)) return; // never probed in the capture → not evidence
    if (got[gotKey] !== expected) die(`${label} ${gotKey} counted ${got[gotKey]}, expected ${expected} — the capture is not green`);
    const prev = rows.get(key);
    const row = { key, kind, expr: fnText(fn), count: String(expected), page: usedIn(key), verified: today };
    if (prev && (prev.expr !== row.expr || prev.count !== row.count)) {
      console.warn(`!! ${screen}: ${key} changed — was ${prev.expr} (${prev.count}), now ${row.expr} (${row.count}) from ${flow.module} ${label}`);
    }
    rows.set(key, row);
  };
  for (const [k, fn] of Object.entries(step.probes ?? {})) add(k, 'unique', fn, 1, k);
  for (const [k, [fn, n]] of Object.entries(step.counts ?? {})) add(k, 'count pin', fn, n, `count:${k}`);
  for (const [k, fn] of Object.entries(step.absent ?? {})) add(`absent:${k}`, 'absent', fn, 0, `absent:${k}`);
  for (const [k, fn] of Object.entries(step.webProbes ?? {})) add(`web:${k}`, 'webview', fn, 1, `web:${k}`);

  const source = `${rel(flowPath)} step \`${label}\` (${flow.module}, ${today})`;
  const allSources = [...sources.filter((s) => !s.startsWith(`${rel(flowPath)} step \`${label}\``)), source];
  const tree = fs.readFileSync(treeFile, 'utf8').trimEnd();
  const out = [
    `# ${screen}`,
    '',
    '| Field | Value |',
    '|---|---|',
    `| Platform / device | ${platform} / ${device} |`,
    `| Anchor | ${cell(fnText(step.anchor))} |`,
    `| Last verified | ${today} |`,
    '',
    '## Locators',
    '',
    'Each row counted as shown on this platform and device type in the capture named under Sources. `unique` = 1,',
    '`count pin` = the base of an `.nth()` / `.first()`, `absent` = 0, `webview` = 1 inside the WebView. `${…}` names are',
    'constants of the source flow file (their live values are visible in the tree below).',
    '',
    '| Key | Kind | Expression | Count | Member of same name in src/pages | Verified |',
    '|---|---|---|---|---|---|',
    ...[...rows.values()].map((r) => `| ${cell(r.key)} | ${r.kind} | ${cell(r.expr)} | ${r.count} | ${r.page} | ${r.verified} |`),
    '',
    '## Leaves via',
    '',
    step.then ? '```js\n' + step.then.toString() + '\n```' : '(end of flow — no action)',
    '',
    '## Sources',
    '',
    ...allSources.map((s) => `- ${s}`),
    '',
    '## Tree',
    '',
    '```yaml',
    tree,
    '```',
    '',
  ];
  fs.writeFileSync(file, out.join('\n'));
  saved.push(`${rel(file)} (${rows.size} locators)`);
}

// INDEX.md — one line per screen; the only file an agent reads before choosing screens.
const screens = fs.readdirSync(outDir).filter((f) => f.endsWith('.md') && f !== 'INDEX.md').sort();
const idxLines = [
  `# UI library — ${device} / ${platform}`,
  '',
  'Generated by `scripts/save-screens.mjs` — do not edit by hand. Read this, then only the screen files you need.',
  '',
  '| Screen | Anchor | Locators | Page Objects | Last verified |',
  '|---|---|---|---|---|',
];
for (const f of screens) {
  const text = fs.readFileSync(path.join(outDir, f), 'utf8').replace(/\r\n/g, '\n');
  const anchor = text.match(/^\| Anchor \| (.*) \|$/m)?.[1] ?? '—';
  const verified = text.match(/^\| Last verified \| (.*) \|$/m)?.[1] ?? '—';
  const rows = (text.split('## Locators')[1]?.split('\n## ')[0] ?? '').split('\n').filter((l) => l.startsWith('| `'));
  const pages =
    [...new Set(rows.map((l) => l.slice(1, -1).split(/(?<!\\)\|/)[4]?.trim() ?? '').flatMap((p) => p.split(', ')))]
      .filter((p) => p && p !== '—')
      .join(', ') || '—';
  idxLines.push(`| [${f.replace(/\.md$/, '')}](${f}) | ${anchor} | ${rows.length} | ${pages} | ${verified} |`);
}
fs.writeFileSync(path.join(outDir, 'INDEX.md'), idxLines.join('\n') + '\n');
console.log(`Saved ${saved.length} screen(s) to ${rel(outDir)}:\n  ${saved.join('\n  ')}\nIndex: ${screens.length} screen(s)`);
