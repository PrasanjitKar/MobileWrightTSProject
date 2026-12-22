// Snapshot, probe, diff or locate the screen CURRENTLY shown on the device — no install, no launch, no tap.
//
//   node scripts/screen-snapshot.mjs [android|ios]
//        [--name=<file stem>]   output name (default <timestamp>.<platform>)
//        [--out=<dir>]          output dir (default test-results/inspect — git-ignored scratch)
//        [--probes=<file.mjs>]  ES module: { probes?, counts?, absent? } (flow-step shape) or a plain { key: (s) => Locator }
//        [--diff=<saved.yml>]   compare the live tree with a saved tree (a docs/dom-snapshots .yml, or a UI library
//                               screen's Tree block saved to a file)
//        [--where=<flow.mjs>]   which step of that flow the app is on now: counts every step's anchor and prints
//                               `AT: <step> (<n> of <total>)` — the latest matching step in flow order — or `AT: none`
//        [--quiet]              don't print the tree
//
// Run from the framework root (reads .env for the device selection and the app identity). The tree format and
// redaction are the same as scripts/capture-flow.mjs, so a live tree diffs cleanly against saved trees — keep
// deviceSelector() / redact() / render() in sync with that script.
// Exit code: 0 ok · 1 a probe count was not as expected · 2 usage / device error. `--where` alone always exits 0.
import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { android, ios } from 'mobilewright';

const args = process.argv.slice(2);
const opt = (k) => (args.find((a) => a.startsWith(`--${k}=`)) ?? '').slice(k.length + 3) || null;
const flag = (k) => args.includes(`--${k}`);
const env = process.env;
const platform = args.find((a) => !a.startsWith('--')) || env.PLATFORM || 'android';
if (platform !== 'android' && platform !== 'ios') {
  console.error(`platform must be android or ios — got "${platform}"`);
  process.exit(2);
}
const isAndroid = platform === 'android';
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const outDir = path.resolve(opt('out') || 'test-results/inspect');
const outFile = path.join(outDir, `${opt('name') || `${stamp}.${platform}`}.yml`);

// ---- same as scripts/capture-flow.mjs ----
const nameRegExp = (name) => new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/_/g, '[_ ]?'), 'i');
function deviceSelector() {
  if (isAndroid) {
    const serial = env.ANDROID_DEVICE || '';
    const name = env.ANDROID_DEVICE_NAME || '';
    if (serial && !serial.startsWith('emulator-')) return { deviceId: serial };
    if (name && !name.startsWith('emulator-')) return { deviceName: nameRegExp(name) };
    return { deviceName: /(emulator|pixel|sdk_gphone)/i };
  }
  return env.IOS_UDID ? { deviceId: env.IOS_UDID } : { deviceName: nameRegExp(env.IOS_DEVICE_NAME || 'iPhone') };
}
function redact(s) {
  return s.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '«email»').replace(/\+?\d[\d -]{6,}\d/g, '«number»');
}
const isEditable = (type) => /EditText|TextField|SearchField|^(XCUIElementType)?TextView$/i.test(type ?? '');
function render(nodes, depth = 0, out = []) {
  for (const n of nodes) {
    const editable = isEditable(n.type);
    const text = editable && n.text ? `«typed ${n.text.length} chars»` : n.text;
    const name = n.label || text || '';
    const id = n.identifier || n.resourceId || n.key;
    const show = n.isVisible && (name || id || n.placeholder || /button|edit|text|image/i.test(n.type));
    if (show) {
      const parts = [`${'  '.repeat(depth)}- ${n.type}`];
      if (name) parts.push(JSON.stringify(redact(name)));
      if (text && n.label && text !== n.label) parts.push(`text=${JSON.stringify(redact(text))}`);
      if (id) parts.push(`[id=${id}]`);
      if (n.placeholder) parts.push(`[placeholder=${JSON.stringify(n.placeholder)}]`);
      if (!n.isEnabled) parts.push('[disabled]');
      out.push(parts.join(' '));
    }
    render(n.children ?? [], show ? depth + 1 : depth, out);
  }
  return out;
}
const hasWebView = (nodes) => nodes.some((n) => /WebView/i.test(n.type ?? '') || hasWebView(n.children ?? []));
/** Same as capture-flow.mjs on iOS: the device agent sometimes answers a UI dump without `elements` mid-transition
 *  ("reading 'map'"). Applied on both platforms here — this script only reads, and Android shows it too (splash). */
function guardViewTree(dev, retryFor = 5_000) {
  const driver = dev.driver;
  const original = driver.getViewHierarchy.bind(driver);
  driver.getViewHierarchy = async () => {
    const deadline = Date.now() + retryFor;
    for (;;) {
      try {
        return await original();
      } catch (error) {
        if (!(error instanceof TypeError && /reading 'map'/.test(error.message)) || Date.now() >= deadline) throw error;
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }
  };
}
// ------------------------------------------

/** Multiset diff on trimmed lines (indentation ignored) — tells what appeared / disappeared, not where it moved. */
function diff(savedLines, liveLines) {
  const norm = (l) => l.trim();
  const bag = (lines) => lines.map(norm).filter(Boolean).reduce((m, l) => m.set(l, (m.get(l) ?? 0) + 1), new Map());
  const a = bag(savedLines);
  const b = bag(liveLines);
  const only = (x, y) => [...x].flatMap(([l, n]) => Array(Math.max(0, n - (y.get(l) ?? 0))).fill(l));
  return { onlySaved: only(a, b), onlyLive: only(b, a) };
}

/** Android only: the package of the resumed activity (null when adb can't tell). iOS relies on the anchors. */
function androidForeground() {
  try {
    const sel = env.ANDROID_DEVICE ? ['-s', env.ANDROID_DEVICE] : [];
    const out = execFileSync('adb', [...sel, 'shell', 'dumpsys', 'activity', 'activities'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return out.match(/(?:mResumedActivity|ResumedActivity|topResumedActivity)[^\n]*?\s([\w.]+)\/[\w.$]+/)?.[1] ?? null;
  } catch {
    return null;
  }
}

let exitCode = 0;
let device;
try {
  let probeSpec = null;
  if (opt('probes')) {
    const mod = (await import(pathToFileURL(path.resolve(opt('probes'))).href)).default ?? {};
    probeSpec = mod.probes || mod.counts || mod.absent ? mod : { probes: mod };
  }
  let flow = null;
  if (opt('where')) {
    env.PLATFORM = platform; // flow files may branch on it at module level
    flow = (await import(pathToFileURL(path.resolve(opt('where'))).href)).default;
  }

  device = await (isAndroid ? android : ios).launch({ ...deviceSelector(), autoAppLaunch: false });
  guardViewTree(device);
  const screen = device.screen;
  const tree = await screen.viewTree();
  const lines = render(tree);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(outFile, lines.join('\n') + '\n');
  if (!flag('quiet')) console.log(lines.join('\n'));
  console.log(`\n# ${lines.length} nodes → ${path.relative(process.cwd(), outFile)}${hasWebView(tree) ? ' · contains a WebView' : ''}`);

  if (flow) {
    console.log(`\n# where — ${flow.module}`);
    if (isAndroid) {
      const fg = androidForeground();
      const appId = env.ANDROID_PACKAGE || '';
      console.log(`FOREGROUND: ${fg ?? 'unknown'}${fg && appId ? (fg === appId ? ' (the app under test)' : ` (not ${appId})`) : ''}`);
    }
    let at = -1;
    for (const [i, step] of (flow.steps ?? []).entries()) {
      let count;
      try {
        count = await step.anchor(screen, platform).count();
      } catch (e) {
        count = `error: ${String(e?.message ?? e).split('\n')[0]}`;
      }
      if (typeof count === 'number' && count > 0) at = i;
      console.log(`${String(i + 1).padStart(2, '0')}-${step.name}: anchor = ${count}`);
    }
    const total = flow.steps?.length ?? 0;
    console.log(at >= 0 ? `AT: ${flow.steps[at].name} (${at + 1} of ${total})` : 'AT: none');
  }

  if (probeSpec) {
    console.log('\n# probes');
    const check = async (label, make, expected) => {
      let count;
      let sample = '';
      try {
        const loc = make(screen, platform);
        count = await loc.count();
        if (count > 0) sample = ((await loc.first().getText({ timeout: 1_000 }).catch(() => '')) ?? '').slice(0, 60);
      } catch (e) {
        count = `error: ${String(e?.message ?? e).split('\n')[0]}`;
      }
      const ok = count === expected;
      if (!ok) exitCode = 1;
      console.log(`${ok ? 'OK  ' : 'BAD '} ${label} = ${count} (expected ${expected})${sample ? `  first: ${JSON.stringify(redact(sample))}` : ''}`);
    };
    for (const [k, make] of Object.entries(probeSpec.probes ?? {})) await check(k, make, 1);
    for (const [k, make] of Object.entries(probeSpec.absent ?? {})) await check(`absent:${k}`, make, 0);
    for (const [k, [make, n]] of Object.entries(probeSpec.counts ?? {})) await check(`count:${k}`, make, n);
  }

  if (opt('diff')) {
    const saved = fs.readFileSync(path.resolve(opt('diff')), 'utf8').split(/\r?\n/);
    const { onlySaved, onlyLive } = diff(saved, lines);
    console.log(`\n# diff vs ${opt('diff')}`);
    if (!onlySaved.length && !onlyLive.length) console.log('identical (ignoring indentation)');
    for (const l of onlySaved) console.log(`- ${l}`); // in the saved tree, gone from the live screen
    for (const l of onlyLive) console.log(`+ ${l}`); // new on the live screen
  }
} catch (error) {
  console.error(`!! snapshot failed — ${String(error?.message ?? error).split('\n')[0]}`);
  exitCode = 2;
} finally {
  // Stop the device server cleanly and wait for :12000 to be free, so the next Mobilewright command can start.
  await device?.close().catch(() => undefined);
  for (let i = 0; i < 20; i++) {
    const up = await new Promise((resolve) => {
      const s = net.connect(12000, '127.0.0.1');
      s.once('connect', () => {
        s.destroy();
        resolve(true);
      });
      s.once('error', () => resolve(false));
    });
    if (!up) break;
    await new Promise((r) => setTimeout(r, 500));
  }
}
process.exit(exitCode);
